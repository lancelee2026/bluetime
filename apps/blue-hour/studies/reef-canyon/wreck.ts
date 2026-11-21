import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {floorAt} from './landscape';

export const wreckSite=[-8.4,-37.4] as const;
const scale=7.4;

export function placeWreck(geometry:TT.BufferGeometry,material:TT.MeshStandardMaterial){
  const [x,z]=wreckSite;
  const gradeX=(floorAt(x+4,z)-floorAt(x-4,z))/8;
  const gradeZ=(floorAt(x,z+4)-floorAt(x,z-4))/8;
  const settlement=new T.Matrix4().set(
    1,0,0,x,gradeX,1,gradeZ,floorAt(x,z)-.22,0,0,1,z,0,0,0,1,
  );
  settlement.multiply(new T.Matrix4().makeRotationY(.36).scale(new T.Vector3(scale,scale,scale)));
  geometry.applyMatrix4(settlement);
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  const wreck=new T.Mesh(geometry,material);
  wreck.castShadow=wreck.receiveShadow=true;
  wreck.userData.wreck=true;
  return wreck;
}

function acornShell(seed:number){
  const sides=24;
  // Six uneven plates rising from a broad foot to a narrow opening and inner wall.
  const rings=[[1.04,0],[1.00,.18],[.79,.55],[.61,.87],[.51,1],[.33,1.02],[.23,.80],[.16,.61],[.015,.55]];
  const palette=[0x686253,0xaaa28c,0xcac1a6,0xcec3a0,0xe2d9b8,0xaaa086,0x726a5d,0x4a5047,0x343c37];
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  const color=new T.Color();
  for(let j=0;j<rings.length;j++)for(let k=0;k<sides;k++){
    const [radius,height]=rings[j],angle=k/sides*Math.PI*2;
    const plates=.5+.5*Math.cos(angle*6+seed);
    const ripple=.5+.5*Math.cos(angle*24+seed*.7);
    const r=radius*(1+.115*plates+.051*ripple+.055*Math.sin(angle*3+.61*seed));
    const h=height*(1+.055*Math.sin(angle*4+seed)+.042*Math.cos(angle*2+seed*.45));
    positions.push(Math.cos(angle)*r+h*.14,h,Math.sin(angle)*r+.06*h);
    color.setHex(palette[j]).multiplyScalar(.63+.27*plates+.12*ripple);
    colors.push(color.r,color.g,color.b);
    if(j+1===rings.length)continue;
    const a=j*sides+k,b=j*sides+(k+1)%sides;
    indices.push(a,a+sides,b,b,a+sides,b+sides);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}

export function hullBarnacles(wreck:TT.Mesh,material:TT.MeshStandardMaterial){
  const bounds=wreck.geometry.boundingBox!,ray=new T.Raycaster(),up=new T.Vector3(0,1,0);
  const direction=new T.Vector3(),origin=new T.Vector3(),pose=new T.Object3D();
  const normal=new T.Vector3(),twist=new T.Quaternion();
  const variants=Array.from({length:4},(_,i)=>acornShell(i*.83));
  const colony:TT.BufferGeometry[]=[];
  let seed=206919;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(const side of [-1,1]){
    direction.set(-side,0,0);
    const bank=side>0?bounds.max.x+2:bounds.min.x-2;
    for(let i=0;i<12;i++){
      const z=T.MathUtils.lerp(bounds.min.z,bounds.max.z,.11+(i+.22*random())/14);
      const base=floorAt((bounds.min.x+bounds.max.x)*.5,z)+.28+.78*random();
      for(let j=0;j<6;j++){
        ray.set(origin.set(bank,base+(random()-.5)*.32,z+(random()-.5)*.53),direction);
        const hit=ray.intersectObject(wreck,false)[0];
        if(!hit?.face||Math.abs(hit.face.normal.x)<.42||hit.point.y<floorAt(hit.point.x,hit.point.z)+.11)continue;
        normal.copy(hit.face.normal);
        if(normal.dot(direction)>0)normal.negate();
        const size=.023+.043*random()**1.6;
        pose.position.copy(hit.point).addScaledVector(normal,-size*.13);
        pose.quaternion.setFromUnitVectors(up,normal)
          .multiply(twist.setFromAxisAngle(up,random()*Math.PI*2));
        pose.scale.set(size,size*(.61+.49*random()),size);
        pose.updateMatrix();
        colony.push(variants[(j+i)%variants.length].clone().applyMatrix4(pose.matrix));
      }
    }
  }
  const geometry=colony.length?mergeGeometries(colony)!:new T.BufferGeometry();
  for(const g of [...variants,...colony])g.dispose();
  geometry.computeBoundingSphere();
  const mesh=new T.Mesh(geometry,material);
  mesh.receiveShadow=true;
  mesh.visible=colony.length>0;
  mesh.userData.shells=colony.length;
  return mesh;
}
