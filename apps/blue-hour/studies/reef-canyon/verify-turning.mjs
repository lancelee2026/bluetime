import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { browserLaunchOptions } from '../../../../scripts/lib/factory.mjs';

const base=process.env.REEF_URL||'http://127.0.0.1:8873/';
const baseline=process.env.REEF_TURN_BASELINE;
const browser=await chromium.launch(await browserLaunchOptions());
try {
  for(const file of [baseline,null].filter(value=>value!==undefined)){
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    const session=await page.context().newCDPSession(page);
    const touch=(type,x,y)=>session.send('Input.dispatchTouchEvent',{
      type,touchPoints:type==='touchEnd'?[]:[{x,y}],
    });
    if(file){
      const source=await readFile(file);
      await page.route('**/reef.js',route=>route.fulfill({contentType:'application/javascript',body:source}));
    }
    await page.addInitScript(()=>{
      window.motion=[];
      window.phase='idle';
      addEventListener('DOMContentLoaded',()=>{
        new MutationObserver(()=>{
          const {simulationTime,position,yaw}=document.body.dataset;
          if(simulationTime&&position)window.motion.push({
            phase:window.phase,time:Number(simulationTime),pos:position.split(',').map(Number),yaw:Number(yaw),
          });
        }).observe(document.body,{attributeFilter:['data-frame']});
      });
    });
    await page.goto(base);
    await page.waitForFunction(()=>document.body.dataset.ready==='true');
    await touch('touchStart',106,383);
    await page.waitForTimeout(670);
    await page.evaluate(()=>{window.phase='straight';});
    await page.waitForTimeout(260);
    await page.evaluate(()=>{window.phase='turn';});
    for(let i=1;i<=12;i++){
      await touch('touchMove',106+i*10,383);
      await page.waitForTimeout(18);
    }
    await touch('touchEnd');
    await page.evaluate(()=>{window.phase='release';});
    await page.waitForTimeout(560);
    const samples=await page.evaluate(()=>window.motion);
    const speed=(phase)=>{
      const selected=samples.filter(frame=>frame.phase===phase);
      assert(selected.length>5);
      const rates=selected.slice(1).map((sample,i)=>{
        const prior=selected[i];
        return Math.hypot(...sample.pos.map((n,k)=>n-prior.pos[k]))/(sample.time-prior.time);
      }).sort((a,b)=>a-b);
      return {median:rates[Math.floor(rates.length/2)],yaw:selected.at(-1).yaw};
    };
    const straight=speed('straight'),turn=speed('turn'),release=speed('release');
    assert(turn.yaw-straight.yaw>.46,'the held drag must change direction');
    if(!file){
      assert(turn.median>straight.median*.80,'steering while held must keep forward speed');
      assert(release.median<straight.median*.4,'releasing the finger must still coast and stop');
    }
    console.log(JSON.stringify({edition:file?'before':'after',straight:straight.median,turn:turn.median,
      release:release.median,yaw:turn.yaw-straight.yaw}));
    await page.close();
  }
}finally {await browser.close();}
