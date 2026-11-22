import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import { blocksCaptureView, floorAt, meshClearance } from './landscape';
import {decodeAuditedGeometry} from './audit-mesh';
import {octopusModel,octopusLandmarks,octopusArms} from './octopus-asset';

const habitat=new T.Vector3(-5.65,0,-32.1);
type Point=[number,number,number];
type State='resting'|'alert'|'retreating'|'sheltered'|'returning';
const bodyAt=(x:number,z:number):Point=>[x,floorAt(x,z)+.42,z];

function walkable(x:number,z:number) {
  return meshClearance(bodyAt(x,z),.36)<.003;
}

// A small walkable grid is built only when a retreat is triggered.
function escapePath(origin:TT.Vector3,eye:Point) {
  const cells:Array<{x:number;z:number;steps:number;parent:number}>=[{x:0,z:0,steps:0,parent:-1}];
  const visited=new Set([0]);
  const step=.64;
  const neighbors=[[1,0],[0,-1],[-1,0],[0,1]] as const;
  for(let i=0;i<cells.length;i++){
    const p=cells[i];
    if(p.steps>=15)continue;
    for(const [dx,dz] of neighbors){
      const x=p.x+dx,z=p.z+dz, key=x+z*32;
      if(visited.has(key)||Math.hypot(origin.x+x*step-habitat.x,origin.z+z*step-habitat.z)>9)continue;
      if(!walkable(origin.x+x*step,origin.z+z*step)) {visited.add(key);continue;}
      if(!walkable(origin.x+(x-dx*.5)*step,origin.z+(z-dz*.5)*step))continue;
      visited.add(key);
      cells.push({x,z,steps:p.steps+1,parent:i});
    }
  }
  const ranked=cells.map((cell,index)=>{
    const end=bodyAt(origin.x+cell.x*step,origin.z+cell.z*step);
    const distance=Math.hypot(end[0]-eye[0],end[2]-eye[2]);
    const score=distance*.85-cell.steps*.17;
    return {index,end,score,steps:cell.steps,distance};
  }).filter(item=>item.steps>=3);
  ranked.sort((a,b)=>(a.steps-b.steps)*.48+(b.distance-a.distance)*.12);
  const target=ranked.find(({end})=>blocksCaptureView(eye,end)
    &&blocksCaptureView(eye,[end[0]+.22,end[1]+.15,end[2]]))
    ?? ranked.reduce<typeof ranked[number]|undefined>((best,item)=>!best||item.score>best.score?item:best,undefined);
  const path:Point[]=[];
  for(let i=target?.index??0;i>0;i=cells[i].parent){
    const cell=cells[i];
    path.push(bodyAt(origin.x+cell.x*step,origin.z+cell.z*step));
  }
  path.reverse();
  const direct:Point[]=[];
  let x=origin.x,z=origin.z;
  for(let i=0;i<path.length;){
    let j=path.length-1;
    // Skip grid corners only when the full segment has clearance.
    for(;j>i;j--){
      const dx=path[j][0]-x,dz=path[j][2]-z;
      const samples=Math.ceil(Math.hypot(dx,dz)/.22);
      let clear=true;
      for(let k=1;k<samples&&clear;k++)clear=walkable(x+dx*k/samples,z+dz*k/samples);
      if(clear)break;
    }
    direct.push(path[j]);
    [x, ,z]=path[j];
    i=j+1;
  }
  return direct;
}
const down=new T.Vector3(0,-1,0);
const clamp=T.MathUtils.clamp,smooth=T.MathUtils.smoothstep;
const armCount=8;
const jointCount=24;
// Length, splay and how closely each limb's curled tip settles to the floor.
const restingArms=[
  [.63,.36,.14],[.77,-.38,.48],[.98,-.14,.36],[.90,.15,.53],
  [.70,-.30,.22],[.93,.24,.45],[.65,-.28,.17],[.62,.27,.29],
];

type Joint={rest:TT.Vector3;settled:TT.Vector3;point:TT.Vector3;turn:TT.Quaternion;rim:TT.Vector3;
  outward:TT.Vector3;across:TT.Vector3;radius:number};
