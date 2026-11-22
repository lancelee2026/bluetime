import {rebuildArmSections} from './octopus-arm-sections.mjs';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {PNG} from 'pngjs';
import * as T from '../../../node_modules/three/build/three.module.js';
import {MeshoptSimplifier} from '/tmp/blue-hour-art-tools/node_modules/meshoptimizer/index.js';

const study=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const source=JSON.parse(await readFile(resolve(study,'OCTOPUS_ASSET.json'),'utf8'));
const input=process.argv[2]?await readFile(process.argv[2]):
  Buffer.from(await (await fetch(source.download)).arrayBuffer());
if(createHash('sha256').update(input).digest('hex')!==source.sha256)throw Error('Octopus source checksum differs');
const size=input.readUInt32LE(12);
const asset=JSON.parse(input.toString('utf8',20,20+size));
const binary=input.subarray(28+size);
const view=index=>{
  const v=asset.bufferViews[index];
  return binary.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);
};
function accessor(index){
  const a=asset.accessors[index],width={SCALAR:1,VEC2:2,VEC3:3}[a.type];
  const [bytes,method]={5126:[4,'readFloatLE'],5123:[2,'readUInt16LE'],5125:[4,'readUInt32LE']}[a.componentType];
  const stride=asset.bufferViews[a.bufferView].byteStride??width*bytes;
  const data=view(a.bufferView);
  return Array.from({length:a.count*width},(_,i)=>data[method]((a.byteOffset??0)+Math.floor(i/width)*stride+(i%width)*bytes));
}
const textures=new Map();
function colorMap(material){
  if(!textures.has(material)){
    const tex=asset.materials[material].pbrMetallicRoughness.baseColorTexture.index;
    textures.set(material,PNG.sync.read(view(asset.images[asset.textures[tex].source].bufferView)));
  }
  return textures.get(material);
}
const root=asset.nodes.find(n=>n.name==='Octopus');
const sizeInGame=1.58;
const orient=new T.Matrix4().makeRotationY(-Math.PI/2);
const transform=new T.Matrix4(),normalTransform=new T.Matrix3();
const temp=new T.Vector3(),color=new T.Color();
function part(node){
  const primitive=asset.meshes[node.mesh].primitives[0];
  const {POSITION,NORMAL,TEXCOORD_0}=primitive.attributes;
  const position=accessor(POSITION),normal=accessor(NORMAL),uv=accessor(TEXCOORD_0);
  const map=colorMap(primitive.material),colors=[];
  transform.compose(new T.Vector3(...(node.translation??[0,0,0])),new T.Quaternion(...(node.rotation??[0,0,0,1])),
    new T.Vector3(...(node.scale??[1,1,1])));
  normalTransform.getNormalMatrix(new T.Matrix4().multiplyMatrices(orient,transform));
  for(let i=0;i<position.length;i+=3){
    temp.fromArray(position,i).applyMatrix4(transform);
    temp.y+=root.translation[1];
    temp.applyMatrix4(orient).multiplyScalar(sizeInGame).toArray(position,i);
    temp.fromArray(normal,i).applyNormalMatrix(normalTransform).toArray(normal,i);
    const at=(u,v)=>((Math.min(map.height-1,Math.max(0,v))*map.width+Math.min(map.width-1,Math.max(0,u)))*4);
    const x=uv[i/3*2]*map.width-.5,y=uv[i/3*2+1]*map.height-.5,xx=Math.floor(x),yy=Math.floor(y);
    const fx=x-xx,fy=y-yy;
    const p00=at(xx,yy),p10=at(xx+1,yy),p01=at(xx,yy+1),p11=at(xx+1,yy+1);
    const shade=[0,1,2].map(c=>T.MathUtils.lerp(
      T.MathUtils.lerp(map.data[p00+c],map.data[p10+c],fx),
      T.MathUtils.lerp(map.data[p01+c],map.data[p11+c],fx),fy)/255);
    color.setRGB(...shade,T.SRGBColorSpace);
    if(primitive.material===2)color.multiplyScalar(.63);
    if(node.name.startsWith('Convex octopus eye'))color.multiply(new T.Color(.62,.43,.28));
    colors.push(color.r,color.g,color.b);
  }
  return {position,normal,colors,indices:accessor(primitive.indices)};
}

