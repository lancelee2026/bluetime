import { build } from 'esbuild';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { compactMeshes } from './authoring/pack-preview-meshes.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const app=resolve(here,'../..');
const sandTrial=process.argv.includes('--sand-trial');
const compact=sandTrial||process.argv.includes('--compact');
const out=resolve(app,'../../dist/visual-lab',sandTrial?'reef-canyon-sand-trial':compact?'reef-canyon-compact':'reef-canyon');
const textureDir=resolve(out,'assets/textures');
const profiles=compact?JSON.parse(await readFile(resolve(here,'compact-textures.json'),'utf8')):{};
const textureAssets={};
const encodes=[];
const kelpAtlas='living-tissue-atlas.jpg';
const groups=[
  [resolve(app,'public/assets/textures'),['turtle.jpg','fish.jpg','living-tissue-atlas.jpg','gravel.jpg']],
  [resolve(here,'wildlife-textures'),[
    'crab-color.jpg','dolphin-color.jpg','dolphin-normal.jpg','conch-color.jpg','conch-normal.jpg',
    'benthic-color.jpg','wreck-color.jpg','star-color.jpg','branching-color.jpg','massive-color.jpg',
    'herring-color.jpg','butterfly-color.png','butterfly-normal.jpg','tang-color.png',
    'urchin-color.jpg','abalone-color.jpg','eel-color.jpg','eel-normal.jpg',
  ]],
  [resolve(here,'material-textures'),[
    'reef-stone-color.jpg','reef-stone-relief.jpg','reef-sand-color.jpg','reef-sand-relief.jpg',
    'wreck-timber-color.jpg','wreck-timber-relief.jpg','daylight-sky.webp','wave-focus.webp',
  ]],
];

await rm(out,{recursive:true,force:true});
await mkdir(textureDir,{recursive:true});
for(const [directory,names] of groups)for(const name of names){
  const source=resolve(directory,name);
  if(sandTrial&&name==='reef-sand-color.jpg'){
    const target='reef-sand-color.webp';
    const trial=spawnSync('python3',[resolve(here,'authoring/sand-trial.py'),source,resolve(textureDir,target)],{encoding:'utf8'});
    if(trial.status!==0)throw new Error(trial.stderr||String(trial.error));
    textureAssets[name]=target;
  }else if(compact&&name===kelpAtlas){
    // Keep the sampled quadrant at its original texel density without recompressing its JPEG blocks.
    const crop=spawnSync('jpegtran',['-copy','none','-optimize','-crop','512x512+0+0',source],{
      maxBuffer:2*1024*1024,
    });
    if(crop.status!==0)throw new Error(crop.stderr?.toString()||String(crop.error));
    await writeFile(resolve(textureDir,name),crop.stdout);
  }else if(Object.hasOwn(profiles,name)){
    const target=name.replace(/\.[^.]+$/,'.webp');
    textureAssets[name]=target;
    // The hull scan contributes color patches. Separate full-resolution timber retains its grain and relief.
    const maxEdge=name==='wreck-color.jpg'?1024:null;
    encodes.push([source,resolve(textureDir,target),profiles[name],maxEdge]);
  }else{
    await copyFile(source,resolve(textureDir,name));
  }
}
if(encodes.length>0){
  const conversion=spawnSync('python3',[resolve(here,'authoring/encode-preview-textures.py')],{
    input:JSON.stringify(encodes),encoding:'utf8',
  });
  if(conversion.status!==0)throw new Error(conversion.stderr||String(conversion.error));
}

if(compact){
  const optimization=spawnSync('python3',[resolve(here,'authoring/optimize-preview-jpegs.py'),textureDir],{encoding:'utf8'});
  if(optimization.status!==0)throw new Error(optimization.stderr||String(optimization.error));
}