type Binding={arm:number;at:number;weight:number;neighbors?:number[]};
type Surface={mesh:TT.Mesh;rest:Float32Array;normals:Float32Array};
type SkinMesh=Surface&{bindings:Binding[]};

function armJoints(){
  return octopusArms.map(arm=>arm.map(data=>({
    rest:new T.Vector3(...data.slice(0,3)),settled:new T.Vector3(),point:new T.Vector3(),turn:new T.Quaternion(),
    rim:new T.Vector3(...data.slice(3,6)),outward:new T.Vector3(...data.slice(6,9)),
    across:new T.Vector3(...data.slice(9,12)),radius:data[12],
  })));
}

function bindArms(geometry:TT.BufferGeometry,arms:Joint[][]):Binding[]{
  const bindings:Binding[]=[];
  const position=geometry.attributes.position;
  const point=new T.Vector3(),line=new T.Vector3(),probe=new T.Vector3();
  for(let i=0;i<position.count;i++){
    point.fromBufferAttribute(position as TT.BufferAttribute,i);
    // Dorsal mantle stays free to ventilate without being pulled by the rear arms.
    if(point.y>.176&&point.z<.04){
      bindings.push({arm:0,at:0,weight:0});
      continue;
    }
    let best=Infinity,arm=0,at=0;
    for(let a=0;a<armCount;a++)for(let j=0;j<jointCount-1;j++){
      const start=arms[a][j].rest,end=arms[a][j+1].rest;
      line.subVectors(end,start);
      const u=clamp(probe.subVectors(point,start).dot(line)/line.lengthSq(),0,1);
      const gap=probe.copy(start).addScaledVector(line,u).distanceToSquared(point);
      if(gap<best){best=gap;arm=a;at=j+u;}
    }
    const webWeight=1-smooth(Math.sqrt(best),.043,.092);
    const weight=smooth(at,1,6)*T.MathUtils.lerp(webWeight,1,smooth(at,7,12));
    bindings.push({arm,at,weight});
  }
  // Nearby turns in a curled tip can be closer than the adjacent centreline segment.
  // Keep the longitudinal binding continuous along the actual connected skin.
  const edges=Array.from({length:bindings.length},()=>new Set<number>());
  const index=geometry.index!.array;
  for(let i=0;i<index.length;i+=3){
    for(let k=0;k<3;k++){
      const a=index[i+k],b=index[i+(k+1)%3];
      if(Math.min(bindings[a].at,bindings[b].at)<7)continue;
      edges[a].add(b);edges[b].add(a);
    }
  }
  let coordinates=Float32Array.from(bindings,binding=>binding.at);
  const next=coordinates.slice();
  for(let pass=0;pass<9;pass++){
    for(let i=0;i<coordinates.length;i++){
      if(!edges[i].size)continue;
      let sum=0;
      let count=0;
      for(const j of edges[i])if(bindings[i].arm===bindings[j].arm){sum+=coordinates[j];count++;}
      if(count)next[i]=(bindings[i].at*.09+sum/count*.91)*.45+coordinates[i]*.55;
    }
    coordinates.set(next);
  }
  for(let i=0;i<coordinates.length;i++){
    const binding=bindings[i];
    binding.at=coordinates[i];
    if(binding.at>8&&edges[i].size)binding.neighbors=[...edges[i]];
  }
  return bindings;
}

function cupsGeometry(){
  // Rounded attachment, thin raised rim, then the dark recessed infundibulum.
  const profile=[[.45,.43],[.72,.20],[.96,-.10],[.99,-.24],[.79,-.30],[.57,-.18],[.24,.025],[0,.10]];
  const palette=[0x9c7869,0xc39d84,0xd7b596,0xe2c6a8,0xc49c83,0xa27862,0x724f45,0x4c3530];
  profile.reverse();
  palette.reverse();
  const geometry=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),12);
  const colors=[];
  for(let i=0;i<geometry.attributes.position.count;i++){
    const color=new T.Color(palette[i%profile.length]);
    colors.push(color.r,color.g,color.b);
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return geometry;
}

