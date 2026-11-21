import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as T from '../../../node_modules/three/build/three.module.js';
import { MeshoptSimplifier } from '/tmp/blue-hour-art-tools/node_modules/meshoptimizer/index.js';
import createXAtlas from '/tmp/blue-hour-art-tools/node_modules/xatlas-wasm/dist/index.mjs';

const study=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const temp=await mkdtemp(resolve(tmpdir(),'blue-hour-scans-'));
const textures=resolve(study,'wildlife-textures');
const catalog=JSON.parse(await readFile(resolve(study,'../../art-source/AUDITED_ASSET_SOURCES.json'),'utf8'));
const sourceCache=process.argv[2];
const only=new Set(process.argv.slice(3));
const specs={
  star:{length:.76,faces:8200,textureSize:2048,rooted:true,excludeChart:true,tolerance:.010,normalMatch:.048},
  scallop:{length:.47,faces:2900,benthic:1,rotation:[Math.PI/2,0,0]},
  cucumber:{length:.88,faces:6500,benthic:2,excludeChart:true,tolerance:.015,normalMatch:.035},
  herring:{length:1.08,faces:1020,rotation:[0,Math.PI,0],excludeChart:true},
  tang:{length:1.08,faces:5600},
  butterfly:{length:1.08,faces:3688,rotation:[0,Math.PI,0]},
  crab:{length:.66,faces:5400,textureSize:768,rooted:true,excludeChart:true,rawOrientation:true,rotation:[-Math.PI/2,0,0],tolerance:.009,normalMatch:.028},
  urchin:{length:.27,faces:10500,textureSize:2048,rooted:true,tolerance:.010},
  wreck:{length:1.67,faces:15400,textureSize:2048,rooted:true,tolerance:.005,wreckCrop:true},
  branching:{length:1.18,faces:10500,farFaces:1900,textureSize:2048,rooted:true,excludeMaterial:1,tolerance:.018,normalMatch:.020},
  massive:{length:1.11,faces:8200,farFaces:1450,textureSize:2048,rooted:true,tolerance:.016,normalMatch:.024},
  abalone:{length:.23,faces:8200,textureSize:2048,rooted:true,rotation:[Math.PI,0,0],excludeChart:true,rawOrientation:true,tolerance:.009},
};
const geometry=[], results=[], benthicTiles=[];
const offsets={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const components={5121:[1,'readUInt8',255],5123:[2,'readUInt16LE',65535],5125:[4,'readUInt32LE',4294967295],5126:[4,'readFloatLE',1]};

function sourceGlb(bytes){
  if(bytes.toString('ascii',0,4)!=='glTF'||bytes.readUInt32LE(8)!==bytes.length)throw Error('Invalid source GLB');
  const length=bytes.readUInt32LE(12), json=JSON.parse(bytes.toString('utf8',20,20+length));
  const bin=bytes.subarray(28+length);
  const view=i=>{const v=json.bufferViews[i];return bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength);};
  const read=i=>{
    const a=json.accessors[i], width=offsets[a.type], [unit,method,max]=components[a.componentType];
    const buffer=view(a.bufferView), stride=json.bufferViews[a.bufferView].byteStride||width*unit, data=new Float32Array(a.count*width);
    for(let n=0;n<a.count;n++)for(let c=0;c<width;c++)data[n*width+c]=buffer[method]((a.byteOffset||0)+n*stride+c*unit)/(a.normalized?max:1);
    return {data,width,count:a.count};
  };
  return {json,view,read};
}

