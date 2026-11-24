import './style.css';
import { CatchLog } from './catch-log';
import { installDiveControls } from './dive-controls';
import { installDiveEntry } from './dive-entry';
import { DiveSound } from './dive-sound';
import { CanyonRenderer, type View } from './engine';
import { holdInput } from './hold-input';
import { installHostLayout } from './host-layout';
import { collide, meshClearance } from './landscape';
import { shallowSite, shoreEntry } from './open-water';
import { Sprint } from './progression';
import { ShoreCatch } from './snorkel';
import { surfaceHeight } from './surface-view';

installHostLayout();

const stage = document.querySelector<HTMLElement>('#dive-stage')!;
const atEntry = () => stage.classList.contains('at-entry');
const canvas = document.querySelector<HTMLCanvasElement>('canvas')!;
const status = document.querySelector<HTMLElement>('#status')!;
const soundButton = document.querySelector<HTMLButtonElement>('#sound')!;
const depth = document.querySelector<HTMLElement>('#depth')!;
const sound = new DiveSound();
const log = new CatchLog();
const sprint=new Sprint();
const pad=document.querySelector<HTMLElement>('#swim-pad')!;
let staminaTick=-1;
let sprintState=sprint.state;
const keys = new Set<string>();
const surface = shallowSite.waterline;
const view: View = shoreEntry();

let renderer: CanyonRenderer;
let shore: ShoreCatch;
let t = 0, last = 0, lastDraw = 0, frame = 0, draws = 0;
let nextCheckpoint=0;
let ready = false, paused = false, lost = false;
let scuba=false;
type TouchAction = 'starting' | 'looking' | 'swimming';
let steeringWithPad=false;
let touchAction: TouchAction = 'starting', px = 0, py = 0, moved = 0, turnAt = -1;
let thrust = 0, slide = 0, lift = 0, guideUntil = -1, aimPitch = 0, slow = 0;
let swimYaw=view.yaw, swimPitch=view.pitch, slideYaw=view.yaw;
let lastIntent = performance.now();
const clamp = (x:number,a:number,b:number)=>Math.min(b,Math.max(a,x));

function wake() { lastIntent=performance.now(); }
function syncSound() {
  const state=ready?sound.state:'unavailable';
  soundButton.dataset.state=state;
  soundButton.disabled=state==='unavailable';
  soundButton.setAttribute('aria-pressed',String(state==='on'));
}
function useSound() {
  if(ready){sound.unlock();syncSound();}
}
soundButton.addEventListener('click',()=>{sound.toggle();syncSound();});

const controls=installDiveControls(()=>{
  if(!ready)return;
  if(guideUntil>=0)guideUntil=-1;
  steeringWithPad=look.engaged;
  if(!padSound){useSound();padSound=true;}
  wake();
},resetInput,()=>renderer?.resize(),enabled=>log.setLandscape(enabled),()=>sprint.release());
let padSound=false;

function startGuide(direction:'down'|'up') {
  resetInput();
  wake();
  useSound();
  aimPitch=direction==='down'?-.61:.78;
  guideUntil=t+(direction==='down'?1.1:1.5);
}

