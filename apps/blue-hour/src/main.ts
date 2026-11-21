import './style.css';
import { OceanRenderer,Renderer,Camera,animalPositions } from './render';
import { Dive } from './simulation';
import { subjects } from './world';
import { clamp,mix } from './math';
import { Platform,timeout } from './platform';
import { OceanAudio } from './audio';
import { Photo,bestSubject,capture,postcard } from './photography';
import { Snapshot,snapshot,readSnapshot,restore } from './save';
import { postNote } from '../../../packages/xhs/src/post-note';
const $=<T extends HTMLElement=HTMLElement>(id: string)=>document.getElementById(id) as T;
const platform=new Platform(),audio=new OceanAudio(),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let canvas=$<HTMLCanvasElement>('ocean'),renderer: Renderer,dive=new Dive(),saved: Snapshot|null=null;
let state:'start'|'play'|'result'='start',paused=false,cruise=false,pointer: number|null=null,px=0,py=0,motion=!reduced;
let last=0,frame=0,lastRender=0,chapterTime=0,lastZone=-1,lastPhoto=-5,lastSave=0,toastTimer=0,uiTime=0,renderDirty=true,contextLost=false;
let photos:Photo[]=[],discoveries:string[]=[],postImage='',autoQuality=true,slowTime=0,verySlow=0,finishing=false,postBusy=false;
let lastMenuFocus:HTMLElement|null=null;
const keys=new Set<string>(),zones=['日光浅礁','回声拱门','蓝色深处'];
function notice(message:string){clearTimeout(toastTimer);$('notice').textContent=message;$('notice').classList.add('show');toastTimer=window.setTimeout(()=>$('notice').classList.remove('show'),3500);}
function initRenderer(){renderer=new OceanRenderer(canvas);bindCanvas();document.body.dataset.renderer=renderer.mode;renderDirty=true;}
function simplify(){renderer.setQuality(0);autoQuality=false;$('quality').querySelector('span')!.textContent='流畅';renderDirty=true;notice('已减少绘制像素与浮游微粒，保留精细模型');}
function camera():Camera{return {pos:state==='start'?[2,-1.4,4]:[dive.pos[0],dive.pos[1]+(motion&&!paused?Math.sin(dive.time*1.05)*.035:0),dive.pos[2]],yaw:state==='start'?-.09+Math.sin(dive.time*.06)*.03:dive.yaw,pitch:state==='start'?-.14:dive.pitch};}
function setState(next:typeof state){state=next;for(const s of ['start','play','result'])$(s).hidden=s!==state;document.body.dataset.state=state;renderDirty=true;}
function soundLabels(){const text=audio.muted?'关':'开';$('start-sound').textContent='声音 '+text;$('start-sound').setAttribute('aria-label',audio.muted?'打开声音':'关闭声音');$('sound').querySelector('span')!.textContent=text;}
function resetChapter(){lastZone=-1;chapterTime=dive.time;$('chapter').classList.remove('faded');$('cruise').setAttribute('aria-pressed','false');}
async function start(resume=false){stopInput();clearTimeout(toastTimer);$('notice').classList.remove('show');$('notice').textContent='';finishing=false;postImage='';photos=resume&&saved?saved.photos.slice():[];discoveries=resume&&saved?saved.discoveries.slice():[];dive=resume&&saved?restore(saved):new Dive();dive.completed=false;paused=false;cruise=false;lastPhoto=-5;lastSave=dive.time;last=lastRender=0;setState('play');resetChapter();await audio.start();if(!audio.available)notice('当前设备声音不可用，仍可继续探索');void persist();}
async function persist(){if(state==='start')return;saved=snapshot(dive,photos,discoveries,audio.muted,motion,false);const ok=await platform.save(saved);if(!ok&&!document.hidden)notice('进度暂未保存，退出后可能无法恢复');$('resume').hidden=!saved||saved.completed;}
function stopInput(){pointer=null;keys.clear();$('joystick').hidden=true;}
function bindCanvas(){
 canvas.addEventListener('pointerdown',e=>{if(state!=='play'||paused||pointer!==null)return;pointer=e.pointerId;px=e.clientX;py=e.clientY;try{canvas.setPointerCapture(e.pointerId);}catch{}$('joystick').hidden=false;$('joystick').style.left=px+'px';$('joystick').style.top=py+'px';});
 canvas.addEventListener('pointermove',e=>{if(pointer!==e.pointerId)return;const dx=e.clientX-px,dy=e.clientY-py;dive.targetYaw+=dx*.004;dive.targetPitch=clamp(dive.targetPitch-dy*.003,-.7,.7);px=e.clientX;py=e.clientY;const thumb=$('joystick').querySelector('span') as HTMLElement;thumb.style.transform=`translate(${clamp(dx,-22,22)}px,${clamp(dy,-22,22)}px)`;});
 const release=(e:PointerEvent)=>{if(pointer===e.pointerId)stopInput();};canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);canvas.addEventListener('lostpointercapture',()=>stopInput());
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;paused=true;stopInput();audio.suspend();void persist();$('failure').hidden=false;});
 canvas.addEventListener('webglcontextrestored',()=>{contextLost=true;$('failure').hidden=false;});
}
function takePhoto(){if(state!=='play'||paused||dive.time-lastPhoto<.8)return;lastPhoto=dive.time;try{const p=capture(renderer,dive,camera());photos.push(p);if(photos.length>3)photos.shift();if(p.subject!=='landscape'&&!discoveries.includes(p.subject))discoveries.push(p.subject);notice(p.score?`${p.name} · 构图 ${p.score} / 100`:'拍下了一片蓝色。靠近生命，再试试取景。');audio.ping();$('flash').classList.remove('flash');void $('flash').offsetWidth;$('flash').classList.add('flash');void platform.haptic();updateHud();void persist();}catch{notice('这次照片没有保存下来，请再试一次');}}
function openModal(album=false){if(state!=='play')return;lastMenuFocus=document.activeElement as HTMLElement;paused=true;stopInput();audio.suspend();$('modal').hidden=false;$('menu-content').hidden=album;$('album-content').hidden=!album;$('modal-title').textContent=album?'你带回来的蓝。':'在这里停一会儿。';if(album)renderAlbum();$('close-modal').focus();void persist();}
function closeModal(){paused=false;$('modal').hidden=true;last=0;renderDirty=true;lastMenuFocus?.focus();if(state==='play')void audio.start();}
function renderAlbum(){const holder=$('album-content');holder.textContent='';if(!photos.length){const p=document.createElement('p');p.className='album-empty';p.textContent='还没有照片。对准眼前的生命，按下圆形快门。这里会保留最近三张照片。';holder.append(p);return;}
 for(const p of photos.slice().reverse()){const item=document.createElement('article');item.className='album-item';const img=document.createElement('img');img.src=p.image;img.alt=p.name+'的实际游戏照片';const h=document.createElement('h3');h.textContent=p.name;const desc=document.createElement('p'),s=subjects.find(s=>s.id===p.subject);desc.textContent=(p.score?'构图 '+p.score+' · ':'')+p.depth.toFixed(1)+' 米深处。'+(s?s.description:'慢一点，就能看见更多。');item.append(img,h,desc);holder.append(item);}const note=document.createElement('p');note.className='album-empty';note.textContent='保留最近三张。完成旅程后，可把本次最佳照片带回去。';holder.append(note);
}
async function finish(completed=false){if(state!=='play'||finishing)return;finishing=true;paused=true;stopInput();audio.suspend();$('modal').hidden=true;dive.completed=completed;try{
 let best=photos.slice().sort((a,b)=>b.score-a.score)[0];if(!best){best=capture(renderer,dive,camera());best.score=0;best.subject='landscape';best.name='旅程一瞥';}postImage=await postcard($<HTMLCanvasElement>('postcard'),best,dive,discoveries,completed);
 $('result-title').textContent=completed?'海很大，幸好遇见。':'把这片海带回去。';$('result-summary').textContent=`${completed?'完成了海底旅程':'这次先游到这里'} · 游过 ${Math.floor(dive.distance)} 米 · 拍下 ${discoveries.length} 种相遇`;
 $<HTMLInputElement>('note-title').value=completed&&dive.whaleSeen?'在海底遇见一整个蓝色世界':'今天去海底走了一趟';
 const names=discoveries.map(id=>subjects.find(s=>s.id===id)!.name);$<HTMLTextAreaElement>('note-copy').value=names.length?'在蓝时潜水，拍到了'+names.join('、')+'。把这片蓝色带回来了。':'在蓝时潜水，沿着光线慢慢游了一会儿。把这片海带回来。';
 $('post-status').textContent='照片来自本次游玩，可编辑文案再分享。';$('post-status').dataset.status='idle';setState('result');$('result').scrollTop=0;await persist();
 }catch{notice('手记生成失败，已保留进度，可以继续潜水后重试');paused=false;}finally{finishing=false;}}