function collect({json,read},spec){
  const parts=[];
  const visit=(i,parent)=>{
    const node=json.nodes[i];
    const matrix=node.matrix?new T.Matrix4().fromArray(node.matrix):new T.Matrix4().compose(
      new T.Vector3(...(node.translation??[0,0,0])),new T.Quaternion(...(node.rotation??[0,0,0,1])),
      new T.Vector3(...(node.scale??[1,1,1])));
    matrix.premultiply(parent);
    if(node.mesh!==undefined)for(const p of json.meshes[node.mesh].primitives){
      if(p.material===(spec.excludeChart?0:spec.excludeMaterial))continue;
      const position=read(p.attributes.POSITION);
      const normal=read(p.attributes.NORMAL).data;
      const coordIndex=p.attributes.TEXCOORD_0??p.attributes.COLOR_0;
      const coord=read(coordIndex);
      const bounds=json.accessors[coordIndex];
      const material=json.materials[p.material];
      const base=material.pbrMetallicRoughness.baseColorTexture;
      const sampler=json.samplers?.[json.textures[base?.index]?.sampler];
      // Some scans place a separate texture in a repeating integer UV tile.
      // Bring whole repeated tiles into the local unit square before stacking them.
      const uvOffset=[sampler?.wrapS,sampler?.wrapT].map((wrap,axis)=>{
        if(p.attributes.TEXCOORD_0===undefined||(wrap!==undefined&&wrap!==10497))return 0;
        const min=bounds.min?.[axis]??0, max=bounds.max?.[axis]??1, start=Math.floor(min);
        return max<=start+1?start:0;
      });
      const triangles=p.indices===undefined?Uint32Array.from({length:position.count},(_,j)=>j):new Uint32Array(read(p.indices).data);
      parts.push({position:position.data,normal,coord,uvOffset,triangles,matrix:spec.rawOrientation?new T.Matrix4():matrix,material:p.material});
    }
    for(const child of node.children??[])visit(child,matrix);
  };
  for(const node of json.scenes[json.scene??0].nodes)visit(node,new T.Matrix4());
  return parts;
}
// Boat outline traced on the top view of the original Point Reyes scan.
const hullOutline=[[112,346],[122,322],[145,296],[176,275],[226,246],[276,210],
  [319,183],[362,174],[407,163],[456,146],[494,152],[516,170],[519,197],
  [498,221],[466,241],[424,268],[369,298],[321,324],[267,349],[217,367],
  [175,378],[135,380],[112,365]];
const scanCenter=new T.Vector3(-3.60548353,1.08284287,2.4961235);
const scanAxis=new T.Vector3(.001,1,.001).normalize();
const screenRight=new T.Vector3(0,1,0).cross(scanAxis).normalize();
const screenUp=scanAxis.clone().cross(screenRight).normalize();
const scanSize=43.139344;
function inHull(p){
  const screenX=315+p.dot(screenRight)*630/(.86*scanSize);
  const screenY=270-p.dot(screenUp)*540/(.74*scanSize);
  let inside=false;
  for(let i=0,j=hullOutline.length-1;i<hullOutline.length;j=i++){
    const [ax,ay]=hullOutline[i],[bx,by]=hullOutline[j];
    if((ay>screenY)!==(by>screenY)&&screenX<(bx-ax)*(screenY-ay)/(by-ay)+ax)inside=!inside;
  }
  return inside;
}
// Strip the photographed beach and its shadow. The game supplies the seabed.
function wreckGround(x,z){
  // Fit to the exposed shoreline points on both sides of the hull.
  return -.780-.250*x-.0853*z-.01153*x*z-.02955*x*x-.00787*z*z;
}

