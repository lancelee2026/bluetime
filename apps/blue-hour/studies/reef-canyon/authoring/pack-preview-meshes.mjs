import { transform } from 'esbuild';
import { deflateRawSync } from 'node:zlib';
import { inflateSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

async function readModule(path){
  const source=await readFile(path,'utf8');
  const {code}=await transform(source,{loader:'ts',format:'esm'});
  return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}

export async function compactMeshes(directory){
  const {decodeMeshDelta}=await readModule(resolve(directory,'mesh-delta.ts'));

  function pack(model){
    const stride=model.colored?9:8;
    const original=Buffer.from(model.data,'base64');
    const deltaIndices=original.length/2-model.vertices*stride;
    const bytes=[];
    function delta(value,previous){
      const change=value-previous;
      let encoded=(change<<1)^(change>>31);
      while(encoded>=128){
        bytes.push(128|(encoded&127));
        encoded>>>=7;
      }
      bytes.push(encoded);
      return value;
    }
    for(let channel=0;channel<stride;channel++){
      let previous=0;
      for(let i=0;i<model.vertices;i++){
        previous=delta(original.readInt16LE((i*stride+channel)*2),previous);
      }
    }
    let previous=0;
    for(let i=0;i<deltaIndices;i++){
      previous=delta(original.readUInt16LE((model.vertices*stride+i)*2),previous);
    }
    const data=Buffer.from(bytes).toString('base64');
    const decoded=decodeMeshDelta(data,model.vertices,stride,deltaIndices);
    if(!original.equals(Buffer.from(decoded.buffer)))throw new Error('Compact mesh did not round trip');
    return {...model,data,deltaIndices};
  }

  const {turtleArt,fishArt}=await readModule(resolve(directory,'assets.ts'));
  const {auditedModels}=await readModule(resolve(directory,'audited-models.ts'));
  const {dolphinModel,conchModel}=await readModule(resolve(directory,'wildlife-assets.ts'));
  function packWildlife({vertices,indices,scales}){
    const data=Buffer.alloc((vertices.length+indices.length)*2);
    vertices.forEach((value,i)=>data.writeInt16LE(value,i*2));
    indices.forEach((value,i)=>data.writeUInt16LE(value,(vertices.length+i)*2));
    return pack({data:data.toString('base64'),vertices:vertices.length/8,colored:false,scales});
  }

  const replacements={
    'assets.ts':{turtleArt:pack(turtleArt),fishArt:pack(fishArt)},
    'audited-models.ts':{auditedModels:Object.fromEntries(Object.entries(auditedModels)
      .map(([name,model])=>[name,pack(model)]))},
    'wildlife-assets.ts':{dolphinModel:packWildlife(dolphinModel),conchModel:packWildlife(conchModel)},
  };
  const {octopusModel,octopusLandmarks,octopusArms}=await readModule(resolve(directory,'octopus-asset.ts'));
  replacements['octopus-asset.ts']={octopusModel:pack(octopusModel),octopusLandmarks:pack(octopusLandmarks),octopusArms};
  replacements['scuba-recording.ts']=await readModule(resolve(directory,'scuba-recording.ts'));
  replacements['reef-profiles.ts']=await readModule(resolve(directory,'reef-profiles.ts'));
  const ranges=[];
  const blocks=[];
  let offset=0;
  const origins=new Map(Object.entries(replacements).map(([file,bindings])=>{
    const source=Object.entries(bindings).map(([name,value])=>
      'export const '+name+'='+JSON.stringify(value)+';').join('\n');
    const contents=source.replace(/"([A-Za-z0-9+/]{1500,}={0,2})"/g,(literal,encoded)=>{
      const bytes=Buffer.from(encoded,'base64');
      if(bytes.toString('base64')!==encoded)return literal;
      const id=ranges.length;
      ranges.push([offset,bytes.length]);
      blocks.push(bytes);
      offset+=bytes.length;
      return 'payload('+id+')';
    });
    return [resolve(directory,file),'import { payload } from "blue-hour-payload";\n'+contents];
  }));
  const raw=Buffer.concat(blocks);
  const compressed=deflateRawSync(raw,{level:9});
  if(!raw.equals(Buffer.from(inflateSync(compressed))))throw Error('Asset payload did not round trip');
  const payload=`
    import { inflateSync } from 'fflate';
    const source=${JSON.stringify(compressed.toString('base64'))};
    const ranges=${JSON.stringify(ranges)};
    let pool, pending=ranges.length;
    export function payload(i) {
      if(!pool)pool=inflateSync(Uint8Array.from(atob(source),ch=>ch.charCodeAt(0)));
      const [start,length]=ranges[i];
      let binary='';
      for(let p=start;p<start+length;p+=8192)
        binary+=String.fromCharCode.apply(null,pool.subarray(p,Math.min(start+length,p+8192)));
      if(--pending===0)pool=undefined;
      return btoa(binary);
    }`;
  return {
    name:'compact-reef-meshes',
    setup(build){
      build.onResolve({filter:/^blue-hour-payload$/},()=>({path:'assets',namespace:'blue-hour-payload'}));
      build.onLoad({filter:/^assets$/,namespace:'blue-hour-payload'},()=>({contents:payload,resolveDir:directory}));
      build.onLoad({filter:/\.ts$/},({path})=>{
        const contents=origins.get(path);
        if(contents)return {contents,loader:'ts',resolveDir:directory};
      });
    },
  };
}
