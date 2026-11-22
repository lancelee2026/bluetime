import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import type { View } from './engine';
import { hash, shallowSite, tileSize } from './open-water';
import { blocksCaptureView, floorAt, rockField, meshClearance } from './landscape';
import { rigCrab, rigScallop, scallopValves } from './shore-models';
import { Sediment } from './sediment';
import { catchCodes, catchKinds, fixedKinds, names, type Catch, type CatchKind, type FixedKind } from './catch-log';

type Sighting = Catch & { screen: [number, number]; settled: boolean; fled:boolean };
type CaptureView = {
  bonuses: Partial<Record<CatchKind, boolean>>;
  project: (point: [number, number, number]) => [number, number, number];
};
type Animal = {
  id: string;
  kind: CatchKind;
  group: TT.Group;
  shell?: ReturnType<typeof rigScallop>['pose'];
  stride?: ReturnType<typeof rigCrab>['stride'];
  moveYaw: number;
  baseYaw: number;
  lastPose: number;
  fleeing: boolean;
  walking: boolean;
  leaveAt: number;
  duration: number;
  gait: number;
  alerted: boolean;
  startleArmed: boolean;
  origin: TT.Vector3;
  from: TT.Vector3;
  to: TT.Vector3;
  restYaw: number;
  start: number;
  until: number;
  collected: boolean;
  collectedAt?: number;
  appearingAt?: number;
  size: number;
};

const placements: ReadonlyArray<readonly [string, CatchKind, number, number, number, number]> = [
  ['c1', 'crab', -.12, .28, .90, 2.90],
  ['s1', 'scallop', 1.65, -1.3, .90, .38],
  ['c2', 'crab', -3.0, -2.4, .83, 2.35],
  ['s2', 'scallop', 4.7, 2.0, .82, -.40],
  ['s3', 'scallop', -5.6, .20, .76, .80],
  ['c3', 'crab', 3.0, -6.1, .95, 1.30],
  ['c4', 'crab', -2.65, 3.75, .76, 1.05],
  ['c5', 'crab', 2.50, .18, .86, -2.10],
  ['s4', 'scallop', -.70, 4.35, .79, -.34],
  ['s5', 'scallop', 2.65, 4.85, .83, 1.67],
  ['s6', 'scallop', 5.60, -1.6, .87, 2.2],
  ['s7', 'scallop', -.75, -5.65, .79, 1.07],
];

function bedCenter(tx:number,tz:number): [number,number] {
  const variation=(Math.imul(tx+7307,0x15e35a7b)^Math.imul(tz-2369,0x14bc93f7))>>>0;
  const inner=tx===0?4.5:tx===-1?26.5:12+(variation%83)*.1;
  return [tx*tileSize+inner,tz*tileSize+14+((variation>>>11)%45)*.16];
}

// Order doubles as the persistent slot ID for earlier local saves.
const reefKinds = ['crab','scallop','crab','scallop','scallop','crab'] as const;
const habitatKinds = [...reefKinds,...fixedKinds,...fixedKinds,...fixedKinds];
const wakeRange=23, unloadRange=30;
const crabWarning=.24, crabRun=1.85, crabRecovery=3.6;

export class ShallowLife {
  readonly group = new T.Group();
  private readonly animals: Animal[] = [];
  private readonly origin = new T.Vector3();
  private active?: { animal: Animal; sighting: Sighting };
  private footTime = 0;
  private claimed=new Set<string>();
  private readonly habitats=new Map<string,{x:number;z:number;animals:Animal[]}>();
  private readonly stock:Record<CatchKind,Animal[]>=Object.fromEntries(catchKinds.map(kind=>[kind,[] as Animal[]])) as Record<CatchKind,Animal[]>;
  private readonly createAnimal:(kind:CatchKind)=>Animal;
  nearCatchBed=false;
  get activeBeds(){return this.habitats.size;}
  roamingCrabs=0;
  private geometries: TT.BufferGeometry[] = [];
  escapes = 0;
  lastEscape = '';
  lastFled?: string;
  lastCaught?: string;
  private readonly pathOffsets = [0, .46, -.46, .91, -.91, 1.44, -1.44, 2.15, -2.15];
  escapeSample?: {id: string; kind: CatchKind; x: number; y: number; z: number; pitch: number; gape: number};
  get sedimentBursts() { return this.sediment.emitted; }