function weld(parts,vertexColor,materials,spec){
  const positions=[], normals=[], attribute=[], indices=[], welded=new Map();
  const pose=new T.Matrix4().makeRotationFromEuler(new T.Euler(...(spec.rotation??[0,0,0])));
  const point=new T.Vector3(), n=new T.Vector3(), face=new T.Vector3(), bounds=new T.Box3();
  for(const part of parts){
    const matrix=new T.Matrix4().multiplyMatrices(pose,part.matrix);
    const normalMatrix=new T.Matrix3().getNormalMatrix(matrix), remap=new Uint32Array(part.position.length/3);
    const offset=materials.indexOf(part.material), slots=materials.length;
    for(let i=0;i<remap.length;i++){
      point.fromArray(part.position,i*3).applyMatrix4(matrix);
      n.fromArray(part.normal,i*3).applyNormalMatrix(normalMatrix);
      const a=Array.from(part.coord.data.subarray(i*part.coord.width,(i+1)*part.coord.width)).slice(0,vertexColor?3:2);
      if(!vertexColor){
        a[0]=(Math.max(.0025,Math.min(.9975,a[0]-part.uvOffset[0]))+offset)/slots;
        a[1]=Math.max(.0025,Math.min(.9975,a[1]-part.uvOffset[1]));
      }
      const key=[point.x,point.y,point.z,...a].map(v=>Math.round(v*100000)).join(',');
      let index=welded.get(key);
      if(index===undefined){
        index=positions.length/3;
        welded.set(key,index);
        positions.push(point.x,point.y,point.z);
        normals.push(n.x,n.y,n.z);
        attribute.push(...a);
        if(!spec.wreckCrop)bounds.expandByPoint(point);
      }
      remap[i]=index;
    }
    for(let i=0;i<part.triangles.length;i+=3){
      const a=remap[part.triangles[i]],b=remap[part.triangles[i+1]],c=remap[part.triangles[i+2]];
      if(a===b||b===c||a===c)continue;
      if(spec.wreckCrop){
        face.fromArray(positions,a*3).add(point.fromArray(positions,b*3))
          .add(point.fromArray(positions,c*3)).multiplyScalar(1/3);
        if(face.y<wreckGround(face.x,face.z)+.46||!inHull(face.sub(scanCenter)))continue;
      }
      indices.push(a,b,c);
    }
  }
  if(spec.wreckCrop){
    for(let i=0;i<positions.length;i+=3)positions[i+1]-=wreckGround(positions[i],positions[i+2]);
    for(const index of new Set(indices))bounds.expandByPoint(point.fromArray(positions,index*3));
  }
  const center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
  const scale=spec.length/Math.max(size.x,size.z);
  if(spec.benthic!==undefined||spec.rooted)center.y=bounds.min.y;
  for(let i=0;i<positions.length;i+=3){
    positions[i]=(positions[i]-center.x)*scale;
    positions[i+1]=(positions[i+1]-center.y)*scale;
    positions[i+2]=(positions[i+2]-center.z)*scale;
  }
  return {positions:Float32Array.from(positions),normals:Float32Array.from(normals),
    attribute:Float32Array.from(attribute),indices:Uint32Array.from(indices)};
}
function pack(name,model,sourceFaces,vertexColor){
  const width=vertexColor?3:2;
  const remap=new Map(), values=[], faces=[];
  for(const index of model.indices){
    if(!remap.has(index)){
      remap.set(index,remap.size);
      const at=index*3, c=index*width;
      for(let j=0;j<3;j++) values.push(Math.round(model.positions[at+j]*16384));
      for(let j=0;j<3;j++) values.push(Math.round(model.normals[at+j]*8192));
      for(let j=0;j<width;j++) values.push(Math.round(model.attribute[c+j]*16384));
    }
    faces.push(remap.get(index));
  }
  if(remap.size>65535)throw Error('Too many vertices in '+name);
  const out=Buffer.alloc((values.length+faces.length)*2);
  values.forEach((v,i)=>out.writeInt16LE(v,i*2));
  faces.forEach((v,i)=>out.writeUInt16LE(v,(values.length+i)*2));
  geometry.push('  '+name+':'+JSON.stringify({data:out.toString('base64'),vertices:remap.size,colored:vertexColor})+',');
  results.push({name,sourceFaces,triangles:faces.length/3,vertices:remap.size});
}

function convert(args){
  execFileSync('ffmpeg',['-y','-loglevel','error','-filter_complex_threads','1',...args]);
}
async function unpackTexture(gltf,slot,file){
  const texture=gltf.json.textures[slot.index];
  const image=gltf.json.images[texture.source??texture.extensions.EXT_texture_webp.source];
  await writeFile(file,gltf.view(image.bufferView));
}
async function colors(name,gltf,materials,spec){
  if(name==='tang'){
    const material=gltf.json.materials[materials[0]],image=resolve(temp,'tang.webp');
    await unpackTexture(gltf,material.pbrMetallicRoughness.baseColorTexture,image);
    convert(['-i',image,'-vf','scale=512:512:flags=lanczos','-frames:v','1',resolve(textures,'tang-color.png')]);
    return;
  }
  const files=[];
  for(const id of materials){
    const material=gltf.json.materials[id];
    const source=resolve(temp,name+'-'+id+(name==='butterfly'?'.png':'.jpg'));
    await unpackTexture(gltf,material.pbrMetallicRoughness.baseColorTexture,source);
    files.push(source);
    if(name==='butterfly'){
      const normal=resolve(temp,'butterfly-normal.png');
      await unpackTexture(gltf,material.normalTexture,normal);
      convert(['-i',normal,'-vf','scale=512:512:flags=lanczos','-frames:v','1','-q:v','3',resolve(textures,'butterfly-normal.jpg')]);
    }
  }
  if(name==='butterfly'){
    convert(['-i',files[0],'-vf','scale=512:512:flags=lanczos','-frames:v','1',resolve(textures,'butterfly-color.png')]);
    return;
  }
  const h=spec.textureSize??1536, w=h;
  const output=resolve(temp,name+'-original.png');
  const filters=files.map((_,i)=>'['+i+':v]scale='+w+':'+h+':flags=lanczos,format=rgb24[c'+i+']').join(';');
  const stack=files.length>1?';'+files.map((_,i)=>'[c'+i+']').join('')+'hstack=inputs='+files.length+'[out]':'';
  convert([...files.flatMap(file=>['-i',file]),'-filter_complex',filters+stack,'-map',stack?'[out]':'[c0]',
    '-frames:v','1','-q:v','3',output]);
  return output;
}

