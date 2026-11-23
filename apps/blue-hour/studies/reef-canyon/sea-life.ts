import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import type { CucumberPose } from './cucumber-pose';
import type { ShallowLife } from './shallow-life';
import {authoredWaters,nearestOasis,shallowSite,type Oasis} from './open-water';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { movingVolumes, rockField, sandFloor, steerAboveReef, swimmerExtent, swimmerBelowSurface } from './landscape';
import { tileSize, type HabitatPlant } from './open-water';

type BottomAnimal='scallop'|'cucumber';
type BenthicCatch='star'|'conch'|'cucumber';
type FloorLife=BottomAnimal|'star'|'conch';
type Model={material:TT.MeshStandardMaterial;geometry:TT.BufferGeometry};
const kinds: FloorLife[] = ['star', 'conch', 'scallop', 'cucumber'];
const routeFinds: [FloorLife, number, number, number, number][] = [
  ['star',1.0,11, .86,.48], ['conch',3,10,.80,1.15], ['scallop',-.15,6.7,.79,-.63],
  ['cucumber',3.7,4.5,1.05,.55], ['star',-5,-26,.73,.55], ['conch',7,-47,.75,2.4],
  ['scallop',-5,-65,.78,1.8], ['cucumber',10,-91,.94,.40],
];
const reefFishAnchors=[[-4,2],[4,-9],[-9,-22],[10,-34],[-13,-49],[9,-62],[-11,-78],[14,-98]];
const schoolSpacing=30;

const hash = (x: number, z: number) => {
  let n = Math.imul(x, 0x164ba4d7) ^ Math.imul(z, 0x27d4eb2d);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca77);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
};
const TAU = Math.PI * 2;
const dolphinStrokeReach=.33;
const dolphinBeat=4.35;
const dolphinPace=.145;
const dolphinThrust=.34;

function dolphinTail(geometry:TT.BufferGeometry) {
  const position=geometry.attributes.position as TT.BufferAttribute;
  const normal=geometry.attributes.normal as TT.BufferAttribute;
  const tail:{i:number;y:number;nx:number;ny:number;nz:number;amplitude:number;slope:number;lagSin:number;lagCos:number}[]=[];
  for(let i=0;i<position.count;i++){
    const span=(-position.getX(i)-.22)/1.18;
    if(span<=0)continue;
    tail.push({i,y:position.getY(i),nx:normal.getX(i),ny:normal.getY(i),nz:normal.getZ(i),
      amplitude:dolphinStrokeReach*span*span,slope:2*dolphinStrokeReach*span,
      lagSin:Math.sin(.86*span),lagCos:Math.cos(.86*span)});
  }
  const posedNormal=new T.Vector3();
  position.setUsage(T.DynamicDrawUsage);
  normal.setUsage(T.DynamicDrawUsage);
  geometry.boundingSphere!.radius+=dolphinStrokeReach;
  return (cycle:number)=>{
    const sin=Math.sin(cycle),cos=Math.cos(cycle);
    for(const {i,y,nx,ny,nz,amplitude,slope,lagSin,lagCos} of tail){
      const wave=sin*lagCos-cos*lagSin;
      const waveRate=cos*lagCos+sin*lagSin;
      const gradient=(.86*amplitude*waveRate-slope*wave)/1.18;
      position.setY(i,y+amplitude*wave);
      posedNormal.set(nx-gradient*ny,ny,nz).normalize();
      normal.setXYZ(i,posedNormal.x,posedNormal.y,posedNormal.z);
    }
    position.needsUpdate=normal.needsUpdate=true;
  };
}
export const shoalStroke = 'transformed.z+=sin(uOceanTime*13.+position.x*10.)*pow(clamp(-position.x,0.,1.),1.25)*.18;';
export const reefFishStroke = 'transformed.z+=sin(uOceanTime*10.+position.x*9.)*pow(clamp(-position.x,0.,1.),1.25)*.20;';