async function publish(){if(postBusy||!postImage)return;postBusy=true;const button=$<HTMLButtonElement>('post');button.disabled=true;const status=$('post-status');status.dataset.status='pending';status.textContent='正在准备发布页…';
 try{const result=await timeout(postNote({title:$<HTMLInputElement>('note-title').value,content:$<HTMLTextAreaElement>('note-copy').value,mediaInfo:{image_resources:[{url:postImage}]}}),15000);status.dataset.status=result.status;status.textContent=result.status==='opened'?'已打开发布流程，请在小红书确认；是否发布与审核通过以平台为准。':result.status==='unavailable'?'请在小红书内打开后发笔记，也可以截屏留住这张手记。':result.message;}catch{status.dataset.status='failed';status.textContent='发布页暂时无法打开，照片仍保留在这里，可以重试。';}finally{postBusy=false;button.disabled=false;}}
function updateHud(){
 $('zone').textContent=zones[dive.zone];$('depth').textContent=(9-dive.pos[1]).toFixed(1);$('journey-distance').textContent='已游 '+Math.floor(dive.distance)+' 米';$('route-progress').style.width=clamp(dive.furthest/167*100,0,100)+'%';$('photo-count').textContent=photos.length?photos.length+' 张手记':'拍下相遇';$('album-count').textContent=String(photos.length);$('species-count').textContent='相遇 '+discoveries.length+' / 3';
 if(dive.zone!==lastZone){lastZone=dive.zone;chapterTime=dive.time;$('chapter').classList.remove('faded');$('chapter-name').textContent=zones[dive.zone];$('chapter-kicker').textContent=['SHALLOWS','THE ARCH','INTO THE BLUE'][dive.zone];$('chapter-copy').textContent=['先不赶路，看看礁石边的小丑鱼。','沿着亮处，游过这座海底拱门。','抬头。一整个世界，正从你身边经过。'][dive.zone];}
 if(dive.time-chapterTime>6)$('chapter').classList.add('faded');const best=bestSubject(renderer,dive);$('target').hidden=!best;if(best)$('target').querySelector('.target-name')!.textContent=best.subject.name;
 $('hint').textContent=dive.time<10?'按住海面前游，拖动手指转向':cruise?'随流前行中 · 拖动可以自由探索':dive.pos[2]<-70&&!dive.archPassed?'沿亮处返回，穿过拱门中央再继续':best?'松开手停一会儿，对准它按下快门':'沿着光亮游，或开启「随流前行」';
 document.body.dataset.position=dive.pos.map(n=>n.toFixed(2)).join(',');document.body.dataset.zone=String(dive.zone);document.body.dataset.arch=String(dive.archPassed);document.body.dataset.whale=String(dive.whaleSeen);document.body.dataset.photos=String(photos.length);document.body.dataset.quality=String(renderer.quality);document.body.dataset.drawCalls=String(renderer.drawCalls);document.body.dataset.triangles=String(renderer.triangles);document.body.dataset.shadowCalls=String(renderer.shadowDrawCalls||0);document.body.dataset.shadowTriangles=String(renderer.shadowTriangles||0);document.body.dataset.simTime=dive.time.toFixed(2);
}
function steerCruise(dt:number){let goal= dive.pos[2]>-30?subjects[0].position:dive.pos[2]>-70?[0,-3,-70]:dive.pos[2]>-108?subjects[1].position:subjects[2].position;const dx=goal[0]-dive.pos[0],dy=goal[1]-dive.pos[1],dz=goal[2]-dive.pos[2];const yaw=Math.atan2(dx,-dz);let delta=(yaw-dive.targetYaw)%(Math.PI*2);if(delta>Math.PI)delta-=Math.PI*2;if(delta<-Math.PI)delta+=Math.PI*2;dive.targetYaw+=delta*Math.min(1,dt*.35);dive.targetPitch=mix(dive.targetPitch,clamp(Math.atan2(dy,Math.sqrt(dx*dx+dz*dz)),-.5,.5),dt*.4);}
function loop(now:number){frame=requestAnimationFrame(loop);if(contextLost)return;const interval=state==='start'?65:32;if(now-lastRender<interval)return;const raw=(now-(last||now))/1000,dt=Math.min(raw,.07);last=now;lastRender=now;
 if(!paused&&state==='play'){
  if(cruise&&pointer===null&&keys.size===0)steerCruise(dt);const wasWhale=dive.whaleSeen;
  dive.step(dt,{forward:pointer!==null||keys.has('w')||keys.has('arrowup')?1:keys.has('s')||keys.has('arrowdown')?-1:0,strafe:(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0),vertical:(keys.has('e')?1:0)-(keys.has('q')?1:0),cruise});
  if(!wasWhale&&dive.whaleSeen){audio.ping(true);notice('抬头，蓝色巨影正在经过。');}audio.update(dive.time,dive.speed);
  if(dive.time-lastSave>5){lastSave=dive.time;void persist();}
  if(autoQuality&&renderer.mode==='webgl'&&dive.time>4&&raw<1){slowTime=raw>.06?slowTime+raw:Math.max(0,slowTime-.1);verySlow=raw>.1?verySlow+raw:Math.max(0,verySlow-.1);if(slowTime>2.3&&renderer.quality>0){renderer.setQuality(renderer.quality-1);slowTime=0;notice('已降低画质，让游动更顺畅');}if(verySlow>5&&renderer.quality===0){verySlow=0;openModal();notice('当前设备运行较吃力，已暂停；可稍后继续。');}}
 }else if(state==='start'&&!paused)dive.time+=dt;
 const titleStill=state==='start'&&dive.time>12;
 if((!paused&&!titleStill)||renderDirty){animalPositions(dive.time,dive.whaleSeen);renderer.render(camera(),dive.time,dive.whaleSeen);renderDirty=false;}
 if(state==='play'&&now-uiTime>150){uiTime=now;updateHud();}
 if(state==='play'&&dive.completed&&!finishing)void finish(true);
}
$('begin').addEventListener('click',()=>void start());$('resume').addEventListener('click',()=>void start(true));$('retry').addEventListener('click',()=>void start());$('home').addEventListener('click',()=>{paused=false;dive=new Dive();setState('start');$('resume').hidden=!saved||saved.completed;});$('shutter').addEventListener('click',takePhoto);
$('cruise').addEventListener('click',()=>{cruise=!cruise;$('cruise').setAttribute('aria-pressed',String(cruise));notice(cruise?'洋流会带你经过拱门。你仍然可以拖动探索。':'已停止随流，按住海面自由游动');});
$('menu-button').addEventListener('click',()=>openModal());$('album').addEventListener('click',()=>openModal(true));for(const id of ['continue','close-modal'])$(id).addEventListener('click',closeModal);
for(const id of ['sound','start-sound'])$(id).addEventListener('click',()=>{audio.toggle();soundLabels();if(!audio.muted&&!paused)void audio.start();if(state!=='start')void persist();});
$('quality').addEventListener('click',()=>{if(autoQuality){autoQuality=false;renderer.setQuality(0);}else if(renderer.quality===0)renderer.setQuality(2);else{autoQuality=true;renderer.setQuality(1);}$('quality').querySelector('span')!.textContent=autoQuality?'自动':renderer.quality===0?'流畅':'细腻';renderDirty=true;});
$('motion').addEventListener('click',()=>{motion=!motion;$('motion').querySelector('span')!.textContent=motion?'开':'关';void persist();});$('simple').addEventListener('click',()=>{simplify();closeModal();});$('recover').addEventListener('click',async()=>{try{try{renderer.dispose();}catch{}const next=canvas.cloneNode() as HTMLCanvasElement;canvas.replaceWith(next);canvas=next;initRenderer();await renderer.ready;contextLost=false;$('failure').hidden=true;last=0;if(state==='start'){$('begin').removeAttribute('disabled');$('begin').querySelector('span')!.textContent='潜入海底';}else openModal();renderDirty=true;cancelAnimationFrame(frame);frame=requestAnimationFrame(loop);}catch{notice('此设备暂时无法运行三维海底，请稍后重试或换设备。');}});$('finish').addEventListener('click',()=>void finish(false));$('post').addEventListener('click',()=>void publish());
$('save').addEventListener('click',async()=>{const button=$<HTMLButtonElement>('save');if(button.disabled||!postImage)return;button.disabled=true;try{const message=await platform.saveImage(postImage);$('post-status').textContent=message;notice(message);}catch{$('post-status').textContent='照片未保存，请检查权限后重试。';}finally{button.disabled=false;}});
addEventListener('keydown',e=>{if(!$('modal').hidden){if(e.key==='Escape'){e.preventDefault();closeModal();}else if(e.key==='Tab'){const buttons=Array.from($('modal').querySelectorAll<HTMLElement>('button')).filter(b=>b.offsetWidth>0);if(e.shiftKey&&document.activeElement===buttons[0]){e.preventDefault();buttons[buttons.length-1].focus();}else if(!e.shiftKey&&document.activeElement===buttons[buttons.length-1]){e.preventDefault();buttons[0].focus();}}return;}
 if(state!=='play'||paused||['INPUT','TEXTAREA'].includes((e.target as HTMLElement).tagName))return;if([' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))e.preventDefault();if(e.key==='Escape'){openModal();return;}keys.add(e.key.toLowerCase());if(e.code==='Space'&&!e.repeat)takePhoto();});
addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));addEventListener('blur',stopInput);addEventListener('resize',()=>{renderer.resize();renderDirty=true;void platform.safeArea();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);audio.suspend();stopInput();if(state==='play'){void persist();if(!paused)openModal();}}else{last=lastRender=0;renderDirty=true;frame=requestAnimationFrame(loop);}});
async function boot(){try{initRenderer();await renderer.ready;await platform.init();const raw=await platform.read();saved=readSnapshot(raw);if(saved){if(saved.muted&&!audio.muted)audio.toggle();motion=saved.motion&&!reduced;$('resume').hidden=saved.completed||(saved.distance<.5&&!saved.photos.length);}else if(raw)notice('上次进度无法读取，可以重新出发。');soundLabels();$('motion').querySelector('span')!.textContent=motion?'开':'关';$('begin').removeAttribute('disabled');$('begin').querySelector('span')!.textContent='潜入海底';if(platform.storageFailed)notice('本地存储不可用，本次旅程可能无法恢复');frame=requestAnimationFrame(loop);}catch{$('failure').hidden=false;$('begin').querySelector('span')!.textContent='海底暂未载入';$('failure').querySelector('p')!.textContent='海底资源未能载入，请重试。';}}
void boot();