function geometryWithoutSeams(model,targetFaces,tolerance){
  const points=new Map(), remap=new Uint32Array(model.positions.length/3), welded=[];
  for(let i=0;i<remap.length;i++){
    const p=model.positions.subarray(i*3,i*3+3);
    const key=Array.from(p,v=>Math.round(v*65536)).join(',');
    if(!points.has(key)){points.set(key,welded.length/3);welded.push(...p);}
    remap[i]=points.get(key);
  }
  const source=[];
  for(let i=0;i<model.indices.length;i+=3){
    const a=remap[model.indices[i]],b=remap[model.indices[i+1]],c=remap[model.indices[i+2]];
    if(a!==b&&b!==c&&a!==c)source.push(a,b,c);
  }
  const pointsArray=new Float32Array(welded);
  const [lod]=MeshoptSimplifier.simplify(new Uint32Array(source),pointsArray,3,targetFaces*3,tolerance??.055,['RegularizeLight','Prune']);
  const used=new Map(),positions=[],indices=new Uint32Array(lod.length);
  for(let j=0;j<lod.length;j++){
    const i=lod[j];
    if(!used.has(i)){used.set(i,positions.length/3);positions.push(...pointsArray.subarray(i*3,i*3+3));}
    indices[j]=used.get(i);
  }
  const mesh=new T.BufferGeometry();
  mesh.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  mesh.setIndex(new T.BufferAttribute(indices,1));
  mesh.computeVertexNormals();
  const data={positions:mesh.attributes.position.array,normals:mesh.attributes.normal.array,indices};
  mesh.dispose();
  return data;
}

async function rebake(xatlas,name,source,spec,sourceColor){
  const low=geometryWithoutSeams(source,spec.faces,spec.tolerance),atlas=xatlas.createAtlas();
  const output=resolve(temp,name+'-baked.png'), job=resolve(temp,name+'-bake');
  await mkdir(job);
  let packed,width,height;
  try{
    const result=atlas.addMesh(low);
    if(result!==0)throw Error(xatlas.addMeshErrorString(result));
    atlas.generate({fixWinding:true,maxIterations:2},{resolution:spec.textureSize??(name==='herring'?640:1024),padding:spec.textureSize?8:5});
    width=atlas.width;height=atlas.height;
    if(atlas.atlasCount!==1)throw Error('Expected one texture atlas for '+name);
    const mesh=atlas.getMesh(0),positions=[],normals=[],uv=[];
    for(const v of mesh.vertices){
      positions.push(...low.positions.subarray(v.xref*3,v.xref*3+3));
      normals.push(...low.normals.subarray(v.xref*3,v.xref*3+3));
      uv.push(...v.uv);
    }
    packed={positions:Float32Array.from(positions),normals:Float32Array.from(normals),
      uv:Float32Array.from(uv),indices:new Uint32Array(mesh.indices)};
  }finally{atlas.destroy();}
  const arrays={'source-pos':source.positions,'source-norm':source.normals,'source-uv':source.attribute,...packed};
  await Promise.all(Object.entries(arrays).map(([key,array])=>
    writeFile(resolve(job,key+'.bin'),Buffer.from(array.buffer,array.byteOffset,array.byteLength))));
  await writeFile(resolve(job,'layout.json'),JSON.stringify({width,height,source:sourceColor,output,normalMatch:spec.normalMatch}));
  execFileSync('python3',[resolve(study,'authoring/bake-scan-color.py'),job],{stdio:'inherit'});
  const attribute=packed.uv.map((value,i)=>{
    const coord=value/(i%2===0?width:height);
    if(spec.benthic===undefined)return coord;
    const cell=i%2===0?spec.benthic%2:Math.floor(spec.benthic/2);
    return (coord+cell)/2;
  });
  if(spec.textureSize){
    convert(['-i',output,'-vf','scale='+spec.textureSize+':'+spec.textureSize+':flags=lanczos','-frames:v','1','-pix_fmt','yuvj444p','-q:v','4',resolve(textures,name+'-color.jpg')]);
  }else if(spec.benthic===undefined){
    convert(['-i',output,'-vf','scale=512:512:flags=lanczos','-frames:v','1','-q:v','5',resolve(textures,'herring-color.jpg')]);
  }else{
    const tile=resolve(temp,name+'-tile.png');
    convert(['-i',output,'-vf','scale=1024:1024:flags=lanczos','-frames:v','1',tile]);
    benthicTiles[spec.benthic]=tile;
  }
  return {...packed,attribute};
}

