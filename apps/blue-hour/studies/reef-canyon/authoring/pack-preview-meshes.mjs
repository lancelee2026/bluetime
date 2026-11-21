import { transform } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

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
  return {
    name:'compact-reef-meshes',
    setup(build){
      build.onLoad({filter:/(^|\/)(assets|audited-models|wildlife-assets)\.ts$/},({path})=>{
        const bindings=replacements[basename(path)];
        if(!bindings||path!==resolve(directory,basename(path)))return;
        const contents=Object.entries(bindings).map(([name,value])=>
          'export const '+name+'='+JSON.stringify(value)+';').join('\n');
        return {contents,loader:'ts',resolveDir:directory};
      });
    },
  };
}
