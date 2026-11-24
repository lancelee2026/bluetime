import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import {browserLaunchOptions} from '../../../../scripts/lib/factory.mjs';

const evidence=resolve(process.env.REEF_EVIDENCE||'evidence/seamless');
const base=process.env.REEF_URL||'http://127.0.0.1:8873/';
await mkdir(evidence,{recursive:true});
const browser=await chromium.launch(await browserLaunchOptions());
try{
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true});
  const touch=await page.context().newCDPSession(page);
  const touchAt=(type,x,y)=>touch.send('Input.dispatchTouchEvent',{
    type,touchPoints:type==='touchEnd'?[]:[{x,y}],
  });
  const look=async (x,from,to)=>{
    await touchAt('touchStart',x,from);
    for(let step=1;step<=12;step++)await touchAt('touchMove',x,from+(to-from)*step/12);
    await touchAt('touchEnd',x,to);
  };
  const errors=[],history=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error'&&!message.text().includes('404'))errors.push(message.text());});
  await page.addInitScript(()=>{
    // A normal save one crab short of completion. Movement, capture and hand-off still use actual UI input.
    let state=JSON.stringify({version:2,task:'mixed',assigned:true,guideSeen:false,
      catches:{mixed:['c2','c3','s1','s2','s3','s4','s5'],trail:[],single:[],quiet:[],split:[]},
      totals:{crab:2,scallop:5},score:90,tasks:0,cleared:[]});
    let first=true;
    window.motionSamples=[];
    const sample=()=>{
      const d=document.body?.dataset;
      if(d?.position)
        window.motionSamples.push({position:d.position.split(',').map(Number),fish:Number(d.wildlifeTop),clearance:Number(d.clearance),time:Number(d.simulationTime)});
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    window.xhs={miniTool:{
      getStorage:async()=>({data:state}),
      setStorage:async({data})=>{state=data;window.savedShore=JSON.parse(data);},
      getWindowInfo:async()=>first?(first=false,{safeArea:{top:48},menuButtons:{capsule:{width:98,height:38,bottom:108}}}):
        ({safeArea:{top:49},menuButtons:{back:{width:40,height:40,bottom:138}}}),
    }};
  });
  await page.goto(base);
  await page.waitForFunction(()=>document.body.dataset.ready==='true');
  await page.getByRole('button',{name:'开始潜水'}).tap();
  await page.getByText('螃蟹 2/3').waitFor();
  const guide=page.locator('#swim-guide');
  assert.equal(await guide.getAttribute('data-direction'),'down');
  assert((await page.locator('#task-strip').boundingBox()).y>122);
  await page.setViewportSize({width:378,height:820});
  await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--host-top')==='152px');
  assert((await page.locator('#task-strip').boundingBox()).y>152);
  await page.screenshot({path:resolve(evidence,'first-dive.png')});
  await guide.tap();
  await page.waitForFunction(()=>document.querySelector('#swim-guide').dataset.direction==='up');
  await page.waitForFunction(()=>window.savedShore?.score===210,undefined,{timeout:11000});
  await page.getByText('✓ 已完成',{exact:false}).waitFor();
  await page.screenshot({path:resolve(evidence,'automatic-capture.png')});
  await page.waitForFunction(()=>window.savedShore?.task!=='mixed');
  assert.equal(await page.locator('#task-strip').count(),1);
  await page.screenshot({path:resolve(evidence,'next-task.png')});

  // Look up using the same canvas drag the player uses, then continue forward through the waterline.
  await look(192,583,316);
  await touchAt('touchStart',192,450);
  try{
    await page.waitForFunction(()=>Number(document.body.dataset.position.split(',')[1])>9.10,undefined,{timeout:10000});
  }finally{await touchAt('touchEnd',192,450);}
  assert.equal(await guide.isVisible(),false);
  await page.locator('#dive-rank').waitFor();
  assert.equal(await page.locator('button:visible').count(),3,'sound, orientation and surface rank controls remain');
  assert.equal(await page.getByRole('dialog').count(),0,'surfacing must not open a results screen');
  await page.locator('#dive-summary').getByText('本趟收获',{exact:false}).waitFor();
  await page.screenshot({path:resolve(evidence,'same-shore-surface.png')});
  const rank=page.getByRole('button',{name:/浅湾潜者.*潜水技能/});
  assert.equal(await rank.getAttribute('aria-expanded'),'false');
  await rank.getByText('可加点').waitFor();
  await rank.tap();
  assert.equal(await rank.getAttribute('aria-expanded'),'true');
  assert.equal(await page.locator('#skill-panel .skill-caption svg:visible').count(),4);
  await page.getByRole('button',{name:'提升速度'}).tap();
  await page.waitForFunction(()=>window.savedShore?.ranks?.speed===1);
  await page.screenshot({path:resolve(evidence,'skill-points.png')});
  await page.getByRole('button',{name:'重置加点'}).tap();
  await page.waitForFunction(()=>window.savedShore?.ranks?.speed===0);
  await page.getByRole('button',{name:'提升耐力'}).tap();
  await page.waitForFunction(()=>window.savedShore?.ranks?.endurance===1);
  await rank.getByText('可加点').waitFor({state:'hidden'});
  await page.getByRole('button',{name:'关闭',exact:true}).tap();
  assert.equal(await rank.getAttribute('aria-expanded'),'false');

  // Keep moving from the shallows into the existing reef and wreck bay.
  await look(192,254,546);
  await page.keyboard.down('w');
  try{
    await page.waitForFunction(()=>Number(document.body.dataset.position.split(',')[2])<20,undefined,{timeout:24000});
    await page.screenshot({path:resolve(evidence,'same-route-reef.png')});
    await page.waitForFunction(()=>Number(document.body.dataset.position.split(',')[2])< -24,undefined,{timeout:48000});
  }finally{await page.keyboard.up('w');}
  assert.equal(await page.locator('body').getAttribute('data-octopus'),'true');
  await page.screenshot({path:resolve(evidence,'same-route-wreck.png')});
  history.push(...await page.evaluate(()=>window.motionSamples));
  assert(history.some(sample=>sample.position[1]>9.10));
  assert(history.some(sample=>sample.position[1]<-9));
  assert(history.every(sample=>!Number.isFinite(sample.fish)||sample.fish<8.79),'visible animals never clear the waterline');
  let maxStep=0;
  for(let i=1;i<history.length;i++){
    const a=history[i-1].position,b=history[i].position;
    maxStep=Math.max(maxStep,Math.hypot(...b.map((n,j)=>n-a[j])));
  }
  assert(maxStep<.35,'the real camera crosses no position discontinuity');

  // Use the touch pad after a real skill spend. Keep it at the edge through
  // exhaustion, then re-center without lifting a finger and push again.
  const pad=page.locator('#swim-pad');
  const box=await pad.boundingBox();
  const cx=box.x+box.width/2,cy=box.y+box.height/2;
  const edge=cx+box.width*.44;
  const waitSprint=state=>page.waitForFunction(state=>document.querySelector('#swim-pad').dataset.sprintState===state,state,{timeout:18000});
  await touchAt('touchStart',cx,cy);
  try{
    await touchAt('touchMove',edge,cy);
    await waitSprint('sprint');
    const timeStarted=Number(await page.locator('body').getAttribute('data-simulation-time'));
    await waitSprint('cooldown');
    const timeExhausted=Number(await page.locator('body').getAttribute('data-simulation-time'));
    assert(timeExhausted-timeStarted>6.4&&timeExhausted-timeStarted<7.1);
    await waitSprint('recenter');
    assert.equal(await pad.innerText(),'','controller feedback uses the ring without a label');
    await touchAt('touchMove',cx,cy);
    await touchAt('touchMove',edge,cy);
    await waitSprint('sprint');
  }finally{await touchAt('touchEnd',edge,cy);}
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({pass:true,maxStep,frames:history.length,
    checks:['host safe area','first arrow','hands-free capture','completion and automatic task hand-off','surface and wreck without teleport or modal','visible wildlife below water']},null,2));
}finally{await browser.close();}
