import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';

const smooth=T.MathUtils.smoothstep;
const rollAxis=new T.Vector3(1,0,0),sweepAxis=new T.Vector3(0,1,0);

export function turtleCycle(time:number) {
  return time*.61+.071*Math.sin(time*.24);
}

// Advance along the existing route faster on the power stroke, then coast into recovery.
export function turtleRouteTime(time:number,cycle:number) {
  return time-.112*Math.sin(cycle*Math.PI*2+.54);
}

export function rigTurtleFlippers(geometry:TT.BufferGeometry) {
  const positions=geometry.attributes.position as TT.BufferAttribute;
  const normals=geometry.attributes.normal as TT.BufferAttribute;
  type Vertex={i:number;weight:number;point:TT.Vector3;normal:TT.Vector3};
  const flippers:{side:number;front:boolean;pivot:TT.Vector3;vertices:Vertex[]}[]=[];
  for(const side of [-1,1]){
    for(const front of [true,false]){
      const pivot=front?new T.Vector3(.49,-.04,side*.49):new T.Vector3(-1.02,.24,side*.30);
      const vertices:Vertex[]=[];
      for(let i=0;i<positions.count;i++){
        const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i),lateral=side*z;
        const weight=front
          ? smooth(lateral,.44,.81)*smooth(x,.03,.27)*(1-smooth(x,.84,1.01))*(1-smooth(y,.07,.28))
          : smooth(lateral,.23,.49)*(1-smooth(x,-1.17,-.92));
        if(weight<.002)continue;
        vertices.push({i,weight,point:new T.Vector3(x,y,z),normal:new T.Vector3().fromBufferAttribute(normals,i)});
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
      const lift=front?-.82+1.10*power:-.13+.28*power;
      const rake=front?.18-.59*power:.06-.23*power;
      rotation.setFromAxisAngle(rollAxis,side*lift);
      rotation.premultiply(sweep.setFromAxisAngle(sweepAxis,side*rake));
      for(const vertex of vertices){
        const turn=vertex.weight===1?rotation:blend.identity().slerp(rotation,vertex.weight);
        point.copy(vertex.point).sub(pivot).applyQuaternion(turn).add(pivot);
        normal.copy(vertex.normal).applyQuaternion(turn);
        positions.setXYZ(vertex.i,point.x,point.y,point.z);
        normals.setXYZ(vertex.i,normal.x,normal.y,normal.z);
      }
    }
    normals.needsUpdate=positions.needsUpdate=true;
  };
}