  constructor(scene: TT.Object3D, crab: TT.BufferGeometry, crabMaterial: TT.MeshStandardMaterial,
    shell: TT.BufferGeometry, shellMaterial: TT.Material, mantleMaterial: TT.Material,
    private readonly sediment: Sediment, makeSpecimen: (kind: FixedKind) => TT.Mesh) {
    scene.add(this.group);
    const valve = scallopValves(shell);
    const ligament = new T.CapsuleGeometry(.012, .12, 4, 10);
    const mantle = new T.SphereGeometry(1, 28, 12);
    this.geometries.push(valve, ligament, mantle);

    this.createAnimal=(kind)=>{
      const group=new T.Group(), origin=new T.Vector3();
      const animal:Animal={id:'',kind,group,origin,from:new T.Vector3(),to:new T.Vector3(),
        start:-9,until:-9,collected:false,restYaw:0,size:1,moveYaw:0,baseYaw:0,lastPose:-1,
        fleeing:false,walking:false,alerted:false,startleArmed:true,leaveAt:0,duration:1,gait:0};
      if(kind==='crab'){
        const rig=rigCrab(crab,crabMaterial);
        this.geometries.push(...rig.geometries);
        group.add(rig.mesh);
        animal.stride=rig.stride;
      }else if(kind==='scallop'){
        const rig=rigScallop(valve,ligament,mantle,shellMaterial,mantleMaterial);
        group.add(rig.body);
        animal.shell=rig.pose;
      }else group.add(makeSpecimen(kind));
      return animal;
    };
    for(const [id,kind,dx,dz,size,yaw] of placements)
      this.addAnimal(id,kind,shallowSite.x+dx,shallowSite.z+dz,size,yaw,0);
    const occupied=placements.map(([, ,dx,dz])=>[dx,dz]);
    for(let i=0;i<fixedKinds.length*3;i++){
      const kind=fixedKinds[i%fixedKinds.length];
      for(let attempt=0;attempt<40;attempt++){
        const seed=i*41+attempt;
        const dx=(hash(seed,349)-.5)*14,dz=(hash(seed,739)-.5)*14;
        if(Math.hypot(dx,dz)>8.5||occupied.some(([x,z])=>Math.hypot(dx-x,dz-z)<1.04))continue;
        const x=shallowSite.x+dx,z=shallowSite.z+dz,y=floorAt(x,z);
        if(meshClearance([x,y+.26,z],.23)>.004||rockField(x,y+.30,z)<.5)continue;
        occupied.push([dx,dz]);
        this.addAnimal(catchCodes[kind]+(i+1),kind,x,z,.82+hash(seed,801)*.25,hash(seed,101)*6.28,0);
        break;
      }
    }
    this.reset();
  }

  private addAnimal(id:string,kind:CatchKind,x:number,z:number,size:number,yaw:number,time:number) {
    const animal=this.stock[kind].pop()??this.createAnimal(kind);
    const {group,origin}=animal;
    animal.id=id;
    animal.origin.set(x,floorAt(x,z),z);
    animal.from.copy(origin);
    animal.to.copy(origin);
    animal.restYaw=animal.moveYaw=animal.baseYaw=yaw;
    animal.size=size;
    animal.start=animal.until=-9;
    animal.lastPose=-1;
    animal.gait=0;
    animal.alerted=animal.fleeing=animal.walking=false;
    animal.startleArmed=true;
    animal.collected=this.claimed.has(id);
    animal.collectedAt=undefined;
    animal.appearingAt=undefined;
    animal.leaveAt=time+(id==='c1'?11:2.2+Math.random()*4.4);
    group.position.copy(origin);
    group.rotation.set(0,yaw,0);
    group.scale.setScalar(size);
    group.visible=!animal.collected;
    animal.stride?.(0,0,1);
    animal.shell?.(0,.018);
    this.group.add(group);
    this.animals.push(animal);
    return animal;
  }