function loop(now:number) {
  frame=requestAnimationFrame(loop);
  if(!ready||paused||lost)return;
  const relaxed=!look.engaged&&!controls.engaged&&keys.size===0&&now-lastIntent>3200;
  if(now-lastDraw<(relaxed?30:10))return;
  const raw=last?(now-last)*.001:0;
  const dt=Math.min(.057,raw);
  t+=dt;
  last=lastDraw=now;
  const previous:[number,number,number]=[...view.pos];
  const turning=t-turnAt<.13;
  const guided=t<guideUntil;
  if(guided)view.pitch+=(aimPitch-view.pitch)*(1-Math.exp(-dt*12));

  // A drag from rest can adjust the view. A held swim keeps propulsion while steering.
  if(look.engaged && ((touchAction==='starting' && thrust>.44) || (touchAction==='looking' && !turning)))
    touchAction='swimming';
  const canvasSwim=look.engaged&&!steeringWithPad&&!controls.engaged&&touchAction!=='looking';
  let forward=(keys.has('w')||keys.has('arrowup')||guided||canvasSwim?1:0)
    -(keys.has('s')||keys.has('arrowdown')?1:0);
  let lateral=(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0);
  forward+=controls.axis.forward;
  lateral+=controls.axis.lateral;
  const magnitude=Math.max(1,Math.hypot(forward,lateral));
  forward/=magnitude;
  lateral/=magnitude;
  let vertical=(keys.has('e')?1:0)-(keys.has('q')?1:0);
  const limit=keys.has('shift')?.47:1;
  if(shore.skillsOpen){forward=0;lateral=0;vertical=0;}
  if(forward){swimYaw=view.yaw;swimPitch=view.pitch;}
  if(lateral)slideYaw=view.yaw;
  const easing=(pressed:number,response:number)=>1-Math.exp(-dt*(pressed?response:2.9));

  thrust+=(forward*limit-thrust)*easing(forward,7);
  slide+=(lateral*limit-slide)*easing(lateral,7);
  lift+=(vertical-lift)*easing(vertical,9);
  if(!forward&&Math.abs(thrust)<.004)thrust=0;
  if(!lateral&&Math.abs(slide)<.004)slide=0;
  if(!vertical&&Math.abs(lift)<.004)lift=0;

  const padTravel=Math.hypot(controls.axis.forward,controls.axis.lateral);
  const pressure=controls.engaged&&!shore.skillsOpen ? .12+.88*padTravel : 0;
  sprint.update(dt,pressure,log.ranks.endurance);
  const stamina=Math.round(sprint.remaining*100);
  if(stamina!==staminaTick){
    staminaTick=stamina;
    pad.style.setProperty('--stamina',stamina+'%');
  }
  const nextSprintState=sprint.state;
  if(nextSprintState!==sprintState){
    sprintState=nextSprintState;
    pad.dataset.sprintState=sprintState;
  }
  document.body.dataset.sprint=String(sprint.active);
  const speed=(view.pos[1]>=surface?1.42:2.13)*(1+.04*log.ranks.speed)*(1+sprint.boost*(3.05/2.13-1));
  const run=thrust*Math.cos(swimPitch);
  view.pos[0]+=(Math.sin(swimYaw)*run+Math.cos(slideYaw)*slide)*dt*speed;
  view.pos[2]+=(-Math.cos(swimYaw)*run+Math.sin(slideYaw)*slide)*dt*speed;
  view.pos[1]+=(thrust*Math.sin(swimPitch)*speed+lift*1.38)*dt;

  renderer.advance(t,view);
  collide(view.pos,previous,surface+.22);
  const travelled=dt?Math.hypot(view.pos[0]-previous[0],view.pos[1]-previous[1],view.pos[2]-previous[2])/dt:0;
  const waveOffset=view.pos[1]-surfaceHeight(view.pos[0],view.pos[2],t);
  const propulsion=Math.hypot(forward*limit,lateral*limit,vertical);
  const breathingLoad=Math.min(1,propulsion,travelled/1.25);
  renderer.breathEffort=breathingLoad*(sprint.active?2:1);
  scuba=!atEntry()&&waveOffset<(scuba?-.25:-.52);
  const air=clamp((waveOffset+.085)/.19,0,1);
  sound.setMedium(air*air*(3-2*air));
  if(draws%9===0)sound.setCurrent(travelled,Math.max(0,-waveOffset));

  renderer.aim(view);
  const approach=guided?0:forward||lateral||vertical?Math.max(travelled,Math.abs(thrust)*speed):travelled*.52;
  if(!atEntry())shore.update(t,dt,travelled,approach,turning,view.pos[1]>=surface+.11||waveOffset>.08);
  if(!atEntry()&&now>=nextCheckpoint){
    nextCheckpoint=now+1500;
    void log.checkpoint(view);
  }
  renderer.render(view,t,scuba,true);
  if(t>4&&raw<.5) {
    slow=raw>.075?slow+raw:Math.max(0,slow-.14);
    if(slow>2&&renderer.quality>0){renderer.setQuality(0);slow=0;}
  }
  draws++;
  const depthValue=Math.max(0,-waveOffset).toFixed(1)+' m';
  if(depth.textContent!==depthValue)depth.textContent=depthValue;

  const { dataset }=document.body;
  dataset.ready='true';
  dataset.position=view.pos.map(n=>n.toFixed(3)).join(',');
  dataset.pitch=view.pitch.toFixed(4);
  dataset.yaw=view.yaw.toFixed(4);
  dataset.frame=String(draws);
  dataset.simulationTime=t.toFixed(4);
  dataset.clearance=meshClearance(view.pos).toFixed(5);
  dataset.quality=String(renderer.quality);
  dataset.waterOffset=waveOffset.toFixed(3);
  dataset.oceanTiles=String(renderer.loadedTiles);
  dataset.oceanQueued=String(renderer.queuedTiles);
  dataset.schoolFish=String(renderer.lifeCounts.schoolFish);
  dataset.schools=String(renderer.lifeCounts.schools);
  dataset.dolphins=String(renderer.lifeCounts.dolphins);
  dataset.reefFish=String(renderer.lifeCounts.reefFish);
  dataset.triangles=String(renderer.triangles);
  dataset.calls=String(renderer.drawCalls);
  dataset.shadowDraws=String(renderer.shadowDraws);
  dataset.shadowUpdates=String(renderer.shadowUpdates);
  dataset.escapes=String(renderer.shallow.escapes);
  dataset.lastEscape=renderer.shallow.lastEscape;
  dataset.lastFled=renderer.shallow.lastFled??'';
  dataset.lastCaught=renderer.shallow.lastCaught??'';
  const escape=renderer.shallow.escapeSample;
  dataset.escape=escape?[escape.id,escape.kind,escape.x,escape.y,escape.z,escape.pitch,escape.gape].join(','):'';
  dataset.captureTarget=renderer.shallow.target?.id??'';
  dataset.sediment=String(renderer.shallow.sedimentBursts);
  dataset.catchBeds=String(renderer.shallow.activeBeds);
  dataset.roamingCrabs=String(renderer.shallow.roamingCrabs);
  dataset.wildlifeTop=String(renderer.maxWildlifeHeight);
  dataset.octopus=String(renderer.octopus.active);
  dataset.diverBreaths=String(renderer.diverBreaths);
  dataset.diverBubbles=String(renderer.diverBubbles);
}