export class SeaLife {
  private readonly dolphin: TT.Mesh[] = [];
  private dolphinOasis?:Oasis;
  private readonly strokeDolphins: ReturnType<typeof dolphinTail>[]=[];
  private readonly reefFish: TT.Mesh[] = [];
  private readonly silvers: TT.InstancedMesh;
  private readonly pose = new T.Object3D();
  private readonly up = new T.Vector3(0,1,0);
  private readonly groundNormal = new T.Vector3();
  private readonly rotation = new T.Quaternion();
  private readonly bounds: typeof movingVolumes = [];
  private readonly swimRadii:number[]=[];
  private readonly schoolRadius:number;
  private readonly schoolLeader=new T.Vector3();
  private readonly schoolSlots: {x:number;z:number;seed:number;id:string}[] = [];
  private schoolCellX = Infinity;
  private schoolCellZ = Infinity;
  private nextSchoolCount = 0;
  readonly sightings = { schools: 0, schoolFish: 0, dolphins: 0, reefFish: 0 };

  constructor(scene: TT.Object3D, private readonly bottomMaterial: TT.MeshStandardMaterial,
      dolphin: Model,
      private readonly conch: Model,
      private readonly star: Model,
      private readonly bottom: Record<BottomAnimal, TT.BufferGeometry>,
      private readonly poseCucumber: CucumberPose,
      tang:Model, butterfly:Model, school:Model, fishDepth:TT.MeshDepthMaterial, schoolDepth:TT.MeshDepthMaterial) {
    // The scan's crown conch opens upward in asset coordinates. Roll about its
    // long axis so the aperture faces the sand and the lip remains visible from the side.
    conch.geometry.rotateZ(Math.PI * .86);
    // This specimen is a single valve. Its ribbed exterior faces down in asset coordinates.
    bottom.scallop.rotateX(Math.PI);
    for(const shell of [conch.geometry,bottom.scallop]){
      shell.computeBoundingBox();
      shell.translate(0,-shell.boundingBox!.min.y,0);
      shell.computeBoundingBox();
    }
    for (let i=0;i<2;i++) {
      const geometry=i===0?dolphin.geometry:dolphin.geometry.clone();
      if(i!==0)geometry.computeBoundingSphere();
      const mesh=new T.Mesh(geometry,dolphin.material);
      mesh.scale.setScalar(i===0?1:.80);
      this.strokeDolphins.push(dolphinTail(mesh.geometry));
      this.addSwimmer(scene,mesh,.20,dolphinStrokeReach,.09,0);
      mesh.castShadow=true;
      this.dolphin.push(mesh);
    }
    for(let i=0;i<8;i++){
      const model=i%2?butterfly:tang;
      const mesh=new T.Mesh(model.geometry,model.material);
      mesh.scale.setScalar(.38+(i%3)*.055);
      this.addSwimmer(scene,mesh,.08,.06,.12,.20);
      mesh.castShadow=mesh.receiveShadow=true;
      mesh.customDepthMaterial=fishDepth;
      this.reefFish.push(mesh);
    }
    this.schoolRadius=swimmerExtent(school.geometry,.18)*.50;
    this.silvers=new T.InstancedMesh(school.geometry,school.material,320);
    this.silvers.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.silvers.frustumCulled=false;
    this.silvers.receiveShadow=true;
    this.silvers.customDepthMaterial=schoolDepth;
    this.silvers.count=0;
    scene.add(this.silvers);
  }

  private addSwimmer(scene: TT.Object3D, mesh: TT.Mesh, x: number, y: number, z: number, stroke:number) {
    const box=mesh.geometry.boundingBox!;
    const half=new T.Vector3(
      Math.max(-box.min.x,box.max.x)*mesh.scale.x+x,
      Math.max(-box.min.y,box.max.y)*mesh.scale.y+y,
      Math.max(-box.min.z,box.max.z)*mesh.scale.z+z,
    );
    const collider={center:mesh.position,half,rotation:mesh.quaternion,object:mesh};
    scene.add(mesh); this.bounds.push(collider); movingVolumes.push(collider);
    this.swimRadii.push(swimmerExtent(mesh.geometry,stroke)*mesh.scale.x);
  }

