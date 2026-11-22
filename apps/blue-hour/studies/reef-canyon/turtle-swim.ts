import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';

const smooth=T.MathUtils.smoothstep,clamp=T.MathUtils.clamp;
const rollAxis=new T.Vector3(1,0,0),sweepAxis=new T.Vector3(0,1,0);

export function turtleCycle(time:number) {
  return time*.61+.071*Math.sin(time*.24);
}

// Advance along the existing route faster on the power stroke, then coast into recovery.
export function turtleRouteTime(time:number,cycle:number) {
  return time-.112*Math.sin(cycle*Math.PI*2+.54);
}

function frontWeight(x:number,y:number,lateral:number){
  const root=smooth(x,-.075,.24)*(1-smooth(x,.83,1.02))*(1-smooth(y,.067,.255));
  // Outboard vertices belong to the same fin, including the swept-back tip.
  return smooth(lateral,.445,.71)*T.MathUtils.lerp(root,1,smooth(lateral,.67,.84));
}

function restLift(lateral:number) {
  const span=clamp((lateral-.52)/.83,0,1);
  return .55*span**1.16*smooth(lateral,.52,.69);
}

export function rigTurtleFlippers(geometry:TT.BufferGeometry) {
  const positions=geometry.attributes.position as TT.BufferAttribute;
  const normals=geometry.attributes.normal as TT.BufferAttribute;
  type Vertex={i:number;weight:number;flex:number;point:TT.Vector3;normal:TT.Vector3};
  const flippers:{side:number;front:boolean;pivot:TT.Vector3;vertices:Vertex[]}[]=[];
  for(const side of [-1,1]){
    for(const front of [true,false]){
      const pivot=front?new T.Vector3(.49,-.04,side*.49):new T.Vector3(-1.02,.24,side*.30);
      const vertices:Vertex[]=[];
      for(let i=0;i<positions.count;i++){
        const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i),lateral=side*z;
        const weight=front
          ? frontWeight(x,y,lateral)
          : smooth(lateral,.23,.49)*(1-smooth(x,-1.17,-.92));
        if(weight<.002)continue;
        const point=new T.Vector3(x,y,z),normal=new T.Vector3().fromBufferAttribute(normals,i);
        const flex=front?clamp((lateral-.64)/.70,0,1):0;
        if(front){
          // Unbend the pose baked into the scan before adding the swimming stroke.
          point.y+=restLift(lateral)*weight;
          const near=lateral-.004,far=lateral+.004;
          const gradient=(restLift(far)*frontWeight(x,y,far)-restLift(near)*frontWeight(x,y,near))/.008;
          normal.set(normal.x,normal.y,normal.z-side*gradient*normal.y).normalize();
        }
        vertices.push({i,weight,flex,point,normal});
      }
      flippers.push({side,front,pivot,vertices});
    }
  }
  const point=new T.Vector3(),normal=new T.Vector3();
  const rotation=new T.Quaternion(),sweep=new T.Quaternion(),blend=new T.Quaternion();
  positions.setUsage(T.DynamicDrawUsage);
  normals.setUsage(T.DynamicDrawUsage);
  return (cycle:number)=>{
    for(const {side,front,pivot,vertices} of flippers){
      const phase=(cycle+(front?(side<0?.055:0):.26+side*.08))%1;
      const power=smooth(phase,.09,.54)-smooth(phase,.61,1);
      const lift=front?-.42+1.08*power:-.13+.28*power;
      const rake=front?.16-.48*power:.06-.23*power;
      const curl=front?.040-.083*power:0;
      rotation.setFromAxisAngle(rollAxis,side*lift);
      rotation.premultiply(sweep.setFromAxisAngle(sweepAxis,side*rake));
      for(const vertex of vertices){
        const turn=vertex.weight===1?rotation:blend.identity().slerp(rotation,vertex.weight);
        point.copy(vertex.point);
        point.y+=curl*vertex.flex**2;
        point.sub(pivot).applyQuaternion(turn).add(pivot);
        normal.copy(vertex.normal);
        normal.z-=side*normal.y*curl*vertex.flex*2/.70;
        normal.applyQuaternion(turn).normalize();
        positions.setXYZ(vertex.i,point.x,point.y,point.z);
        normals.setXYZ(vertex.i,normal.x,normal.y,normal.z);
      }
    }
    normals.needsUpdate=positions.needsUpdate=true;
  };
}
