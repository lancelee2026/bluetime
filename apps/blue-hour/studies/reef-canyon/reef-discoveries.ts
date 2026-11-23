import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { floorAt, rockField, rockSpecs, type ReefAttachment } from './landscape';
import type { ShallowLife } from './shallow-life';
import { tileSize } from './open-water';

type ShellKind = 'urchin' | 'abalone' | 'coral';
type ShellModel = { geometry: TT.BufferGeometry; material: TT.MeshStandardMaterial };
type Eel = { id:string; x: number; y: number; z: number; seed: number; exposed: number; hold: number };
const up = new T.Vector3(0,1,0);
const tau = 2*Math.PI;
const length = .58;
export const firstEelBed = [-2.8,4.8] as const;
const burrowSites = [firstEelBed,[-3.4,-29.1],[17,-54],[-35,21],[49,-104]];
const hash = (x: number,z: number) => {
  let bits=Math.imul(x+913,0x45d9f3b)^Math.imul(z-383,0x119de1f3);
  bits=Math.imul(bits^(bits>>>16),0x7feb352d);
  return ((bits^(bits>>>15))>>>0)/4294967296;
};

export const eelMotion = `
 float height=clamp(position.y/.58,0.,1.);
 vec3 root=instanceMatrix[3].xyz;
 float phase=root.x*.29+root.z*.19;
 transformed.x+=sin(uOceanTime*1.78+phase-height*1.8)*height*height*.092;
 transformed.z+=cos(uOceanTime*1.22+phase-height)*height*height*.035;
`;

export function gardenEelGeometry() {
  const rows=32,sides=16;
  const data:number[]=[],uv:number[]=[],colors:number[]=[],indices:number[]=[];
  for(let row=0;row<=rows;row++){
    const t=row/rows;
    const head=Math.exp(-(((t-.909)/.074)**2));
    const cap=Math.sqrt(Math.max(.0002,1-Math.max(0,(t-.924)/.076)**2));
    const radius=(.013+.0028*Math.sin(t*2.2)+head*.0075)*cap;
    const bow=.066*t**4+.019*t*t;
    for(let side=0;side<=sides;side++){
      const u=side/sides,a=u*tau;
      data.push(Math.sin(a)*radius,t*length,bow+Math.cos(a)*radius*(1+.22*head));
      uv.push(u,t);colors.push(1,1,1);
      if(row<rows&&side<sides){
        const i=row*(sides+1)+side;
        indices.push(i,i+1,i+sides+1,i+1,i+sides+2,i+sides+1);
      }
    }
  }
  const base=data.length/3,tip=base+1,end=rows*(sides+1);
  data.push(0,0,0, 0,length,.085);
  uv.push(.5,0,.5,1);colors.push(1,1,1,1,1,1);
  for(let side=0;side<sides;side++){
    indices.push(side,base,side+1,end+side,end+side+1,tip);
  }
  const body=new T.BufferGeometry();
  body.setAttribute('position',new T.Float32BufferAttribute(data,3));
  body.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  body.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  body.setIndex(indices);body.computeVertexNormals();
  const normals=body.attributes.normal;
  const seam=new T.Vector3(),other=new T.Vector3();
  for(let row=0;row<=rows;row++){
    const a=row*(sides+1),b=a+sides;
    seam.fromBufferAttribute(normals,a).add(other.fromBufferAttribute(normals,b)).normalize();
    normals.setXYZ(a,seam.x,seam.y,seam.z);normals.setXYZ(b,seam.x,seam.y,seam.z);
  }
  const parts=[body];
  for(const sign of [-1,1]){
    for(const [radius,x,shade] of [[.0058,.0204,0x997c50],[.0036,.0242,0x111013]]){
      const eye=new T.SphereGeometry(radius,10,7);
      eye.scale(.62,1,.87);
      eye.translate(x*sign,.529,.070);
      const tint=new T.Color(shade),size=eye.attributes.position.count;
      const values=new Float32Array(size*3),coordinates=new Float32Array(size*2);
      for(let i=0;i<size;i++){values.set([tint.r,tint.g,tint.b],i*3);coordinates.set([.08,.91],i*2);}
      eye.setAttribute('color',new T.BufferAttribute(values,3));
      eye.setAttribute('uv',new T.BufferAttribute(coordinates,2));
      parts.push(eye);
    }
  }
  const geometry=mergeGeometries(parts)!;
  for(const part of parts)part.dispose();
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  return geometry;
}