export class ReefOctopus {
  readonly group = new T.Group();
  readonly geometries: TT.BufferGeometry[]=[];
  readonly camouflage={value:0};
  state:State='resting';
  active=false;

  private readonly joints=armJoints();
  private readonly skin:SkinMesh;
  private readonly armDisplacement:Float32Array;
  private readonly features:Surface;
  private readonly cups:TT.InstancedMesh;
  private readonly pose=new T.Object3D();
  private readonly fromAxis=new T.Vector3();
  private readonly toAxis=new T.Vector3();
  private readonly point=new T.Vector3();
  private readonly normal=new T.Vector3();
  private readonly offset=new T.Vector3();
  private readonly radial=new T.Vector3();
  private readonly other=new T.Vector3();
  private readonly rotation=new T.Quaternion();
  private readonly restRotation=new T.Quaternion();
  private readonly reach=new Float32Array(armCount).fill(1);
  private route:Point[]=[];
  private trail:Point[]=[];
  private waypoint=0;
  private since=0;
  private hiddenSince=0;
  private last=-Infinity;
  private compress=0;
  private glide=0;
  private jet=0;
  private flowPhase=0;
  private turnRate=0;
  private turnFlex=0;

  constructor(scene:TT.Object3D,skin:TT.MeshStandardMaterial,rim:TT.MeshStandardMaterial,features:TT.MeshStandardMaterial) {
    this.group.position.copy(habitat);
    this.group.rotation.y=.38;
    this.group.position.y=floorAt(habitat.x,habitat.z)+.007;
    scene.add(this.group);

    const geometry=decodeAuditedGeometry(octopusModel);
    const rest=new Float32Array(geometry.attributes.position.array),normals=new Float32Array(geometry.attributes.normal.array);
    geometry.setAttribute('skinCoordinate',new T.BufferAttribute(rest,3));
    geometry.attributes.position.setUsage(T.DynamicDrawUsage);
    geometry.attributes.normal.setUsage(T.DynamicDrawUsage);
    geometry.boundingSphere=new T.Sphere(new T.Vector3(),1.25);
    const mesh=new T.Mesh(geometry,skin);
    mesh.castShadow=mesh.receiveShadow=true;
    this.skin={mesh,rest,normals,bindings:bindArms(geometry,this.joints)};
    this.armDisplacement=new Float32Array(rest.length);
    this.group.add(mesh);
    const featureGeometry=decodeAuditedGeometry(octopusLandmarks);
    const featureMesh=new T.Mesh(featureGeometry,features);
    featureMesh.receiveShadow=true;
    this.features={mesh:featureMesh,rest:new Float32Array(featureGeometry.attributes.position.array),
      normals:new Float32Array(featureGeometry.attributes.normal.array)};
    featureGeometry.attributes.position.setUsage(T.DynamicDrawUsage);
    featureGeometry.attributes.normal.setUsage(T.DynamicDrawUsage);
    this.group.add(featureMesh);
    const cups=cupsGeometry();
    this.cups=new T.InstancedMesh(cups,rim,armCount*jointCount);
    this.cups.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.cups.frustumCulled=false;
    this.cups.receiveShadow=true;
    this.group.add(this.cups);
    this.geometries.push(geometry,featureGeometry,cups);
    this.rebuild(0,0);
  }