  private syncHabitats(x:number,z:number,time:number) {
    for(const [key,bed] of this.habitats){
      if(Math.hypot(x-bed.x,z-bed.z)<=unloadRange)continue;
      for(const animal of bed.animals){
        this.group.remove(animal.group);
        this.animals.splice(this.animals.indexOf(animal),1);
        this.stock[animal.kind].push(animal);
      }
      this.habitats.delete(key);
    }

    const cx=Math.floor(x/tileSize), cz=Math.floor(z/tileSize);
    for(let tz=cz-1;tz<=cz+1;tz++)for(let tx=cx-1;tx<=cx+1;tx++){
      const key=tx+':'+tz;
      if(this.habitats.has(key))continue;
      const [bx,bz]=bedCenter(tx,tz);
      if(Math.hypot(x-bx,z-bz)>wakeRange||Math.hypot(shallowSite.x-bx,shallowSite.z-bz)<17)continue;
      const animals:Animal[]=[];
      const xMin=Math.max(tx*tileSize+1.1,bx-7.8),xMax=Math.min((tx+1)*tileSize-1.1,bx+7.8);
      const zMin=bz-8.8,zMax=bz+8.8;
      for(const [slot,kind] of habitatKinds.entries()){
        for(let tryIndex=0;tryIndex<22;tryIndex++){
          const sample=slot*47+tryIndex*2;
          const px=T.MathUtils.lerp(xMin,xMax,hash(tx*271+sample,tz*131+71));
          const pz=T.MathUtils.lerp(zMin,zMax,hash(tx*271+sample+1,tz*131+71));
          if(Math.hypot(px-shallowSite.x,pz-shallowSite.z)<=14
            || animals.some(other=>Math.hypot(px-other.origin.x,pz-other.origin.z)<1.65))continue;
          const y=floorAt(px,pz);
          if(rockField(px,y+.30,pz)<=.50||meshClearance([px,y+.35,pz],.22)>=.005)continue;
          const angle=(2*hash(tx*271+slot,tz*131+107)-1)*Math.PI;
          animals.push(this.addAnimal(catchCodes[kind]+':'+key+':'+slot,
            kind,px,pz,.77+.16*Math.abs(Math.cos(angle)),angle,time));
          break;
        }
      }
      this.habitats.set(key,{x:bx,z:bz,animals});
      return; // Reuse or prepare at most one new patch per frame.
    }
  }

  reset(previouslyCaught: readonly string[] = [], time?: number) {
    this.active = undefined;
    this.claimed = new Set(previouslyCaught);
    this.footTime = -1;
    this.escapes = 0;
    this.lastEscape = '';
    this.sediment.clear();
    for (const animal of this.animals) {
      const wasCollected=animal.collected;
      animal.collected = this.claimed.has(animal.id);
      animal.collectedAt = undefined;
      animal.appearingAt = time !== undefined && wasCollected && !animal.collected
        ? time + .28 + (animal.id.charCodeAt(animal.id.length-1)%8)*.07 : undefined;
      animal.group.scale.setScalar(animal.appearingAt === undefined ? animal.size : 0);
      animal.group.visible = !animal.collected && animal.appearingAt === undefined;
      if(time===undefined || wasCollected){
        animal.group.position.copy(animal.origin);
        animal.group.rotation.y = animal.restYaw;
        animal.start = animal.until = -9;
        animal.stride?.(0, 0, 1);
        animal.shell?.(0, .018);
        animal.alerted = animal.fleeing = animal.walking = false;
        animal.startleArmed = true;
        animal.leaveAt=(time??0)+(animal.id==='c1'?11:2+Math.random()*4);
        animal.gait=0;
      }
    }
  }