const look=holdInput(canvas,event=>{
  if(!ready||paused||lost||atEntry()||shore.skillsOpen)return false;
  useSound();wake();
  guideUntil=-1;
  steeringWithPad=controls.engaged;
  px=event.clientX;py=event.clientY;moved=0;
  touchAction=thrust>.44?'swimming':'starting';
  return true;
},event=>{
  const x=event.clientX-px,y=event.clientY-py;
  const dx=controls.rotated?y:x,dy=controls.rotated?-x:y;
  if(dx||dy){
    moved+=Math.abs(dx)+Math.abs(dy);
    if(moved>5){
      turnAt=t;
      if(touchAction==='starting')touchAction='looking';
    }
    view.yaw+=dx*.0047;
    view.pitch=clamp(view.pitch-dy*.0048,-1.27,1.27);
  }
  px=event.clientX;py=event.clientY;
},()=>{moved=0;steeringWithPad=false;});

function resetInput() {
  look.release();
  controls.release();
  keys.clear();
  guideUntil=-1;
}

const viewport=window.visualViewport;
let viewportScale=viewport?.scale??1;
viewport?.addEventListener('resize',()=>{
  if(Math.abs(viewport.scale-viewportScale)>.01){
    viewportScale=viewport.scale;
    resetInput();
  }
});
for(const name of ['gesturestart','gesturechange'] as const) {
  stage.addEventListener(name,event=>{
    if(location.hash!=='#credits')event.preventDefault();
  },{passive:false});
}


addEventListener('keydown',event=>{
  const key=event.key.toLowerCase();
  if(event.key==='Escape'){
    if(location.hash==='#credits'){location.hash='game';return;}
    if(atEntry()||shore.dismissSkills())return;
    resetInput();
    paused=!paused;
    sound.setActive(!paused&&!document.hidden);
    status.textContent=paused?'暂停':'';
    if(!paused){last=lastDraw=0;useSound();}
    return;
  }
  if(!['w','a','s','d','q','e','shift','arrowup','arrowdown','arrowleft','arrowright'].includes(key))return;
  if(atEntry()||!ready||shore.skillsOpen)return;
  event.preventDefault();wake();useSound();keys.add(key);
});
addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
addEventListener('blur',resetInput);
addEventListener('orientationchange',resetInput);
addEventListener('hashchange',()=>{if(location.hash==='#credits')resetInput();});
addEventListener('pagehide',()=>{resetInput();if(ready&&!atEntry())void log.checkpoint(view);});
stage.addEventListener('contextmenu',event=>{if(!(event.target as Element)?.closest('#credits'))event.preventDefault();});
document.addEventListener('visibilitychange',()=>{
  sound.setActive(!paused&&!document.hidden);
  if(document.hidden){
    if(ready&&!atEntry())void log.checkpoint(view);
    cancelAnimationFrame(frame);resetInput();
  }else if(ready){
    last=lastDraw=0;
    frame=requestAnimationFrame(loop);
  }
});
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();resetInput();lost=true;sound.setActive(false);
  status.textContent='画面中断，刷新后可继续';
});
canvas.addEventListener('webglcontextrestored',()=>{status.textContent='刷新后可继续';});

async function init(){
  try{
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    renderer=new CanyonRenderer(canvas,side=>sound.breath(side));
    await Promise.all([renderer.ready,log.load()]);
    const saved=log.position;
    if(saved){
      view.pos=[...saved.pos];
      view.yaw=saved.yaw;
      view.pitch=saved.pitch;
      renderer.advance(0,view);
      collide(view.pos,view.pos,surface+.22);
    }
    renderer.shallow.bindDepletion(log.depleted,(id,seconds)=>log.deplete(id,seconds));
    controls.setLandscape(log.landscape);
    if(location.hash==='#credits')location.hash='game';
    shore=new ShoreCatch(view,renderer.shallow,log,point=>renderer.project(point),startGuide,resetInput);
    ready=true;
    installDiveEntry(()=>{useSound();wake();});
    syncSound();
    status.textContent='';
    frame=requestAnimationFrame(loop);
  }catch(e){
    status.textContent='海底未能载入，请刷新';
    document.body.dataset.failure=String(e);
    console.error(e);
  }
}
void init();