  private poseArms(time:number,dt:number) {
    const {position,rotation}=this.group;
    const yaw=rotation.y,c=Math.cos(yaw),s=Math.sin(yaw);
    const base=floorAt(position.x,position.z);
    for(let a=0;a<armCount;a++){
      const arm=this.joints[a],origin=arm[0].rest;
      const explore=a===2||a===5 ? Math.max(0,Math.sin(time*.69+a*1.8))**3:0;
      const [length,splay,settle]=restingArms[a];
      const build=(reach:number)=>{
        for(let j=0;j<jointCount;j++){
          const joint=arm[j],rest=joint.rest;
          const active=smooth(j,0,14),tip=smooth(j,6,14);
          const tuck=1-active*(1-length*reach+this.compress*.17);
          const spread=splay*active,cs=Math.cos(spread),sn=Math.sin(spread);
          const dx=rest.x-origin.x,dz=rest.z-origin.z;
          const x=origin.x+(cs*dx+sn*dz)*tuck+tip*explore*.045*(1-this.glide);
          const z=origin.z+(cs*dz-sn*dx)*tuck;
          const wx=position.x+c*x+s*z,wz=position.z+c*z-s*x;
          const bed=floorAt(wx,wz)-base;
          const y=rest.y*(1-tip*(settle+this.compress*.18))+bed*smooth(j,0,8)*(1-this.glide*.55)
            +tip*explore*.071*(1-this.glide);
          joint.settled.set(x,y,z);
          joint.point.copy(joint.settled);
          this.sweepArm(joint.point,j,a);
        }
        const curlBase=arm[13];
        this.fromAxis.subVectors(arm[15].rest,arm[11].rest).normalize();
        this.toAxis.subVectors(arm[15].point,arm[11].point).normalize();
        this.rotation.setFromUnitVectors(this.fromAxis,this.toAxis);
        // Preserve the small curled tip as one continuous curve during the sweep.
        for(let j=14;j<jointCount;j++){
          const joint=arm[j];
          this.point.copy(joint.rest).sub(curlBase.rest).applyQuaternion(this.rotation).add(curlBase.point);
          joint.point.lerp(this.point,smooth(j,13,22)*.82);
        }
      };
      const previous=this.reach[a];
      build(previous);
      let clear=1;
      for(let j=4;j<jointCount;j+=3){
        const p=arm[j].point;
        const wx=position.x+c*p.x+s*p.z,wz=position.z+c*p.z-s*p.x;
        if(meshClearance([wx,Math.max(position.y+p.y,floorAt(wx,wz)+.065),wz],.078)>.008){
          clear=Math.min(previous,.36+j*.023);
          break;
        }
      }
      this.reach[a]+=(clear-previous)*(1-Math.exp(-dt*(clear<previous?26:5)));
      if(Math.abs(this.reach[a]-previous)>.009)build(this.reach[a]);
      for(let j=0;j<jointCount;j++){
        const start=arm[Math.max(0,j-1)],end=arm[Math.min(jointCount-1,j+1)];
        this.fromAxis.subVectors(end.rest,start.rest).normalize();
        this.toAxis.subVectors(end.point,start.point).normalize();
        arm[j].turn.setFromUnitVectors(this.fromAxis,this.toAxis);
      }
    }
  }

  private sweepArm(p:TT.Vector3,j:number,arm:number) {
    const outer=smooth(j,1,19);
    const drag=this.glide*outer;
    const phase=this.flowPhase*.67-j*.19+arm*.42;
    const lag=this.turnFlex*outer*(.055+.038*smooth(p.z,.05,.44));
    const span=Math.hypot(p.x,p.z-.04);
    p.x=p.x*(1-drag*(.25+.11*this.jet))+drag*Math.sin(phase)*.020-lag;
    p.z=p.z*(1-drag*.10)+drag*span*(.56-.055*this.jet);
    p.y+=drag*(.058+.021*Math.sin(phase-.74)+.022*this.jet)+Math.abs(lag)*.18;
  }

  private armRadius(at:number) {
    const middle=smooth(at,2,8)*(1-.72*smooth(at,16,23));
    return 1+middle*(.15+.23*this.glide);
  }

  private bendBody(p:TT.Vector3,n:TT.Vector3,breath:number) {
    const mantle=smooth(-p.z,.012,.24)*smooth(p.y,.037,.160);
    const neck=smooth(-p.z,.040,.37)*smooth(p.y,.046,.16);
    const width=1+mantle*(.10+.073*breath+this.compress*.075-this.glide*(.03+.20*this.jet));
    const height=1+mantle*(.097*breath-this.compress*.17+this.glide*(.16-.29*this.jet));
    const bend=this.turnFlex*neck;
    p.x=p.x*width-.095*bend;
    p.y=p.y*height+mantle*(-.028+this.glide*.037)+p.x*bend*.105;
    p.z-=mantle*(.041+this.glide*(.027+.087*this.jet));
    n.set(n.x/width,n.y/height,n.z-.25*bend*n.x).normalize();
  }

