import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import {bedHeight} from './open-water';

export type CucumberPose = (pose:TT.Object3D,x:number,z:number,scale:number,yaw:number)=>void;

export function cucumberPose(geometry:TT.BufferGeometry):CucumberPose {
  const vertices=geometry.attributes.position;
  const contact=new Map<string,TT.Vector3>();
  // Keep the lowest point in each patch of the original belly.
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
    const cell=Math.floor(x/.034)+':'+Math.floor(z/.033);
    const lower=contact.get(cell);
    if(!lower||y<lower.y)contact.set(cell,new T.Vector3(x,y,z));
  }
  const up=new T.Vector3(0,1,0),normal=new T.Vector3(),point=new T.Vector3();
  const turn=new T.Quaternion();
  return (pose,x,z,scale,yaw)=>{
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const length=.36*scale,width=.085*scale;
    const along=(bedHeight(x+c*length,z-s*length)-bedHeight(x-c*length,z+s*length))/(2*length);
    const across=(bedHeight(x+s*width,z+c*width)-bedHeight(x-s*width,z-c*width))/(2*width);
    normal.set(-along*c-across*s,1,along*s-across*c).normalize();
    pose.quaternion.setFromUnitVectors(up,normal).multiply(turn.setFromAxisAngle(up,yaw));
    let height=-Infinity;
    for(const sample of contact.values()){
      point.copy(sample).multiplyScalar(scale).applyQuaternion(pose.quaternion);
      height=Math.max(height,bedHeight(x+point.x,z+point.z)-point.y);
    }
    pose.position.set(x,height+.005,z);
  };
}
