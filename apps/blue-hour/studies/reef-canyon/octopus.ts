import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import { blocksCaptureView, floorAt, meshClearance } from './landscape';

const armCount=8, segments=28, radial=10, suckers=18;
const habitat=new T.Vector3(-5.65,0,-32.1);
const colors=[new T.Color(0x825547),new T.Color(0xb48467),new T.Color(0xd0ad8e)];
const lengths=[1.15,.88,.71,.95,1.18,.80,1.03,1.11];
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
  return path.reverse();
}
const up=new T.Vector3(0,1,0), down=new T.Vector3(0,-1,0);

export class ReefOctopus {
  readonly group = new T.Group();
  readonly geometries: TT.BufferGeometry[]=[];
  private readonly arms: TT.BufferGeometry;
  private readonly cups: TT.InstancedMesh;
  private readonly pose=new T.Object3D();
  private readonly center=new T.Vector3();
  private readonly samples=Array.from({length:segments+1},()=>new T.Vector3());
  private readonly reaches=new Float32Array(armCount).fill(1);
  private readonly mantle:TT.Mesh;
  private route:Point[]=[];
  private trail:Point[]=[];
  private waypoint=0;
  private since=0;
  private hiddenSince=0;
  private lean=0;
  readonly camouflage={value:0};
  state:State='resting';
  private readonly axis=new T.Vector3();
  private readonly normal=new T.Vector3();
  private readonly bend=new T.Vector3();
  private readonly facing=new T.Vector3();
  private last=-Infinity;
  private retreat=0;
  active=false;

