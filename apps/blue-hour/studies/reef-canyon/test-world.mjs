import assert from 'node:assert/strict';import {build} from 'esbuild';import {mkdtemp,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {resolve,dirname} from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';import * as T from '../../node_modules/three/build/three.module.js';
const here=dirname(fileURLToPath(import.meta.url)),temp=await mkdtemp(resolve(tmpdir(),'garden-qa-'));
try{const src=`export * from ${JSON.stringify(resolve(here,'landscape.ts'))};export * from ${JSON.stringify(resolve(here,'audit-mesh.ts'))};export {auditedModels} from ${JSON.stringify(resolve(here,'audited-models.ts'))};export * from ${JSON.stringify(resolve(here,'open-water.ts'))};export * as art from ${JSON.stringify(resolve(here,'assets.ts'))};`;const built=await build({stdin:{contents:src,resolveDir:here},bundle:true,platform:'node',format:'esm',write:false});const file=resolve(temp,'world.mjs');await writeFile(file,built.outputFiles[0].contents);const world=await import(pathToFileURL(file)),group=world.terrain(),faces=[];const oriented=[],check=(name,positions,indices,stride=3,scale=1)=>{const edge=new Map(),ids=new Map(),vtx=[];let area=Infinity;const id=(n)=>{const x=positions[n*stride]/scale,y=positions[n*stride+1]/scale,z=positions[n*stride+2]/scale,k=[x,y,z].map(v=>Math.round(v*1e6)).join(',');if(!ids.has(k)){ids.set(k,ids.size);vtx.push(new T.Vector3(x,y,z));}return ids.get(k);};for(let i=0;i<indices.length;i+=3){const v=[id(indices[i]),id(indices[i+1]),id(indices[i+2])];area=Math.min(area,new T.Triangle(...v.map(n=>vtx[n])).getArea());for(let j=0;j<3;j++){const a=v[j],b=v[(j+1)%3],k=Math.min(a,b)+','+Math.max(a,b),e=edge.get(k)||[0,0];e[0]++;e[1]+=a<b?1:-1;edge.set(k,e);}}const invalid=[...edge.values()].filter(e=>e[0]!==2||e[1]!==0);assert.equal(invalid.length,0,name+' must be closed AND consistently oriented');assert(area>0,name+' must have no degenerate faces');oriented.push({name,faces:indices.length/3,vertices:ids.size,invalidEdges:0,minimumArea:area});};
for(const [i,m] of group.children.entries()){const g=m.geometry,a=g.attributes.position,index=g.index?Array.from(g.index.array):Array.from({length:a.count},(_,i)=>i);check(m.userData.sand?'seabed':'rock-'+i,a.array,index);for(let i=0;i<index.length;i+=3)faces.push(new T.Triangle(...index.slice(i,i+3).map(n=>new T.Vector3().fromBufferAttribute(a,n))));}
const auditedAssets=[];
for(const [name,model] of Object.entries({...world.art,...world.auditedModels})){
  const g=world.decodeAuditedGeometry(model), position=g.attributes.position;
  assert.equal(position.count,model.vertices);
  assert(g.boundingSphere.radius>0 && g.boundingSphere.radius<3,name+' finite asset scale');
  assert(g.attributes.normal.array.every(Number.isFinite),name+' normals');
  assert(g.index.array.every(i=>i<position.count),name+' in-range triangle indices');
  if(g.attributes.uv)assert(g.attributes.uv.array.every(v=>v>=0&&v<=1),name+' texture coordinates');
  auditedAssets.push({name,vertices:position.count,triangles:g.index.count/3});
  g.dispose();
}
const tiles=new T.Group();let released=0;const stream=new world.OceanTiles(tiles,()=>({group:new T.Group(),release:()=>released++}));for(let i=0;i<500;i++){for(let j=0;j<8;j++)stream.update(i*32,-i*32);assert.equal(stream.loaded,49);assert.equal(stream.queued,0);}stream.dispose();assert.equal(tiles.children.length,0);assert(released>1000);
const habitatCoverage={tiles:0,minimumKelp:Infinity,minimumCorals:Infinity,minimumMeadowPatches:Infinity};
for(const [cx,cz] of [[0,0],[5,-7],[-12,22],[89,-136]])for(let z=cz-2;z<=cz+2;z++)for(let x=cx-2;x<=cx+2;x++){
  const plants=world.sectorPlants(x,z);
  assert.deepEqual(plants,world.sectorPlants(x,z),'habitat returns to the same coordinates after a reload');
  const visible=plants.filter(p=>world.rockField(p.x,world.floorAt(p.x,p.z)+.6,p.z)>=(p.kind==='kelp'?1.1:.64));
  for(const plant of plants){
    assert(plant.x>=x*world.tileSize && plant.x<(x+1)*world.tileSize);
    assert(plant.z>=z*world.tileSize && plant.z<(z+1)*world.tileSize);
  }
  habitatCoverage.tiles++;
  habitatCoverage.minimumKelp=Math.min(habitatCoverage.minimumKelp,visible.filter(p=>p.kind==='kelp').length);
  habitatCoverage.minimumCorals=Math.min(habitatCoverage.minimumCorals,visible.filter(p=>p.kind==='grooved'||p.kind==='branching').length);
  habitatCoverage.minimumMeadowPatches=Math.min(habitatCoverage.minimumMeadowPatches,visible.filter(p=>p.kind==='seagrass').length);
}
assert(habitatCoverage.minimumKelp>0&&habitatCoverage.minimumCorals>0&&habitatCoverage.minimumMeadowPatches>0);
for(const [x,z] of [[0,0],[-7,-9],[20,-50],[99,100]]){const a=world.bedTile(x,z),b=world.bedTile(x+1,z),c=world.bedTile(x,z-1),n=world.tileSize/world.floorStep+1,last=n-1;
for(const key of ['position','normal']){const p=a.attributes[key],q=b.attributes[key],r=c.attributes[key];for(let i=0;i<n;i++){const vec=(a,i)=>[a.getX(i),a.getY(i),a.getZ(i)];assert.deepEqual(vec(p,i*n+last),vec(q,i*n));assert.deepEqual(vec(p,last*n+i),vec(r,i));}}
for(const g of [a,b,c])g.dispose();}
const position=[1.5,world.floorAt(1.5,17)+2.6,17],nearest=new T.Vector3(),p=new T.Vector3();let minimum=Infinity,samples=0,seed=2738,direction=[0,0,-1];const r=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
for(let n=0;n<11000;n++){if(n%93===0)direction=[r()*2-1,r()*2-1,r()*2-1];const old=position.slice();for(let j=0;j<3;j++)position[j]+=direction[j]*.18;position[0]=Math.max(-31,Math.min(31,position[0]));position[2]=Math.max(-102,Math.min(23,position[2]));world.collide(position,old);assert(world.rockField(...position)>0,'random walk remains outside rock solids');if(n%61)continue;samples++;p.set(...position);for(const tri of faces){tri.closestPointToPoint(p,nearest);minimum=Math.min(minimum,p.distanceTo(nearest));}assert(minimum>.945,'actual independent triangle clearance '+minimum);}
// Approach a moving, rotated full-body volume from many directions; includes deliberately starting inside it.
const animal={center:new T.Vector3(0,world.floorAt(0,-8)+4.1,-8),half:new T.Vector3(1.75,1.0,2.2),yaw:0};world.movingVolumes.push(animal);let minAnimalGap=Infinity;
for(let n=0;n<3500;n++){animal.yaw=n*.003;animal.center.x=Math.sin(n*.003)*1.5;const old=position.slice();if(n%300===0){position[0]=animal.center.x;position[1]=animal.center.y;position[2]=animal.center.z;}else{position[0]+=(animal.center.x-position[0])*.012;position[1]+=(animal.center.y-position[1])*.012;position[2]+=(animal.center.z-position[2])*.012;}world.collide(position,old);const dx=position[0]-animal.center.x,dz=position[2]-animal.center.z,c=Math.cos(animal.yaw),s=Math.sin(animal.yaw);p.set(c*dx-s*dz,position[1]-animal.center.y,s*dx+c*dz);nearest.copy(p).clamp(animal.half.clone().negate(),animal.half);const gap=p.distanceTo(nearest);minAnimalGap=Math.min(minAnimalGap,gap);assert(gap>.94,'camera must stay outside moving body '+gap);}
const report={pass:true,scope:'Actual displayed geometry + independent face/edge orientation, distance and habitat checks. Not a human art acceptance.',orientedMeshes:oriented,auditedAssets,habitatCoverage,randomMovementSteps:11000,independentFullMeshSamples:samples,minimumSurfaceDistance:minimum,movingBodyApproachSteps:3500,minimumBodyGap:minAnimalGap,streamCrossings:500,exactSharedEdges:true,maximumResidentTiles:49};await writeFile(resolve(here,'evidence/world-checks.json'),JSON.stringify(report,null,2));console.log({pass:true,meshes:oriented.length,minimumSurfaceDistance:minimum,minimumBodyGap:minAnimalGap,habitatCoverage,streamCrossings:500,exactSharedEdges:true,maximumResidentTiles:49});}finally{await rm(temp,{recursive:true,force:true});}
