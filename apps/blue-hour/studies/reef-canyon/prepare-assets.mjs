// Authoring quantisation. Meshoptimizer is used offline, and stays out of the WebView.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptSimplifier } from '/tmp/blue-hour-art-tools/node_modules/meshoptimizer/index.js';

await MeshoptSimplifier.ready;
const directory=dirname(fileURLToPath(import.meta.url));
const app=resolve(directory,'../..');
const output=[], records=[];
const scales=[16384,16384,16384,8192,8192,8192,16384,16384];

function append(name, vertices, indices) {
  const remap=new Map(), packed=[], faces=[];
  for(const idx of indices){
    if(!remap.has(idx)){
      remap.set(idx,packed.length/8);
      for(let j=0;j<8;j++)packed.push(Math.round(vertices[idx*8+j]*scales[j]));
    }
    faces.push(remap.get(idx));
  }
  const data=Buffer.alloc((packed.length+faces.length)*2);
  packed.forEach((value,i)=>data.writeInt16LE(value,i*2));
  faces.forEach((value,i)=>data.writeUInt16LE(value,(packed.length+i)*2));
  output.push(`export const ${name}Art=${JSON.stringify({data:data.toString('base64'),vertices:remap.size,colored:false})};`);
  records.push({ name, vertices:remap.size, faces:faces.length/3, positionStepMetres:1/16384, normalStep:1/8192, uvStep:1/16384 });
}

for(const name of ['turtle','fish','brain','acropora']){
  const text=await readFile(resolve(app,'src/art/'+name+'.ts'),'utf8');
  const start=text.indexOf('={')+1,end=text.indexOf('};',start)+1;
  const { vertices, indices }=JSON.parse(text.slice(start,end).replace(/([{,])\s*(vertices|indices)\s*:/g,'$1"$2":'));
  append(name,vertices,indices);
  if(name==='brain'||name==='acropora'){
    const attrs=new Float32Array(vertices.length/8*2);
    for(let i=0;i<vertices.length/8;i++)attrs.set(vertices.slice(i*8+6,i*8+8),i*2);
    const [lod]=MeshoptSimplifier.simplifyWithAttributes(
      new Uint32Array(indices),new Float32Array(vertices),8,attrs,2,[.10,.10],null,1900*3,.042,['Regularize','Permissive']);
    append(name+'Far',vertices,lod);
  }
}
await writeFile(resolve(directory,'assets.ts'),'// Derived from documented CC0 meshes. Quantised little-endian geometry.\n'+output.join('\n')+'\n');
await writeFile(resolve(directory,'ASSET_PROCESSING.json'),JSON.stringify(records,null,2)+'\n');
console.log(records);
