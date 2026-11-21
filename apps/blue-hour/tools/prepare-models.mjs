// Build-time only. npm install --prefix /tmp/blue-hour-art-tools --cache /tmp/blue-hour-npm-cache meshoptimizer
// No model loader, meshoptimizer or WASM is shipped to the WebView.
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { resolve,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptSimplifier } from '/tmp/blue-hour-art-tools/node_modules/meshoptimizer/index.js';
await MeshoptSimplifier.ready;
const app=resolve(dirname(fileURLToPath(import.meta.url)),'..');await mkdir(resolve(app,'src/art'),{recursive:true});await mkdir(resolve(app,'art-source/models'),{recursive:true});
const records=[];
for(const [name,target,length] of [['turtle',9000,3.2],['whale',18000,22],['fish',1000,1.1]]){
 const file=await readFile(resolve(app,'art-source/models/'+name+'.glb'));const n=file.readUInt32LE(12),json=JSON.parse(file.toString('utf8',20,20+n)),binary=file.subarray(28+n);
 if(file.readUInt32LE(8)!==file.length)throw Error('Incomplete source '+name);
 const primitive=json.meshes[0].primitives[0];
 const accessor=(id)=>{const a=json.accessors[id],v=json.bufferViews[a.bufferView],types={5126:Float32Array,5125:Uint32Array,5123:Uint16Array},width={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],T=types[a.componentType],offset=(v.byteOffset||0)+(a.byteOffset||0);if(v.byteStride)throw Error('Strided input needs explicit conversion');const bytes=binary.slice(offset,offset+a.count*width*T.BYTES_PER_ELEMENT);return new T(bytes.buffer,bytes.byteOffset,a.count*width).slice();};
 const positions=accessor(primitive.attributes.POSITION),normal=accessor(primitive.attributes.NORMAL),uv=accessor(primitive.attributes.TEXCOORD_0),indices=new Uint32Array(accessor(primitive.indices));
 const [lod,error]=MeshoptSimplifier.simplifyWithAttributes(indices,positions,3,uv,2,[.03,.03],null,target*3,.04,['Regularize']);
 const lodJson=JSON.parse(JSON.stringify(json));const lodBytes=Buffer.from(lod.buffer,lod.byteOffset,lod.byteLength);const lodBinary=Buffer.concat([binary,lodBytes]);lodJson.bufferViews.push({buffer:0,byteOffset:binary.length,byteLength:lodBytes.length});lodJson.accessors.push({bufferView:lodJson.bufferViews.length-1,componentType:5125,count:lod.length,type:'SCALAR'});lodJson.meshes[0].primitives[0].indices=lodJson.accessors.length-1;lodJson.buffers[0].byteLength=lodBinary.length;let jb=Buffer.from(JSON.stringify(lodJson));jb=Buffer.concat([jb,Buffer.alloc((4-jb.length%4)%4,32)]);const header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+jb.length+lodBinary.length,8);header.writeUInt32LE(jb.length,12);header.write('JSON',16);const bh=Buffer.alloc(8);bh.writeUInt32LE(lodBinary.length,0);bh.write('BIN\0',4);await writeFile('/tmp/blue-hour-inspector/'+name+'-lod.glb',Buffer.concat([header,jb,bh,lodBinary]));
 const map=new Map(),verts=[],faces=[];let min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let i=0;i<positions.length;i++) {min[i%3]=Math.min(min[i%3],positions[i]);max[i%3]=Math.max(max[i%3],positions[i]);}
 const center=min.map((v,i)=>(v+max[i])/2),scale=length/(max[2]-min[2]);
 // +X is the direction of travel in the game. Source orientation is reviewed in the real camera.
 const orient=1;
 for(const old of lod){if(!map.has(old)){map.set(old,map.size);const x=(positions[old*3]-center[0])*scale,y=(positions[old*3+1]-center[1])*scale,z=(positions[old*3+2]-center[2])*scale;verts.push(+((z*orient).toFixed(5)),+(y.toFixed(5)),+((-x*orient).toFixed(5)),+(normal[old*3+2]*orient).toFixed(5),+normal[old*3+1].toFixed(5),+(-normal[old*3]*orient).toFixed(5),+uv[old*2].toFixed(6),+uv[old*2+1].toFixed(6));}faces.push(map.get(old));}
 const source=`// Grab3D CC0-1.0; processed by tools/prepare-models.mjs. ${lod.length/3} triangles, ${map.size} vertices.\nexport const ${name}Art={vertices:${JSON.stringify(verts)},indices:${JSON.stringify(faces)}};\n`;
 await writeFile(resolve(app,'src/art/'+name+'.ts'),source);await writeFile(resolve(app,'art-source/models/'+name+'.gltf-source.json'),JSON.stringify(json,null,2));
 for(let i=0;i<json.images.length;i++){const v=json.bufferViews[json.images[i].bufferView];await writeFile(resolve(app,`art-source/models/${name}-${i}.jpg`),binary.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength));}
 records.push({name,sourceTriangles:indices.length/3,triangles:lod.length/3,vertices:map.size,error,sourceBytes:file.length,sourceLicense:json.nodes[0].extras?.license||'CC0-1.0',canonicalLength:length,orientation:orient});
}
await writeFile(resolve(app,'art-source/models/manifest.json'),JSON.stringify(records,null,2));console.log(records);