  private smoothArmTips(position:TT.BufferAttribute) {
    const {rest,bindings}=this.skin;
    const posed=position.array;
    const motion=this.armDisplacement;
    // Average movement along the actual connected skin to remove pointy
    // transitions where two parts of a tightly curled tip are close together.
    for(let pass=0;pass<3;pass++){
      for(let i=0;i<motion.length;i++)motion[i]=posed[i]-rest[i];
      for(let i=0;i<bindings.length;i++){
        const {at,neighbors}=bindings[i];
        if(!neighbors)continue;
        const influence=.64*smooth(at,8,12);
        this.offset.set(0,0,0);
        for(const j of neighbors)this.offset.add(this.other.fromArray(motion,j*3));
        this.point.fromArray(motion,i*3).lerp(this.offset.multiplyScalar(1/neighbors.length),influence)
          .add(this.other.fromArray(rest,i*3));
        position.setXYZ(i,this.point.x,this.point.y,this.point.z);
      }
    }
  }

  private rebuild(time:number,dt:number) {
    this.poseArms(time,dt);
    const {mesh,rest,normals,bindings}=this.skin;
    const {position,normal}=mesh.geometry.attributes;
    const breath=Math.sin(time*2.52+.12*Math.sin(time*.8));
    for(let i=0;i<bindings.length;i++){
      const {arm,at,weight}=bindings[i];
      const j=Math.min(jointCount-2,Math.floor(at)),u=at-j;
      const a=this.joints[arm][j],b=this.joints[arm][j+1];
      this.point.fromArray(rest,i*3);
      this.normal.fromArray(normals,i*3);
      if(weight>0.001){
        this.rotation.copy(a.turn).slerp(b.turn,u).slerp(this.restRotation,.18*smooth(at,16,22));
        this.offset.copy(a.rest).lerp(b.rest,u);
        this.other.copy(this.point).sub(this.offset);
        // Sweep the centreline and carry the local section with it.
        // Radial growth preserves the taper and leaves longitudinal detail in place.
        this.fromAxis.subVectors(b.rest,a.rest).normalize();
        this.radial.copy(this.other).addScaledVector(this.fromAxis,-this.other.dot(this.fromAxis));
        this.other.addScaledVector(this.radial,this.armRadius(at)-1).applyQuaternion(this.rotation)
          .add(this.offset.copy(a.point).lerp(b.point,u));
        this.point.lerp(this.other,weight);
        this.other.copy(this.normal).applyQuaternion(this.rotation);
        this.normal.lerp(this.other,weight).normalize();
      }
      this.bendBody(this.point,this.normal,breath);
      position.setXYZ(i,this.point.x,this.point.y,this.point.z);
      normal.setXYZ(i,this.normal.x,this.normal.y,this.normal.z);
    }
    this.smoothArmTips(position as TT.BufferAttribute);
    position.needsUpdate=normal.needsUpdate=true;
    const featurePosition=this.features.mesh.geometry.attributes.position;
    const featureNormal=this.features.mesh.geometry.attributes.normal;
    for(let i=0;i<featurePosition.count;i++){
      this.point.fromArray(this.features.rest,i*3);
      this.normal.fromArray(this.features.normals,i*3);
      this.bendBody(this.point,this.normal,breath);
      featurePosition.setXYZ(i,this.point.x,this.point.y,this.point.z);
      featureNormal.setXYZ(i,this.normal.x,this.normal.y,this.normal.z);
    }
    featurePosition.needsUpdate=featureNormal.needsUpdate=true;
    if(!this.cups.visible)return;
    let index=0;
    for(const arm of this.joints)for(let j=0;j<jointCount;j+=2){
      const joint=arm[j];
      this.rotation.copy(joint.turn).slerp(this.restRotation,.18*smooth(j,16,22));
      const scale=this.armRadius(j),cupSize=joint.radius*scale;
      for(const side of [-.5,.5]){
        this.pose.position.copy(joint.rim).addScaledVector(joint.across,side).sub(joint.rest)
          .multiplyScalar(scale).applyQuaternion(this.rotation).add(joint.point);
        this.normal.copy(joint.outward).applyQuaternion(this.rotation);
        this.pose.quaternion.setFromUnitVectors(down,this.normal);
        this.pose.scale.setScalar(cupSize);
        this.pose.updateMatrix();
        this.cups.setMatrixAt(index++,this.pose.matrix);
      }
    }
    this.cups.instanceMatrix.needsUpdate=true;
  }

