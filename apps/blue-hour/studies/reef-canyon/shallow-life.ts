import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import type { View } from './engine';
import { hash, authoredWaters, sectorPlants, shallowSite, tileSize } from './open-water';
import { blocksCaptureView, floorAt, rockField, meshClearance } from './landscape';
import { rigCrab, rigScallop, scallopValves } from './shore-models';
import type { CucumberPose } from './cucumber-pose';
import { Sediment } from './sediment';
import { catchCodes, names, type Catch, type CatchKind } from './catch-log';

export type Sighting = Catch & { screen: [number, number]; settled: boolean; fled:boolean; pursuit?:boolean };
type CaptureView = {
  bonuses: Partial<Record<CatchKind, boolean>>;
  project: (point: [number, number, number]) => [number, number, number];
};
type Point=[number,number,number];
type Specimen=Catch&{point:Point;show:(visible:boolean)=>void;visible:boolean};
type BenthicAnimal = 'crab' | 'scallop' | 'cucumber';
type Animal = {
  id: string;
  kind: BenthicAnimal;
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
  scares: number;
  disappearing: boolean;
  escapeDistance: number;
  outOfViewAt?: number;
  landing?: {at:number;lift:number};
};

const placements: ReadonlyArray<readonly [string, BenthicAnimal, number, number, number, number]> = [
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
const habitatKinds = [...reefKinds,'cucumber','cucumber','cucumber'] as const;
const wakeRange=23, unloadRange=30;
const crabWarning=.24, crabRun=1.85, crabRecovery=3.6;

export function longEscapeChance(crab:boolean,scares:number){
  if(scares<2)return 0;
  return Math.min(crab?.28:.32,(crab?.10:.14)+(scares-2)*.04);
}

type Candidate = {sighting:Sighting;animal?:Animal;specimen?:Specimen};

export class ShallowLife {
  readonly group = new T.Group();
  private readonly animals: Animal[] = [];
  private readonly origin = new T.Vector3();
  private active?: Candidate;
  private readonly nearby: {candidate:Candidate;score:number}[]=[];
  private readonly fish: {id:string;kind:CatchKind;point:Point}[]=[];
  private fishTime=0;

  beginFish(){
    this.fish.length=0;
    this.fishTime=Date.now();
  }

  fishAvailable(id:string){return !this.absent(id,this.fishTime);}
  offerFish(id:string,x:number,y:number,z:number){this.offerSwimmer(id,'fish',x,y,z);}
  offerSwimmer(id:string,kind:'jelly'|'fish',x:number,y:number,z:number){this.fish.push({id,kind,point:[x,y,z]});}

  private readonly recentScares=new Map<string,number>();
  private readonly specimens=new Map<string,Set<Specimen>>();
  private depleted:Record<string,number>={};
  private persistDepletion=(id:string,seconds:number)=>{this.depleted[id]=Date.now()+seconds*1000;};

  bindDepletion(depleted:Record<string,number>,persist:(id:string,seconds:number)=>void){
    this.depleted=depleted;
    this.persistDepletion=persist;
    const now=Date.now();
    for(const tile of this.specimens.values())
      for(const specimen of tile)this.syncSpecimen(specimen,now);
  }

  private syncSpecimen(specimen:Specimen,now:number){
    const visible=!this.absent(specimen.id,now);
    if(visible!==specimen.visible){
      specimen.visible=visible;
      specimen.show(visible);
    }
    return visible;
  }

  register(id:string,kind:CatchKind,point:Point,show:Specimen['show']){
    const key=Math.floor(point[0]/tileSize)+':'+Math.floor(point[2]/tileSize);
    const tile=this.specimens.get(key)??new Set<Specimen>();
    this.specimens.set(key,tile);
    const specimen={id,kind,point,show,visible:true};
    this.syncSpecimen(specimen,Date.now());
    tile.add(specimen);
    return ()=>{
      tile.delete(specimen);
      if(!tile.size)this.specimens.delete(key);
    };
  }

  private absent(id:string,now:number){
    return this.claimed.has(id)||(this.depleted[id]??0)>now;
  }
  private footTime = 0;
  private claimed=new Set<string>();
  private readonly habitats=new Map<string,{x:number;z:number;animals:Animal[]}>();
  private readonly stock:Record<BenthicAnimal,Animal[]>={crab:[],scallop:[],cucumber:[]};
  private readonly createAnimal:(kind:BenthicAnimal)=>Animal;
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
    private readonly sediment: Sediment, makeSpecimen: () => TT.Mesh, private readonly poseCucumber:CucumberPose) {
    scene.add(this.group);
    const valve = scallopValves(shell);
    const ligament = new T.CapsuleGeometry(.012, .12, 4, 10);
    const mantle = new T.SphereGeometry(1, 28, 12);
    this.geometries.push(valve, ligament, mantle);

    this.createAnimal=(kind)=>{
      const group=new T.Group(), origin=new T.Vector3();
      const animal:Animal={id:'',kind,group,origin,from:new T.Vector3(),to:new T.Vector3(),
        start:-9,until:-9,collected:false,restYaw:0,size:1,moveYaw:0,baseYaw:0,lastPose:-1,
        fleeing:false,walking:false,alerted:false,startleArmed:true,leaveAt:0,duration:1,gait:0,scares:0,disappearing:false,escapeDistance:0};
      if(kind==='crab'){
        const rig=rigCrab(crab,crabMaterial);
        this.geometries.push(...rig.geometries);
        group.add(rig.mesh);
        animal.stride=rig.stride;
      }else if(kind==='scallop'){
        const rig=rigScallop(valve,ligament,mantle,shellMaterial,mantleMaterial);
        group.add(rig.body);
        animal.shell=rig.pose;
      }else group.add(makeSpecimen());
      return animal;
    };
    for(const [id,kind,dx,dz,size,yaw] of placements)
      this.addAnimal(id,kind,shallowSite.x+dx,shallowSite.z+dz,size,yaw,0);
    // Sea cucumbers forage along the sand just beyond the shallow grass.
    for(const [i,dx,dz] of [[1,-3.7,4.9],[2,3.4,-3.8],[3,5.9,2.8]]){
      const x=shallowSite.x+dx,z=shallowSite.z+dz,y=floorAt(x,z);
      if(meshClearance([x,y+.27,z],.22)<.004)this.addAnimal('h'+i,'cucumber',x,z,.94,i*1.74,0);
    }
    this.reset();
  }

  private addAnimal(id:string,kind:BenthicAnimal,x:number,z:number,size:number,yaw:number,time:number) {
    const animal=this.stock[kind].pop()??this.createAnimal(kind);
    const {group,origin}=animal;
    animal.id=id;
    if(kind==='cucumber'){
      this.poseCucumber(group,x,z,size,yaw);
      origin.copy(group.position);
    }else{
      origin.set(x,floorAt(x,z),z);
      group.position.copy(origin);
      group.rotation.set(0,yaw,0);
    }
    animal.from.copy(origin);
    animal.to.copy(origin);
    animal.restYaw=animal.moveYaw=animal.baseYaw=yaw;
    animal.size=size;
    animal.start=animal.until=-9;
    animal.lastPose=-1;
    animal.gait=0;
    animal.scares=this.recentScares.get(id)??0;
    animal.disappearing=false;
    animal.escapeDistance=0;
    animal.outOfViewAt=undefined;
    animal.landing=undefined;
    animal.alerted=animal.fleeing=animal.walking=false;
    animal.startleArmed=true;
    animal.collected=this.absent(id,Date.now());
    animal.collectedAt=undefined;
    animal.appearingAt=undefined;
    animal.leaveAt=time+(id==='c1'?11:2.2+Math.random()*4.4);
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
      if(Math.hypot(x-bed.x,z-bed.z)<=unloadRange||bed.animals.some(animal=>animal.disappearing&&animal.fleeing&&!animal.collected))continue;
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
      const plants=sectorPlants(tx,tz);
      const meadows=plants.filter(plant=>plant.kind==='seagrass');
      const cover=plants.filter(plant=>plant.kind!=='seagrass');
      const sandBank=hash(tx+519,tz-191);
      for(const [slot,kind] of habitatKinds.entries()){
        if(!authoredWaters(bx,bz)&&slot>1){
          const favor=kind==='scallop'?sandBank:1-sandBank;
          if(favor<.24+hash(tx*7+slot,tz+431)*.29)continue;
        }
        const edges=kind==='cucumber'?meadows:cover;
        for(let tryIndex=0;tryIndex<28;tryIndex++){
          const sample=slot*59+tryIndex*2;
          const roll=hash(tx*271+sample,tz*131+71);
          const bearing=hash(tx*271+sample+1,tz*131+71)*Math.PI*2;
          let px=T.MathUtils.lerp(xMin,xMax,roll);
          let pz=T.MathUtils.lerp(zMin,zMax,bearing/(Math.PI*2));
          const anchor=kind!=='scallop'?edges[(slot+Math.floor(tryIndex/4))%edges.length]:undefined;
          if(anchor){
            const radius=kind==='crab'?1.05+roll*1.65:1.25+roll*1.25;
            px=anchor.x+radius*Math.cos(bearing);
            pz=anchor.z+radius*Math.sin(bearing);
          }
          if(Math.floor(px/tileSize)!==tx||Math.floor(pz/tileSize)!==tz
            ||Math.hypot(px-shallowSite.x,pz-shallowSite.z)<=14
            ||animals.some(other=>Math.hypot(px-other.origin.x,pz-other.origin.z)<1.65))continue;
          const y=floorAt(px,pz);
          if(rockField(px,y+.30,pz)<=.50||meshClearance([px,y+.35,pz],.22)>=.005)continue;
          if(kind==='scallop'){
            const slope=Math.hypot(floorAt(px+.45,pz)-floorAt(px-.45,pz),floorAt(px,pz+.45)-floorAt(px,pz-.45));
            if(slope>.27||plants.some(plant=>Math.hypot(plant.x-px,plant.z-pz)<.90))continue;
          }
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

    for (const animal of this.animals) {
      const wasCollected=animal.collected;
      animal.collected = this.absent(animal.id,Date.now());
      animal.collectedAt = undefined;
      animal.appearingAt = time !== undefined && wasCollected && !animal.collected
        ? time + .28 + (animal.id.charCodeAt(animal.id.length-1)%8)*.07 : undefined;
      animal.group.scale.setScalar(animal.appearingAt === undefined ? animal.size : 0);
      animal.group.visible = !animal.collected && animal.appearingAt === undefined;
      if(time===undefined || wasCollected){
        animal.group.position.copy(animal.origin);
        if(animal.kind!=='cucumber')animal.group.rotation.y=animal.restYaw;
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
    this.nearby.length=0;
    const offer=(candidate:Candidate,score:number)=>this.nearby.push({candidate,score});
    const now=Date.now();
    const cx=Math.floor(x/tileSize),cz=Math.floor(z/tileSize);
    if(under)for(const {id,kind,point} of this.fish){
      const distance=Math.hypot(x-point[0],y-point[1],z-point[2]);
      if(distance>3.35||distance<.28)continue;
      const [sx,sy,depth]=captureView.project(point);
      if(depth<.12||Math.abs(sx)>.82||Math.abs(sy)>.83)continue;
      const score=Math.hypot(sx,sy)*2+distance*.2;
      if(blocksCaptureView(view.pos,point))continue;
      offer({sighting:{id,kind,screen:[sx,sy],fled:false,pursuit:true,
        settled:Math.abs(sx)<.30&&Math.abs(sy)<.34}},score);
    }
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
      for(const specimen of this.specimens.get((cx+dx)+':'+(cz+dz))??[]){
        const visible=this.syncSpecimen(specimen,now);
        if(!under||!visible)continue;
        const [px,py,pz]=specimen.point;
        const distance=Math.hypot(px-x,py-y,pz-z);
        if(distance>2.78)continue;
        const [sx,sy,depth]=captureView.project(specimen.point);
        if(depth<.12||Math.abs(sx)>.9||Math.abs(sy)>.89)continue;
        const score=Math.hypot(sx,sy+.04)*2+distance*.20;
        if(blocksCaptureView(view.pos,specimen.point))continue;
        offer({specimen,sighting:{id:specimen.id,kind:specimen.kind,screen:[sx,sy],fled:false,
          settled:Math.abs(sx)<.67&&Math.abs(sy+.04)<.72}},score);
      }
    }
    for (const animal of this.animals) {
      if (animal.collected&&!this.absent(animal.id,now)&&animal.collectedAt===undefined){
        animal.collected=false;
        animal.disappearing=false;
        animal.scares=0;
        animal.alerted=false;
        animal.group.position.copy(animal.origin);
        animal.appearingAt=time+.2;
      }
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
      const swimmingAway=animal.kind==='scallop'&&animal.fleeing&&animal.disappearing;
      animal.group.visible=near||swimmingAway;
      if(!near&&!animal.disappearing)continue;
      this.nearCatchBed ||= Math.hypot(x-p.x,y-p.y,z-p.z)<9;
      const reward = captureView.bonuses[animal.kind];
      const mobile=animal.kind==='crab'||animal.kind==='scallop';
      const crab = animal.kind === 'crab';
      if(crab&&!animal.walking&&!animal.fleeing&&time>animal.leaveAt&&time>animal.until)
        this.wander(animal,time);
      const elapsed = time - animal.start;
      const warning = crab && animal.fleeing ? crabWarning : 0;
      const longEscape=animal.fleeing&&animal.disappearing;
      const seconds=elapsed-warning;
      const progress = T.MathUtils.clamp(seconds / animal.duration,0,1);
      const dig=crab&&longEscape?T.MathUtils.smoothstep(seconds-animal.duration,.48,2.40):0;
      const moving = (animal.walking||animal.fleeing) && progress < 1;
      const fleeing = animal.fleeing&&(moving||longEscape);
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
        // Carry speed across swim segments. Keep the short runs and the final
        // crab approach easing to a stop.
        const run=longEscape?.58*progress+.42*T.MathUtils.smoothstep(progress,0,1)
          :progress*progress*(6-8*progress+3*progress*progress);
        p.lerpVectors(animal.from,animal.to,crab?run:longEscape?progress:pulse);
      }
      const lift=!crab&&fleeing
        ? longEscape ? (.75+.12*Math.sin(time*5.2))*T.MathUtils.smoothstep(animal.escapeDistance+progress*2,0,2)
          :Math.sin(progress*Math.PI)**1.4*.47
        : 0;
      const landing=animal.landing;
      const sink=landing?T.MathUtils.smoothstep(time,landing.at,landing.at+.82):1;
      if(animal.kind!=='cucumber')p.y=floorAt(p.x,p.z)+lift+(landing?.lift??0)*(1-sink)-dig*.34;
      if(sink===1)animal.landing=undefined;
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
        const effort=dig>0?.32*(1-dig):fleeing&&moving?.055+.85*running:animal.walking?.32+.38*Math.sin(progress*Math.PI):.055;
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
        const envelope = fleeing ? longEscape ? T.MathUtils.smoothstep(animal.escapeDistance+progress,0,.28)
          :T.MathUtils.smoothstep(progress,0,.16)*(1-T.MathUtils.smoothstep(progress,.68,1)) : 0;
        const cycle = (longEscape?time:elapsed) * 3.5 % 1;
        // Open gradually, snap shut, then glide on the jet with the hinge trailing.
        const clap = T.MathUtils.smoothstep(cycle,0,.54)*(1-T.MathUtils.smoothstep(cycle,.59,.79));
        pitch = envelope * (.43 + .11 * clap);
        gape = .018 + .025 * Math.pow(.5+.5*Math.sin(time*1.7+animal.restYaw),3)
          + (fleeing ? envelope * clap * .46 : 0);
        animal.shell(pitch, gape);
      }
      const point:Point=[p.x,p.y+.13,p.z];
      if(longEscape){
        if(crab&&seconds>=animal.duration+2.4){
          this.recycleEscape(animal);
          continue;
        }
        if(crab&&seconds>=animal.duration+.48&&animal.outOfViewAt===undefined){
          animal.outOfViewAt=time;
          this.sediment.disturb(this.origin.set(p.x,floorAt(p.x,p.z)+.04,p.z),time,18);
        }
        if(!crab){
          const [sx,sy,forward]=captureView.project(point);
          const outside=forward<=0||Math.abs(sx)>1.08||Math.abs(sy)>1.08||forward>=59;
          const travelled=animal.escapeDistance+animal.from.distanceTo(animal.to)*progress;
          if(travelled>=4.6&&outside)animal.outOfViewAt??=time;
          else animal.outOfViewAt=undefined;
          if(animal.outOfViewAt!==undefined&&time-animal.outOfViewAt>.65){
            this.recycleEscape(animal);
            continue;
          }
          if(!moving){
            animal.escapeDistance=travelled;
            const heading=Math.atan2(p.z-z,p.x-x);
            if(!this.escapeSegment(animal,heading,time,false,true)&&
              !this.escapeSegment(animal,heading,time,false,true,1.48)){
              // A blocked swimmer settles here. Never remove a visible animal.
              animal.landing={at:time,lift};
              animal.disappearing=animal.fleeing=false;
              animal.until=time+2;
            }
          }
        }
      }
      if (fleeing) {
        this.escapeSample = {id:animal.id,kind:animal.kind,x:p.x,y:p.y,z:p.z,pitch,gape};
      } else if (animal.fleeing) {
        animal.fleeing = false;
        animal.leaveAt=time+1.4+Math.random()*3;
        if(!crab)this.sediment.disturb(this.origin.set(p.x,p.y+.045,p.z),time,15);
      }
      if (!under || distance > 3.15 || dig>.72) continue;
      const [sx,sy,depth] = captureView.project(point);
      const seen = depth > .12 && Math.abs(sx) < .90 && Math.abs(sy) < .89;
      if (!seen && distance > 1.7) continue;
      if (blocksCaptureView(view.pos, point)) continue;
      if (mobile && !fleeing && (!crab||animal.startleArmed) && time > animal.until && distance < (crab ? 1.72 : 1.58)
        && (speed > (crab && reward ? 1.32 : .94) || distance < .89)) {
        this.flee(animal, x, z, time, crab);
        continue;
      }
      const reach = reward && !crab ? 3.15 : mobile ? 2.75 : 2.4;
      if (!seen || distance > reach) continue;
      const pursuit=moving||fleeing;
      const score = Math.hypot(sx,sy+.04)*2 + distance*.20+(mobile?0:.08);
      offer({animal,sighting:{id:animal.id,kind:animal.kind,screen:[sx,sy],fled:animal.alerted,pursuit,
        settled:pursuit?Math.abs(sx)<.30&&Math.abs(sy+.04)<.34:Math.abs(sx)<.67&&Math.abs(sy+.04)<.72}},score);
    }
    this.nearby.sort((a,b)=>a.score-b.score);
    this.active=this.nearby[0]?.candidate;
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

  private recycleEscape(animal:Animal){
    this.recentScares.delete(animal.id);
    animal.fleeing=false;
    animal.collected=true;
    animal.group.visible=false;
    this.persistDepletion(animal.id,480);
  }

  private escapeSegment(animal:Animal,away:number,time:number,crab:boolean,leaving:boolean,
    range=leaving?(crab?4.25:3.45):crab?1.70:1.38){
    const p=animal.group.position;
    for(const offset of this.pathOffsets){
      const heading=away+offset;
      const x=p.x+Math.cos(heading)*range,z=p.z+Math.sin(heading)*range;
      const nx=leaving?x:T.MathUtils.clamp(x,animal.origin.x-5,animal.origin.x+5);
      const nz=leaving?z:T.MathUtils.clamp(z,animal.origin.z-5,animal.origin.z+5);
      if(Math.hypot(p.x-nx,p.z-nz)<.70||!this.openPath(p,nx,nz))continue;
      if(crab&&leaving){
        const slope=Math.hypot(floorAt(nx+.4,nz)-floorAt(nx-.4,nz),floorAt(nx,nz+.4)-floorAt(nx,nz-.4));
        if(slope>.38||meshClearance([nx,floorAt(nx,nz)+.30,nz],.25)>.008)continue;
      }
      animal.from.copy(p);
      animal.to.set(nx,p.y,nz);
      animal.baseYaw=animal.group.rotation.y;
      const turn=Math.atan2(nz-p.z,nx-p.x);
      animal.moveYaw=crab?-turn+(Math.cos(turn+animal.baseYaw)>=0?0:Math.PI):Math.atan2(p.x-nx,p.z-nz);
      animal.start=time;
      animal.duration=leaving?(crab?3.70:range/1.60):crab?crabRun:1.58;
      return true;
    }
    return false;
  }

  private flee(animal: Animal, x: number, z: number, time: number, crab: boolean) {
    const p=animal.group.position;
    const away=Math.atan2(p.z-z,p.x-x);
    const scares=animal.scares+1;
    const chance=longEscapeChance(crab,scares);
    const leave=scares>1&&Math.random()<chance&&this.escapeSegment(animal,away,time,crab,true);
    if(!leave&&!this.escapeSegment(animal,away,time,crab,false))return;
    animal.walking=false;
    animal.scares=scares;
    this.recentScares.delete(animal.id);
    if(this.recentScares.size>=256)this.recentScares.delete(this.recentScares.keys().next().value!);
    this.recentScares.set(animal.id,scares);
    animal.disappearing=leave;
    animal.escapeDistance=0;
    animal.outOfViewAt=undefined;
    animal.until=time+(crab?crabRecovery:2.04);
    animal.startleArmed=false;
    animal.fleeing=animal.alerted=true;
    if(!crab)this.sediment.disturb(this.origin.set(p.x,floorAt(p.x,p.z)+.075,p.z),time,24,away+Math.PI);
    this.escapes++;
    this.lastEscape=names[animal.kind];
    this.lastFled=animal.id;
  }

  get target() { return this.active?.sighting; }

  secondary(limit:number,allowed:(target:Sighting)=>boolean) {
    const sightings:Sighting[]=[];
    if(!this.active?.sighting.settled||limit===0)return sightings;
    for(const {candidate:{sighting}} of this.nearby.slice(1)){
      const [x,y]=sighting.screen;
      if(!sighting.settled||Math.hypot(x,y)>.43||!allowed(sighting))continue;
      sightings.push(sighting);
      if(sightings.length>=limit)break;
    }
    return sightings;
  }

  collect(time:number,targetId=this.active?.sighting.id,persist=true) {
    const index=this.nearby.findIndex(({candidate})=>candidate.sighting.id===targetId);
    if(index<0)return undefined;
    const [{candidate:picked}]=this.nearby.splice(index,1);
    if(this.active===picked)this.active=undefined;
    const {id,kind,fled}=picked.sighting;
    this.lastCaught=id;
    this.claimed.add(id);
    if(persist)this.persistDepletion(id,kind==='crab'||kind==='scallop'||kind==='fish'?300:720);
    if(picked.animal){
      this.recentScares.delete(id);
      const animal=picked.animal;
      animal.collected=true;
      animal.walking=animal.fleeing=animal.disappearing=false;
      animal.collectedAt=time;
      const p=animal.group.position;
      this.sediment.disturb(this.origin.set(p.x,floorAt(p.x,p.z)+.06,p.z),time,7);
    }else if(picked.specimen){
      picked.specimen.visible=false;
      picked.specimen.show(false);
    }
    return {id,kind,fled};
  }

  dispose() {
    for(const geometry of this.geometries) geometry.dispose();
  }
}