const scriptPath=compact?'reef.js':'assets/study.js';
const stylesheetPath=scriptPath.replace(/\.js$/,'.css');
const threeLicense=await readFile(resolve(app,'node_modules/three/LICENSE'),'utf8');
const coldSmokeLicense=await readFile(resolve(here,'third-party/cold-smoke-LICENSE.md'),'utf8');
const lucideLicense=await readFile(resolve(here,'third-party/lucide-LICENSE.txt'),'utf8');
const inflateLicense=compact?await readFile(resolve(app,'../../node_modules/fflate/LICENSE'),'utf8'):'';
await build({
  entryPoints:[resolve(here,'main.ts')],bundle:true,minify:true,target:['chrome61'],
  format:'iife',outfile:resolve(out,scriptPath),legalComments:'none',
  banner:{js:'/* '+threeLicense+'\n'+coldSmokeLicense+'\n'+inflateLicense+'\n'+lucideLicense+' */'},
  define:{
    REEF_TEXTURE_ASSETS:JSON.stringify(textureAssets),
    REEF_CROP_KELP_ATLAS:JSON.stringify(compact),
  },
  plugins:compact?[await compactMeshes(here)]:[],
});
const script=await readFile(resolve(out,scriptPath));
const version=createHash('sha256').update(script).digest('hex').slice(0,12);

const sources=JSON.parse(await readFile(resolve(app,'art-source/AUDITED_ASSET_SOURCES.json'),'utf8'));
const attributions=Object.values(sources).map(source=>[
  source.title+' — '+source.creator,source.source,
  source.license==='CC-BY-4.0'?'https://creativecommons.org/licenses/by/4.0/':'https://creativecommons.org/publicdomain/zero/1.0/',
  'Adapted for Blue Hour: game scale and orientation, geometry and material processing.',
].join('\n'));
const octopus=JSON.parse(await readFile(resolve(here,'OCTOPUS_ASSET.json'),'utf8'));
attributions.push(octopus.title+' — '+octopus.creator+'\n'+octopus.source+
  '\nhttps://creativecommons.org/publicdomain/zero/1.0/\nAdapted for Blue Hour: continuous mesh, baked colors and animated arms.');
const surfaces=JSON.parse(await readFile(resolve(here,'REEF_SURFACES.json'),'utf8'));
for(const surface of surfaces)attributions.push(
  surface.asset+' — Poly Haven\n'+surface.url+'\nhttps://creativecommons.org/publicdomain/zero/1.0/\nAdapted for Blue Hour: game textures or sampled profiles.'
);
attributions.push('Under water sounds while scuba diving — timsc\nhttps://freesound.org/people/timsc/sounds/274491/\nhttps://creativecommons.org/publicdomain/zero/1.0/\nEdited with fades, at original speed, mono 16 kHz.');
attributions.push(
  'Kloofendal 48d Partly Cloudy (Pure Sky) — Greg Zaal and Jarod Guest, Poly Haven\nhttps://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky\nhttps://creativecommons.org/publicdomain/zero/1.0/\nCropped to the visible hemisphere and tone mapped for the game.',
  'Calm ocean waves — SamsterBirdies\nhttps://freesound.org/people/SamsterBirdies/sounds/578524/\nhttps://creativecommons.org/publicdomain/zero/1.0/\nEdited to a crossfaded loop, mono MP3.',
  'Seagull — AlienXXX\nhttps://freesound.org/people/AlienXXX/sounds/798340/\nhttps://creativecommons.org/publicdomain/zero/1.0/\nTrimmed to a short fly-by, mono MP3.',
);
attributions.push('技能图标 — Lucide Contributors\nhttps://lucide.dev/\nISC License');
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const html=(await readFile(resolve(here,'index.html'),'utf8'))
  .replace('./assets/study.js','./'+scriptPath+(compact?'':'?v='+version))
  .replace('./assets/study.css','./'+stylesheetPath)
  .replace('<!-- ART_CREDITS -->',attributions.map(text=>'<p>'+escape(text)+'</p>').join('\n'));
await writeFile(resolve(out,'index.html'),html);
console.log(out);