  private hide(time:number,eye:Point) {
    this.route=escapePath(this.group.position,eye);
    this.waypoint=0;
    this.state=this.route.length?'retreating':'sheltered';
    this.hiddenSince=time;
  }

  private follow(dt:number,speed:number) {
    const p=this.group.position,target=this.route[this.waypoint];
    if(!target)return true;
    const dx=target[0]-p.x,dz=target[2]-p.z,distance=Math.hypot(dx,dz);
    if(distance<.001){this.waypoint++;return this.waypoint>=this.route.length;}

    // Lead with the mantle. Braking gives the whole body time to turn around.
    const yaw=this.group.rotation.y;
    const turn=Math.atan2(-dx,-dz)-yaw;
    let error=Math.atan2(Math.sin(turn),Math.cos(turn));
    if(Math.abs(error)>Math.PI-.026)error=Math.sign(this.turnRate||1)*Math.abs(error);
    const wanted=clamp(error*4.4,-2.05,2.05);
    this.turnRate+=clamp(wanted-this.turnRate,-dt*8,dt*8);
    const rotation=clamp(this.turnRate*dt,Math.min(0,error),Math.max(0,error));
    this.group.rotation.y=yaw+rotation;
    const facing=1-smooth(Math.abs(error)-Math.abs(rotation),.21,1.62);
    const travel=Math.min(distance,dt*speed*facing);
    p.x+=dx*travel/distance;
    p.z+=dz*travel/distance;
    if(travel>=distance)this.waypoint++;
    return this.waypoint>=this.route.length;
  }

  update(time:number,eye:Point,quality:number) {
    const p=this.group.position,distance=Math.hypot(eye[0]-p.x,eye[1]-p.y,eye[2]-p.z);
    this.group.visible=distance<17;
    this.active=this.group.visible;
    if(time>=this.last && time-this.last < (quality===0?.049:.033))return;
    const dt=Number.isFinite(this.last)?Math.min(.12,Math.max(0,time-this.last)):.04;
    this.last=time;
    if(!this.active&&this.state==='resting')return;
    if(this.state==='resting'&&distance<3.65){
      this.state='alert';
      this.since=time;
      this.trail=[bodyAt(p.x,p.z)];
    }
    if(this.state==='alert'&&time-this.since>.28)this.hide(time,eye);
    const isRetreating=this.state==='retreating',isReturning=this.state==='returning';
    this.glide+=((isRetreating?1:isReturning?.68:0)-this.glide)*(1-Math.exp(-dt*(isRetreating?5.7:4.4)));
    this.flowPhase+=dt*(isRetreating?5.4:3.5);
    this.jet=Math.max(0,Math.sin(this.flowPhase))**2;
    if(isRetreating){
      const step=this.waypoint;
      const arrived=this.follow(dt,(.74+1.22*this.jet)*(.44+.56*this.glide));
      for(let i=step;i<this.waypoint;i++)this.trail.push(this.route[i]);
      if(arrived){
        this.state='sheltered';
        this.hiddenSince=time;
      }
    }else if(this.state==='sheltered'){
      if(distance<2.8&&time-this.hiddenSince>1.25&&!blocksCaptureView(eye,bodyAt(p.x,p.z)))this.hide(time,eye);
      else if(distance>7.2&&time-this.hiddenSince>5){
        this.route=this.trail.slice().reverse();
        this.waypoint=0;
        this.state='returning';
      }
    }else if(this.state==='returning'){
      if(distance<3.3)this.hide(time,eye);
      else if(this.follow(dt,(.50+.42*this.jet)*(.60+.40*this.glide)))this.state='resting';
    }
    if(!isRetreating&&!isReturning)this.turnRate*=Math.exp(-dt*6);
    this.turnFlex+=(this.turnRate/2.05-this.turnFlex)*(1-Math.exp(-dt*7));
    const sheltered=this.state==='sheltered';
    this.compress+=((sheltered?1:this.state==='retreating'?.62:this.state==='alert'?.34:0)-this.compress)*(1-Math.exp(-dt*3.6));
    this.camouflage.value+=((sheltered?1:this.state==='resting'?.25:.42)-this.camouflage.value)*(1-Math.exp(-dt*1.4));
    p.y=floorAt(p.x,p.z)+.007+this.glide*(.062+.072*this.jet);
    this.cups.visible=distance<6;
    if(this.active)this.rebuild(time,dt);
  }
}