  bottomForTile(tx: number,tz: number, plants: HabitatPlant[],
    registerCatch:(kind:BenthicCatch,slot:number,point:[number,number,number],show:(visible:boolean)=>void)=>void) {
    const objects=routeFinds.filter(([,x,z])=>Math.floor(x/tileSize)===tx&&Math.floor(z/tileSize)===tz);
    const meadows=plants.filter(plant=>plant.kind==='seagrass');
    // Each habitat has a pair of grass patches. Place one animal beside the pair.
    for(let j=0;j<meadows.length;j+=2){
      const plant=meadows[j],index=j/2;
      const turn=hash(tx*41+j,tz*53+17)*TAU;
      const x=T.MathUtils.clamp(plant.x+Math.cos(turn)*2.4,tx*tileSize+.4,(tx+1)*tileSize-.4);
      const z=T.MathUtils.clamp(plant.z+Math.sin(turn)*2.4,tz*tileSize+.4,(tz+1)*tileSize-.4);
      if(objects.some(([,ax,az])=>(ax-x)**2+(az-z)**2<2.25))continue;
      objects.push([kinds[(index+Math.abs(tx+tz)*3)%kinds.length],x,z,.58+hash(tx-11,tz+j*7)*.44,turn]);
    }
    const parts:TT.BufferGeometry[]=[];
    type Specimen = {matrix:TT.Matrix4;center:[number,number,number];slot:number};
    const specimens:Record<BenthicCatch,Specimen[]>={star:[],conch:[],cucumber:[]};
    const center=new T.Vector3();
    for(const [slot,[kind,x,z,scale,turn]] of objects.entries()){
      const shoreDistance=Math.hypot(x-shallowSite.x,z-shallowSite.z);
      if(shoreDistance<6.3||(kind==='scallop'&&shoreDistance<16))continue;
      const y=sandFloor(x,z);
      if(rockField(x,y+.25,z)<.42)continue;
      this.pose.scale.setScalar(scale*(kind==='conch'?3.9:1));
      if(kind==='cucumber')this.poseCucumber(this.pose,x,z,scale,turn);
      else{
        this.groundNormal.set(sandFloor(x-.25,z)-sandFloor(x+.25,z),.5,sandFloor(x,z-.25)-sandFloor(x,z+.25)).normalize();
        this.pose.position.set(x,y-(kind==='conch'?.008:.012),z);
        this.pose.quaternion.setFromUnitVectors(this.up,this.groundNormal)
          .multiply(this.rotation.setFromAxisAngle(this.up,turn));
      }
      this.pose.updateMatrix();
      if(kind==='scallop'){
        parts.push(this.bottom.scallop.clone().applyMatrix4(this.pose.matrix));
      }else{
        const matrix=this.pose.matrix.clone();
        const geometry=kind==='cucumber'?this.bottom.cucumber:this[kind].geometry;
        const point:[number,number,number]=kind==='star'
          ?[x,y+.05,z]:geometry.boundingBox!.getCenter(center).applyMatrix4(matrix).toArray();
        specimens[kind].push({matrix,center:point,slot});
      }
    }
    const result:TT.Mesh[]=[];
    for(const kind of ['star','conch','cucumber'] as const){
      const items=specimens[kind];
      if(!items.length)continue;
      const model=kind==='cucumber'?{geometry:this.bottom.cucumber,material:this.bottomMaterial}:this[kind];
      const mesh=new T.InstancedMesh(model.geometry,model.material,items.length);
      const hidden=new T.Matrix4().makeScale(0,0,0);
      mesh.name='seabed-'+kind;
      mesh.castShadow=mesh.receiveShadow=true;
      items.forEach(({matrix},index)=>mesh.setMatrixAt(index,matrix));
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
      items.forEach(({matrix,center,slot},index)=>{
        registerCatch(kind,slot,center,visible=>{
          mesh.setMatrixAt(index,visible?matrix:hidden);
          mesh.instanceMatrix.needsUpdate=true;
        });
      });
      result.push(mesh);
    }
    if(parts.length){
      const g=mergeGeometries(parts)!;
      parts.forEach(p=>p.dispose());
      const mesh=new T.Mesh(g,this.bottomMaterial);
      mesh.name='seabed-shells';
      mesh.receiveShadow=true;
      mesh.castShadow=true;
      result.push(mesh);
    }
    return result;
  }

