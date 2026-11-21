import {CatchLog} from './catch-log';
import {Snorkel} from './snorkel';
import {installHostLayout} from './host-layout';
import {CanyonRenderer,View} from './engine';import {floorAt,centerAt,collide,meshClearance} from './landscape';import './style.css';import {wreckSite} from './wreck';import {DiveSound} from './dive-sound';
installHostLayout();
const canvas=document.querySelector('canvas')!,status=document.querySelector('#status')!,button=document.querySelector<HTMLButtonElement>('#tour')!,quality=document.querySelector<HTMLButtonElement>('#quality')!;
const listenButton=document.querySelector<HTMLButtonElement>('#sound')!;
const sound=new DiveSound();
const catchLog=new CatchLog();
function updateSoundButton(){
 listenButton.disabled=!ready||!sound.available;
 listenButton.textContent=sound.available?(sound.enabled?'音效 · 开':'音效 · 关'):'音效不可用';
 listenButton.setAttribute('aria-pressed',String(sound.available&&sound.enabled));
}
function unlockSound(){if(ready){sound.unlock();updateSoundButton();}}
listenButton.addEventListener('click',()=>{sound.toggle();updateSoundButton();});
const zoneTitle=document.querySelector('.caption h1')!;
const setStatus=(text:string)=>{if(status.textContent!==text)status.textContent=text;};
let snorkel:Snorkel;
let renderer:CanyonRenderer,t=0,last=0,lastDraw=0,frame=0,auto=false,tour=0,ready=false,paused=false,lastInteraction=performance.now(),slow=0,verySlow=0,draws=0,pointer:number|null=null,px=0,py=0,held=false,pressedAt=0;
const view:View={pos:[1.5,floorAt(1.5,17)+2.6,17],yaw:-.04,pitch:.035},keys=new Set<string>();
function awaken(){lastInteraction=performance.now();last=lastDraw=0;}
function reset(){awaken();sound.clearBreaths();t=0;view.pos=[1.5,floorAt(1.5,17)+2.6,17];view.yaw=-.04;view.pitch=.035;tour=0;auto=false;button.textContent='沿花园巡游';}
function loop(now:number){frame=requestAnimationFrame(loop);if(!ready||paused||now-lastDraw<(renderer.quality===0||(!auto&&pointer===null&&keys.size===0&&now-lastInteraction>4000)?32:15)||(!snorkel.active&&!auto&&tour>=24&&pointer===null&&keys.size===0))return;const previous:[number,number,number]=[...view.pos];const raw=(now-(last||now))/1000;const dt=Math.min(.06,(now-(last||now))/1000);last=lastDraw=now;t+=dt;
 if(auto){tour+=dt;const p=Math.min(1,tour/24);view.pos=[centerAt(17-p*44)+.7,floorAt(centerAt(17-p*44)+.7,17-p*44)+2.6,17-p*44];const reveal=Math.max(0,(p-.73)/.27);const ease=reveal*reveal*(3-2*reveal);view.yaw=-.10+Math.sin(p*Math.PI)*.20-.25*ease;view.pitch=.035-.125*ease;if(p===1){auto=false;sound.setCurrent(0,9-view.pos[1]);button.textContent='重新巡游';}}
 else{
  const forward=held||keys.has('w')||keys.has('arrowup');
  const gentle=snorkel.active&&(keys.has('shift')||(held&&t-pressedAt<.48))?.53:1;
  const f=(forward?gentle:0)-(keys.has('s')||keys.has('arrowdown')?gentle:0);
  const s=(keys.has('d')||keys.has('arrowright')?gentle:0)-(keys.has('a')||keys.has('arrowleft')?gentle:0);
  const vertical=(keys.has('e')?1:0)-(keys.has('q')?1:0);
  if(snorkel.active)snorkel.move(dt,t,f,s,vertical);
  else{
   view.pos[0]+=(Math.sin(view.yaw)*f+Math.cos(view.yaw)*s)*dt*1.6;
   view.pos[2]+=(-Math.cos(view.yaw)*f+Math.sin(view.yaw)*s)*dt*1.6;
   view.pos[1]+=(Math.sin(view.pitch)*f+vertical)*dt*1.2;
  }
 }
 renderer.advance(t,view);collide(view.pos,previous,snorkel.active?9.26:7);
 const speed=dt?Math.hypot(view.pos[0]-previous[0],view.pos[2]-previous[2])/dt:0;
 renderer.render(view,t,!snorkel.active);
 snorkel.update(t,speed,dt);
 if(draws%8===0&&dt>0&&(auto||tour<24))sound.setCurrent(Math.hypot(view.pos[0]-previous[0],view.pos[1]-previous[1],view.pos[2]-previous[2])/dt,9-view.pos[1]);
 const zone=snorkel.active?'浅滩捕捞':Math.hypot(view.pos[0]-wreckSite[0],view.pos[2]-wreckSite[1])<23?'沉船湾':'海藻花园';
 if(zoneTitle.textContent!==zone)zoneTitle.textContent=zone;
 draws++;if(t>4&&raw<1){slow=raw>.075?slow+raw:Math.max(0,slow-.08);verySlow=raw>.14?verySlow+raw:Math.max(0,verySlow-.1);if(slow>2.5&&renderer.quality>0){renderer.setQuality(0);quality.textContent='画质 · 流畅';status.textContent='已降低绘制负担，可继续潜水';slow=0;}if(verySlow>5&&renderer.quality===0){paused=true;sound.setActive(false);status.textContent='此设备运行较吃力，已暂停；按 Esc 可继续';}}
 document.body.dataset.snorkel=snorkel.mode;document.body.dataset.octopus=String(renderer.octopus.active);document.body.dataset.escapes=String(renderer.shallow.escapes);document.body.dataset.lastEscape=renderer.shallow.lastEscape;document.body.dataset.sediment=String(renderer.shallow.sedimentBursts);document.body.dataset.diverBreaths=String(renderer.diverBreaths);document.body.dataset.diverBubbles=String(renderer.diverBubbles);document.body.dataset.schoolFish=String(renderer.lifeCounts.schoolFish);document.body.dataset.schools=String(renderer.lifeCounts.schools);document.body.dataset.dolphins=String(renderer.lifeCounts.dolphins);document.body.dataset.reefFish=String(renderer.lifeCounts.reefFish);document.body.dataset.oceanTiles=String(renderer.loadedTiles);document.body.dataset.oceanQueued=String(renderer.queuedTiles);document.body.dataset.shadowDraws=String(renderer.shadowDraws);document.body.dataset.shadowUpdates=String(renderer.shadowUpdates);document.body.dataset.simulationTime=t.toFixed(4);document.body.dataset.clearance=meshClearance(view.pos).toFixed(5);document.body.dataset.yaw=view.yaw.toFixed(4);document.body.dataset.pitch=view.pitch.toFixed(4);document.body.dataset.frame=String(draws);document.body.dataset.ready='true';document.body.dataset.position=view.pos.map(x=>x.toFixed(2)).join(',');document.body.dataset.triangles=String(renderer.triangles);document.body.dataset.calls=String(renderer.drawCalls);document.body.dataset.quality=String(renderer.quality);document.querySelector('#depth')!.textContent=Math.max(0,9-view.pos[1]).toFixed(1)+' m';
}
button.onclick=()=>{unlockSound();awaken();if(tour>=24||(!auto&&tour===0))reset();auto=!auto;held=false;button.textContent=auto?'停在这里':'沿花园巡游';};document.querySelector('#reset')!.addEventListener('click',reset);quality.onclick=()=>{awaken();renderer.setQuality(renderer.quality===0?1:0);quality.textContent=renderer.quality===0?'画质 · 流畅':'画质 · 标准';};
canvas.addEventListener('pointerdown',e=>{unlockSound();awaken();tour=0;pointer=e.pointerId;px=e.clientX;py=e.clientY;auto=false;held=true;pressedAt=t;button.textContent='沿花园巡游';canvas.setPointerCapture(e.pointerId);});canvas.addEventListener('pointermove',e=>{if(pointer!==e.pointerId)return;if(snorkel.active&&Math.hypot(e.clientX-px,e.clientY-py)>2)held=false;view.yaw+=(e.clientX-px)*.004;view.pitch=Math.max(-1.35,Math.min(1.35,view.pitch-(e.clientY-py)*.003));px=e.clientX;py=e.clientY;});const release=()=>{pointer=null;held=false;};canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);canvas.addEventListener('lostpointercapture',release);
addEventListener('keydown',e=>{if(e.key==='Escape'&&snorkel?.closeOverlay())return;
 if(e.key===' '&&e.target instanceof HTMLButtonElement)return;
 awaken();tour=0;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();keys.add(e.key.toLowerCase());auto=false;if(e.key==='Escape'&&snorkel?.mode==='result'){snorkel.leave();return;}else if(e.key==='Escape'){paused=!paused;sound.setActive(!paused&&!document.hidden);unlockSound();status.textContent=paused?'已暂停，按 Esc 继续':'按住前游 · 拖动转向';}else if(!e.repeat&&['w','a','s','d','e','q','arrowup','arrowdown','arrowleft','arrowright'].includes(e.key.toLowerCase()))unlockSound();});addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));addEventListener('blur',()=>{keys.clear();release();});addEventListener('resize',()=>renderer?.resize());
document.addEventListener('visibilitychange',()=>{sound.setActive(!paused&&!document.hidden);if(document.hidden){cancelAnimationFrame(frame);release();keys.clear();}else{last=lastDraw=0;frame=requestAnimationFrame(loop);}});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();paused=true;sound.setActive(false);status.textContent='画面暂时中断，请刷新重试';});canvas.addEventListener('webglcontextrestored',()=>{status.textContent='请刷新重新载入海底';});
async function init(){try{await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));renderer=new CanyonRenderer(canvas,side=>sound.breath(side));await Promise.all([renderer.ready,catchLog.load()]);
 snorkel=new Snorkel(view,renderer.shallow,catchLog,point=>renderer.project(point),setStatus,()=>{
  paused=false;sound.setActive(!document.hidden);unlockSound();sound.clearBreaths();awaken();tour=0;auto=false;keys.clear();release();button.textContent='沿花园巡游';
 });
 ready=true;updateSoundButton();awaken();button.disabled=false;quality.disabled=false;status.textContent='按住前游 · 拖动转向';frame=requestAnimationFrame(loop);}catch(e){status.textContent='海底未能载入，请刷新重试';document.body.dataset.failure=String(e);console.error(e);}}
void init();