  update(time: number, view: View, speed: number, captureView: CaptureView) {
    const [x,y,z] = view.pos;
    this.syncHabitats(x,z,time);
    this.nearCatchBed=false;
    this.roamingCrabs=0;
    this.active = undefined;
    this.escapeSample = undefined;
    const floor = floorAt(x,z);
    const under = y < shallowSite.waterline - .06;
    if (under && speed > .92 && y-floor < 1.34 && time > this.footTime+.38) {
      this.footTime = time;
      this.sediment.disturb(this.origin.set(x-.39*Math.sin(view.yaw),floor+.06,z+.39*Math.cos(view.yaw)),time,10,
        view.yaw+1.9);
    }
    let best = Infinity;
    for (const animal of this.animals) {
      if (animal.collected) {
        if (animal.collectedAt !== undefined) {
          const u = Math.min(1, (time - animal.collectedAt) / .28);
          animal.group.scale.setScalar(animal.size * (1 - u * u));
          if (u >= 1) {
            animal.collectedAt = undefined;
            animal.group.visible = false;
          }
        }
        continue;
      }
      if(animal.appearingAt!==undefined){
        const u=T.MathUtils.smoothstep(time,animal.appearingAt,animal.appearingAt+.45);
        animal.group.visible=u>0;
        animal.group.scale.setScalar(animal.size*u);
        if(u<1)continue;
        animal.appearingAt=undefined;
      }
      const p = animal.group.position;
      const near=Math.hypot(x-p.x,z-p.z)<16 && Math.abs(y-p.y)<12;
      animal.group.visible=near;
      if(!near)continue;
      this.nearCatchBed ||= Math.hypot(x-p.x,y-p.y,z-p.z)<9;
      const reward = captureView.bonuses[animal.kind];
      const mobile=animal.kind==='crab'||animal.kind==='scallop';
      const crab = animal.kind === 'crab';
      if(crab&&!animal.walking&&!animal.fleeing&&time>animal.leaveAt&&time>animal.until)
        this.wander(animal,time);
      const elapsed = time - animal.start;
      const warning = crab && animal.fleeing ? crabWarning : 0;
      const progress = T.MathUtils.clamp((elapsed-warning) / animal.duration,0,1);
      const moving = (animal.walking||animal.fleeing) && progress < 1;
      const fleeing = moving && animal.fleeing;
      if(moving&&animal.walking)this.roamingCrabs++;
      if(animal.walking){
        p.lerpVectors(animal.from,animal.to,T.MathUtils.smootherstep(progress,0,1));
        if(!moving){
          animal.walking=false;
          animal.leaveAt=time+1.1+Math.random()*4.6;
        }
      }else if(animal.fleeing){
        const stroke=elapsed*3.5;
        const pulse=progress+Math.sin(stroke*Math.PI*2)*.019*Math.sin(progress*Math.PI);
        // Accelerate into the sideways run, then ease out over the longer second half.
        const run=progress*progress*(6-8*progress+3*progress*progress);
        p.lerpVectors(animal.from,animal.to,crab?run:pulse);
      }
      const lift=!crab&&fleeing?Math.sin(progress*Math.PI)**1.4*.47:0;
      p.y=floorAt(p.x,p.z)+lift;
      if (moving) {
        const turn=Math.atan2(Math.sin(animal.moveYaw-animal.baseYaw),Math.cos(animal.moveYaw-animal.baseYaw));
        animal.group.rotation.y=animal.baseYaw+turn*T.MathUtils.smoothstep(progress,0,.24);
      }
      const distance = Math.hypot(x-p.x,y-p.y-.12,z-p.z);
      const defense=crab&&fleeing
        ? T.MathUtils.smoothstep(elapsed,0,.22)*(1-T.MathUtils.smootherstep(progress,.39,.99)) : 0;
      if(crab&&!fleeing&&distance>2.22)animal.startleArmed=true;
      if (animal.stride && distance < 8 && time-animal.lastPose > (moving ? .026 : .055)) {
        const dt=Math.min(.12,time-Math.max(0,animal.lastPose));
        animal.lastPose = time;
        const running=T.MathUtils.smoothstep(progress,0,.23)*(1-T.MathUtils.smoothstep(progress,.47,1));
        const effort=fleeing?.055+.85*running:animal.walking?.32+.38*Math.sin(progress*Math.PI):.055;
        animal.gait+=dt*(.41+effort*.79);
        const yaw=animal.group.rotation.y, scale=animal.size, c=Math.cos(yaw)*scale, s=Math.sin(yaw)*scale;
        const direction=Math.cos(animal.moveYaw-animal.baseYaw)>=0?1:-1;
        const kick=T.MathUtils.smoothstep(effort,.18,.89);
        const sand=under&&distance<6.8&&kick>.018?(x:number,z:number)=>{
          const wx=p.x+x*c+z*s,wz=p.z-x*s+z*c;
          const heading=-yaw+(direction>0?Math.PI:0);
          const force=.32+.64*kick;
          this.sediment.disturb(this.origin.set(wx,floorAt(wx,wz)+.025,wz),time,
            1+Math.round(kick*(fleeing?3:1)),heading,force);
        }:undefined;
        animal.stride(animal.gait+animal.restYaw,effort,direction,
          (x,z)=>(floorAt(p.x+x*c+z*s,p.z-x*s+z*c)-p.y)/scale,defense,sand);
      }
      let pitch = 0, gape = defense;
      if (animal.shell) {
        const envelope = fleeing ? T.MathUtils.smoothstep(progress,0,.16)*(1-T.MathUtils.smoothstep(progress,.68,1)) : 0;
        const cycle = elapsed * 3.5 % 1;
        // Open gradually, snap shut, then glide on the jet with the hinge trailing.
        const clap = T.MathUtils.smoothstep(cycle,0,.54)*(1-T.MathUtils.smoothstep(cycle,.59,.79));
        pitch = envelope * (.43 + .11 * clap);
        gape = .018 + .025 * Math.pow(.5+.5*Math.sin(time*1.7+animal.restYaw),3)
          + (fleeing ? envelope * clap * .46 : 0);
        animal.shell(pitch, gape);
      }
      if (fleeing) {
        this.escapeSample = {id:animal.id,kind:animal.kind,x:p.x,y:p.y,z:p.z,pitch,gape};
      } else if (animal.fleeing) {
        animal.fleeing = false;
        animal.leaveAt=time+1.4+Math.random()*3;
        if(!crab)this.sediment.disturb(this.origin.set(p.x,p.y+.045,p.z),time,15);
      }
      if (!under || distance > 3.15) continue;
      const [sx,sy,depth] = captureView.project([p.x,p.y+.13,p.z]);
      const seen = depth > .12 && Math.abs(sx) < .90 && Math.abs(sy) < .89;
      if (!seen && distance > 1.7) continue;
      const point: [number, number, number] = [p.x, p.y+.13, p.z];
      if (blocksCaptureView(view.pos, point)) continue;
      if (mobile && !fleeing && (!crab||animal.startleArmed) && time > animal.until && distance < (crab ? 1.72 : 1.58)
        && (speed > (crab && reward ? 1.32 : .94) || distance < .89)) {
        this.flee(animal, x, z, time, crab);
        continue;
      }
      const reach = reward && !crab ? 3.15 : mobile ? 2.75 : 2.4;
      if (!seen || fleeing || distance > reach) continue;
      const score = Math.hypot(sx,sy+.04)*2 + distance*.20+(mobile?0:.08);
      if (score >= best) continue;
      this.active = {animal,sighting:{id:animal.id,kind:animal.kind,screen:[sx,sy],fled:animal.alerted,
        settled:Math.abs(sx)<.67&&Math.abs(sy+.04)<.72}};
      best = score;
    }
  }