  constructor(scene:TT.Object3D,skin:TT.MeshStandardMaterial,rim:TT.MeshStandardMaterial,
    dark:TT.MeshStandardMaterial,iris:TT.MeshStandardMaterial) {
    this.group.position.copy(habitat);
    this.group.rotation.y=.38;
    this.group.position.y=floorAt(habitat.x,habitat.z)+.015;
    scene.add(this.group);

    function paint(geometry:TT.BufferGeometry) {
      const position=geometry.attributes.position, shades=[];
      const color=new T.Color();
      for(let i=0;i<position.count;i++){
        const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
        const pigment=.50+.16*Math.sin(15*x+8*z)+.13*Math.sin(19*z-13*y+Math.sin(9*x));
        color.copy(colors[0]).lerp(colors[1],pigment).lerp(colors[2],T.MathUtils.clamp((.20-y)*1.15,0,.30));
        shades.push(color.r,color.g,color.b);
      }
      geometry.setAttribute('color',new T.Float32BufferAttribute(shades,3));
      geometry.setAttribute('skinCoordinate',position.clone());
      return geometry;
    }
    const mantle=new T.SphereGeometry(1,48,32);
    const shape=mantle.attributes.position;
    for(let i=0;i<shape.count;i++){
      const x=shape.getX(i),y=shape.getY(i),z=shape.getZ(i);
      const seed=Math.sin(19*x+14*z+2*y)*Math.cos(14*y-15*z);
      const papilla=.021*Math.max(0,y+.3)*Math.max(0,seed)**2.8;
      shape.setXYZ(i,x*(.27-.055*z+papilla),y*(.229+papilla)+.265-.087*z,z*.435-.352+papilla*z);
    }
    mantle.computeVertexNormals();
    const head=new T.SphereGeometry(1,36,24);
    head.scale(.240,.153,.295);
    head.translate(0,.189,.021);
    this.geometries.push(mantle,head);
    this.mantle=new T.Mesh(paint(mantle),skin);
    const headMesh=new T.Mesh(paint(head),skin);
    for(const mesh of [this.mantle,headMesh]) {
      mesh.castShadow=mesh.receiveShadow=true;
      this.group.add(mesh);
    }
    const spirit=new T.SphereGeometry(1,24,16);
    const browShape=new T.SphereGeometry(1,28,18);
    browShape.scale(.066,.049,.078);paint(browShape);
    this.geometries.push(spirit,browShape);
    for(const side of [-1,1]){
      const brow=new T.Mesh(browShape,skin);
      brow.position.set(.174*side,.259,.170);brow.rotation.z=-side*.3;this.group.add(brow);
      const eye=new T.Group();
      eye.position.set(.220*side,.269,.213);eye.rotation.y=side*1.05;
      const irisMesh=new T.Mesh(spirit,iris);
      irisMesh.scale.set(.031,.024,.012);
      const pupil=new T.Mesh(spirit,dark);
      pupil.scale.set(.029,.006,.004);pupil.position.z=.011;
      eye.add(irisMesh,pupil);
      this.group.add(eye);
    }
    const indices=[];
    for(let a=0;a<armCount;a++)for(let j=0;j<segments;j++)for(let k=0;k<radial;k++){
      const l=(a*(segments+1)+j)*radial+k;
      const n=l-k+(k+1)%radial;
      indices.push(l,l+radial,n,n,l+radial,n+radial);
    }
    const count=armCount*(segments+1)*radial;
    this.arms=new T.BufferGeometry();
    this.arms.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage));
    this.arms.setAttribute('normal',new T.Float32BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage));
    this.arms.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(count*3),3));
    const stableSkin=[];
    for(let a=0;a<armCount;a++)for(let j=0;j<=segments;j++)for(let k=0;k<radial;k++){
      const theta=k/radial*Math.PI*2,bearing=(a+.22)*Math.PI/4,arc=j/segments*lengths[a];
      stableSkin.push(Math.cos(bearing)*arc+.09*Math.cos(theta),.09*Math.sin(theta),Math.sin(bearing)*arc);
    }
    this.arms.setAttribute('skinCoordinate',new T.Float32BufferAttribute(stableSkin,3));
    this.arms.setIndex(indices);
    this.arms.boundingSphere=new T.Sphere(new T.Vector3(),2.2);
    this.geometries.push(this.arms);
    const armMesh=new T.Mesh(this.arms,skin);
    armMesh.castShadow=armMesh.receiveShadow=true;
    this.group.add(armMesh);
    const mouth=new T.TorusGeometry(1,.24,6,10);
    mouth.rotateX(Math.PI/2);
    this.geometries.push(mouth);
    this.cups=new T.InstancedMesh(mouth,rim,armCount*suckers*2);
    this.cups.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.cups.frustumCulled=false;
    this.cups.receiveShadow=true;
    this.group.add(this.cups);
    this.rebuild(0,0);
  }

  private armPoint(a:number,u:number,time:number,reach:number,target:TT.Vector3) {
    const phase=a*2.392;
    const bearing=(a+.22)*Math.PI/4;
    const flex=Math.sin(time*.92+phase-u*5.7);
    const curl=Math.sin(time*.57+phase)*.9+Math.cos(phase)*.65;
    const distal=u*u*u;
    const pace=this.state==='retreating'?time*7.2:time*1.04;
    const sweep=.5+.5*Math.sin(pace+phase+u*2.6);
    const heading=bearing+u*u*(.22*Math.cos(phase)+.30*flex)+distal*curl
      +this.retreat*Math.sin(Math.PI/2-bearing)*u*.83;
    const length=lengths[a]*(1.-.42*this.retreat)*reach;
    const radius=.088+length*(u-.17*distal*Math.abs(curl))*(1.-.16*sweep*u);
    const x=Math.cos(heading)*radius,z=Math.sin(heading)*radius;
    const yaw=this.group.rotation.y,c=Math.cos(yaw),sin=Math.sin(yaw);
    const bed=floorAt(this.group.position.x+c*x+sin*z,this.group.position.z+c*z-sin*x)-this.group.position.y;
    const base=.15*(1-u)**3+.064*Math.sin(u*Math.PI);
    const lift=.22*distal*sweep*sweep*(1.-this.retreat*.45)+this.retreat*.115*Math.sin(u*2.3);
    return target.set(x,Math.max(.015,bed+.028)+base+lift,z);
  }

  private rebuild(time:number,dt:number) {
    const {position,normal,color}=this.arms.attributes;
    let index=0,cup=0;
    const tint=new T.Color(),yaw=this.group.rotation.y,c=Math.cos(yaw),sin=Math.sin(yaw);
    for(let a=0;a<armCount;a++){
      let allowed=1;
      for(const u of [.43,.70,.96]){
        this.armPoint(a,u,time,1,this.center);
        const x=this.center.x,z=this.center.z;
        if(meshClearance([this.group.position.x+c*x+sin*z,this.group.position.y+this.center.y+.1,
          this.group.position.z+c*z-sin*x],.14)>.006){allowed=u*.72;break;}
      }
      this.reaches[a]+=(allowed-this.reaches[a])*(allowed<this.reaches[a]?1:1-Math.exp(-dt*4));
      for(let j=0;j<=segments;j++)this.armPoint(a,j/segments,time,this.reaches[a],this.samples[j]);
      for(let j=0;j<=segments;j++){
        const u=j/segments;
        this.center.copy(this.samples[j]);
        this.axis.subVectors(this.samples[Math.min(segments,j+1)],this.samples[Math.max(0,j-1)]).normalize();
        this.normal.crossVectors(this.axis,up).normalize();
        this.bend.crossVectors(this.normal,this.axis).normalize();
        const twist=.48*u*u*Math.sin(time*1.09+a*2.16+u*5.2);
        const radius=.093*(1-u)**.86+.0031;
        for(let k=0;k<radial;k++){
          const theta=k/radial*Math.PI*2+twist;
          const direction=this.pose.position.copy(this.normal).multiplyScalar(Math.cos(theta)).addScaledVector(this.bend,Math.sin(theta));
          const w=(.80+.09*Math.sin(theta*2))*radius;
          position.setXYZ(index,this.center.x+direction.x*w,this.center.y+direction.y*w,this.center.z+direction.z*w);
          normal.setXYZ(index,direction.x,direction.y,direction.z);
          tint.copy(colors[0]).lerp(colors[1],.43+.15*Math.sin(u*6+a*1.8));
          tint.lerp(colors[2],T.MathUtils.clamp(-direction.y*.54,0,.54));
          color.setXYZ(index++,tint.r,tint.g,tint.b);
        }
      }
      if(!this.cups.visible)continue;
      for(let i=0;i<suckers;i++){
        const u=(i+1)/(suckers+1), f=u*segments,j=Math.floor(f);
        this.center.copy(this.samples[j]).lerp(this.samples[j+1],f-j);
        this.axis.subVectors(this.samples[j+1],this.samples[j]).normalize();
        this.normal.crossVectors(this.axis,up).normalize();
        this.bend.crossVectors(this.normal,this.axis).normalize();
        this.bend.applyAxisAngle(this.axis,.48*u*u*Math.sin(time*1.09+a*2.16+u*5.2));
        const thickness=.093*(1-u)**.86+.0031;
        for(const side of [-1,1]){
          const facing=this.facing.copy(this.normal).multiplyScalar(side*.40).addScaledVector(this.bend,-.91).normalize();
          this.pose.position.copy(this.center).addScaledVector(facing,thickness*.74);
          this.pose.quaternion.setFromUnitVectors(down,facing);
          const radius=thickness*.26*(.90+.1*Math.cos(i*2.1+a));
          this.pose.scale.set(radius,radius*.68,radius);
          this.pose.updateMatrix();
          this.cups.setMatrixAt(cup++,this.pose.matrix);
        }
      }
    }
    position.needsUpdate=normal.needsUpdate=color.needsUpdate=true;
    if(this.cups.visible)this.cups.instanceMatrix.needsUpdate=true;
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
    if(distance<.026){this.waypoint++;return this.waypoint>=this.route.length;}
    const amount=Math.min(1,speed*dt/distance);
    p.x+=dx*amount;
    p.z+=dz*amount;
    const angle=Math.atan2(-dx,-dz)-this.group.rotation.y;
    this.group.rotation.y+=Math.atan2(Math.sin(angle),Math.cos(angle))*(1-Math.exp(-dt*8));
    return false;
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
    if(this.state==='retreating'){
      const step=this.waypoint;
      const arrived=this.follow(dt,1.58);
      if(step!==this.waypoint)this.trail.push(this.route[step]);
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
      else if(this.follow(dt,.65))this.state='resting';
    }
    const moving=this.state==='retreating'||this.state==='returning';
    this.retreat+=((moving?1:this.state==='sheltered'?.52:0)-this.retreat)*(1-Math.exp(-dt*4.4));
    this.camouflage.value+=((this.state==='sheltered'?1:this.state==='resting'?.14:.28)-this.camouflage.value)*(1-Math.exp(-dt*1.1));
    const pulse=Math.sin(time*(moving?6.1:3.2));
    this.lean+=(pulse*(moving?.09:.02)-this.lean)*(1-Math.exp(-dt*7));
    p.y=floorAt(p.x,p.z)+.015+this.retreat*(.052+.033*pulse);
    this.mantle.scale.set(1-.03*pulse,1+.052*pulse,1+.021*pulse);
    this.mantle.rotation.x=this.lean;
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
    float lightFlesh=smoothstep(.22,.76,cloud+.18*(cells-.5));
    vec3 flesh=mix(vec3(.65,.48,.43),vec3(1.21,1.15,1.03),lightFlesh);
    flesh*=mix(1.,.72,freckles)*(.97+.06*grain);
    vec3 sand=mix(vec3(.72,.81,.63),vec3(1.11,1.16,.91),lightFlesh);
    diffuseColor.rgb*=mix(flesh,sand,uCamouflage*.92);
    `).replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor=clamp(roughnessFactor+.13*freckles-.09*lightFlesh,.55,.91);
    `).replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    vec3 skinDx=dFdx(-vViewPosition),skinDy=dFdy(-vViewPosition);
    vec3 px=cross(skinDy,normal),py=cross(normal,skinDx);
    float det=dot(skinDx,px);
    float relief=(freckles*.51+cloud*.35+grain*.14)*.00052;
    normal=normalize(abs(det)*normal-sign(det)*(dFdx(relief)*px+dFdy(relief)*py));
    `);
  };
  material.customProgramCacheKey=()=> 'reef-octopus-dermal-pattern';
}