function pack(parts,triangleBudget){
  const p=[],n=[],c=[],indices=[],seen=new Map(),counts=[];
  for(const {position,normal,colors,indices:faces} of parts){
    const map=[];
    for(let i=0;i<position.length;i+=3){
      const key=position.slice(i,i+3).map(x=>Math.round(x*200000)).join(',');
      let point=seen.get(key);
      if(point===undefined){
        point=p.length/3;seen.set(key,point);
        p.push(...position.slice(i,i+3));n.push(0,0,0);c.push(0,0,0);counts.push(0);
      }
      for(let j=0;j<3;j++){n[point*3+j]+=normal[i+j];c[point*3+j]+=colors[i+j];}
      counts[point]++;
      map.push(point);
    }
    for(let i=0;i<faces.length;i+=3){
      const a=map[faces[i]],b=map[faces[i+1]],cc=map[faces[i+2]];
      if(a!==b&&b!==cc&&a!==cc)indices.push(a,b,cc);
    }
  }
  for(let i=0;i<p.length;i+=3){
    temp.fromArray(n,i).normalize().toArray(n,i);
    for(let j=0;j<3;j++)c[i+j]/=counts[i/3];
  }
  const [retained]=MeshoptSimplifier.simplify(new Uint32Array(indices),new Float32Array(p),3,triangleBudget*3,.006,
    ['RegularizeLight']);
  const compact=[],mapping=new Map(),draw=[];
  const scales=[25000,25000,25000,511,511,511,255,255,255];
  for(const original of retained){
    let id=mapping.get(original);
    if(id===undefined){
      id=mapping.size;mapping.set(original,id);
      const i=original*3;
      const data=[...p.slice(i,i+3),...n.slice(i,i+3),...c.slice(i,i+3)];
      compact.push(...data.map((value,channel)=>Math.round(value*scales[channel])));
    }
    draw.push(id);
  }
  const buf=Buffer.alloc(2*(compact.length+draw.length));
  compact.forEach((value,i)=>buf.writeInt16LE(value,i*2));
  draw.forEach((value,i)=>buf.writeUInt16LE(value,(compact.length+i)*2));
  return {vertices:mapping.size,triangles:draw.length/3,colored:true,scales,data:buf.toString('base64')};
}

const skinNode=asset.nodes.find(n=>n.name.startsWith('Continuous anatomical skin'));
const details=asset.nodes.filter(n=>/^(Convex octopus eye|Horizontal bar pupil|Recessed siphon)/.test(n.name));
await MeshoptSimplifier.ready;
const landmarks=pack(details.map(part),620);

const suckers=asset.nodes.filter(n=>n.name.startsWith('Closed recessed sucker'));
if(suckers.length!==384)throw Error('Unexpected source anatomy');
function cupCenter(node){
  const coordinates=part(node).position,bounds=new T.Box3();
  for(let i=0;i<coordinates.length;i+=3)bounds.expandByPoint(temp.fromArray(coordinates,i));
  return bounds.getCenter(new T.Vector3());
}
const arms=[];
for(let a=0;a<8;a++){
  const cups=Array.from({length:24},(_,j)=>{
    const left=cupCenter(suckers[a*48+j*2]),right=cupCenter(suckers[a*48+j*2+1]);
    return {left,right,mid:left.clone().lerp(right,.5)};
  });
  let lastNormal=new T.Vector3(0,-1,0);
  arms.push(cups.map(({left,right,mid},j)=>{
    const across=right.clone().sub(left);
    const tangent=cups[Math.min(23,j+1)].mid.clone().sub(cups[Math.max(0,j-1)].mid).normalize();
    const outward=tangent.cross(across).normalize();
    if(outward.dot(lastNormal)<0)outward.negate();
    lastNormal=outward;
    const width=across.length();
    const core=mid.clone().addScaledVector(outward,-width*.55);
    return [...core.toArray(),...mid.toArray(),...outward.toArray(),...across.toArray(),width*.39]
      .map(value=>Number(value.toFixed(4)));
  }));
}
const model=pack([rebuildArmSections(part(skinNode),arms)],7700);
await writeFile(resolve(study,'octopus-asset.ts'),
  '// Generated by authoring/prepare-octopus.mjs. See OCTOPUS_ASSET.json.\n'+
  'export const octopusModel='+JSON.stringify(model)+';\n'+
  'export const octopusLandmarks='+JSON.stringify(landmarks)+';\n'+
  'export const octopusArms='+JSON.stringify(arms)+';\n');
console.log({skinVertices:model.vertices,skinTriangles:model.triangles,featureTriangles:landmarks.triangles});
