import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as T from '../../../node_modules/three/build/three.module.js';
import { Octree } from '../../../node_modules/three/examples/jsm/math/Octree.js';

const here = dirname(fileURLToPath(import.meta.url));
const cache = process.argv[2];
if (!cache) throw Error('Pass a directory for source downloads');
const assets = {
  rock_face_03: {name:'reef-stone',relief:'2k'},
  sand_03: {name:'reef-sand',relief:'2k'},
  weathered_peeling_timber: {name:'wreck-timber',relief:'1k'},
  namaqualand_boulder_02: null,
  rock_07: null,
};
const directory = resolve(here, '../material-textures');
await Promise.all([mkdir(cache, {recursive:true}), mkdir(directory, {recursive:true})]);

async function readSource(asset, name, file) {
  const path = resolve(cache, asset + '-' + name);
  let bytes = await readFile(path).catch(() => null);
  const md5 = buffer => createHash('md5').update(buffer).digest('hex');
  if (!bytes || md5(bytes) !== file.md5) {
    execFileSync('curl', ['-fLsS', file.url, '-o', path]);
    bytes = await readFile(path);
  }
  if (md5(bytes) !== file.md5) throw Error('Poly Haven checksum mismatch: ' + name);
  return {path, bytes};
}

const width=128, height=65;
function scanProfile(json, bytes) {
  const primitive = json.meshes[0].primitives[0];
  const access = index => {
    const a=json.accessors[index], view=json.bufferViews[a.bufferView];
    const offset=(a.byteOffset ?? 0)+(view.byteOffset ?? 0);
    const data = bytes.buffer.slice(bytes.byteOffset+offset, bytes.byteOffset+offset+view.byteLength);
    return ({5123:()=>new Uint16Array(data),5125:()=>new Uint32Array(data),5126:()=>new Float32Array(data)})[a.componentType]();
  };
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(access(primitive.attributes.POSITION),3));
  geometry.setIndex(new T.BufferAttribute(access(primitive.indices),1));
  geometry.computeBoundingBox();
  const box=geometry.boundingBox, size=box.getSize(new T.Vector3());
  const center=box.getCenter(new T.Vector3());
  center.y=box.min.y+size.y*.40;
  geometry.translate(-center.x,-center.y,-center.z);
  geometry.scale(2/size.x,1.66/size.y,2/size.z);
  const tree=new Octree().fromGraphNode(new T.Mesh(geometry));
  const ray=new T.Ray(), direction=new T.Vector3();
  const samples=new Float32Array(width*height);
  let scanWeightTotal=0;
  for(let y=0;y<height;y++){
    const lat=Math.PI*y/(height-1);
    for(let x=0;x<width;x++){
      const az=Math.PI*2*x/width;
      direction.set(Math.cos(az)*Math.sin(lat),Math.cos(lat),Math.sin(az)*Math.sin(lat));
      ray.origin.copy(direction).multiplyScalar(4);
      ray.direction.copy(direction).negate();
      const hit=tree.rayIntersect(ray);
      // The photographed boulders are open at the bottom. Continue their
      // low silhouette into a closed foundation below the visible seabed.
      const blend=T.MathUtils.smoothstep(direction.y,-.62,-.04);
      const scanned=hit ? hit.position.dot(direction) : 0;
      const usable=blend*T.MathUtils.smoothstep(scanned,.15,.54);
      const foundation=.91+.05*Math.cos(az*2)*Math.sin(lat)**2;
      samples[y*width+x]=T.MathUtils.lerp(foundation,T.MathUtils.clamp(scanned,.53,1.24),usable);
      scanWeightTotal+=usable;
    }
  }
  geometry.dispose();
  // Suppress isolated photogrammetry spikes before extracting game geometry.
  const output=Buffer.alloc(width*height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const at=(u,v)=>samples[Math.min(height-1,Math.max(0,v))*width+(u+width)%width];
    const value=(at(x,y)*8+at(x-1,y)+at(x+1,y)+at(x,y-1)+at(x,y+1))/12;
    output[y*width+x]=Math.round((value-.50)/.76*255);
  }
  console.log('Scan directions retained:', (100*scanWeightTotal/samples.length).toFixed(1)+'%');
  return output.toString('base64');
}

const profiles=[], sources=[];
for (const [asset, output] of Object.entries(assets)) {
  const manifest=resolve(cache,asset+'.json');
  execFileSync('curl',['-fLsS','https://api.polyhaven.com/files/'+asset,'-o',manifest]);
  const files=JSON.parse(await readFile(manifest,'utf8'));
  const refs={};
  if(output) {
    const inputs=await Promise.all(['Diffuse','Displacement','Rough'].map(name=>{
      const resolution=name==='Diffuse'?'2k':output.relief;
      const file=files[name][resolution].jpg;
      refs[name]=file.md5;
      return readSource(asset,name+'.jpg',file);
    }));
    execFileSync('python3',[resolve(here,'pack-reef-surface.py'),resolve(directory,output.name),
      ...inputs.map(input=>input.path)],{stdio:'inherit'});
  } else {
    const model=files.gltf['2k'].gltf;
    const buffer=Object.entries(model.include).find(([name])=>name.endsWith('.bin'))[1];
    const [gltf,bin]=await Promise.all([readSource(asset,'model.gltf',model),readSource(asset,'mesh.bin',buffer)]);
    profiles.push(scanProfile(JSON.parse(gltf.bytes),bin.bytes));
    refs.mesh=buffer.md5;
  }
  sources.push({asset,url:'https://polyhaven.com/a/'+asset,license:'CC0-1.0',files:refs});
}
await writeFile(resolve(here,'../reef-profiles.ts'),
  '// Generated by authoring/prepare-reef-surfaces.mjs. Angular samples of the surface radius.\n' +
  'export const profileSize = ['+width+', '+height+'] as const;\n'+
  'export const reefProfiles = '+JSON.stringify(profiles,null,2)+';\n');
await writeFile(resolve(here,'../REEF_SURFACES.json'),JSON.stringify(sources,null,2)+'\n');