export class ReefDiscoveries {
  private readonly beds=new Map<string,Eel[]>();
  private readonly eels:TT.InstancedMesh;
  readonly attached: {kind:ShellKind; mesh:TT.Mesh; normal:TT.Vector3}[]=[];
  private readonly burrowMaterial=new T.ShaderMaterial({
    vertexShader:`varying vec2 opening;varying float distanceToEye;
      void main(){opening=uv*2.-1.;vec4 p=modelViewMatrix*vec4(position,1.);
      distanceToEye=length(p.xyz);gl_Position=projectionMatrix*p;}`,
    fragmentShader:`varying vec2 opening;varying float distanceToEye;
      void main(){float r=length(opening);if(r>1.)discard;
      float core=1.-smoothstep(.20,.42,r);
      float rim=exp(-pow((r-.46)*6.,2.));
      float opacity=(core*.57+rim*.16)*(1.-smoothstep(8.,17.,distanceToEye));
      gl_FragColor=vec4(mix(vec3(.021,.040,.034),vec3(.23,.22,.15),rim*.53),opacity);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,side:T.DoubleSide,
  });
  private readonly pose=new T.Object3D();
  private readonly eye=new T.Vector3();
  private lastTime=0;
  exposed=0;
  sheltered=0;
  nearestExposure=-1;

  constructor(scene:TT.Object3D,terrain:TT.Group,private readonly shells:Record<ShellKind,ShellModel>,
      eelGeometry:TT.BufferGeometry,eelMaterial:TT.MeshStandardMaterial,eelDepth:TT.MeshDepthMaterial){
    const ray=new T.Raycaster();
    for(const [id,[x,z,,height]] of rockSpecs.entries()){
      const rock=terrain.children[id];
      const center=new T.Vector3(x,floorAt(x,z)+height*.40,z);
      for(const [offset,kind] of (['urchin','abalone','coral'] as const).entries()){
        const outward=new T.Vector3(x<0?1:-1,.45+(id%3)*.09,offset===2?-.70:offset?.31:-.18).normalize();
        ray.set(center.clone().addScaledVector(outward,22),outward.clone().negate());
        const hit=ray.intersectObject(rock,false)[0];
        if(!hit?.face)continue;
        const normal=hit.normal?.clone().normalize()??hit.face.normal.clone().normalize();
        const model=shells[kind], mesh=new T.Mesh(model.geometry,model.material);
        mesh.position.copy(hit.point).addScaledVector(normal,kind==='urchin'?-.023:-.010);
        mesh.quaternion.setFromUnitVectors(up,normal).multiply(
          new T.Quaternion().setFromAxisAngle(up,id*1.13+offset*.43));
        mesh.scale.setScalar(kind==='coral'?.48+hash(id,offset)*.16:.89+hash(id,offset)*.26);
        mesh.receiveShadow=true;mesh.castShadow=true;
        this.attached.push({kind,mesh,normal});scene.add(mesh);
      }
    }
    this.eels=new T.InstancedMesh(eelGeometry,eelMaterial,100);
    this.eels.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.eels.count=0;this.eels.frustumCulled=false;
    this.eels.receiveShadow=true;this.eels.castShadow=true;
    this.eels.customDepthMaterial=eelDepth;
    scene.add(this.eels);
  }

  mountShell(site:ReefAttachment,group:TT.Group){
    if(site.kind==='anemone')throw new Error('Anemones use their own rig');
    const model=this.shells[site.kind],mesh=new T.Mesh(model.geometry,model.material);
    mesh.position.copy(site.point).addScaledVector(site.normal,site.kind==='urchin'?-.023:-.010);
    mesh.quaternion.setFromUnitVectors(up,site.normal);
    mesh.rotateY(site.turn);
    mesh.scale.setScalar(site.size);
    mesh.castShadow=mesh.receiveShadow=true;
    group.add(mesh);
    const specimen={kind:site.kind,mesh,normal:site.normal};
    this.attached.push(specimen);
    return {mesh,release:()=>{this.attached.splice(this.attached.indexOf(specimen),1);}};
  }

  addSandBed(tx:number,tz:number,group:TT.Group) {
    const site=burrowSites.find(([x,z])=>Math.floor(x/tileSize)===tx&&Math.floor(z/tileSize)===tz);
    if(!site&&hash(tx,tz)>.19)return ()=>{};
    const [x,z]=site??[(tx+.29+.38*hash(tx+1,tz+2))*tileSize,(tz+.28+.42*hash(tx+5,tz+9))*tileSize];
    const bed:Eel[]=[];
    for(let i=0;i<12;i++){
      const angle=i*2.39996+.23*hash(tx+i,tz);
      const radius=i===0?0:.44*Math.sqrt(i);
      const px=x+Math.cos(angle)*radius,pz=z+Math.sin(angle)*radius*.74;
      const y=floorAt(px,pz);
      if(rockField(px,y+.45,pz)<.64)continue;
      const seed=hash(tx+i*29,tz+i*17);
      bed.push({id:'f:'+tx+':'+tz+':'+(40+i),x:px,y,z:pz,seed,exposed:1,hold:0});
    }
    if(!bed.length)return ()=>{};
    const points:number[]=[],uv:number[]=[],indices:number[]=[];
    for(const eel of bed){
      const base=points.length/3;
      for(let row=0;row<3;row++)for(let col=0;col<3;col++){
        const x=eel.x+(col-1)*.085,z=eel.z+(row-1)*.085;
        points.push(x,floorAt(x,z)+.006,z);
        uv.push(col*.5,row*.5);
        if(row<2&&col<2){
          const i=base+row*3+col;
          indices.push(i,i+3,i+1,i+1,i+3,i+4);
        }
      }
    }
    const openings=new T.BufferGeometry();
    openings.setAttribute('position',new T.Float32BufferAttribute(points,3));
    openings.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    openings.setIndex(indices);
    group.add(new T.Mesh(openings,this.burrowMaterial));
    const key=tx+':'+tz;
    this.beds.set(key,bed);
    return ()=>{this.beds.delete(key);openings.dispose();};
  }

  update(t:number,position:[number,number,number],quality:number,catches:ShallowLife){
    const restarted=t<this.lastTime;
    const dt=T.MathUtils.clamp(t-this.lastTime,0,.065);
    this.lastTime=t;
    this.eye.set(...position);
    for(const {mesh} of this.attached){
      const distance=mesh.position.distanceToSquared(this.eye);
      mesh.visible=!mesh.userData.harvested&&distance<30**2;
      mesh.castShadow=distance<19**2;
    }
    let count=0,nearest=Infinity;
    this.exposed=this.sheltered=0;this.nearestExposure=-1;
    const visibility=quality===0?14:19;
    for(const bed of this.beds.values())for(const eel of bed){
      const dx=eel.x-position[0],dy=eel.y+.32-position[1],dz=eel.z-position[2];
      const distance=Math.hypot(dx,dy*1.2,dz);
      if(distance>visibility+2||!catches.fishAvailable(eel.id))continue;
      if(restarted){eel.hold=0;eel.exposed=1;}
      const alert=1.84+eel.seed*.52;
      eel.hold=Math.max(0,eel.hold-dt);
      if(distance<alert)eel.hold=.65+eel.seed*.73;
      const target=eel.hold>0?0:distance>alert+.35?1:eel.exposed;
      eel.exposed+=(target-eel.exposed)*(1-Math.exp(-dt*(target===0?7.2:1.5)));
      if(distance<nearest){nearest=distance;this.nearestExposure=eel.exposed;}
      if(eel.exposed<.07){this.sheltered++;continue;}
      if(count>=this.eels.instanceMatrix.count)continue;
      const size=.80+eel.seed*.31;
      const fade=1-T.MathUtils.smoothstep(distance,visibility-2,visibility+2);
      if(fade<=.01)continue;
      this.pose.position.set(eel.x,eel.y-.12-(1-eel.exposed)*length*size,eel.z);
      this.pose.scale.setScalar(size*fade);
      this.pose.rotation.set(0,eel.seed*.90+.27,0);
      this.pose.updateMatrix();
      this.eels.setMatrixAt(count++,this.pose.matrix);
      if(distance<3.6&&eel.exposed>.45)catches.offerFish(eel.id,eel.x,this.pose.position.y+length*size*.8,eel.z);
      this.exposed++;
    }
    this.eels.count=count;
    this.eels.instanceMatrix.needsUpdate=true;
  }

  dispose(){
    this.eels.dispose();
    this.burrowMaterial.dispose();
    this.beds.clear();
  }
}