  maxSwimmerHeight=-Infinity;

  update(t: number, x: number, z: number, yaw: number, quality: number, catches: ShallowLife) {
    this.maxSwimmerHeight=-Infinity;
    this.sightings.dolphins=0;this.sightings.reefFish=0;
    const previous=this.dolphinOasis,local=authoredWaters(x,z);
    if(previous?Math.hypot(previous.x-x,previous.z-z)>58:!local){
      this.dolphinOasis=local?undefined:nearestOasis(x,z,site=>site.dolphins)
        ??nearestOasis(x,z,()=>true);
    }
    const bay=this.dolphinOasis;
    for(const [i,mesh] of this.dolphin.entries()){
      const cycle=t*dolphinBeat+i*1.87;
      // Integrate the speed pulse so a continuous downstroke adds distance
      // and the return stroke carries forward momentum on the same route.
      const phase=t*dolphinPace+i*.37+.25+(bay?.turn??0)
        -dolphinPace*dolphinThrust/dolphinBeat*Math.sin(cycle-1.02);
      const px=(bay?.x??0)+7.8*Math.sin(phase)-i*(bay?3.5:7);
      const pz=(bay?.z??-12)-i*(bay?6:37)+(bay?11:15)*Math.cos(phase);
      mesh.position.set(px,Math.max(sandFloor(px,pz)+6.6,-9.0+i*1.8)+.11*Math.sin(cycle-1.30),pz);
      const yaw=Math.atan2((bay?11:15)*Math.sin(phase),7.8*Math.cos(phase));
      const climb=steerAboveReef(mesh.position,yaw,this.swimRadii[i]);
      mesh.rotation.set(.08*Math.sin(phase),yaw,climb-.092*Math.sin(cycle-.32),'YXZ');
      mesh.visible=(x-px)**2+(z-pz)**2<(bay?38:56)**2&&swimmerBelowSurface(mesh.position.y,this.swimRadii[i]);
      if(mesh.visible)this.strokeDolphins[i](cycle);
      if(mesh.visible)this.maxSwimmerHeight=Math.max(this.maxSwimmerHeight,mesh.position.y+this.swimRadii[i]);
      this.sightings.dolphins+=Number(mesh.visible);
    }
    for(const [i,mesh] of this.reefFish.entries()){
      const phase=i*2.39+t*(.29+.015*(i%3));
      const [anchorX,anchorZ]=reefFishAnchors[i];
      const px=anchorX+1.3*Math.cos(phase);
      const pz=anchorZ+2.5*Math.sin(phase);
      const bed=sandFloor(px,pz);
      const lane=Math.min(1.9,(shallowSite.waterline-bed)*.53);
      mesh.position.set(px,bed+lane+.28*Math.sin(phase*2),pz);
      const yaw=Math.atan2(-2.5*Math.cos(phase),-1.3*Math.sin(phase));
      const climb=steerAboveReef(mesh.position,yaw,this.swimRadii[i+2]);
      mesh.rotation.set(0,yaw,climb+.065*Math.sin(phase));
      const id='f'+(20+i);
      mesh.visible=catches.fishAvailable(id)&&(x-px)**2+(z-pz)**2<55**2&&swimmerBelowSurface(mesh.position.y,this.swimRadii[i+2]);
      if(mesh.visible&&Math.hypot(x-px,z-pz)<4)catches.offerFish(id,px,mesh.position.y,pz);
      if(mesh.visible)this.maxSwimmerHeight=Math.max(this.maxSwimmerHeight,mesh.position.y+this.swimRadii[i+2]);
      this.sightings.reefFish+=Number(mesh.visible);
    }

    this.selectSchools(x,z);
    let used=0,schools=0,closeShoal=false;
    const right=Math.sin(yaw),front=-Math.cos(yaw);
    for(let i=0;i<this.nextSchoolCount;i++){
      const slot=this.schoolSlots[i];
      const dx=slot.x-x,dz=slot.z-z,distance=Math.hypot(dx,dz);
      if(distance>65 || (distance>14 && (dx*right+dz*front) < distance*.24-7))continue;
      const angle=t*.23+slot.seed*TAU;
      const leaderX=slot.x+5.2*Math.cos(angle),leaderZ=slot.z+4.4*Math.sin(angle);
      const heading=Math.atan2(-4.4*Math.cos(angle),-5.2*Math.sin(angle));
      const fullness=(quality>0?18:11)*(1-.72*T.MathUtils.smoothstep(distance,16,61));
      const count=Math.ceil(fullness);
      const floor=sandFloor(leaderX,leaderZ);
      // Use one height adjustment for the school, including the outer rows and their bob.
      const formationReach=Math.hypot(2.5*.62,1.3*.54+.15);
      const swimHeight=(bottom:number)=>Math.min(4.1,(shallowSite.waterline-bottom)*.52);
      const lane=swimHeight(floor);
      this.schoolLeader.set(leaderX,floor+lane,leaderZ);
      const climb=steerAboveReef(this.schoolLeader,heading,formationReach+this.schoolRadius,this.schoolRadius+.32);
      const lift=this.schoolLeader.y-floor-lane;
      const firstInSchool=used;
      for(let j=0;j<count;j++){
        if(used>=this.silvers.instanceMatrix.count)break;
        const row=j%6, column=Math.floor(j/6);
        const behind=-(row-2.5)*.62;
        const side=(column-1.3)*.54+.15*Math.sin(t*1.9+j*1.83);
        const px=leaderX+Math.cos(heading)*behind+Math.sin(heading)*side;
        const pz=leaderZ-Math.sin(heading)*behind+Math.cos(heading)*side;
        const bottom=Math.max(floor,sandFloor(px,pz));
        const waterY=bottom+swimHeight(bottom)+lift+.32*Math.sin(j*2.35+t*1.2);
        const id=slot.id+j;
        if(!catches.fishAvailable(id)||!swimmerBelowSurface(waterY,this.schoolRadius))continue;
        if(Math.hypot(x-px,z-pz)<4)catches.offerFish(id,px,waterY,pz);
        this.maxSwimmerHeight=Math.max(this.maxSwimmerHeight,waterY+this.schoolRadius);
        this.pose.position.set(px,waterY,pz);
        this.pose.rotation.set(0,heading+.12*Math.sin(j*2.9+t*1.7),climb+.055*Math.sin(t*2+j));
        this.pose.scale.setScalar((.36+.14*hash(j,Math.round(slot.seed*65500)))*Math.min(1,fullness-j));
        this.pose.updateMatrix();
        this.silvers.setMatrixAt(used++,this.pose.matrix);
      }
      if(used>firstInSchool){schools++;closeShoal ||=distance<17;}
    }
    this.silvers.count=used;
    this.silvers.castShadow=closeShoal;
    this.silvers.instanceMatrix.needsUpdate=true;
    this.sightings.schools=schools;
    this.sightings.schoolFish=used;
  }

  private selectSchools(x: number,z: number) {
    const cellX=Math.floor(x/schoolSpacing),cellZ=Math.floor(z/schoolSpacing);
    if(this.schoolCellX===cellX&&this.schoolCellZ===cellZ)return;
    this.schoolCellX=cellX;this.schoolCellZ=cellZ;
    this.schoolSlots.length=0;
    for(let dz=-2;dz<=2;dz++)for(let dx=-2;dx<=2;dx++){
      const tx=cellX+dx,tz=cellZ+dz,seed=hash(tx+841,tz-612);
      const px=(tx+.26+seed*.48)*schoolSpacing,pz=(tz+.26+hash(tx,tz)*.48)*schoolSpacing;
      this.schoolSlots.push({x:px,z:pz,seed,id:'f:'+tx+':'+tz+':'});
    }
    this.nextSchoolCount=this.schoolSlots.length;
  }

  dispose() {
    this.dolphin[1].geometry.dispose();
    for(const bound of this.bounds){
      const i=movingVolumes.indexOf(bound);if(i>=0)movingVolumes.splice(i,1);
    }
    this.silvers.dispose();
  }
}