  private wander(animal:Animal,time:number) {
    const p=animal.group.position;
    const next=Math.random()*Math.PI*2;
    const range=.38+Math.random()*.95;
    for(const offset of this.pathOffsets.slice(0,5)){
      const heading=next+offset, nx=p.x+Math.cos(heading)*range,nz=p.z+Math.sin(heading)*range;
      if(Math.hypot(nx-animal.origin.x,nz-animal.origin.z)>3.4||!this.openPath(p,nx,nz))continue;
      animal.from.copy(p);
      animal.to.set(nx,p.y,nz);
      animal.baseYaw=animal.group.rotation.y;
      animal.moveYaw=-heading+(Math.cos(heading+animal.baseYaw)<0?Math.PI:0);
      animal.duration=range/(.22+Math.random()*.65);
      animal.start=time;
      animal.walking=true;
      return;
    }
    animal.leaveAt=time+1.1+Math.random()*1.9;
  }

  private openPath(p:TT.Vector3,x:number,z:number){
    const targetY=floorAt(x,z);
    return rockField(x,targetY+.25,z)>.24
      && !blocksCaptureView([p.x,floorAt(p.x,p.z)+.22,p.z],[x,targetY+.22,z]);
  }

  private flee(animal: Animal, x: number, z: number, time: number, crab: boolean) {
    const p = animal.group.position;
    const away = Math.atan2(p.z-z,p.x-x);
    const range = crab ? 1.70 : 1.38;
    for (const offset of this.pathOffsets) {
      const turn = away + offset;
      const nx = T.MathUtils.clamp(p.x+Math.cos(turn)*range,animal.origin.x-5,animal.origin.x+5);
      const nz = T.MathUtils.clamp(p.z+Math.sin(turn)*range,animal.origin.z-5,animal.origin.z+5);
      if (Math.hypot(p.x-nx,p.z-nz)<.70) continue;
      if(!this.openPath(p,nx,nz))continue;
      animal.from.copy(p);
      animal.to.set(nx,p.y,nz);
      const heading = Math.atan2(nz-p.z,nx-p.x);
      animal.baseYaw = animal.group.rotation.y;
      if (crab) {
        const side = Math.cos(heading+animal.baseYaw)>=0 ? 0 : Math.PI;
        animal.moveYaw = -heading+side;
      } else animal.moveYaw = Math.atan2(p.x-nx,p.z-nz);
      animal.start = time;
      animal.duration=crab?crabRun:1.58;
      animal.walking=false;
      animal.until = time + (crab?crabRecovery:2.04);
      animal.startleArmed=false;
      animal.fleeing = animal.alerted = true;
      if(!crab)this.sediment.disturb(this.origin.set(p.x,floorAt(p.x,p.z)+.075,p.z),time,24,heading+Math.PI);
      this.escapes++;
      this.lastEscape = names[animal.kind];
      this.lastFled = animal.id;
      return;
    }
  }

  get target() { return this.active?.sighting; }

  collect(time: number) {
    const active = this.active?.animal;
    if (!active) return undefined;
    this.active = undefined;
    this.lastCaught = active.id;
    this.claimed.add(active.id);
    active.collected = true;
    active.collectedAt = time;
    const p = active.group.position;
    this.sediment.disturb(this.origin.set(p.x, floorAt(p.x, p.z) + .06, p.z), time, 7);
    return { id: active.id, kind: active.kind, fled: active.alerted };
  }

  dispose() {
    for(const geometry of this.geometries) geometry.dispose();
  }
}
