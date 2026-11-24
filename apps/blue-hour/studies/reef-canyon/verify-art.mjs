import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { browserLaunchOptions } from '../../../../scripts/lib/factory.mjs';
import { compactMeshes } from './authoring/pack-preview-meshes.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const args=process.argv.slice(2);
const spread=args.includes('--habitats');
const discoveries=args.includes('--discoveries');
const materials=args.includes('--materials');
const benthic=args.includes('--benthic');
const swimmers=args.includes('--swimmers');
const motion=args.includes('--motion');
const dolphinStroke=args.includes('--dolphin-stroke');
const additions=args.includes('--additions');
const anemones=args.includes('--anemones');
const textureReview=args.includes('--texture-review');
const compact=args.includes('--compact');
const sandOnly=args.includes('--sand-only');
const snorkelFauna=args.includes('--snorkel-fauna');
const octopusOnly=args.includes('--octopus');
const octopusTurn=args.includes('--octopus-turn');
const shoreOptics=args.includes('--shore-optics');
const crestLight=args.includes('--crest-light');
const crestFoam=args.includes('--crest-foam');
const crabClaws=args.includes('--crab-claws');
const shoreQA=args.includes('--shore-qa');
const scallopTask=args.includes('--scallop-task');
const shadows=args.includes('--shadows');
const waterline=args.includes('--waterline');
const wreckOnly=args.includes('--wreck-only');
const ecosystem=args.includes('--ecosystem');
const reefTiling=args.includes('--reef-tiling');
const baseline=args.includes('--baseline');
const origin=new URL(process.env.REEF_URL||'http://127.0.0.1:8772/');
const evidence=resolve(args.find(arg=>!arg.startsWith('--'))||resolve(here,spread?'evidence/habitats':discoveries?'evidence/discoveries':materials?'evidence/materials':benthic?'evidence/benthic':swimmers?'evidence/swimmers':additions?'evidence/additions':anemones?'evidence/anemones':'evidence/art'));
await mkdir(evidence,{recursive:true});
const source=await readFile(resolve(here,'main.ts'),'utf8');
const inspection=`
import * as T from 'three';
import {longEscapeChance} from './shallow-life';
import {auditedModels} from './audited-models';
import {decodeAuditedGeometry} from './audit-mesh';
import {turtleArt} from './assets';
import {turtleCycle} from './turtle-swim';
import {blocksCaptureView,collide as reefCollide,floorAt,rockField,rockSpecs} from './landscape';
import {oasisForTile,sectorPlants,shallowSite,shoreEntry} from './open-water';
import {firstEelBed} from './reef-discoveries';
import {jellySites} from './moon-jellies';
import {surfaceHeight as waveAt} from './surface-view';
(window as any).__aimForHarvest=(kind:string,index:number,source?:'instance'|'animal',prefix?:string)=>{
  const life=renderer.shallow as any;
  const animals=life.animals.filter((a:any)=>a.kind===kind&&!a.collected).map((a:any)=>({
    id:a.id,point:[a.origin.x,a.origin.y+.13,a.origin.z],
  }));
  const specimens=Array.from(life.specimens.values()).flatMap((tile:any)=>[...tile])
    .filter((a:any)=>a.kind===kind&&a.visible&&(kind!=='coral'||!a.id.includes(':')));
  const candidates=(source==='instance'?specimens:source==='animal'?animals:[...specimens,...animals]).filter(target=>!prefix||target.id.startsWith(prefix)).slice(index);
  for(const target of candidates){
    const [x,y,z]=target.point;
    for(let side=0;side<12;side++){
      const angle=side*Math.PI/6;
      const eye:[number,number,number]=[x+1.4*Math.cos(angle),y+1.07,z+1.4*Math.sin(angle)];
      if(meshClearance(eye)>.008||blocksCaptureView(eye,target.point))continue;
      const dx=x-eye[0],dy=y-eye[1],dz=z-eye[2];
      view.pos=eye;view.yaw=Math.atan2(dx,-dz);view.pitch=Math.atan2(dy,Math.hypot(dx,dz));
      return target.id;
    }
  }
};

(window as any).__inspectRepeatedEscape=(kind:'scallop'|'crab',capture=false)=>{
  paused=true;
  const life=renderer.shallow as any, isCrab=kind==='crab';
  const animal=life.animals.find((item:any)=>item.id===(isCrab?'c1':'s1'));
  const origin=animal.origin, start=t+10;
  const odds=Array.from({length:12},(_,i)=>longEscapeChance(isCrab,i+1));
  function update(time:number,inFrame=true){
    const p=animal.group.position;
    life.update(time,{pos:[p.x,p.y+1.4,p.z+.72],yaw:0,pitch:0},0,{
      bonuses:{},project:([x,y,z]:[number,number,number])=>
        inFrame&&Math.hypot(x-p.x,y-p.y-.13,z-p.z)<.14?[0,0,1]:[1.45,0,1],
    });
  }
  life.flee(animal,origin.x,origin.z+1,start,isCrab);
  const first=animal.fleeing&&!animal.disappearing;
  update(start+2.3);
  const random=Math.random;
  const encounter=start+4;
  try{
    Math.random=()=>0;
    life.flee(animal,animal.group.position.x,animal.group.position.z+1,encounter,isCrab);
  }finally{Math.random=random;}
  const second=animal.fleeing&&animal.disappearing;
  const from=animal.group.position.clone();
  let tracking=false,keptInView=false,depthBeforeDig=0,travel=0;
  for(let i=1;i<=120;i++){
    const elapsed=i*.05;
    update(encounter+elapsed);
    const p=animal.group.position;
    if(elapsed<3.4)depthBeforeDig=Math.max(depthBeforeDig,floorAt(p.x,p.z)-p.y);
    travel=Math.max(travel,Math.hypot(p.x-from.x,p.z-from.z));
    tracking||=life.target?.id===animal.id&&life.target.pursuit===true;
    if(capture&&tracking){
      const follow=(elapsed:number)=>{
        const before=animal.group.position;
        view.pos=[before.x,before.y+1.4,before.z+.72];
        const controller=shore as any, originalProject=controller.project;
        controller.project=([x,y,z]:[number,number,number])=>
          Math.hypot(x-before.x,y-before.y-.13,z-before.z)<.14?[0,0,1]:[1.45,0,1];
        try{shore.update(encounter+elapsed,.05,1.16,0,true,false);}
        finally{controller.project=originalProject;}
      };
      follow(elapsed);
      (window as any).__followMovingCatch=(duration:number)=>{
        for(let step=.05;step<=duration+.001;step+=.05)follow(elapsed+step);
        return life.lastCaught;
      };
      return {target:life.target?.id,expected:animal.id};
    }
    if(!isCrab&&elapsed>=5)keptInView||=animal.fleeing&&animal.group.visible&&!animal.collected;
  }
  if(!isCrab)for(let i=121;i<=145;i++)update(encounter+i*.05,false);
  else update(encounter+6.45);
  life.reset([],encounter+8);
  return {first,second,tracking,keptInView,travel,depthBeforeDig,odds,hidden:!animal.group.visible,
    seconds:(life.depleted[animal.id]-Date.now())/1000};
};
(window as any).__inspectFishCatch=()=>{
  paused=true;
  const rr=renderer as any, life=renderer.shallow as any;
  const id='f1', base=t+20;
  const run=(seconds:number)=>{
    const center=rr.fish[0].position;
    view.pos=[center.x,center.y+1.2,center.z+1.84];
    renderer.advance(base+seconds,view);
    const subject=life.fish.find((target:any)=>target.id===id);
    if(!subject)return life.lastCaught;
    const controller=shore as any, originalProject=controller.project;
    controller.project=(point:[number,number,number])=>point===subject.point?[0,0,1]:[1.45,0,1];
    try{shore.update(base+seconds,.05,1.1,0,true,false);}
    finally{controller.project=originalProject;}
    return life.lastCaught;
  };
  renderer.advance(base,view);
  run(0);
  const offered=life.target?.id;
  let early;
  for(let step=1;step<=50;step++){
    run(step*.05);
    if(step===35)early=life.lastCaught===id;
  }
  renderer.advance(base+2.55,view);
  return {offered,early,caught:life.lastCaught===id,hidden:!rr.fish[0].visible};
};
(window as any).__inspectJellyCatch=()=>{
  paused=true;
  const life=renderer.shallow as any,rr=renderer as any,controller=shore as any;
  const base=t+45;
  const stocked=rr.jellies.specimens.filter((item:any)=>item.site===0);
  const ids=['j:0:0:0','j:0:0:1'];
  const project=controller.project;
  let twoRings=false,early=false;
  try{
    for(let step=0;step<=44;step++){
      const when=base+step*.05;
      renderer.advance(when,view);
      const first=stocked[0].group.position,second=stocked[1].group.position;
      const center=first.clone().lerp(second,.45);
      view.pos=[center.x,center.y,center.z+.8];
      renderer.advance(when,view);
      const candidates=life.fish.filter((item:any)=>ids.includes(item.id));
      controller.project=(point:any)=>{
        const index=candidates.findIndex((item:any)=>item.point===point);
        return index===-1?[1.45,0,1]:[(index-.5)*.23,0,1];
      };
      shore.update(when,.05,.7,0,true,false);
      if(step<30)early||=ids.some(id=>!!log.depleted[id]);
      twoRings||=!document.querySelector<HTMLElement>('.target-ring')!.hidden;
    }
  }finally{controller.project=project;}
  renderer.advance(base+2.3,view);
  return {twoRings,early,caught:ids.filter(id=>!!log.depleted[id]),hidden:stocked.slice(0,2).filter((item:any)=>!item.group.visible).length};
};
(window as any).__inspectArt=(kind:string, side:number, close:boolean)=>{
  paused=true;t=3.2;
  document.querySelector<HTMLButtonElement>('#swim-guide')!.hidden=true;
  view.pos=[1.5,-12.3,17];view.yaw=0;view.pitch=0;
  const habitats:Record<string,number[]>={entry:[1.5,17,-.04],route:[0,-27,-.10],east:[24,-39,-.50],
    west:[-38,-27,.31],shelf:[33,-91,-.2],distant:[56,-118,.21]};
  if(habitats[kind]){
    const [x,z,yaw]=habitats[kind];
    view.pos=[x,floorAt(x,z)+2.65,z];view.yaw=yaw;view.pitch=-.075;
    for(let i=0;i<25;i++)renderer.advance(t,view);
    collide(view.pos);
    const camera=(renderer as any).camera;
    camera.fov=62;camera.updateProjectionMatrix();renderer.render(view,t);
    document.querySelector('#depth')!.textContent=(9-view.pos[1]).toFixed(1)+' m';
    return {clearance:meshClearance(view.pos),position:view.pos,fov:62,triangles:renderer.triangles,
      calls:renderer.drawCalls,schools:renderer.lifeCounts.schools};
  }
  renderer.advance(t,view);
  const rr=renderer as any, life=rr.life;
  let subject,offset,diameter;
  const floorSubjects:Record<string,number[]>={star:[1,11,.05,.73],conch:[3,10,.09,.22],
    scallop:[-.15,6.7,.07,.52],cucumber:[3.7,4.5,.16,.87]};
  const animals:Record<string,any>={turtle:rr.turtle,dolphin:life.dolphin[0],clown:rr.fish[1],
    tang:life.reefFish[0],butterfly:life.reefFish[1]};
  if(kind==='above-water'){
    subject=new T.Vector3(.68,8.75,30.8);
    offset=new T.Vector3(0,.47,10.5);
    diameter=10;
  }else if(kind==='crab-front'){
    const group=rr.shallow.group.children[0];
    subject=group.position.clone().add(new T.Vector3(0,.11,0));
    offset=new T.Vector3(.62,.90,-2.25).applyAxisAngle(new T.Vector3(0,1,0),group.rotation.y);
    diameter=.82;
  }else if(kind==='crab'||kind==='live-scallop'||kind==='octopus'){
    const group=kind==='octopus'?rr.octopus.group:rr.shallow.group.children[kind==='crab'?0:1];
    subject=group.position.clone().add(new T.Vector3(0,kind==='octopus'?.11:.10,0));
    offset=new T.Vector3(side*(kind==='octopus'?1.05:.45),kind==='octopus'?.80:1.36,side*1.65);
    diameter=kind==='octopus'?1.15:.75;
  }else if(kind==='wreck'||kind==='wreck-hull'){
    const bounds=rr.wreck.geometry.boundingBox;
    subject=bounds.getCenter(new T.Vector3());
    if(kind==='wreck-hull'){
      subject.y=bounds.min.y+.93;
      offset=new T.Vector3(side*5.3,1.2,side*2.88);
      diameter=3.4;
    }else{
      offset=new T.Vector3(side*8.4,side>0?2.9:4.8,side*11.2);
      diameter=13.4;
    }
  }else if(kind.startsWith('anemone')){
    const rock=kind==='anemone'?0:kind==='anemone-olive'?2:4;
    const site=rr.anemones.specimens.find((site:any)=>site.rock===rock);
    subject=site.mesh.position.clone().addScaledVector(site.normal,.155);
    const across=new T.Vector3().crossVectors(new T.Vector3(0,1,0),site.normal).normalize();
    offset=site.normal.clone().multiplyScalar(1.43).addScaledVector(across,side*.42)
      .add(new T.Vector3(0,side>0?.34:.06,0));
    diameter=.72;
  }else if(kind==='jelly'||kind==='jelly-flock'){
    const jelly=rr.jellies.specimens[0].group;
    subject=jelly.position.clone();
    if(kind==='jelly-flock'){
      offset=new T.Vector3(side*3.0,-1.4,7.3);
      diameter=6.5;
    }else{
      offset=side===1?new T.Vector3(.38,.38,1.55):new T.Vector3(-.47,-.47,-1.3);
      diameter=.62;
    }
  }else if(kind==='urchin'||kind==='abalone'){
    const attached=rr.discoveries.attached.filter((item:any)=>item.kind===kind);
    const specimen=attached[1];
    subject=specimen.mesh.position.clone().addScaledVector(specimen.normal,.084);
    const across=new T.Vector3().crossVectors(new T.Vector3(0,1,0),specimen.normal).normalize();
    offset=specimen.normal.clone().multiplyScalar(1.65).addScaledVector(across,side*.72)
      .add(new T.Vector3(0,side>0?.42:.05,0));
    diameter=.30;
  }else if(kind==='eel'){
    const eel=rr.discoveries.beds.get('-1:0')[0];
    subject=new T.Vector3(eel.x,eel.y+.35,eel.z);
    offset=new T.Vector3(side*1.38,1.13,-2.70);
    diameter=close?.53:4;
  }else if(kind==='bubbles'){
    const geometry=rr.bubbles.mesh.geometry,anchors=geometry.attributes.bubbleAnchor;
    const seeds=geometry.attributes.position;
    const i=Array.from({length:seeds.count},(_,k)=>k).find(k=>seeds.getZ(k)>.70)!;
    const phase=anchors.getZ(i), period=4.6+2.6*phase, age=.46;
    const pulse=age*.68+seeds.getY(i)*.22;
    t=((pulse+1-phase)%1)*period;
    subject=new T.Vector3(anchors.getX(i)+(seeds.getX(i)-.5)*2.5+age*1.18,
      8.96-Math.sin(age*Math.PI)*(1.04+2.4*seeds.getZ(i)),
      anchors.getY(i)+(seeds.getZ(i)-.5)*2.8-age*.69);
    offset=new T.Vector3(side*.48,-.92,1.75);
    diameter=2.1;
  }else if(floorSubjects[kind]){
    const [x,z,h,size]=floorSubjects[kind];
    subject=new T.Vector3(x,floorAt(x,z)+h,z);
    offset=new T.Vector3(side*.58,side===1?1.45:1.1,side*1.01);
    diameter=size;
  }else if(animals[kind]){
    const mesh=animals[kind];
    subject=mesh.position.clone();
    diameter=mesh.geometry.boundingSphere.radius*2*mesh.scale.x;
    offset=new T.Vector3(side*Math.sin(mesh.rotation.y),.18,side*Math.cos(mesh.rotation.y))
      .multiplyScalar(Math.max(2,diameter*1.30));
  }else if(kind==='school'){
    const transform=new T.Matrix4();
    life.silvers.getMatrixAt(5,transform);
    subject=new T.Vector3().setFromMatrixPosition(transform);
    offset=new T.Vector3(side*1.0,.45,side*1.75);
    diameter=close?.47:5;
  }else if(kind==='coral'||kind==='branching-coral'){
    const species=kind==='coral'?'grooved':'branching';
    const p=[...sectorPlants(0,0),...sectorPlants(-1,0),...sectorPlants(0,-1)]
      .find(p=>p.kind===species&&rockField(p.x,floorAt(p.x,p.z)+.6,p.z)>=.64)!;
    subject=new T.Vector3(p.x,floorAt(p.x,p.z)+.54,p.z);
    offset=new T.Vector3(-side*1.35,1.7,side*.52);diameter=1.1;
  }else if(kind==='rock-east-top'||kind==='rock-canyon-top'||kind==='rock-shore-top'){
    const idx=kind==='rock-east-top'?1:kind==='rock-canyon-top'?3:12;
    const [x,z]=rockSpecs[idx];
    const box=rr.terrainGroup.children[idx].geometry.boundingBox;
    subject=new T.Vector3(x,box.max.y-.45,z);
    offset=idx===12 ? new T.Vector3(-1.9,1.45,3.5) : new T.Vector3(side*1.6,6.4,side*3.1);
    diameter=idx===12?6.2:11;
  }else if(kind==='rock'){
    const [x,z]=rockSpecs[1];
    subject=new T.Vector3(x,floorAt(x,z)+2.3,z);
    offset=new T.Vector3(-10,side===1?2:6,side*4);diameter=9;
  }else if(kind==='kelp'||kind==='grass'){
    const plant=sectorPlants(0,0).find(p=>p.kind===(kind==='kelp'?'kelp':'seagrass'))!;
    const {x,z}=plant;
    subject=new T.Vector3(x,floorAt(x,z)+(kind==='kelp'?3:.25),z);
    offset=new T.Vector3(side*2.1,kind==='kelp'?.45:2.1,-3.6);diameter=kind==='kelp'?4.5:2.0;
  }else if(kind==='surface'){
    subject=new T.Vector3(side*4,8,7);offset=new T.Vector3(0,-5,2.3);diameter=14;
  }else if(kind==='open-water'){
    const x=29,z=-122;
    subject=new T.Vector3(x,floorAt(x,z)+1,z);
    offset=new T.Vector3(side*1.5,3.1,side*6.3);diameter=11;
  }else{
    subject=new T.Vector3(-1,floorAt(-1,11),11);
    offset=new T.Vector3(side*2.2,1.65,4.6);diameter=9;
  }
  if(!close)offset.multiplyScalar(1.6);
  view.pos=subject.clone().add(offset).toArray();
  if(kind==='open-water'||kind.startsWith('wreck')||kind.startsWith('jelly'))for(let i=0;i<25;i++)renderer.advance(t,view);
  collide(view.pos,view.pos,9.22);
  if(kind==='crab'||kind==='crab-front'||kind==='live-scallop'||kind==='octopus') {
    rr.shallow.update(t,view,0,{bonuses:{crab:false,scallop:false},project:()=>[0,0,0]});
    for(let i=0;i<25;i++)renderer.advance(t,view);
  }
  if(kind.startsWith('anemone'))for(let i=0;i<25;i++)renderer.advance(t,view);
  (window as any).__visualSubject=subject.clone();
  const delta=subject.clone().sub(new T.Vector3(...view.pos));
  view.yaw=Math.atan2(delta.x,-delta.z);view.pitch=Math.atan2(delta.y,Math.hypot(delta.x,delta.z));
  rr.camera.fov=close?Math.min(62,Math.max(7,77*diameter/delta.length())):62;
  rr.camera.updateProjectionMatrix();
  rr.render(view,t);
  document.querySelector('#depth')!.textContent=(9-view.pos[1]).toFixed(1)+' m';
  return {clearance:meshClearance(view.pos),position:view.pos,fov:rr.camera.fov,triangles:renderer.triangles};
};
(window as any).__inspectSky=(yaw:number,time:number,pitch=.42,follow=0)=>{
  paused=true;
  const rr=renderer as any;
  view.pos=[.8+follow*1.327,9.20,41.3+follow*.945];view.yaw=yaw;view.pitch=pitch;
  document.querySelector<HTMLButtonElement>('#swim-guide')!.hidden=true;
  document.querySelector('#depth')!.textContent='0.0 m';
  renderer.advance(time,view);rr.render(view,time,false);
};
const poseFirstCrab=(defense:number,effort=0,time=.02)=>{
  const crab=(renderer.shallow as any).animals[0];
  const {group}=crab;
  const yaw=group.rotation.y,c=Math.cos(yaw)*crab.size,s=Math.sin(yaw)*crab.size;
  crab.stride(time,effort,1,(x:number,z:number)=>
    (floorAt(group.position.x+c*x+s*z,group.position.z-s*x+c*z)-group.position.y)/crab.size,defense);
  return group;
};
(window as any).__inspectClaws=(angle:number,defense:number,elevation=.53)=>{
  paused=true;
  const group=poseFirstCrab(defense);
  const yaw=group.rotation.y;
  const subject=group.position.clone().add(new T.Vector3(0,.22,-.09).applyAxisAngle(new T.Vector3(0,1,0),yaw));
  const rr=renderer as any,offset=new T.Vector3(Math.sin(angle)*1.84,elevation,-Math.cos(angle)*1.84)
    .applyAxisAngle(new T.Vector3(0,1,0),yaw);
  view.pos=subject.clone().add(offset).toArray();
  const delta=subject.clone().sub(new T.Vector3(...view.pos));
  view.yaw=Math.atan2(delta.x,-delta.z);view.pitch=Math.atan2(delta.y,Math.hypot(delta.x,delta.z));
  document.querySelector<HTMLButtonElement>('#swim-guide')!.hidden=true;
  rr.camera.fov=28;rr.camera.updateProjectionMatrix();
  for(let i=0;i<15;i++)renderer.advance(4,view);
  renderer.render(view,4,false);
  const shell=group.children[0].children[0];
  const g=shell.geometry,positions=g.attributes.position;
  const point=(i:number)=>[positions.getX(i),positions.getY(i),positions.getZ(i)];
  const skin=Array.from(new Set(g.index.array) as Set<number>).map(point);
  const fingers=Array.from({length:positions.count-auditedModels.crab.vertices},(_,i)=>point(auditedModels.crab.vertices+i));
  return {skin,fingers};
};
(window as any).__clawReach=()=>{
  const reach=[];
  for(const effort of [0,.45,.9]){
    for(let i=0;i<=12;i++){
      const defense=.55+i*.45/12,time=.02+i*.041;
      const body=poseFirstCrab(defense,effort,time).children[0].children[0];
      const p=body.geometry.attributes.position;
      const part=(p.count-auditedModels.crab.vertices)/6;
      body.updateMatrix();
      const mouth=new T.Vector3(0,.193,-.245).applyMatrix4(body.matrix);
      for(let which=0;which<4;which++){
        const start=auditedModels.crab.vertices+part*which;
        const root=new T.Vector3().fromBufferAttribute(p,start).applyMatrix4(body.matrix);
        const tip=new T.Vector3().fromBufferAttribute(p,start+part-1).applyMatrix4(body.matrix);
        reach.push({defense,effort,which,lead:mouth.z-tip.z,forward:root.z-tip.z,rise:tip.y-root.y});
      }
    }
  }
  poseFirstCrab(0);
  return reach;
};
(window as any).__crabStance=()=>{
  const animal=(renderer.shallow as any).animals[0];
  const {group}=animal;
  const crab=group.children[0],body=crab.children[0],legMesh=crab.children[1];
  const c=Math.cos(group.rotation.y)*animal.size,s=Math.sin(group.rotation.y)*animal.size;
  const position=legMesh.geometry.attributes.position;
  const vertices=position.count/8;
  const ground=(x:number,z:number)=>(floorAt(group.position.x+c*x+s*z,group.position.z-s*x+c*z)-group.position.y)/animal.size;
  const shell=body.geometry.attributes.position,index=body.geometry.index;
  const center=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c0=new T.Vector3(),ab=new T.Vector3(),ac=new T.Vector3();
  const set=(time:number,effort:number,direction=1,defense=0)=>{
    animal.stride(time,effort,direction,ground,defense);
    const apex=[],contact=[],planted=[],splay=[],kneeReturn=[],lowerReach=[],legLengths=[];

    for(let leg=0;leg<8;leg++){
      const first=leg*vertices,last=(leg+1)*vertices-1;
      const ringCenter=(start:number)=>{
        const center=new T.Vector3();
        const vertex=new T.Vector3();
        for(let i=0;i<10;i++)center.add(vertex.fromBufferAttribute(position,start+i));
        return center.divideScalar(10);
      };
      const hip=ringCenter(first),knee=ringCenter(first+50),ankle=ringCenter(first+100);
      const toe=new T.Vector3().fromBufferAttribute(position,last);
      const {x,z}=toe;
      apex.push(knee.y-hip.y);
      splay.push(Math.atan2(z-hip.z,Math.abs(x)-Math.abs(hip.x)));
      kneeReturn.push(Math.abs(knee.x)-Math.abs(x));
      lowerReach.push(knee.y-toe.y);
      legLengths.push(hip.distanceTo(knee)+knee.distanceTo(ankle)+ankle.distanceTo(toe));
      const gap=toe.y-ground(x,z);
      contact.push(gap);
      if(gap<.009)planted.push([x,z]);
    }

    center.set(0,0,0);
    let surfaceArea=0;
    for(let i=0;i<index.count;i+=3){
      a.fromBufferAttribute(shell,index.getX(i));b.fromBufferAttribute(shell,index.getX(i+1));c0.fromBufferAttribute(shell,index.getX(i+2));
      const area=ab.subVectors(b,a).cross(ac.subVectors(c0,a)).length();
      center.addScaledVector(a.add(b).add(c0),area/3);
      surfaceArea+=area;
    }
    center.divideScalar(surfaceArea);
    body.updateMatrix();
    const loadCenter=center.clone().applyMatrix4(body.matrix);
    planted.sort(([x,z],[u,v])=>Math.atan2(z-loadCenter.z,x-loadCenter.x)-Math.atan2(v-loadCenter.z,u-loadCenter.x));
    const supportMargin=Math.min(...planted.map(([x,z],i)=>{
      const [u,v]=planted[(i+1)%planted.length];
      return ((u-x)*(loadCenter.z-z)-(v-z)*(loadCenter.x-x))/Math.hypot(u-x,v-z);
    }));
    const front=new T.Vector3(0,.24,-.17).applyMatrix4(body.matrix);
    const rear=new T.Vector3(0,.24,.047).applyMatrix4(body.matrix);
    return {pitch:body.rotation.x,frontRise:front.y-rear.y,apex,contact,splay,kneeReturn,lowerReach,legLengths,supportMargin};
  };
  const rest=set(0,0),step=set(.06,.82),raised=set(.03,0,1,1),support=[];
  for(const direction of [-1,1])
    for(let i=0;i<32;i++)support.push(set(i/96,.82,direction).supportMargin);
  set(0,0);
  return {rest,step,raised,minSupport:Math.min(...support)};
};
(window as any).__inspectCrestFoam=(time:number,yaw:number,pitch:number,enabled:boolean,follow=0)=>{
  const rr=renderer as any;
  rr.foam.material.visible=enabled;
  (window as any).__inspectSky(yaw,time,pitch,follow);
  return rr.foam.visible;
};
let runningFoamShader:string|undefined;
(window as any).__foamTextureFrame=(textureTime:number|null)=>{
  const material=(renderer as any).foam.material;
  runningFoamShader??=material.fragmentShader;
  material.fragmentShader=textureTime===null?runningFoamShader:runningFoamShader.replace(
    'float flowTime=uOceanTime;', 'float flowTime='+textureTime.toFixed(4)+';');
  material.needsUpdate=true;
  (window as any).__inspectCrestFoam(4.4,1.48,-.17,true);
};
(window as any).__inspectCrestLight=(time:number,shift:number,layer:string)=>{
  paused=true;
  const rr=renderer as any,x=shallowSite.x+shift,z=shallowSite.z-14.25;
  const eye=new T.Vector3(x,-.9,z),target=new T.Vector3(shallowSite.x+shift,4.35,shallowSite.z-9.4);
  view.pos=eye.toArray();
  const direction=target.sub(eye);
  view.yaw=Math.atan2(direction.x,-direction.z);view.pitch=Math.atan2(direction.y,Math.hypot(direction.x,direction.z));
  document.querySelector<HTMLButtonElement>('#swim-guide')!.hidden=true;
  document.querySelector('#depth')!.textContent='9.9 m';
  rr.camera.fov=57;rr.camera.updateProjectionMatrix();
  rr.plankton.visible=false;
  rr.sun.castShadow=layer!=='focus';
  renderer.advance(time,view);
  renderer.render(view,time,false);
};
(window as any).__inspectBedCrest=(offset:number)=>{
  paused=true;
  const x=shallowSite.x+offset,z=shallowSite.z-12.1;
  view.pos=[x,6.2,z];view.yaw=Math.PI-offset*.075;view.pitch=-.11;
  document.querySelector<HTMLButtonElement>('#swim-guide')!.hidden=true;
  for(let i=0;i<10;i++)renderer.advance(4,view);
  renderer.render(view,4,false);
  document.querySelector('#depth')!.textContent=(9-view.pos[1]).toFixed(1)+' m';
};
(window as any).__inspectBottomLight=(t0:number,deep:boolean)=>{
  paused=true;
  const x=2.8,z=deep?25:39;
  const bottom=floorAt(x,z);
  view.pos=[x,bottom+2.05,z];
  view.yaw=.24;view.pitch=-1.18;
  document.querySelector<HTMLButtonElement>('#swim-guide')!.hidden=true;
  document.querySelector('#depth')!.textContent=(9-view.pos[1]).toFixed(1)+' m';
  for(let i=0;i<10;i++)renderer.advance(t0,view);
  renderer.render(view,t0,false);
  return 9-bottom;
};
(window as any).__turtleStrokes=()=>{
  paused=true;
  const rr=renderer as any, turtle=rr.turtle,g=turtle.geometry;
  const scan=decodeAuditedGeometry(turtleArt),p=scan.attributes.position;
  const tipIds=[[],[]] as number[][],shellIds=[];
  const span=[.79,.92,1.05,1.18,1.28];
  const bands=tipIds.map(()=>span.map(()=>[] as number[]));
  for(let i=0;i<p.count;i++){
    const z=p.getZ(i),x=p.getX(i);
    const side=z<0?0:1,lateral=Math.abs(z);
    if(x>.03&&lateral>1.19)tipIds[side].push(i);
    for(let j=0;j<span.length;j++)if(Math.abs(lateral-span[j])<.037)bands[side][j].push(i);
    if(Math.abs(z)<.16&&Math.abs(x)<.27&&p.getY(i)>.32)shellIds.push(i);
  }
  scan.dispose();
  const frames=[];
  view.pos=[0,-9,-4];
  let maxEnvelope=0,maxShellShift=0,maxFinKink=0;
  const initial=shellIds.map(i=>g.attributes.position.getY(i));
  for(let step=0;step<=110;step++){
    const time=step*.03;
    renderer.advance(time,view);
    const live=g.attributes.position;
    const y=tipIds.map(ids=>ids.reduce((sum,i)=>sum+live.getY(i),0)/ids.length);
    for(const fin of bands){
      const profile=fin.map(ids=>{
        const point=new T.Vector3();
        for(const id of ids){point.y+=live.getY(id);point.z+=live.getZ(id);}
        return point.divideScalar(ids.length);
      });
      const angles=profile.slice(1).map((point,i)=>Math.atan2(point.y-profile[i].y,Math.abs(point.z-profile[i].z)));
      for(let i=1;i<angles.length;i++)maxFinKink=Math.max(maxFinKink,Math.abs(angles[i]-angles[i-1]));
    }
    const [x,_,z]=turtle.position.toArray();
    frames.push({phase:turtleCycle(time)%1,x,z,y});
    for(let j=0;j<shellIds.length;j++)maxShellShift=Math.max(maxShellShift,Math.abs(initial[j]-live.getY(shellIds[j])));
    const point=new T.Vector3();
    for(let i=0;i<live.count;i++){
      point.fromBufferAttribute(live,i);
      maxEnvelope=Math.max(maxEnvelope,point.distanceTo(g.boundingSphere.center)-g.boundingSphere.radius);
    }
  }
  return {frames,maxEnvelope,maxShellShift,maxFinKink};
};
(window as any).__turtleShot=(time:number,offset:[number,number,number])=>{
  paused=true;
  const rr=renderer as any;
  view.pos=[0,-9,-4];
  renderer.advance(time,view);
  const turtle=rr.turtle,yaw=turtle.rotation.y;
  const target=turtle.position;
  const eye=target.clone().add(new T.Vector3(...offset).applyAxisAngle(new T.Vector3(0,1,0),yaw));
  view.pos=eye.toArray();
  const axis=target.clone().sub(eye);
  view.yaw=Math.atan2(axis.x,-axis.z);view.pitch=Math.atan2(axis.y,Math.hypot(axis.x,axis.z));
  document.querySelector<HTMLButtonElement>('#swim-guide')!.hidden=true;
  rr.camera.fov=42;rr.camera.updateProjectionMatrix();
  for(let i=0;i<6;i++)renderer.advance(time,view);
  renderer.render(view,time,false);
  document.querySelector('#depth')!.textContent=(9-eye.y).toFixed(1)+' m';
};
let dolphinEye:T.Vector3|undefined,dolphinAim:T.Vector3|undefined;
(window as any).__dolphinShot=(time:number)=>{
  paused=true;
  const rr=renderer as any,mesh=rr.life.dolphin[0];
  if(!dolphinEye||!dolphinAim){
    view.pos=[6,-8,-13];
    renderer.advance(9,view);
    dolphinAim=mesh.position.clone();
    dolphinEye=dolphinAim.clone().add(new T.Vector3(.25,1.06,6.25)
      .applyAxisAngle(new T.Vector3(0,1,0),mesh.rotation.y));
  }
  const direction=dolphinAim.clone().sub(dolphinEye);
  view.pos=dolphinEye.toArray();
  view.yaw=Math.atan2(direction.x,-direction.z);
  view.pitch=Math.atan2(direction.y,Math.hypot(direction.x,direction.z));
  document.querySelector<HTMLButtonElement>('#swim-guide')!.hidden=true;
  document.querySelector('#depth')!.textContent=(9-dolphinEye.y).toFixed(1)+' m';
  rr.camera.fov=43;rr.camera.updateProjectionMatrix();
  for(let i=0;i<4;i++)renderer.advance(time,view);
  renderer.render(view,time,false);
};
(window as any).__dolphinStrokes=()=>{
  paused=true;
  view.pos=[5,-7,-15];
  const meshes=(renderer as any).life.dolphin;
  const fins=meshes.map((mesh:any)=>{
    const p=mesh.geometry.attributes.position;
    return Array.from({length:p.count},(_,i)=>i).filter(i=>p.getX(i)<-1.30);
  });
  const frames=[];
  let overflow=0;
  const point=new T.Vector3();
  for(let i=0;i<=145;i++){
    renderer.advance(8+i*.02,view);
    frames.push(meshes.map((mesh:any,index:number)=>{
      const ids=fins[index],g=mesh.geometry,p=g.attributes.position;
      for(let j=0;j<p.count;j++){
        point.fromBufferAttribute(p,j);
        overflow=Math.max(overflow,point.distanceTo(g.boundingSphere.center)-g.boundingSphere.radius);
      }
      return {x:mesh.position.x,z:mesh.position.z,
        y:ids.reduce((sum:number,id:number)=>sum+p.getY(id),0)/ids.length};
    }));
  }
  return {frames,overflow};
};
let survey:{center:any;start:number}|undefined;
(window as any).__octopusSequence=(frame:number)=>{
  paused=true;
  const animal=renderer.octopus,rig=animal as any;
  survey??={center:animal.group.position.clone(),start:t+3};
  const center=survey.center;
  // Stay still for three seconds, then move one observer into alert range.
  const eye:[number,number,number]=[center.x+.7,center.y+1.32,center.z+(frame<75?4.9:2.50)];
  const clock=survey.start+frame*.04;
  animal.update(clock,eye,1);
  const subject=animal.group.position.clone().add(new T.Vector3(0,.12,0));
  const camera=subject.clone().add(new T.Vector3(-1.23,.87,1.53));
  const line=subject.clone().sub(camera);
  view.pos=camera.toArray();view.yaw=Math.atan2(line.x,-line.z);view.pitch=Math.atan2(line.y,Math.hypot(line.x,line.z));
  document.querySelector<HTMLButtonElement>('#swim-guide')!.hidden=true;
  (renderer as any).camera.fov=34;(renderer as any).camera.updateProjectionMatrix();
  renderer.advance(clock,view);renderer.render(view,clock,false);
  document.querySelector('#depth')!.textContent=(9-camera.y).toFixed(1)+' m';
  return {state:animal.state,arms:rig.joints.map((arm:any)=>arm[18].world.toArray()),
    planted:rig.pads.filter((pad:any)=>pad.planted).length};
};
let octopusThreat:[number,number,number]|undefined;
let octopusShotTime=0;
(window as any).__octopusShot=(offset:number)=>{
  paused=true;
  const rr=renderer as any, octopus=renderer.octopus;
  const origin=octopus.group.position;
  octopusThreat??=[origin.x+.7,origin.y+1.32,origin.z+2.5];
  const start=t+2;
  while(octopusShotTime<=offset+.001){
    octopus.update(start+octopusShotTime,octopusThreat,1);
    octopusShotTime+=.04;
  }
  const target=octopus.group.position.clone().add(new T.Vector3(0,.15,0));
  const yaw=octopus.group.rotation.y;
  const eyes=[[-1.2,.75,1.34],[1.2,.78,1.23],[-1.35,.82,-.48],[1.4,.88,-.65]];
  const eye=eyes.map(v=>target.clone().add(new T.Vector3(...v).applyAxisAngle(new T.Vector3(0,1,0),yaw)))
    .find(p=>meshClearance(p.toArray(),.14)<.01&&!blocksCaptureView(p.toArray(),target.toArray()))
    ??new T.Vector3(...octopusThreat);
  const line=target.clone().sub(eye);
  view.pos=eye.toArray();view.yaw=Math.atan2(line.x,-line.z);view.pitch=Math.atan2(line.y,Math.hypot(line.x,line.z));
  document.querySelector<HTMLButtonElement>('#swim-guide')!.hidden=true;
  rr.camera.fov=39;rr.camera.updateProjectionMatrix();
  renderer.advance(start+offset,view);
  renderer.render(view,start+offset,false);
  document.querySelector('#depth')!.textContent=(9-eye.y).toFixed(1)+' m';
  return octopus.state;
};
let turnTrial:{origin:any;eye:any;heading:number;start:number;path:any}|undefined;
(window as any).__inspectOctopusTurn=(step:number)=>{
  paused=true;
  const rr=renderer as any,octopus=rr.octopus;
  const rig=octopus as any,p=octopus.group.position;
  if(!turnTrial){
    const origin=p.clone(),heading=octopus.group.rotation.y;
    const path=new T.Vector3(Math.sin(heading),0,Math.cos(heading));
    rig.route=[[origin.x+path.x*1.00,origin.y,origin.z+path.z*1.00]];
    rig.waypoint=0;
    rig.state='returning';
    rig.last=t+.96;rig.turnRate=0;
    turnTrial={origin,heading,path,start:t+1,eye:origin.clone().add(new T.Vector3(-1.65,1.09,2.02))};
  }
  const {origin,heading,path,eye,start}=turnTrial;
  const time=start+step*.04;
  const before=octopus.group.rotation.y;
  octopus.update(time,[origin.x+4.5,origin.y+1.2,origin.z+1],1);
  const turn=octopus.group.rotation.y-heading;
  const turnStep=octopus.group.rotation.y-before;
  const target=origin.clone().addScaledVector(path,.43);
  target.y+=.20;
  const direction=target.sub(eye);
  view.pos=eye.toArray();view.yaw=Math.atan2(direction.x,-direction.z);
  view.pitch=Math.atan2(direction.y,Math.hypot(direction.x,direction.z));
  rr.camera.fov=39;rr.camera.updateProjectionMatrix();
  document.querySelector<HTMLButtonElement>('#swim-guide')!.hidden=true;
  for(let i=0;i<(step===0?12:1);i++)renderer.advance(time,view);
  renderer.render(view,time,false);
  document.querySelector('#depth')!.textContent=(9-eye.y).toFixed(1)+' m';
  const wrists=rig.joints.map((arm:any)=>Array.from({length:5},(_,index)=>{
    const at=index+2,joint=arm[at];
    const before=joint.point.clone().sub(arm[at-1].point);
    return before.angleTo(arm[at+1].point.clone().sub(joint.point));
  }));
  return {turn,turnStep,flex:rig.turnFlex,translation:p.distanceTo(origin),state:octopus.state,wrists};
};
(window as any).__trackSediment=()=>{
  const dust=(renderer as any).sediment;
  const events=[];
  const disturb=dust.disturb.bind(dust);
  dust.disturb=(at:any,time:number,count:number,heading?:number,force=1)=>{
    if(force<1)events.push({time,count,force,gap:at.y-floorAt(at.x,at.z),origin:[at.x,at.z]});
    disturb(at,time,count,heading,force);
  };
  (window as any).__crabDust=events;
};
(window as any).__inspectOctopus=()=>{
  paused=true;
  const octopus=renderer.octopus,start=octopus.group.position.clone();
  const eye:[number,number,number]=[start.x+.7,start.y+1.32,start.z+2.5];
  const frames=[],swimming=[],begin=performance.now();
  const rig=octopus as any, p=rig.skin.mesh.geometry.attributes.position, skin=rig.skin.rest;
  const mantle=[];
  for(let i=0;i<p.count;i++)if(skin[i*3+1]>.13&&skin[i*3+2]<-.16)mantle.push(i);
  const sections=rig.joints.flatMap((arm:any,index:number)=>[10,14].map(at=>{
    const ids=[];
    for(let i=0;i<rig.skin.bindings.length;i++){
      const b=rig.skin.bindings[i];
      if(b.arm===index&&Math.abs(b.at-at)<1.05&&b.weight>.80)ids.push(i);
    }
    const joint=arm[at],axes=[joint.across.clone().normalize(),joint.outward];
    const size=(axis:any,posed:boolean)=>{
      const dots=ids.map(i=>axis.x*(posed?p.getX(i):skin[i*3])+axis.y*(posed?p.getY(i):skin[i*3+1])
        +axis.z*(posed?p.getZ(i):skin[i*3+2]));
      return Math.max(...dots)-Math.min(...dots);
    };
    const rest=axes.map((axis:any)=>size(axis,false));
    return ids.length>=6&&Math.min(...rest)>.015?()=>{
      return Math.min(...axes.map((axis:any,i:number)=>{
        const direction=axis.clone().applyQuaternion(joint.turn);
        return size(direction,true)/rest[i];
      }));
    }:null;
  })).filter(Boolean);
  let maxStep=0,overlap=0,maxUpdateMs=0;
  for(let i=0;i<=300;i++){
    const prior=octopus.group.position.clone();
    const dt=performance.now();
    octopus.update(t+i*.04,eye,1);
    maxUpdateMs=Math.max(maxUpdateMs,performance.now()-dt);
    const current=octopus.group.position;
    maxStep=Math.max(maxStep,current.distanceTo(prior));
    overlap=Math.max(overlap,meshClearance([current.x,current.y+.38,current.z],.29));
    if(i%20===0) frames.push({state:octopus.state,moved:current.distanceTo(start),
      hidden:blocksCaptureView(eye,[current.x,current.y+.42,current.z])});
    if(octopus.state==='retreating'){
      const width=Math.max(...mantle.map(i=>p.getX(i)))-Math.min(...mantle.map(i=>p.getX(i)));
      let swept=0;
      const trailing=rig.joints.filter((arm:any)=>{
        const {point,settled}=arm[18];
        if(point.z-settled.z>.09)swept++;
        return point.z>arm[0].point.z+.075;
      }).length;
      const sectionsNow=sections.map((measure:any)=>measure()).sort((a:number,b:number)=>a-b);
      const proximal=rig.joints.filter((arm:any)=>arm.slice(4,13).every((joint:any,j:number)=>
        joint.point.z-arm[j+3].point.z>=.26*joint.point.distanceTo(arm[j+3].point))).length;
      swimming.push({width,trailing,swept,proximal,glide:rig.glide,section:sectionsNow[Math.floor(sectionsNow.length/2)],
        pace:Math.hypot(current.x-prior.x,current.z-prior.z)/.04});
    }
  }
  const hidden=octopus.group.position.clone(),state=octopus.state;
  for(let i=301;i<=850;i++)octopus.update(t+i*.04,[eye[0]+20,eye[1],eye[2]],1);
  return {maxStep,overlap,maxUpdateMs,frames,swimming,sections:sections.length,initiallyVisible:!frames[0].hidden,
    state,retreatMeters:hidden.distanceTo(start),returnMeters:octopus.group.position.distanceTo(start),
    elapsed:performance.now()-begin};
};
(window as any).__inspectBeds=(x:number,z:number)=>{
  paused=true;t=Math.max(t,2);
  view.pos=[x,floorAt(x,z)+1.8,z];view.yaw=0;view.pitch=-.63;
  const life=renderer.shallow as any;
  const capture={bonuses:{crab:false,scallop:false},project:()=>[0,0,0]};
  for(let i=0;i<6;i++)life.update(t,view,0,capture);
  const bed=[...life.habitats.values()].filter((p:any)=>p.animals.length>=2)
    .sort((a:any,b:any)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))[0] as any;
  const positions=()=>bed?.animals.map((a:any)=>({id:a.id,kind:a.kind,x:a.origin.x,z:a.origin.z}));
  const origins=positions();
  let reloaded;
  if(bed){
    life.update(t,{...view,pos:[bed.x+200,0,bed.z+200]},0,capture);
    view.pos=[bed.x,floorAt(bed.x,bed.z)+1.8,bed.z];
    for(let i=0;i<6;i++)life.update(t,view,0,capture);
    const fresh=[...life.habitats.values()].find((p:any)=>p.x===bed.x&&p.z===bed.z) as any;
    reloaded=fresh?.animals.map((a:any)=>({id:a.id,kind:a.kind,x:a.origin.x,z:a.origin.z}));
  }
  const idle=new Set<string>(),moving=new Set<string>();
  for(let i=0;i<28;i++){
    life.update(t+i*.52,view,0,capture);
    for(const a of life.animals)if(a.kind==='crab'&&a.group.visible)
      (a.walking?moving:idle).add(a.id);
  }
  t+=14.6;
  return {origins,reloaded,center:bed&&[bed.x,bed.z],both:[...moving].filter(id=>idle.has(id)),targets:life.animals.filter((a:any)=>
    a.id.includes(':')&&a.group.visible&&!a.collected).map((a:any)=>({id:a.id,kind:a.kind}))};
};
(window as any).__previewShore=(id:string, distance:number, pitchOffset=0)=>{
  const animal=(renderer.shallow as any).animals.find((animal:any)=>animal.id===id);
  const {x,y,z}=animal.group.position;
  view.pos=[x,y+1.48,z+distance];
  view.yaw=0;
  view.pitch=Math.atan2(-1.34,distance)+pitchOffset;
  const camera=(renderer as any).camera;
  camera.fov=62;camera.updateProjectionMatrix();
  renderer.aim(view);
  wake();paused=false;
};
(window as any).__shoreJoint=(id:string)=>{
  const animal=(renderer.shallow as any).animals.find((animal:any)=>animal.id===id);
  const [upper,lower]=animal.group.children[0].children[0].children;
  return {gap:upper.getWorldPosition(new T.Vector3()).distanceTo(lower.getWorldPosition(new T.Vector3())),
    angle:upper.rotation.x-lower.rotation.x};
};
(window as any).__toggleShadow=(withShadow:boolean)=>{
  const rr=renderer as any;
  rr.sun.castShadow=withShadow;
  rr.render(view,t,false);
};
(window as any).__hideSpecimenShadow=(kind:string)=>{
  const subject=(window as any).__visualSubject as T.Vector3;
  const scene=(renderer as any).underwaterScene;
  const name=kind==='scallop'?'seabed-shells':'seabed-'+kind;
  const candidates:any[]=[];
  scene.traverseVisible((o:any)=>{
    if(o.name===name&&o.castShadow){
      o.geometry.computeBoundingBox();
      candidates.push(o);
    }
  });
  const bounds=(o:any)=>o.isInstancedMesh?o.boundingBox:o.geometry.boundingBox;
  candidates.sort((a,b)=>bounds(a).distanceToPoint(subject)-bounds(b).distanceToPoint(subject));
  if(!candidates.length)throw Error('Missing shadow caster '+name);
  const target=candidates[0];
  const casters=(renderer as any).floorCasters as Set<T.Mesh>;
  casters.delete(target);
  target.castShadow=false;
  renderer.render(view,t,false);
  target.castShadow=true;
  casters.add(target);
};
(window as any).__inspectSurface=(above:boolean, showReef:boolean)=>{
  paused=true;
  t=6.7;
  document.querySelector<HTMLButtonElement>('#swim-guide')!.hidden=true;
  document.querySelector('#depth')!.textContent=above?'0.0 m':'0.5 m';
  view.pos=[shallowSite.x,shallowSite.waterline+(above?.22:-.46),shallowSite.z+3.65];
  view.yaw=0;view.pitch=-.08;
  const rr=renderer as any;
  rr.camera.fov=62;rr.camera.updateProjectionMatrix();
  for(let i=0;i<15;i++)renderer.advance(t,view);
  const visible=rr.underwaterScene.children.filter((mesh:any)=>mesh.visible);
  if(!showReef)for(const mesh of visible)mesh.visible=false;
  rr.render(view,t,false);
  if(!showReef)for(const mesh of visible)mesh.visible=true;
};
(window as any).__inspectWave=(offset:number,time:number)=>{
  paused=true;t=time;
  const x=shallowSite.x,z=shallowSite.z+3.3;
  view.pos=[x,waveAt(x,z,t)+offset,z];
  view.yaw=-1.05;
  view.pitch=offset>.15?.37:offset<-.15?.08:.01;
  document.querySelector<HTMLButtonElement>('#swim-guide')!.hidden=true;
  document.querySelector('#depth')!.textContent=Math.max(0,-offset).toFixed(1)+' m';
  const rr=renderer as any;
  rr.camera.fov=62;rr.camera.updateProjectionMatrix();
  for(let i=0;i<13;i++)renderer.advance(t,view);
  renderer.render(view,t,false);
  return {below:rr.underwaterScene.visible,line:rr.meniscus.visible};
};
(window as any).__inspectAnemones=()=>{
  const {anemones,terrainGroup}=renderer as any;
  return anemones.specimens.map(({mesh,normal,rock,first}:any)=>{
    const from=first.clone().addScaledVector(normal,.32);
    const ray=new T.Raycaster(from,normal.clone().negate(),0,.50);
    const hit=ray.intersectObject(terrainGroup.children[rock],false)[0];
    const exposed=[];
    for(const distance of [2,15,64]){
      anemones.update(mesh.position.clone().addScaledVector(normal,distance).toArray(),1);
      exposed.push(mesh.visible?mesh.geometry.index.count/3:0);
    }
    anemones.update(view.pos,1);
    return {rock,anchor:first.clone().sub(mesh.position).dot(normal),contact:hit?.point.distanceTo(first),exposed};
  });
};
(window as any).__isolateAnemone=(time:number)=>{
  const {scene,camera,gpu,anemones}=renderer as any;
  const target=anemones.specimens.find((site:any)=>site.rock===4).mesh;
  const saved=scene.children.map((obj:any)=>[obj,obj.visible]);
  const previous=scene.background;
  for(const [obj] of saved)if(obj!==target&&!obj.isLight)obj.visible=false;
  scene.background=new T.Color(0);
  (renderer as any).time.value=time;
  gpu.shadowMap.needsUpdate=true;
  gpu.render(scene,camera);
  scene.background=previous;
  for(const [obj,visible] of saved)obj.visible=visible;
};
(window as any).__inspectAdditions=()=>{
  const rr=renderer as any;
  const wreck=rr.wreck,box=wreck.geometry.boundingBox;
  const p=wreck.geometry.attributes.position,sample=new T.Vector3();
  let exposed=0,buried=0,rockIntersections=0;
  for(let i=0;i<p.count;i++){
    sample.fromBufferAttribute(p,i);
    const ground=floorAt(sample.x,sample.z);
    if(sample.y<ground-.025){buried++;continue;}
    exposed++;
    if(rockField(sample.x,sample.y,sample.z)<-.07)rockIntersections++;
  }
  const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0),approaches=[];
  for(let i=1;i<8;i++)for(let j=1;j<9;j++){
    const x=T.MathUtils.lerp(box.min.x,box.max.x,i/8);
    const z=T.MathUtils.lerp(box.min.z,box.max.z,j/9);
    ray.set(new T.Vector3(x,box.max.y+2.2,z),down);
    const hit=ray.intersectObject(wreck,false)[0];
    if(!hit||hit.point.y-floorAt(x,z)<.73||Math.abs(hit.face?.normal.y??0)<.43)continue;
    const from:[number,number,number]=[x,box.max.y+1.5,z];
    const to:[number,number,number]=[x,hit.point.y-.25,z];
    collide(to,from);
    approaches.push({target:hit.point.toArray(),resolved:to,overlap:meshClearance(to)});
  }
  const jelly=rr.jellies.specimens[0];
  view.pos=[jellySites[0][0]+2.2,floorAt(jellySites[0][0],jellySites[0][1])+6,jellySites[0][1]+2];
  renderer.advance(1.,view);
  const initial=jelly.group.position.toArray(),firstRotation=jelly.group.rotation.toArray().slice(0,3);
  renderer.advance(1.81,view);
  const motion=jelly.group.position.distanceTo(new T.Vector3(...initial));
  return {rockIntersections,exposed,buried,approaches,barnacles:wreck.children[0]?.userData.shells??0,jellyMotion:motion,
    jellyRotationChanged:jelly.group.rotation.toArray().slice(0,3).some((angle:number,i:number)=>angle!==firstRotation[i]),
    jellySites:jellySites.length,visibleJellies:rr.jellies.specimens.filter((item:any)=>item.group.visible).length};
};
(window as any).__inspectSwimmers=([x,z]:number[])=>{
  paused=true;
  view.pos=[x,floorAt(x,z)+3,z];view.pitch=0;
  const rr=renderer as any,life=rr.life;
  const groups=[['clownfish',rr.fish,.23],['reefFish',life.reefFish,.20],
    ['dolphin',life.dolphin,0],['turtle',[rr.turtle],0]] as const;
  const reef=rr.terrainGroup.children;
  const ray=new T.Raycaster(), up=new T.Vector3(0,1,0);
  const sides=reef.map((mesh:any)=>mesh.material.side);
  reef.forEach((mesh:any)=>mesh.material.side=T.DoubleSide);
  const matrix=new T.Matrix4(),position=new T.Vector3();
  const count:Record<string,number>={},penetrations:Record<string,number>={},centerInside:Record<string,number>={};
  const nearReef:Record<string,number>={};
  let firstInside:object|null=null;
  const check=(kind:string,at:any,radius:number,time:number)=>{
    count[kind]=(count[kind]||0)+1;
    const candidate=reef.find((mesh:any)=>mesh.geometry.boundingBox.distanceToPoint(at)<radius+.06);
    if(!candidate)return;
    nearReef[kind]=(nearReef[kind]||0)+1;
    if(meshClearance(at.toArray(),radius)>.007)penetrations[kind]=(penetrations[kind]||0)+1;
    if(rockField(at.x,at.y,at.z)>.01)return;
    ray.set(at,up);
    const hit=ray.intersectObjects(reef,false)[0];
    if(hit?.face&&hit.face.normal.y>0){
      centerInside[kind]=(centerInside[kind]||0)+1;
      firstInside??={kind,time,position:at.toArray(),viewer:[x,z]};
    }
  };
  try{
    for(let k=0;k<900;k++){
      const time=k*.14;view.yaw=k*.019;
      renderer.advance(time,view);
      for(const [kind,models,stroke] of groups)for(const mesh of models){
        const {boundingBox:box,boundingSphere:sphere}=mesh.geometry;
        const tail=kind==='clownfish'?stroke*Math.max(0,-box.min.x)**1.3:stroke;
        check(kind,mesh.position,(sphere.radius+sphere.center.length()+tail)*mesh.scale.x,time);
      }
      const sphere=life.silvers.geometry.boundingSphere;
      for(let j=0;j<life.silvers.count;j++){
        life.silvers.getMatrixAt(j,matrix);
        const scale=Math.hypot(...matrix.elements.slice(0,3));
        position.setFromMatrixPosition(matrix);
        check('school',position,(sphere.radius+sphere.center.length()+.18)*scale,time);
      }
    }
  }finally{reef.forEach((mesh:any,i:number)=>mesh.material.side=sides[i]);}
  return {position:[x,z],count,nearReef,penetrations,centerInside,firstInside};
};
(window as any).__coastalSwimBy=(kind:string)=>{
  const rr=renderer as any;
  const samples=rr.terrainGroup.children.filter((m:any)=>[11,12].some(rock=>m.userData.reefSpecimen?.startsWith(kind+':'+rock+':')));
  for(const specimen of samples){
    const normal=new T.Vector3(0,1,0).applyQuaternion(specimen.quaternion);
    const subject=specimen.position.clone().addScaledVector(normal,.13);
    for(let i=0;i<16;i++){
      const bearing=Math.atan2(normal.z,normal.x)+i*Math.PI/8;
      const camera=subject.clone().add(new T.Vector3(1.65*Math.cos(bearing),.55,1.65*Math.sin(bearing)));
      camera.y=Math.min(camera.y,shallowSite.waterline-.5);
      if(meshClearance(camera.toArray(),.95)>.005||blocksCaptureView(camera.toArray(),subject.toArray()))continue;
      const aim=subject.clone().sub(camera);
      view.pos=camera.toArray();view.yaw=Math.atan2(aim.x,-aim.z);view.pitch=Math.atan2(aim.y,Math.hypot(aim.x,aim.z));
      renderer.advance(20,view);renderer.render(view,20,false);
      return specimen.visible&&rr.underwaterScene.visible;
    }
  }
  return false;
};
(window as any).__sampleReefs=()=>{
  const sites=new Map<string,number[]>();
  for(let x=-11;x<0;x++)for(let z=-9;z<10;z++){
    const s=oasisForTile(x,z);
    if(s&&!sites.has(s.layout+s.den))sites.set(s.layout+s.den,[x,z]);
  }
  return [...sites.values()];
};
(window as any).__diveTransect=(x:number,z:number)=>{
  paused=true;
  const rr=renderer as any,at:[number,number,number]=[x,Math.min(8,floorAt(x,z)+5),z];
  view.pos=at;renderer.advance(20,view);renderer.render(view,20,false);
  const eyes=new T.Vector3(...at);
  const nearby=rr.jellies.specimens.filter((j:any)=>j.group.visible&&j.group.position.distanceTo(eyes)<29);
  const samples=rr.terrainGroup.children.filter((m:any)=>m.userData.reefSpecimen&&m.visible&&m.position.distanceTo(eyes)<16);
  return {jellies:nearby.map((j:any)=>j.group.userData.catchId),coast:samples.map((m:any)=>m.userData.reefSpecimen),
    surfaced:nearby.some((j:any)=>j.group.position.y>8.55)};
};
(window as any).__inspectOasis=(tx:number,tz:number)=>{
  paused=true;
  const site=oasisForTile(tx,tz)!;
  const {x,z,turn,layout,den:inhabited}=site,c=Math.cos(turn),sn=Math.sin(turn);
  const point=(u:number,v:number,height:number):[number,number,number]=>{
    const wx=x+c*u-sn*v,wz=z+sn*u+c*v;
    return [wx,floorAt(wx,wz)+height,wz];
  };
  const overview=point(0,14,6.5);
  const target=point(0,0,1.2);
  view.pos=overview;
  view.yaw=Math.atan2(x-overview[0],overview[2]-z);
  view.pitch=Math.atan2(target[1]-overview[1],Math.hypot(x-overview[0],z-overview[2]));
  const start=performance.now();
  renderer.advance(18,view);
  const loading=performance.now()-start;
  renderer.render(view,18,false);
  const rr=renderer as any;
  const reef=rr.underwaterScene.children.flatMap((tile:any)=>tile.children).find((m:any)=>
    m.name==='oasis-reef'&&m.userData.reefTile[0]===tx&&m.userData.reefTile[1]===tz);
  // Find a buried probe and a clear approach from the actual landscape.
  let wall=point(0,0,.75),minimum=Infinity;
  for(let u=-8;u<=8;u++)for(let v=-6;v<=6;v++){
    const probe=point(u,v,.75),depth=rockField(...probe);
    if(depth<minimum){minimum=depth;wall=probe;}
  }
  const visibleBefore=reef.visible;
  let passage=0;
  for(let i=0;i<=18;i++){
    const dist=i*.35;
    const open=layout==='outcrop'?point(dist,0,1.35):point(dist-3.2,0,1.35);
    passage=Math.max(passage,meshClearance(open,.95));
  }
  const stone=rockField(...wall);
  const wallBlocks=blocksCaptureView(overview,wall);
  const bump:[number,number,number]=[...wall];
  reefCollide(bump,wall,9);
  const bumpDistance=Math.hypot(...bump.map((value,i)=>value-wall[i]));
  const turtle=rr.turtle,dolphins=rr.life.dolphin,octopus=renderer.octopus;
  const turtleNear=Math.hypot(turtle.position.x-x,turtle.position.z-z);
  const podNear=Math.min(...dolphins.map((d:any)=>Math.hypot(d.position.x-x,d.position.z-z)));
  const clearSwimmers=[turtle,...dolphins].every((swimmer:any)=>
    rockField(swimmer.position.x,swimmer.position.y,swimmer.position.z)>=0);
  const octopusNear=Math.hypot(octopus.group.position.x-x,octopus.group.position.z-z);
  const before=octopus.group.position.clone();
  const body:[number,number,number]=[before.x,before.y+.42,before.z];
  const approaches=Array.from({length:8},(_,i)=>{
    const direction=turn+Math.PI*.5+i*Math.PI/4;
    const close:[number,number,number]=[before.x+Math.cos(direction)*2.75,before.y+1.25,before.z+Math.sin(direction)*2.75];
    return close;
  }).filter(close=>!blocksCaptureView(close,body)&&meshClearance(close,.85)<.01);
  let close=approaches[0];
  if(inhabited&&close)for(let i=1;i<=295;i++)octopus.update(18+i*.050,close,1);
  const den=octopus.group.position;
  const sheltered=inhabited&&!!close&&octopus.state==='sheltered'&&blocksCaptureView(close,[den.x,den.y+.42,den.z]);
  const hideDistance=den.distanceTo(before);
  const members=reef.parent.children.filter((mesh:any)=>mesh.userData.reefSpecimen);
  const resources=members.map((mesh:any)=>mesh.userData.reefSpecimen);
  const planted=members.every((mesh:any)=>mesh.position.y-floorAt(mesh.position.x,mesh.position.z)>.1
    &&meshClearance(mesh.position.toArray(),.11)>.02);
  const groups=Array.from((renderer.shallow as any).specimens.values()).flatMap((tile:any)=>[...tile]);
  const registered=resources.every((id:string)=>groups.some((entry:any)=>entry.id===id));
  let disposed=false;
  reef.geometry.addEventListener('dispose',()=>{disposed=true;});
  renderer.advance(35,shoreEntry());
  const released=disposed&&rockField(...wall)>.1;
  renderer.advance(37,view);
  const restored=Math.abs(rockField(...wall)-stone)<.00001;
  const report={layout,inhabited,stone,visibleBefore,passage,wallBlocks,bumpDistance,turtleNear,podNear,octopusNear,
    resources,planted,registered,clearSwimmers,sheltered,hideDistance,released,restored,loading,tiles:renderer.loadedTiles};
  renderer.render(view,37,false);
  return report;
};
(window as any).__resumeOasisCatch=(prefix:string)=>{
  const aim=(window as any).__aimForHarvest('abalone',0,'instance',prefix);
  paused=false;wake();
  return aim;
};
(window as any).__startEelApproach=()=>{
  const rr=renderer as any;
  const [x,home]=firstEelBed,z=home+3.95;
  t=0;view.pos=[x,floorAt(x,z)+1.46,z];view.yaw=0;view.pitch=-.12;
  rr.camera.fov=62;rr.camera.updateProjectionMatrix();renderer.advance(t,view);
  paused=false;wake();
};
(window as any).__eelState=()=>{
  const {nearestExposure,exposed,sheltered}=(renderer as any).discoveries;
  return {nearestExposure,exposed,sheltered,position:view.pos};
};
`;
const bundle=await build({
  stdin:{contents:source+inspection,resolveDir:here,loader:'ts'},
  bundle:true,format:'iife',target:['chrome61'],write:false,loader:{'.css':'empty'},
  define:{
    REEF_TEXTURE_ASSETS:JSON.stringify(compact?
      Object.fromEntries(Object.keys(JSON.parse(await readFile(resolve(here,'compact-textures.json'),'utf8')))
        .map(name=>[name,name.replace(/\.[^.]+$/,'.webp')])):{}),
    REEF_CROP_KELP_ATLAS:JSON.stringify(compact),
  },
  plugins:compact?[await compactMeshes(here)]:[],
});
const browser=await chromium.launch(await browserLaunchOptions());
try{
  const page=await browser.newPage({viewport:{width:840,height:525}});
  const errors=[],external=[],views=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errors.push(m.text());});
  const hullControl=process.env.REEF_WRECK_TEXTURE?await readFile(process.env.REEF_WRECK_TEXTURE):null;
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin.origin){external.push(url.href);return route.abort();}
    if(hullControl&&url.pathname.endsWith('/wreck-color.webp'))return route.fulfill({contentType:'image/webp',body:hullControl});
    if(url.pathname===new URL(compact?'reef.js':'assets/study.js',origin).pathname)
      return route.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text});
    return route.continue();
  });
  if(args.includes('--harvest')||args.includes('--oases'))await page.addInitScript(()=>{
    const key='blue-hour.snorkel.v1';
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({
      version:3,score:1070,tasks:3,task:'mixed',assigned:true,guideSeen:true,ranks:{familiarity:1},
      totals:{crab:0,scallop:0},catches:{mixed:[],trail:[],single:[]},
    }));
  });
  await page.goto(origin.href);
  await page.waitForFunction(()=>document.body.dataset.ready==='true');
  if(args.includes('--oases')){
    const route=[];
    for(const [x,z] of [[.68,41.3],[1,30],[1,15],[3,0],[3,-12],[-4,-32],[0,-52],[2,-78],[31,-96],[64,-96],[96,-96],[128,-96],[160,-96],[192,-96],[224,-96],[224,-128],[224,-160],[224,-192]]){
      route.push({x,z,...await page.evaluate(([x,z])=>window.__diveTransect(x,z),[x,z])});
    }
    const entry=new Set(route.slice(0,2).flatMap(p=>p.coast.map(id=>id[0])));
    assert.equal(entry.size,3,'all three groups occur within sighting distance on the first two approach samples');
    assert(route.every(p=>!p.surfaced));
    assert(route.slice(9).filter(p=>p.jellies.length).length>=6,'moon jellies occur along the open-water transit');
    assert.deepEqual((await page.evaluate(()=>window.__diveTransect(224,-96))).jellies,route[14].jellies);
    await writeFile(resolve(evidence,'transect.json'),JSON.stringify(route,null,2));
    for(const kind of ['b','a','u']){
      const seen=await page.evaluate(kind=>window.__coastalSwimBy(kind),kind);
      assert(seen,'unobstructed nearshore encounter: '+kind);
      await page.screenshot({path:resolve(evidence,'coast-'+kind+'.png')});
    }
    const reports=[];
    for(const [tx,tz] of await page.evaluate(()=>window.__sampleReefs())){
      const result=await page.evaluate(([tx,tz])=>window.__inspectOasis(tx,tz),[tx,tz]);
      await page.screenshot({path:resolve(evidence,'reef-'+tx+'-'+tz+'.png')});
      reports.push(result);
    }
    await writeFile(resolve(evidence,'checks.json'),JSON.stringify(reports,null,2));
    assert.equal(new Set(reports.map(report=>report.layout)).size,4);
    assert.equal(new Set(reports.flatMap(report=>report.resources.map(id=>id[0]))).size,3);
    for(const report of reports){
      assert(report.visibleBefore&&report.stone<-.10&&report.wallBlocks&&report.bumpDistance>.15,JSON.stringify(report));
      if(report.layout==='split')assert(report.passage<.04,JSON.stringify(report));
      assert(report.released&&report.restored&&report.planted&&report.registered,JSON.stringify(report));
      assert(report.turtleNear<12&&report.podNear<74&&report.clearSwimmers,JSON.stringify(report));
      if(report.inhabited)assert(report.octopusNear<12&&report.sheltered&&report.hideDistance>1.1,JSON.stringify(report));
      else assert(report.octopusNear>9,JSON.stringify(report));
      assert.equal(report.tiles,49);
    }
    const bed=reports.find(r=>r.resources.some(id=>id.startsWith('b:')));
    const coordinates=bed.resources.find(id=>id.startsWith('b:')).split(':').slice(1,3).map(Number);
    await page.evaluate(([x,z])=>window.__inspectOasis(x,z),coordinates);
    const collected=await page.evaluate(([x,z])=>window.__resumeOasisCatch('b:'+x+':'+z+':'),coordinates);
    assert(collected?.startsWith('b:'));
    await page.waitForFunction(id=>JSON.parse(localStorage.getItem('blue-hour.snorkel.v1')).depleted?.[id]>Date.now(),collected,{timeout:12000});
    assert(await page.evaluate(id=>JSON.parse(localStorage.getItem('blue-hour.snorkel.v1')).depleted[id]>Date.now(),collected));
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify(reports,null,2));
  }else if(args.includes('--harvest')){
    await page.setViewportSize({width:393,height:852});
    const position=()=>page.evaluate(()=>document.body.dataset.position.split(',').map(Number));
    async function pushPad(dx,dy){
      const {x,y,width,height}=await page.locator('#swim-pad').boundingBox();
      const cx=x+width/2,cy=y+height/2;
      await page.mouse.move(cx,cy);
      await page.mouse.down();
      await page.mouse.move(cx+dx,cy+dy);
      await page.waitForTimeout(650);
      await page.mouse.up();
      await page.waitForTimeout(300);
    }
    const pad=await page.locator('#swim-pad').boundingBox();
    await page.mouse.move(pad.x+pad.width/2,pad.y+pad.height/2);
    await page.mouse.down();
    await page.mouse.move(pad.x+pad.width/2,pad.y+pad.height/2-20);
    await page.waitForTimeout(290);
    assert.equal(await page.locator('body').getAttribute('data-sprint'),'false');
    await page.mouse.move(pad.x+pad.width/2,pad.y+pad.height/2-46);
    await page.waitForFunction(()=>document.body.dataset.sprint==='true');
    await page.mouse.up();
    await page.waitForFunction(()=>document.body.dataset.sprint==='false');
    const initial=await position();
    await pushPad(0,-34);
    assert((await position())[2]<initial[2]-.2,'up on the round stick moves forward');
    const toggle=page.locator('#landscape');
    await toggle.click();
    await page.waitForFunction(()=>document.querySelector('canvas').clientWidth===852);
    const landscape=await position();
    await pushPad(30,0);
    assert((await position())[2]<landscape[2]-.2,'the rotated stick maps physical right to logical up');
    await page.screenshot({path:resolve(evidence,'landscape.png')});
    await page.reload();
    await page.waitForFunction(()=>document.body.dataset.ready==='true');
    assert.equal(await toggle.getAttribute('aria-pressed'),'true');
    await toggle.click();
    await page.waitForFunction(()=>document.querySelector('canvas').clientWidth===393);
    for(const kind of ['cucumber','urchin','abalone','anemone','coral','star']){
      const id=await page.evaluate(kind=>window.__aimForHarvest(kind,0,kind==='cucumber'?'animal':undefined),kind);
      assert(id,'a shallow specimen is reachable: '+kind);
      await page.waitForFunction(id=>document.body.dataset.lastCaught===id,id,{timeout:9000});
    }
    const cucumber=await page.evaluate(()=>window.__aimForHarvest('cucumber',0,'instance'));
    assert(cucumber?.startsWith('h:')&&Number(cucumber.split(':')[3])>=20);
    await page.waitForFunction(id=>document.body.dataset.lastCaught===id,cucumber);
    const conch=await page.evaluate(()=>window.__aimForHarvest('conch',0));
    assert(conch?.startsWith('n:'),'existing conch instances have stable catch IDs');
    await page.waitForFunction(id=>document.body.dataset.lastCaught===id,conch);
    const profile=await page.evaluate(()=>JSON.parse(localStorage.getItem('blue-hour.snorkel.v1')));
    assert.equal(profile.totals.conch,1);
    assert(profile.depleted[conch]>Date.now()+700000);
    assert.equal(profile.totals.cucumber,2);
    assert(['urchin','abalone','anemone','coral','star'].every(kind=>profile.totals[kind]===1));
    assert(profile.depleted[cucumber]>Date.now()+700000);
    assert(Object.values(profile.depleted).filter(until=>until>Date.now()+680000).length>=6);
    await page.waitForTimeout(1650);
    const prior=await position();
    await page.reload();
    await page.waitForFunction(()=>document.body.dataset.ready==='true');
    assert(Math.hypot(...(await position()).map((coordinate,i)=>coordinate-prior[i]))<.3);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('blue-hour.snorkel.v1')).score),profile.score);
    for(const kind of ['crab','scallop']){
      const escaped=await page.evaluate(kind=>window.__inspectRepeatedEscape(kind),kind);
      assert(escaped.first&&escaped.second&&escaped.tracking&&escaped.hidden&&escaped.seconds>470,JSON.stringify({kind,escaped}));
      assert.equal(escaped.odds[0],0);
      assert.equal(escaped.odds[1],kind==='crab'?.10:.14);
      assert(escaped.odds[4]>escaped.odds[1]&&escaped.odds[11]<.34);
      if(kind==='scallop')assert(escaped.keptInView&&escaped.travel>4.6,JSON.stringify(escaped));
      else assert(escaped.travel>4&&escaped.depthBeforeDig<.005,JSON.stringify(escaped));
    }
    await page.evaluate(()=>{
      const profile=JSON.parse(localStorage.getItem('blue-hour.snorkel.v1'));
      delete profile.depleted.s1;
      localStorage.setItem('blue-hour.snorkel.v1',JSON.stringify(profile));
    });
    await page.reload();
    await page.waitForFunction(()=>document.body.dataset.ready==='true');
    const chase=await page.evaluate(()=>window.__inspectRepeatedEscape('scallop',true));
    assert.equal(chase.target,chase.expected);
    const movingCue=page.locator('#catch-cue.pursuit');
    await movingCue.click();
    assert(!(await page.evaluate(()=>JSON.parse(localStorage.getItem('blue-hour.snorkel.v1')).depleted.s1)));
    assert.notEqual(await page.evaluate(()=>window.__followMovingCatch(.95)),'s1');
    assert.equal(await page.evaluate(()=>window.__followMovingCatch(1.7)),'s1');
    const fish=await page.evaluate(()=>window.__inspectFishCatch());
    assert(fish.offered==='f1'&&!fish.early&&fish.caught&&fish.hidden,JSON.stringify(fish));
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('blue-hour.snorkel.v1')).totals.fish),1);
    assert.deepEqual(errors,[]);
    const jelly=await page.evaluate(()=>window.__inspectJellyCatch());
    assert(jelly.twoRings&&!jelly.early&&jelly.caught.length===2&&jelly.hidden===2,JSON.stringify(jelly));
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('blue-hour.snorkel.v1')).totals.jelly),2);
    console.log('Verified sprint input, persistent dives, escapes, fish and parallel jellyfish locks.');
  }else if(args.includes('--octopus-sequence')){
    await page.setViewportSize({width:800,height:480});
    const encoder=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate','25',
      '-vcodec','mjpeg','-i','pipe:0','-an','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',
      resolve(evidence,'octopus.mp4')],{stdio:['pipe','ignore','inherit']});
    const closed=once(encoder,'close');
    const frames=[];
    try{
      for(let i=0;i<=145;i++){
        frames.push(await page.evaluate(frame=>window.__octopusSequence(frame),i));
        const shot=await page.screenshot({type:'jpeg',quality:88});
        if(!encoder.stdin.write(shot))await once(encoder.stdin,'drain');
      }
    }finally{encoder.stdin.end();}
    assert.equal((await closed)[0],0);
    assert(frames.slice(0,75).every(f=>f.state==='resting'));
    assert(frames.slice(75).some(f=>f.state==='retreating'));
    const resting=frames.slice(0,75);
    for(let a=0;a<8;a++){
      const start=resting[0].arms[a];
      assert(resting.some(f=>Math.hypot(...f.arms[a].map((v,k)=>v-start[k]))>.025),'arm '+a+' explores at rest');
    }
    assert(resting.some(f=>f.planted>=2&&f.planted<=6),'some arms hold while others explore');
    assert.deepEqual(errors,[]);
    console.log('Rendered resting and retreating arms at 25 fps.');
  }else if(crabClaws){
    const armMotion=[];
    for(const [name,angle,elevation] of [['front',.16,.53],['side',Math.PI/2,.34],['high',.1,1.46]]){
      const renderPose=async (label,gape)=>{
        const pose=await page.evaluate(([angle,elevation,gape])=>window.__inspectClaws(angle,gape,elevation),[angle,elevation,gape]);
        await page.screenshot({path:resolve(evidence,label+'-'+name+'.png')});
        return pose;
      };
      const rest=await renderPose('tucked',0),raised=await renderPose('raised',1);
      const frames=name==='front' ? [await renderPose('opening',.45),await renderPose('half-open',.72),raised] : [raised];
      const center=rest.skin.map((v,i)=>({v,i})).filter(({v})=>Math.abs(v[0])<.105&&v[1]>.19&&v[2]>-.142);
      assert(center.length>40&&center.every(({v,i})=>v.every((axis,j)=>axis===raised.skin[i][j])),
        'posing both claws leaves the central shell intact');
      const count=rest.fingers.length/6;
      assert(Number.isInteger(count)&&count>50);
      const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
      for(const pose of frames){
        for(let start=0;start<rest.fingers.length;start+=count){
          for(let i=start+1;i<start+count;i++){
            assert(Math.abs(distance(pose.fingers[start],pose.fingers[i])-
              distance(rest.fingers[start],rest.fingers[i]))<1e-6,'finger length and cross section are rigid through the motion');
          }
        }
      }
      if(name==='front'){
        const subtract=(a,b)=>a.map((value,axis)=>value-b[axis]);
        const mean=points=>points[0].map((_,axis)=>points.reduce((sum,p)=>sum+p[axis],0)/points.length);
        for(const [side,shoulder,elbow,palm] of [
          [1,[.151,.224,-.144],[.223,.260,-.151],4],
          [-1,[-.154,.212,-.132],[-.226,.241,-.139],5],
        ]){
          const elbowPatch=rest.skin.map((p,i)=>({i,gap:distance(p,elbow)}))
            .sort((a,b)=>a.gap-b.gap).slice(0,6).map(v=>v.i);
          const measure=pose=>{
            const elbowCenter=mean(elbowPatch.map(i=>pose.skin[i]));
            const wristCenter=mean(pose.fingers.slice(palm*count,palm*count+16));
            const upper=subtract(elbowCenter,shoulder),lower=subtract(wristCenter,elbowCenter);
            const heading=segment=>Math.atan2(-segment[2],side*segment[0]);
            const elbowTurn=heading(lower)-heading(upper);
            return {upper,lower,elbowTurn};
          };
          const closed=measure(rest),half=measure(frames[0]),open=measure(raised);
          armMotion.push({side,closed,half,open});
        }
      }
      const jointDirection=(pose,start)=>pose.fingers[start+count-1].map((value,axis)=>value-pose.fingers[start][axis]);
      for(const start of [0,2*count]){
        for(const pose of frames.slice(0,-1)){
          const [x,y,z]=jointDirection(pose,start);
          assert(y>0&&-z>Math.abs(x),'the wrist lifts in front of the mouth instead of sweeping sideways');
        }
        const tipGap=pose=>distance(pose.fingers[start+count-1],pose.fingers[start+2*count-1]);
        assert(tipGap(raised)>tipGap(rest)+.018,'the tips actually separate when the claw opens');
      }
    }
    const reach=await page.evaluate(()=>window.__clawReach());
    await writeFile(resolve(evidence,'claw-reach.json'),JSON.stringify(reach,null,2));
    await writeFile(resolve(evidence,'claw-arm-motion.json'),JSON.stringify(armMotion,null,2));
    assert(armMotion.length===2&&armMotion.every(({closed,half,open})=>
      half.upper[1]-closed.upper[1]>.010&&open.upper[1]-closed.upper[1]>.018&&
      closed.lower[2]-open.lower[2]>.018&&open.elbowTurn-closed.elbowTurn>.18),
      'the near arm lifts at the shoulder and the far arm bends independently at the elbow');
    const raised=reach.filter(pose=>pose.defense>=.8);
    assert(raised.every(pose=>pose.lead>.03&&pose.forward>.045&&pose.rise>.035),
      'raised tips stay ahead of the mouth and point forward even when the shell pitches up');
    assert.deepEqual(errors,[]);
    console.log('Rendered the tucked and raised claw poses from the front, side and above');
  }else if(crestFoam){
    await page.setViewportSize({width:1000,height:600});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    let addedPixels=0;
    for(const [i,time,yaw,pitch] of [[0,4,1.48,-.17],[1,4.4,1.48,-.17],[2,4.8,1.48,-.17],[3,6.65,-.42,-.15]]){
      assert(await page.evaluate(([t,y,p])=>window.__inspectCrestFoam(t,y,p,true),[time,yaw,pitch]));
      const layer=await page.screenshot({path:resolve(evidence,'foam-'+i+'.png')});
      await page.evaluate(([t,y,p])=>window.__inspectCrestFoam(t,y,p,false),[time,yaw,pitch]);
      const film=await page.screenshot({path:resolve(evidence,'film-'+i+'.png')});
      const a=PNG.sync.read(layer).data,b=PNG.sync.read(film).data;
      let changed=0;
      for(let j=0;j<a.length;j+=4)if(a[j]-b[j]>10&&a[j+1]-b[j+1]>10)changed++;
      addedPixels+=changed;
    }
    assert(addedPixels>1000,'lit crest mesh is rendered above the surface film');
    const textures=[];
    for(const time of [4.4,4.56,4.72]){
      await page.evaluate(time=>window.__foamTextureFrame(time),time);
      const bytes=await page.screenshot({path:resolve(evidence,'material-'+time+'.png')});
      textures.push(PNG.sync.read(bytes).data);
    }
    const changed=textures.slice(1).map((frame,i)=>{
      let pixels=0;
      const base=textures[i];
      for(let p=0;p<frame.length;p+=4)if(Math.abs(frame[p]-base[p])>9&&Math.abs(frame[p+1]-base[p+1])>8)pixels++;
      return pixels;
    });
    assert(changed.every(count=>count>180),'foam material travels even with geometry, camera and lighting frozen');
    await page.evaluate(()=>window.__foamTextureFrame(null));
    for(let i=0;i<23;i++){
      const elapsed=i/18;
      await page.evaluate(e=>window.__inspectCrestFoam(4.1+e,1.48,-.17,true,e-.30),elapsed);
      await page.screenshot({path:resolve(evidence,'roll-'+String(i).padStart(2,'0')+'.png')});
    }
    await writeFile(resolve(evidence,'roll-motion.json'),JSON.stringify({addedPixels,textureChangedPixels:changed},null,2));
    assert.deepEqual(errors,[]);
    console.log('Rendered crest foam, wake, and material motion on a fixed mesh',addedPixels,changed);
  }else if(crestLight){
    await page.setViewportSize({width:480,height:320});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const report={};
    for(const layer of ['scene','focus']){
      const rows=[];
      let previous;
      let lastStep=[];
      for(let i=0;i<=78;i++){
        const time=3.5+i*.03125;
        await page.evaluate(([time,layer])=>window.__inspectCrestLight(time,0,layer),[time,layer]);
        const bytes=await page.screenshot();
        const png=PNG.sync.read(bytes);
        const pixels=[];
        for(let y=145;y<282;y+=2)for(let x=94;x<393;x+=2){
          const p=(y*png.width+x)*4;
          pixels.push(.2126*png.data[p]+.7152*png.data[p+1]+.0722*png.data[p+2]);
        }
        if(previous){
          const step=pixels.map((value,id)=>value-previous[id]);
          const change=step.map(value=>Math.abs(value)).sort((a,b)=>a-b);
          const jerk=lastStep.length?step.map((value,id)=>Math.abs(value-lastStep[id])).sort((a,b)=>a-b):[];
          const bend=lastStep.length?step.reduce((sum,value,id)=>sum+(value-lastStep[id])**2,0)/step.length:0;
          rows.push({time,p95:change[Math.floor(.95*change.length)],jerk:jerk[Math.floor(.95*jerk.length)]??0,bend});
          lastStep=step;
        }
        if([0,22,53,76].includes(i))await writeFile(resolve(evidence,layer+'-'+i+'.png'),bytes);
        previous=pixels;
      }
      report[layer]=rows;
    }
    for(const [i,shift] of [0,.20,.40,.60].entries()){
      await page.evaluate(shift=>window.__inspectCrestLight(4,shift,'scene'),shift);
      await page.screenshot({path:resolve(evidence,'glide-'+i+'.png')});
    }
    await writeFile(resolve(evidence,'crest-light.json'),JSON.stringify(report,null,2));
    assert.deepEqual(errors,[]);
    console.log('Captured continuous samples of the crest with and without dynamic shadows');
  }else if(shoreOptics){
    await page.setViewportSize({width:1000,height:650});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const samples=[];
    for(const [name,yaw,time,pitch] of [
      ['sea-backlit',-1.03,4,.07],['sea-frontlit',1.48,4,.07],['sea-moving',-1.03,5.25,.07],['sea-whitecap-close',1.48,4,-.22],
    ]){
      await page.evaluate(([yaw,time,pitch])=>window.__inspectSky(yaw,time,pitch),[yaw,time,pitch]);
      await page.screenshot({path:resolve(evidence,name+'.png')});
    }
    for(const [name,time,deep] of [['bed-shallow',4,false],['bed-shallow-later',4.45,false],['bed-deeper',4,true]]){
      const depth=await page.evaluate(([time,deep])=>window.__inspectBottomLight(time,deep),[time,deep]);
      samples.push({name,depth});
      await page.screenshot({path:resolve(evidence,name+'.png')});
    }
    for(const offset of [-5,0,6]){
      await page.evaluate(offset=>window.__inspectBedCrest(offset),offset);
      await page.screenshot({path:resolve(evidence,'bed-crest-'+offset+'.png')});
    }
    const crab=await page.evaluate(()=>window.__crabStance());
    await writeFile(resolve(evidence,'shore-optics.json'),JSON.stringify({samples,crab},null,2));
    assert(crab.rest.pitch>.39&&crab.step.pitch>.26&&crab.step.pitch<crab.rest.pitch);
    assert(crab.rest.frontRise>.084&&crab.raised.frontRise>crab.rest.frontRise,
      'the front edge of the shell lifts around the lower rear');
    assert(Math.min(...crab.rest.apex)>.029,'each knee arches above its own hip');
    for(const offset of [0,4]){
      const {splay,kneeReturn,lowerReach,legLengths}=crab.rest;
      const angles=splay.slice(offset,offset+4);
      assert(angles.every((angle,i)=>i===0||angle-angles[i-1]>.2)&&angles[3]-angles[0]>1.05,
        'walking legs fan from front to back');
      assert(kneeReturn[offset+2]>.044&&kneeReturn[offset+3]>.048,
        'each rear leg folds inward from its outer knee');
      assert(lowerReach.slice(offset,offset+4).every(reach=>reach<.16)&&legLengths[offset+3]<legLengths[offset+1]*.86,
        'the lower legs stay short and the last pair is compact');
    }
    assert(crab.rest.contact.every(gap=>gap>0&&gap<.008),'all eight resting toes reach the seafloor');
    assert(crab.step.contact.filter(gap=>gap<.01).length>=4&&Math.max(...crab.step.contact)>.021,
      'one set of legs supports weight as the other set swings');
    assert(crab.minSupport>.023&&crab.rest.supportMargin>.023&&crab.raised.supportMargin>.023,
      'the center estimate remains inside the planted feet at rest, walking and displaying: '+
      JSON.stringify({walk:crab.minSupport,rest:crab.rest.supportMargin,raised:crab.raised.supportMargin}));
    assert.deepEqual(errors,[]);
    console.log('Rendered fixed views of wind crests and shallow-to-deep focusing',samples);
  }else if(octopusTurn){
    await page.setViewportSize({width:840,height:500});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const turns=[];
    for(let i=0;i<=58;i++){
      turns.push(await page.evaluate(i=>window.__inspectOctopusTurn(i),i));
      if(i%2===0)await page.screenshot({path:resolve(evidence,'turn-'+String(i/2).padStart(2,'0')+'.png')});
    }
    const reversing=turns.findIndex(item=>Math.abs(item.turn)>Math.PI*.90);
    await writeFile(resolve(evidence,'turn.json'),JSON.stringify(turns,null,2));
    assert(reversing>=32&&reversing<=54,'a U-turn visibly takes time and completes');
    assert(turns.every(item=>Math.abs(item.turnStep)<.087),'orientation changes by at most 5 degrees in 40 ms');
    assert(turns.some(item=>Math.abs(item.flex)>.70),'mantle and arms bend through the turn');
    const wristMotion=turns.map(item=>item.wrists);
    assert(wristMotion.some(frame=>frame.some((arm,a)=>arm.filter((angle,j)=>
      Math.abs(angle-wristMotion[0][a][j])>.07).length>=2)), 'multiple proximal joints bend through the turn');
    assert(turns.slice(0,18).every(item=>item.translation<.21),'the animal brakes while turning');
    assert.deepEqual(errors,[]);
    console.log('Captured continuous octopus reversal',reversing*.04);
  }else if(dolphinStroke){
    const {frames,overflow}=await page.evaluate(()=>window.__dolphinStrokes());
    const results=[];
    for(const index of [0,1]){
      const power=[],recovery=[],height=frames.map(frame=>frame[index].y);
      for(let i=1;i<frames.length;i++){
        const a=frames[i-1][index],b=frames[i][index];
        const speed=Math.hypot(a.x-b.x,a.z-b.z)/.02,tailSpeed=(b.y-a.y)/.02;
        if(tailSpeed<-.76)power.push(speed);
        if(tailSpeed>.76)recovery.push(speed);
      }
      const mean=values=>values.reduce((sum,value)=>sum+value,0)/values.length;
      const result={sweep:Math.max(...height)-Math.min(...height),power:mean(power),recovery:mean(recovery)};
      assert(result.sweep>.54&&result.power>result.recovery*1.45,JSON.stringify(result));
      results.push(result);
    }
    assert(overflow<=.001,'the displaced tail fits the geometry and swimmer bounds');
    for(let i=0;i<38;i++){
      await page.evaluate(time=>window.__dolphinShot(time),7.95+i/18);
      await page.screenshot({path:resolve(evidence,'swim-'+String(i).padStart(2,'0')+'.png')});
    }
    await writeFile(resolve(evidence,'dolphin-stroke.json'),JSON.stringify(results,null,2));
    assert.deepEqual(errors,[]);
    console.log('Checked dolphin downstroke, recovery and travel for both animals',results);
  }else if(motion){
    const turtle=await page.evaluate(()=>window.__turtleStrokes());
    await writeFile(resolve(evidence,'turtle-strokes.json'),JSON.stringify(turtle,null,2));
    for(const fin of [0,1]){
      const heights=turtle.frames.map(frame=>frame.y[fin]);
      assert(Math.max(...heights)<.22,'the recovery stays close to the shoulder plane');
      assert(Math.max(...heights)-Math.min(...heights)>.45,'each leading flipper visibly sweeps');
    }
    assert(turtle.maxFinKink<.44,'the blade stays curved without a sharp fold during the stroke');
    assert(turtle.maxEnvelope<=.001&&turtle.maxShellShift<.001,'the turtle shell stays rigid and fins fit the swimming volume');
    const rates=turtle.frames.slice(1).map((frame,i)=>({phase:frame.phase,
      step:Math.hypot(frame.x-turtle.frames[i].x,frame.z-turtle.frames[i].z)}));
    const speedOf=(low,high)=>{
      const values=rates.filter(frame=>frame.phase>low&&frame.phase<high);
      return values.reduce((sum,frame)=>sum+frame.step,0)/values.length;
    };
    assert(speedOf(.28,.54)>speedOf(.72,.96)*1.40,'the power stroke increases actual travel speed');
    const views=[['rear',[-5.15,1.04,.95]],['side',[.25,.95,5.40]],['front',[4.85,1.07,1.84]]];
    for(const [angle,offset] of views)for(const [stroke,time] of [['recover',.1],['power',.75]]){
      await page.evaluate(([time,offset])=>window.__turtleShot(time,offset),[time,offset]);
      await page.screenshot({path:resolve(evidence,'turtle-'+angle+'-'+stroke+'.png')});
    }
    const poses=[];
    for(const [name,time] of [['rest',0],['draw-in',.80],['jet',1.40],['glide',1.80]]){
      poses.push(await page.evaluate(time=>window.__octopusShot(time),time));
      await page.screenshot({path:resolve(evidence,'octopus-'+name+'.png')});
    }
    assert(poses.includes('retreating'));
    assert.deepEqual(errors,[]);
    console.log('Verified synchronized turtle strokes and rendered octopus jet poses',poses);
  }else if(ecosystem){
    await page.evaluate(()=>window.__trackSediment());
    const octopus=await page.evaluate(()=>window.__inspectOctopus());
    await writeFile(resolve(evidence,'octopus-path.json'),JSON.stringify(octopus,null,2));
    assert(octopus.initiallyVisible);
    assert(octopus.frames.some(frame=>frame.state==='retreating'));
    assert(octopus.frames.some(frame=>frame.state==='sheltered'&&frame.hidden),'the rendered wreck or reef obscures the octopus from the dive approach');
    assert(octopus.maxStep<.20&&octopus.overlap<.007&&octopus.retreatMeters>1.8&&octopus.returnMeters<.1);
    assert(octopus.swimming.some(frame=>frame.trailing>=5&&frame.swept>=5),
      'the extending arms trail while the others can curl near the body');
    const mantle=octopus.swimming.map(frame=>frame.width);
    assert(Math.max(...mantle)-Math.min(...mantle)>.019,'the living mantle changes shape during a jet');
    assert(Math.max(...octopus.swimming.map(frame=>frame.pace))>1.5,'the retreat accelerates in pulses');
    const jetFrames=octopus.swimming.filter(frame=>frame.pace>1.1&&frame.glide>.93);
    assert(jetFrames.length>=5&&jetFrames.every(frame=>frame.proximal===8),'all eight proximal arms trail in the jet');
    const sections=octopus.swimming.filter(frame=>frame.pace>1.1).map(frame=>frame.section);
    assert(octopus.sections>=6&&sections.every(section=>section>1.10),'the middle of the rendered arms keeps thickness during a jet');
    const beds=[];
    for(const [x,z] of [[4,-10],[4,-77],[120,-163]]){
      const bed=await page.evaluate(([x,z])=>window.__inspectBeds(x,z),[x,z]);
      assert(bed.both.length>0,'crabs walk and pause near '+x+','+z+' '+JSON.stringify(bed));
      assert.deepEqual(bed.origins,bed.reloaded,'spawn locations and IDs survive a streamed-out chunk');
      const distances=bed.origins.map(a=>Math.hypot(a.x-bed.center[0],a.z-bed.center[1]));
      assert(Math.max(...distances)-Math.min(...distances)>2.8,'targets occupy a patch of seabed, including its interior');
      assert(bed.origins.every((a,i)=>bed.origins.slice(i+1).every(b=>Math.hypot(a.x-b.x,a.z-b.z)>1.64)),
        'collectible animals keep their spawn clearance');
      const scallop=bed.targets.find(animal=>animal.kind==='scallop');
      assert(scallop,'catchable scallops are present in the remote habitat');
      if(beds.length<2){
        await page.evaluate(id=>window.__previewShore(id,1.58),scallop.id);
        await page.waitForFunction(id=>document.body.dataset.lastCaught===id,scallop.id);
        assert(await page.locator('#task-strip').isVisible());
      }
      beds.push({x,z,...bed});
    }
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('blue-hour.snorkel.v1')));
    assert.equal(saved.catches.mixed.filter(id=>id.startsWith('s:')).length,2);
    const gentleSteps=await page.evaluate(()=>window.__crabDust);
    assert(gentleSteps.some(puff=>puff.force>.32&&puff.force<.76&&puff.count<=2),'ordinary crab steps stir finer sand');
    await writeFile(resolve(evidence,'crab-walk-dust.json'),JSON.stringify(gentleSteps,null,2));
    assert.deepEqual(errors,[]);
    await writeFile(resolve(evidence,'ecosystem.json'),JSON.stringify({octopus,beds},null,2));
    console.log('Verified distant captures, moving and resting crabs, octopus retreat and return',octopus.maxUpdateMs);
  }else if(waterline){
    await page.setViewportSize({width:450,height:800});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const captures=[['sky',.23,4.2],['waterline',.008,4.2],['waterline-second',.008,5.4],['below',-.40,4.2]];
    for(const [name,height,time] of captures){
      const sample=await page.evaluate(([height,time])=>window.__inspectWave(height,time),[height,time]);
      assert.equal(sample.below,height<.15);
      assert.equal(sample.line,Math.abs(height)<.135);
      const screenshot=PNG.sync.read(await page.screenshot({path:resolve(evidence,name+'.png')}));
      const middle=(Math.floor(screenshot.height/2)*screenshot.width+Math.floor(screenshot.width/2))*4;
      assert(screenshot.data[middle+2]>30,name+' rendered into the resized canvas');
    }
    const skyFrames=[];
    for(const [name,yaw,time] of [['cloud-initial',1.48,0],['cloud-later',1.48,45],['sky-antimeridian',Math.PI,45]]){
      await page.evaluate(([yaw,time])=>window.__inspectSky(yaw,time),[yaw,time]);
      skyFrames.push(PNG.sync.read(await page.screenshot({path:resolve(evidence,name+'.png')})));
    }
    const [before,after]=skyFrames;
    let change=0;
    for(let y=150;y<400;y++)for(let x=95;x<355;x++){
      const p=(y*before.width+x)*4;
      change+=Math.abs(before.data[p]-after.data[p]);
    }
    assert(change/(260*250)>.65,'sky pixels visibly drift over 45 seconds at a fixed camera');
    await page.setViewportSize({width:1000,height:650});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const angularDrift=.056*Math.sin(45*.011)+.012*Math.sin(45*.021);
    const horizon=[];
    for(const [name,yaw,time] of [['cloud-horizon',1.48,0],['cloud-horizon-aligned',1.48+angularDrift,45]]){
      await page.evaluate(([yaw,time])=>window.__inspectSky(yaw,time,.14),[yaw,time]);
      horizon.push(PNG.sync.read(await page.screenshot({path:resolve(evidence,name+'.png')})));
    }
    let difference=0;
    for(let y=110;y<390;y++)for(let x=110;x<890;x++){
      const index=(y*horizon[0].width+x)*4;
      difference+=Math.abs(horizon[0].data[index]-horizon[1].data[index]);
    }
    assert(difference/(780*280)<.45,'compensating by one angle keeps the low and high clouds aligned');

    assert.deepEqual(errors,[]);
    console.log('Rendered moving clouds, panorama seam headings, waterline and submerged views');
  }else if(scallopTask){
    await page.addInitScript(()=>{
      localStorage.setItem('blue-hour.snorkel.v1',JSON.stringify({version:2,task:'single',assigned:true,guideSeen:true,
        catches:{mixed:[],trail:[],single:[],quiet:[],split:[]},totals:{crab:0,scallop:0},score:0,tasks:0,cleared:[]}));
    });
    await page.reload();
    await page.waitForFunction(()=>document.body.dataset.ready==='true');
    await page.getByText('上浮前捞齐　扇贝 0/3').waitFor();
    assert.equal(await page.locator('#task-air').isVisible(),false);
    const take=async id=>{
      await page.evaluate(id=>window.__previewShore(id,2.05,.461),id);
      await page.waitForFunction(id=>document.body.dataset.captureTarget===id,id);
      await page.getByRole('button',{name:'捕捞扇贝'}).click();
      await page.waitForFunction(id=>document.body.dataset.lastCaught===id,id);
    };
    await take('s1');
    await page.getByText('上浮前捞齐　扇贝 1/3').waitFor();
    const start=Number(await page.locator('body').getAttribute('data-simulation-time'));
    await page.waitForFunction(t=>Number(document.body.dataset.simulationTime)>t+34,start,{timeout:50000});
    await take('s2');
    await page.getByText('上浮前捞齐　扇贝 2/3').waitFor();
    await take('s3');
    await page.getByText('✓ 已完成',{exact:false}).waitFor();
    const save=await page.evaluate(()=>JSON.parse(localStorage.getItem('blue-hour.snorkel.v1')));
    assert.equal(save.score,100);
    assert.deepEqual(save.catches.single,['s1','s2','s3']);
    assert.deepEqual(errors,[]);
    console.log('Completed 1/3 → 2/3 → 3/3 after waiting past the old 32 second limit');
  }else if(shoreQA) {
    const checkPage=async(task,id,kind)=>{
      const held=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
      const errors=[];
      held.on('pageerror',error=>errors.push(error.message));
      held.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errors.push(m.text());});
      await held.route('**/reef.js',route=>route.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text}));
      await held.addInitScript(task=>{
        const key='blue-hour.snorkel.v1';
        localStorage.setItem(key,JSON.stringify({version:2,task,assigned:true,guideSeen:true,
          catches:{mixed:[],trail:[],single:[],quiet:[],split:[]},totals:{crab:0,scallop:0},score:0,tasks:0,cleared:[]}));
        window.flight=[];
        const sample=()=>{
          const frame=document.body?.dataset?.escape;
          if(frame)window.flight.push(frame);
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      },task);
      await held.goto(origin.href);
      await held.waitForFunction(()=>document.body.dataset.ready==='true');
      await held.evaluate(()=>window.__trackSediment());
      await held.evaluate(id=>window.__previewShore(id,3.23),id);
      await held.keyboard.down('w');
      try{
        await held.waitForFunction(id=>document.body.dataset.lastFled===id,id,{timeout:10000});
      }finally{await held.keyboard.up('w');}
      await held.waitForFunction(id=>document.body.dataset.escape?.startsWith(id+','),id);
      await held.waitForFunction(([id,kind])=>{
        const pose=document.body.dataset.escape?.split(',')||[];
        return pose[0]===id&&Number(pose[6])>(kind==='crab'?.70:.42);
      },[id,kind]);
      await held.screenshot({path:resolve(evidence,kind+'-escape.png')});
      if(kind==='crab'){
        await held.waitForFunction(()=>window.__crabDust.some(puff=>puff.force>.84));
        await held.evaluate(()=>new Promise(resolve=>{
          let left=9;
          const frame=()=>--left?requestAnimationFrame(frame):resolve();
          requestAnimationFrame(frame);
        }));
        await held.screenshot({path:resolve(evidence,'crab-kick.png')});
      }
      await held.waitForFunction(id=>!document.body.dataset.escape?.startsWith(id+','),id);
      const flight=(await held.evaluate(()=>window.flight)).filter(frame=>frame.startsWith(id+','))
        .map(frame=>frame.split(',').slice(2).map(Number));
      assert(flight.length>=14);
      const a=flight.at(0),b=flight.at(-1);
      assert(Math.hypot(a[0]-b[0],a[2]-b[2])>.9);
      if(kind==='crab'){
        const dust=await held.evaluate(()=>window.__crabDust);
        await writeFile(resolve(evidence,'crab-foot-dust.json'),JSON.stringify(dust,null,2));
        assert(dust.some(puff=>puff.force>.84&&puff.count>=3)&&dust.every(puff=>Math.abs(puff.gap-.025)<.001),
          'fast footfalls produce scale-adjusted dust at the floor');
        assert(new Set(dust.map(puff=>puff.origin.map(n=>n.toFixed(2)).join(','))).size>4);
        const warning=flight.find(frame=>frame[4]>.90);
        assert(warning&&Math.hypot(warning[0]-a[0],warning[2]-a[2])<.035,'claws rise while the crab still holds its ground');
        const travel=frame=>Math.hypot(frame[0]-a[0],frame[2]-a[2]);
        assert(flight.some(frame=>travel(frame)>.76&&frame[4]>.87),'the crab keeps both claws raised through the run');
        const settling=flight.filter(frame=>frame[4]>.12&&frame[4]<.86&&travel(frame)>.95);
        assert(settling.length>=8&&settling.every((frame,i)=>i===0||frame[4]<=settling[i-1][4]+.001),
          'the claws lower gradually during the deceleration');
        assert(flight.slice(-5).every(frame=>frame[4]<.02),'the claws are tucked at the end of the run');
      }
      if(kind==='scallop'){
        const gapes=flight.map(frame=>frame[4]);
        assert(Math.max(...flight.map(frame=>frame[3]))>.37);
        assert(gapes.some(gape=>gape>.38));
        assert(gapes.filter((gape,i)=>gape>.31 && i>0 && gapes[i-1]<=.31).length>=3);
        assert((await held.evaluate(id=>window.__shoreJoint(id),id)).gap<1e-7);
      }
      await held.evaluate(id=>window.__previewShore(id,2.05,.461),id);
      await held.waitForFunction(id=>document.body.dataset.captureTarget===id,id,{timeout:6000});
      const cue=held.getByRole('button',{name:kind==='crab'?'捕捞螃蟹':'捕捞扇贝'});
      await cue.tap({timeout:8000});
      await held.waitForFunction(id=>document.body.dataset.lastCaught===id,id);
      const save=await held.evaluate(()=>JSON.parse(localStorage.getItem('blue-hour.snorkel.v1')));
      assert.equal(save.score,kind==='crab'?20:10);
      assert.deepEqual(save.catches[task],[]);
      assert.deepEqual(save.extras,[id]);
      assert.deepEqual(errors,[]);
      await held.close();
      return {id,kind,frames:flight.length,length:Math.hypot(a[0]-b[0],a[2]-b[2])};
    };
    const results=[await checkPage('split','c1','crab'),await checkPage('split','s1','scallop')];
    await writeFile(resolve(evidence,'shore-checks.json'),JSON.stringify(results,null,2)+'\n');
    console.log(results);
  }else if(shadows){
    const results={};
    const sample=async path=>{
      const bits=await page.screenshot(path?{path}:{});
      return PNG.sync.read(bits);
    };
    const difference=(a,b,margin=0)=>{
      let count=0;
      for(let y=Math.floor(a.height*margin);y<Math.ceil(a.height*(1-margin));y++)
        for(let x=Math.floor(a.width*margin);x<Math.ceil(a.width*(1-margin));x++){
          const i=(y*a.width+x)*4;
          if(Math.max(...[0,1,2].map(c=>Math.abs(a.data[i+c]-b.data[i+c])))>9)count++;
        }
      return count;
    };
    const benthic=['cucumber','conch','scallop','star'];
    const targets=['cucumber','conch','scallop','star','crab','live-scallop','grass','kelp','coral','branching-coral',
      'rock','anemone','abalone','urchin','eel','wreck-hull','octopus','tang','butterfly','clown','turtle','dolphin'];
    for(const kind of targets){
      await page.evaluate(kind=>{window.__toggleShadow(true);window.__inspectArt(kind,1,true);},kind);
      const lit=await sample(resolve(evidence,kind+'.png'));
      if(benthic.includes(kind))await page.evaluate(kind=>window.__hideSpecimenShadow(kind),kind);
      else await page.evaluate(()=>window.__toggleShadow(false));
      const flat=await sample();
      results[kind]=difference(lit,flat,.20);
      if(benthic.includes(kind))assert(results[kind]>120,kind+' has a rendered shadow');
    }
    await page.evaluate(()=>{window.__toggleShadow(true);window.__inspectSurface(true,true);});
    const surface=await sample(resolve(evidence,'above-water.png'));
    await page.evaluate(()=>window.__inspectSurface(true,false));
    const clear=await sample();
    assert.equal(difference(surface,clear,.13),0,'the topside sea occludes underwater geometry');
    await page.evaluate(()=>window.__inspectSurface(false,true));
    const underwater=await sample(resolve(evidence,'below-water.png'));
    await page.evaluate(()=>window.__inspectSurface(false,false));
    assert(difference(underwater,await sample())>1000,'the underwater fixture shows the hidden geometry');
    assert.deepEqual(errors,[]);
    await writeFile(resolve(evidence,'shadow-checks.json'),JSON.stringify({shadowPixelChanges:results,surfaceLeaks:0},null,2)+'\n');
    console.log(results);
  }else if(swimmers){
    const samples=[];
    for(const coords of [[1.5,17],[0,-39],[-15,-50],[18,-61],[27,-84],[55,-118]])
      samples.push(await page.evaluate(coords=>window.__inspectSwimmers(coords),coords));
    const overlaps=samples.reduce((n,s)=>n+Object.values(s.penetrations).reduce((a,b)=>a+b,0),0);
    const centers=samples.reduce((n,s)=>n+Object.values(s.centerInside).reduce((a,b)=>a+b,0),0);
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    if(baseline)assert(centers>0,'old routes should reproduce a swimmer center inside a drawn rock');
    else assert.equal(overlaps+centers,0,'swimmer body and tail envelope must clear drawn rock surfaces');
    await writeFile(resolve(evidence,'checks.json'),JSON.stringify({pass:true,baseline,overlaps,centers,samples},null,2)+'\n');
    console.log({overlaps,centers,samples:samples.length});
    process.exitCode=0;
  }else{
  const names=octopusOnly?['octopus']:wreckOnly?['wreck','wreck-hull']:reefTiling?['rock-east-top','rock-canyon-top','rock-shore-top','rock']:sandOnly?['sand']:snorkelFauna?['crab','crab-front','live-scallop','octopus']:spread?['entry','route','east','west','shelf','distant']:
    textureReview?['rock','sand','wreck-hull','kelp','branching-coral','star','abalone','urchin','tang','butterfly','turtle']:
    discoveries?['urchin','abalone','eel','bubbles']:
    materials?['star','coral','branching-coral','rock','sand','kelp']:
    benthic?['conch','scallop','cucumber']:
    additions?['wreck','wreck-hull','jelly','jelly-flock','grass','kelp']:
    anemones?['anemone','anemone-olive','anemone-wreck']:
    ['star','scallop','cucumber','conch','tang','butterfly','school','clown','turtle','dolphin',
      'coral','branching-coral','rock','kelp','grass','sand','surface','open-water'];
  for(const name of names){
    for(const view of spread?['play']:textureReview?['near']:['near','reverse','play']){
      const pose=await page.evaluate(([kind,view])=>window.__inspectArt(kind,view==='reverse'?-1:1,view!=='play'),[name,view]);
      assert(pose.clearance<.002,name+' '+view);
      if(textureReview||sandOnly||snorkelFauna||reefTiling||wreckOnly||octopusOnly)await page.screenshot({path:resolve(evidence,`${name}-${view}.png`)});
      else await page.screenshot({path:resolve(evidence,`${name}-${view}.jpg`),type:'jpeg',quality:88});
      views.push({name,view,...pose});
    }
  }
  let additionChecks;
  if(additions){
    additionChecks=await page.evaluate(()=>window.__inspectAdditions());
    assert.equal(additionChecks.rockIntersections,0,'wreck above the seabed must be clear of reefs');
    assert(additionChecks.exposed>1000&&additionChecks.buried>30,'recognizable hull with a settled base');
    assert(additionChecks.approaches.length>=5,'multiple points on the drawn wreck were approached');
    assert(additionChecks.barnacles>15,'small barnacle colonies are attached to drawn hull surfaces');
    assert(additionChecks.approaches.every(approach=>approach.overlap<.003),'actual camera clearance at the wreck');
    assert(additionChecks.jellyMotion>.03&&additionChecks.jellyRotationChanged&&additionChecks.visibleJellies>=3);
  }
  let anemoneChecks;
  let silhouetteChanges;
  if(anemones){
    anemoneChecks=await page.evaluate(()=>window.__inspectAnemones());
    assert.equal(anemoneChecks.length,6,'all authored placements must hit the drawn reef');
    for(const site of anemoneChecks){
      assert(Math.abs(site.anchor-.043)<.001 && site.contact<.002,`rock ${site.rock} foot contact`);
      const [near,far,culled]=site.exposed;
      assert(near>far*2 && far>0 && culled===0,`rock ${site.rock} mesh detail and culling`);
    }
    await page.evaluate(()=>window.__inspectArt('anemone-wreck',1,true));
    const frames=[];
    const canvas=page.locator('canvas');
    for(const time of [3.2,3.2,4.8]){
      await page.evaluate(time=>window.__isolateAnemone(time),time);
      frames.push(PNG.sync.read(await canvas.screenshot()));
    }
    const isTissue=(rgba,i)=>rgba[i]+rgba[i+1]+rgba[i+2]>48;
    const bounds=frames[0];
    const silhouetteDifference=frame=>{
      let count=0;
      for(let y=92;y<410;y++)for(let x=228;x<612;x++){
        const i=(y*bounds.width+x)*4;
        if(isTissue(bounds.data,i)!==isTissue(frame.data,i))count++;
      }
      return count;
    };
    assert(silhouetteDifference(frames[1])<32,'the silhouette is stable at an unchanged time');
    silhouetteChanges=silhouetteDifference(frames[2]);
    assert(silhouetteChanges>250,'the actual crown silhouette changes at a fixed camera');
  }
  let eelBehavior;
  if(discoveries){
    await page.evaluate(()=>window.__startEelApproach());
    await page.waitForFunction(()=>window.__eelState().nearestExposure>.95);
    await page.keyboard.down('w');
    try{await page.waitForFunction(()=>window.__eelState().position[2]<5.32);}
    finally{await page.keyboard.up('w');}
    await page.waitForFunction(()=>window.__eelState().nearestExposure<.16);
    const near=await page.evaluate(()=>window.__eelState());
    await page.keyboard.down('s');
    try{await page.waitForFunction(()=>window.__eelState().position[2]>8.85);}
    finally{await page.keyboard.up('s');}
    await page.waitForFunction(()=>window.__eelState().nearestExposure>.86);
    const returned=await page.evaluate(()=>window.__eelState());
    eelBehavior={near,returned};
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  await writeFile(resolve(evidence,'checks.json'),JSON.stringify({pass:true,views,eelBehavior,additionChecks,anemoneChecks,silhouetteChanges},null,2)+'\n');
  console.log(`Rendered ${views.length} local review views in ${evidence}`);
  }
}finally{await browser.close();}
