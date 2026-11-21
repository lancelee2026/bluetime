import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import { floorAt, rockField } from './landscape';

const armCount=8, segments=28, radial=9, suckers=22;
const habitat=new T.Vector3(-5.65,0,-32.1);
const colors=[new T.Color(0x754334),new T.Color(0xac6d42),new T.Color(0xcc9a70)];
const up=new T.Vector3(0,1,0), down=new T.Vector3(0,-1,0);

export class ReefOctopus {
  readonly group = new T.Group();
  readonly geometries: TT.BufferGeometry[]=[];
  private readonly arms: TT.BufferGeometry;
  private readonly cups: TT.InstancedMesh;
  private readonly pose=new T.Object3D();
  private readonly center=new T.Vector3();
  private readonly ahead=new T.Vector3();
  private readonly axis=new T.Vector3();
  private readonly normal=new T.Vector3();
  private readonly bend=new T.Vector3();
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
        const mottling=.5+.20*Math.sin(31*x+19*z+Math.sin(y*17)*2)
          +.16*Math.sin(55*z-y*19)+.08*Math.cos(82*x+37*y);
        color.copy(colors[0]).lerp(colors[1],mottling);
        if(y<.17)color.lerp(colors[2],(.17-y)*1.95);
        shades.push(color.r,color.g,color.b);
      }
      geometry.setAttribute('color',new T.Float32BufferAttribute(shades,3));
      return geometry;
    }
    const mantle=new T.SphereGeometry(1,40,26);
    const shape=mantle.attributes.position;
    for(let i=0;i<shape.count;i++){
      const x=shape.getX(i),y=shape.getY(i),z=shape.getZ(i);
      const papilla=.013*(.4+.6*y)*Math.sin(28*x+23*z)*Math.cos(23*y+16*z);
      shape.setXYZ(i,x*(.285-.032*z)+x*papilla,y*.235+.274-.071*z+y*papilla,z*.43-.364);
    }
    mantle.computeVertexNormals();
    const crown=new T.SphereGeometry(1,36,20);
    crown.scale(.252,.177,.26);
    crown.translate(0,.208,.05);
    this.geometries.push(mantle,crown);
    for(const geometry of [mantle,crown]) {
      const mesh=new T.Mesh(paint(geometry),skin);
      mesh.castShadow=mesh.receiveShadow=true;
      this.group.add(mesh);
    }
    const spirit=new T.SphereGeometry(1,24,16);
    const browShape=new T.SphereGeometry(1,28,18);
    browShape.scale(.083,.058,.091);paint(browShape);
    this.geometries.push(spirit,browShape);
    for(const side of [-1,1]){
      const brow=new T.Mesh(browShape,skin);
      brow.position.set(.173*side,.306,.187);brow.rotation.z=-side*.3;this.group.add(brow);
      const eye=new T.Group();
      eye.position.set(.210*side,.317,.264);eye.rotation.y=side*.52;
      const irisMesh=new T.Mesh(spirit,iris);
      irisMesh.scale.set(.042,.033,.018);
      const pupil=new T.Mesh(spirit,dark);
      pupil.scale.set(.036,.009,.006);pupil.position.z=.017;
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
    this.arms.setIndex(indices);
    this.arms.boundingSphere=new T.Sphere(new T.Vector3(),2.2);
    this.geometries.push(this.arms);
    const armMesh=new T.Mesh(this.arms,skin);
    armMesh.castShadow=armMesh.receiveShadow=true;
    this.group.add(armMesh);
    const mouth=new T.TorusGeometry(1,.32,6,12);
    mouth.rotateX(Math.PI/2);
    this.geometries.push(mouth);
    this.cups=new T.InstancedMesh(mouth,rim,armCount*suckers*2);
    this.cups.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.cups.frustumCulled=false;
    this.cups.receiveShadow=true;
    this.group.add(this.cups);
    this.rebuild(0,0);
  }

  private armPoint(a:number,u:number,time:number,retract:number,target:TT.Vector3) {
    const angle=(a+.47)*Math.PI/4;
    const phase=a*1.755;
    const length=(.93+.34*(.5+.5*Math.sin(phase)))*(1.-.46*retract);
    const endCurl=Math.cos(phase+.7);
    const heading=angle+u*u*(.37*Math.cos(phase)+.25*Math.sin(time*1.16+phase))
      +Math.pow(u,3)*endCurl*1.09+Math.sin(time*.92+phase+u*3.4)*u*.100;
    const r=.10+length*(u-.22*Math.pow(u,4)*Math.abs(endCurl));
    const xx=Math.cos(heading)*r,zz=Math.sin(heading)*r;
    const ground=floorAt(this.group.position.x+xx,this.group.position.z+zz)-this.group.position.y;
    const arch=(.17+.024*Math.sin(phase))*Math.pow(1.-u,3)+
      .064*Math.sin(u*Math.PI)+.115*Math.pow(u,2)*Math.pow(.5+.5*Math.sin(phase+time*.87),2);
    return target.set(xx,Math.max(.028,ground+.042)+arch+retract*u*.12,zz);
  }

  private rebuild(time:number,retract:number) {
    const {position,normal,color}=this.arms.attributes;
    let index=0,cup=0;
    const tint=new T.Color();
    for(let a=0;a<armCount;a++){
      for(let j=0;j<=segments;j++){
        const u=j/segments;
        this.armPoint(a,u,time,retract,this.center);
        this.armPoint(a,Math.min(1,u+.013),time,retract,this.ahead);
        if(j===segments)this.armPoint(a,1-.013,time,retract,this.center);
        this.axis.subVectors(this.ahead,this.center).normalize();
        if(j===segments)this.center.copy(this.ahead);
        this.normal.crossVectors(this.axis,up).normalize();
        this.bend.crossVectors(this.normal,this.axis).normalize();
        const radius=.102*Math.pow(1-u,.89)+.0045;
        for(let k=0;k<radial;k++){
          const theta=k/radial*Math.PI*2;
          this.pose.position.copy(this.normal).multiplyScalar(Math.cos(theta)).addScaledVector(this.bend,Math.sin(theta));
          const w=(.79+.07*Math.sin(theta*2+u*11))*radius;
          position.setXYZ(index,this.center.x+this.pose.position.x*w,this.center.y+this.pose.position.y*w,
            this.center.z+this.pose.position.z*w);
          normal.setXYZ(index,this.pose.position.x,this.pose.position.y,this.pose.position.z);
          const cell=.52+.20*Math.sin(j*.83+a*1.5+k*.99)+.15*Math.cos(j*.42-k*.57);
          tint.copy(colors[0]).lerp(colors[1],cell);
          if(this.pose.position.y<-.15)tint.lerp(colors[2],-.55*this.pose.position.y);
          color.setXYZ(index++,tint.r,tint.g,tint.b);
        }
      }
      for(let c=0;c<suckers;c++){
        const u=(c+1)/(suckers+1);
        this.armPoint(a,u,time,retract,this.center);
        this.armPoint(a,Math.min(1,u+.013),time,retract,this.ahead);
        this.axis.subVectors(this.ahead,this.center).normalize();
        this.normal.crossVectors(this.axis,up).normalize();
        const thickness=.102*Math.pow(1-u,.89)+.0045;
        for(const side of [-1,1]){
          this.pose.position.copy(this.center).addScaledVector(this.normal,side*thickness*.48);
          this.pose.position.y-=thickness*.57;
          this.bend.set(this.normal.x*side*.37,-.93,this.normal.z*side*.37).normalize();
          this.pose.quaternion.setFromUnitVectors(down,this.bend);
          const radius=thickness*.285*(.88+.12*Math.cos(c*2.1+a));
          this.pose.scale.set(radius,radius*.80,radius);
          this.pose.updateMatrix();
          this.cups.setMatrixAt(cup++,this.pose.matrix);
        }
      }
    }
    position.needsUpdate=normal.needsUpdate=color.needsUpdate=this.cups.instanceMatrix.needsUpdate=true;
  }

  update(time:number,eye:readonly [number,number,number],quality:number) {
    const distance=Math.hypot(eye[0]-habitat.x,eye[1]-this.group.position.y,eye[2]-habitat.z);
    this.group.visible=distance<15;
    this.active=this.group.visible;
    if(!this.active)return;
    if(time>=this.last && time-this.last < (quality===0?.075:.036))return;
    const dt=Math.min(.12,Math.max(0,time-this.last));
    this.last=time;
    this.retreat+=(Math.min(1,Math.max(0,(3.25-distance)/1.6))-this.retreat)*(1-Math.exp(-dt*2.5));
    const x=habitat.x-.72*this.retreat,z=habitat.z-.77*this.retreat;
    if(rockField(x,floorAt(x,z)+.32,z)>.35)this.group.position.set(x,floorAt(x,z)+.015,z);
    this.rebuild(time,this.retreat);
    this.cups.visible=distance<6.5;
  }
}

export function chromatophores(material: TT.MeshStandardMaterial) {
  const base=material.onBeforeCompile.bind(material);
  material.onBeforeCompile=(shader,renderer)=>{
    base(shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec3 octP=oceanWorld*49.;
    float pigments=sin(octP.x+sin(octP.z*.93)*.75)*cos(octP.z+sin(octP.y*1.23))*cos(octP.y*.76);
    diffuseColor.rgb*=mix(.78,1.17,smoothstep(-.42,.53,pigments));
    float tintShift=.5+.5*sin(uOceanTime*.83+3.2*sin(oceanWorld.z*2.3+oceanWorld.x));
    diffuseColor.rgb*=mix(vec3(.86,.95,1.10),vec3(1.12,1.01,.82),tintShift);
    `);
  };
  material.customProgramCacheKey=()=> 'reef-octopus-chromatophores';
}
