import * as T from 'three';
import {decodeMeshDelta} from './mesh-delta';

export type PackedModel={data:string;vertices:number;colored:boolean;deltaIndices?:number;scales?:readonly number[]};

export function decodeAuditedGeometry(model:PackedModel) {
  const width=model.colored?3:2;
  const stride=6+width;
  const data=model.deltaIndices===undefined
    ?new DataView(Uint8Array.from(atob(model.data),character=>character.charCodeAt(0)).buffer)
    :decodeMeshDelta(model.data,model.vertices,stride,model.deltaIndices);
  const scales=model.scales??[16384,16384,16384,8192,8192,8192,16384,16384,16384];
  const positions=new Float32Array(model.vertices*3);
  const normals=new Float32Array(model.vertices*3);
  const detail=new Float32Array(model.vertices*width);
  for(let i=0;i<model.vertices;i++){
    const start=i*stride*2;
    for(let j=0;j<3;j++){
      positions[i*3+j]=data.getInt16(start+j*2,true)/scales[j];
      normals[i*3+j]=data.getInt16(start+(j+3)*2,true)/scales[j+3];
    }
    for(let j=0;j<width;j++)detail[i*width+j]=data.getInt16(start+(j+6)*2,true)/scales[j+6];
  }
  const end=model.vertices*stride*2;
  const indices=new Uint16Array((data.byteLength-end)/2);
  for(let i=0;i<indices.length;i++)indices[i]=data.getUint16(end+i*2,true);
  const mesh=new T.BufferGeometry();
  mesh.setAttribute('position',new T.BufferAttribute(positions,3));
  mesh.setAttribute('normal',new T.BufferAttribute(normals,3));
  mesh.setAttribute(model.colored?'color':'uv',new T.BufferAttribute(detail,width));
  mesh.setIndex(new T.BufferAttribute(indices,1));
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  return mesh;
}