const [xatlas]=await Promise.all([createXAtlas(),MeshoptSimplifier.ready,mkdir(textures,{recursive:true})]);
try{
  for(const name of only){
    if(!specs[name])throw Error('Unknown audited asset '+name);
  }
  const benthicSpecs=Object.entries(specs).filter(([,spec])=>spec.benthic!==undefined);
  if(benthicSpecs.some(([name])=>only.has(name))){
    for(const [name] of benthicSpecs)only.add(name);
  }
  for(const [name,spec] of Object.entries(specs)){
    if(only.size&&!only.has(name))continue;
    const source=catalog[name];
    const input=sourceCache?await readFile(resolve(sourceCache,'bh-'+name+'.glb')):Buffer.from(await (await fetch(source.download)).arrayBuffer());
    if(createHash('sha256').update(input).digest('hex')!==source.sha256)throw Error('Source checksum differs for '+name);
    const gltf=sourceGlb(input),parts=collect(gltf,spec), materials=[...new Set(parts.map(p=>p.material))];
    const model=weld(parts,false,materials,spec);
    const sourceColor=await colors(name,gltf,materials,spec);
    let mesh=sourceColor?await rebake(xatlas,name,model,spec,sourceColor):model;
    if(name==='tang'){
      const [indices]=MeshoptSimplifier.simplifyWithAttributes(model.indices,model.positions,3,model.attribute,2,
        [.55,.55],null,spec.faces*3,.016,['RegularizeLight']);
      mesh={...model,indices};
    }
    pack(name,mesh,model.indices.length/3,false);
    if(spec.farFaces){
      const [indices]=MeshoptSimplifier.simplifyWithAttributes(mesh.indices,mesh.positions,3,mesh.attribute,2,
        [.5,.5],null,spec.farFaces*3,.24,['RegularizeLight','Prune']);
      pack(name+'Far',{...mesh,indices},model.indices.length/3,false);
    }
  }
  const modelFile=resolve(study,'audited-models.ts');
  const statsFile=resolve(study,'AUDITED_MODELS.json');
  if(only.size){
    const replaced=new Set(results.map(entry=>entry.name));
    const oldGeometry=(await readFile(modelFile,'utf8')).split('\n')
      .filter(line=>/^  \w+:/.test(line)&&!replaced.has(line.trimStart().split(':')[0]));
    const oldResults=JSON.parse(await readFile(statsFile,'utf8')).filter(entry=>!replaced.has(entry.name));
    geometry.unshift(...oldGeometry);
    results.unshift(...oldResults);
  }
  if(benthicTiles.length){
    convert(['-f','lavfi','-i','color=0x7a6655:s=1024x1024','-i',benthicTiles[1],'-i',benthicTiles[2],
      '-filter_complex','[0:v][1:v][2:v][0:v]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0[out]',
      '-map','[out]','-frames:v','1','-q:v','3',resolve(textures,'benthic-color.jpg')]);
  }
  await writeFile(modelFile,'// Generated by authoring/prepare-audited-art.mjs. Interleaved little-endian geometry.\nexport const auditedModels={\n'+geometry.join('\n')+'\n};\n');
  await writeFile(statsFile,JSON.stringify(results,null,2)+'\n');
  console.table(results);
}finally{
  await rm(temp,{recursive:true,force:true});
}