export function chromatophores(material: TT.MeshStandardMaterial,camouflage:{value:number}) {
  const base=material.onBeforeCompile.bind(material);
  material.onBeforeCompile=(shader,renderer)=>{
    base(shader,renderer);
    shader.uniforms.uCamouflage=camouflage;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 skinPoint;attribute vec3 skinCoordinate;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nskinPoint=skinCoordinate;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`
    #include <common>
    varying vec3 skinPoint;
    uniform float uCamouflage;
    float skinHash(vec2 p){
      vec3 q=fract(vec3(p.x,p.y,p.x)*vec3(.1031,.1030,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float pigmentField(vec2 p){
      vec2 a=floor(p), f=fract(p);
      f=f*f*(3.-2.*f);
      return mix(mix(skinHash(a),skinHash(a+vec2(1.,0.)),f.x),
        mix(skinHash(a+vec2(0.,1.)),skinHash(a+1.),f.x),f.y);
    }
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec2 skinUV=vec2(skinPoint.x+skinPoint.y*.61,skinPoint.z-skinPoint.y*.44);
    float cloud=pigmentField(skinUV*6.);
    float cells=pigmentField(skinUV*26.+vec2(cloud*2.4,.76));
    float grain=texture2D(uDetail,skinUV*3.4).z;
    float freckles=smoothstep(.52,.86,cells);
    float lightFlesh=smoothstep(.18,.79,cloud+.35*(cells-.5));
    float basePigment=dot(diffuseColor.rgb,vec3(.30,.57,.13));
    diffuseColor.rgb=mix(vec3(basePigment*1.13,basePigment*1.07,basePigment*.93),diffuseColor.rgb,.60);
    vec3 flesh=mix(vec3(.64,.62,.62),vec3(1.38,1.37,1.21),lightFlesh);
    flesh*=mix(1.,.71,freckles)*(.94+.13*grain);
    vec3 sand=mix(vec3(.72,.84,.69),vec3(1.27,1.33,1.04),lightFlesh);
    diffuseColor.rgb*=mix(flesh,sand,uCamouflage*.92);
    `).replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor=clamp(roughnessFactor+.10*freckles-.054*lightFlesh,.67,.95);
    `).replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    vec3 skinDx=dFdx(-vViewPosition),skinDy=dFdy(-vViewPosition);
    vec3 px=cross(skinDy,normal),py=cross(normal,skinDx);
    float det=dot(skinDx,px);
    float pores=smoothstep(.60,.94,pigmentField(skinUV*125.));
    float relief=(freckles*.30+cloud*.24+pores*.32+grain*.14)*.00073;
    normal=normalize(abs(det)*normal-sign(det)*(dFdx(relief)*px+dFdy(relief)*py));
    `);
  };
  material.customProgramCacheKey=()=> 'reef-octopus-dermal-pattern';
}
