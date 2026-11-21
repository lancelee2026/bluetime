// Authoring only. Source: Poly Haven coast_land_rocks_02, CC0. No runtime model loader.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {MeshoptSimplifier} from '/tmp/blue-hour-art-tools/node_modules/meshoptimizer/index.js';
await MeshoptSimplifier.ready;
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),dir=resolve(root,'art-source/reef-scan');await mkdir(dir,{recursive:true});
const json=JSON.parse(await readFile(resolve(dir,'source.gltf'),'utf8')),bin=await readFile(resolve(dir,'source.bin'));
const get=id=>{const a=json.accessors[id],v=json.bufferViews[a.bufferView],T={5126:Float32Array,5125:Uint32Array,5123:Uint16Array}[a.componentType],n={SCALAR:1,VEC2:2,VEC3:3}[a.type],start=(v.byteOffset||0)+(a.byteOffset||0),copy=bin.subarray(start,start+a.count*n*T.BYTES_PER_ELEMENT).slice();return new T(copy.buffer,copy.byteOffset,a.count*n);};
const p=json.meshes[0].primitives[0],pos=get(p.attributes.POSITION),normal=get(p.attributes.NORMAL),uv=get(p.attributes.TEXCOORD_0),indices=new Uint32Array(get(p.indices));
const [lod,error]=MeshoptSimplifier.simplifyWithAttributes(indices,pos,3,uv,2,[.015,.015],null,2500*3,.025,['Regularize']);
const vertices=[],faces=[],map=new Map();for(const id of lod){if(!map.has(id)){map.set(id,map.size);for(const v of [...pos.slice(id*3,id*3+3),...normal.slice(id*3,id*3+3),...uv.slice(id*2,id*2+2)])vertices.push(+v.toFixed(5));}faces.push(map.get(id));}
await writeFile(resolve(root,'src/art/reef.ts'),`// Poly Haven CC0 coast_land_rocks_02. ${lod.length/3} faces. tools/prepare-reef.mjs\nexport const reefArt={vertices:${JSON.stringify(vertices)},indices:${JSON.stringify(faces)}};\n`);
await writeFile(resolve(dir,'source.gltf'),JSON.stringify(json,null,2));await writeFile(resolve(dir,'manifest.json'),JSON.stringify({source:'https://polyhaven.com/a/coast_land_rocks_02',license:'CC0',sourceFaces:indices.length/3,faces:lod.length/3,vertices:map.size,error},null,2));console.log({sourceFaces:indices.length/3,faces:lod.length/3,vertices:map.size,error});
