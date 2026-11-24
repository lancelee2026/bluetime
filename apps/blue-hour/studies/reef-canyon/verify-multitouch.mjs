import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { browserLaunchOptions } from '../../../../scripts/lib/factory.mjs';

const base=process.env.REEF_URL||'http://127.0.0.1:8873/';
const baseline=process.env.REEF_TOUCH_BASELINE;
const browser=await chromium.launch(await browserLaunchOptions());
try{
  for(const landscape of [false,true]){
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    if(baseline){
      const js=await readFile(baseline);
      await page.route('**/reef.js',route=>route.fulfill({contentType:'application/javascript',body:js}));
    }
    await page.addInitScript(()=>{
      // Simulate a host swallowing Pointer Events while preserving physical touch events.
      window.dropped=0;
      for(const type of ['pointerup','pointercancel','lostpointercapture'])
        addEventListener(type,event=>{
          if(window.dropPointerEnds&&event.pointerType==='touch'){
            window.dropped++;
            event.stopImmediatePropagation();
          }
        },true);
      window.touchEnds=[];
      addEventListener('touchend',event=>window.touchEnds.push(event.touches.length),true);
      localStorage.setItem('blue-hour.snorkel.v1',JSON.stringify({
        version:3,guideSeen:true,
        catches:{mixed:[],trail:[],single:[]},
        position:{pos:[45,-5,40],pitch:0,yaw:0},
      }));
    });
    await page.goto(base);
    await page.waitForFunction(()=>document.body.dataset.ready==='true');
    if(landscape)await page.locator('#landscape').tap();

    const session=await page.context().newCDPSession(page);
    const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
    const pad=page.locator('#swim-pad'),box=await pad.boundingBox();
    const center={id:21,x:box.x+box.width/2,y:box.y+box.height/2};
    const edge={id:21,x:center.x+(landscape?50:0),y:center.y-(landscape?0:50)};
    const right={id:42,x:276,y:350},turn={...right,x:328,y:392};
    const telemetry=()=>page.evaluate(()=>({
      pos:document.body.dataset.position.split(',').map(Number),
      time:Number(document.body.dataset.simulationTime),yaw:Number(document.body.dataset.yaw),
      scale:visualViewport.scale,active:document.querySelector('#swim-pad').classList.contains('active'),
      knob:document.querySelector('#swim-pad i').style.transform,
    }));
    const atTime=time=>page.waitForFunction(time=>Number(document.body.dataset.simulationTime)>time,time);

    await touch('touchStart',center);
    await touch('touchMove',edge);
    await page.waitForFunction(()=>document.body.dataset.sprint==='true');
    const beforeTurn=await telemetry();
    await touch('touchStart',edge,right);
    await touch('touchMove',edge,{...right,x:302,y:371});
    await touch('touchMove',edge,turn);
    await page.waitForFunction(yaw=>Math.abs(Number(document.body.dataset.yaw)-yaw)>.13,beforeTurn.yaw);
    const turned=await telemetry();
    assert(Math.abs(turned.yaw-beforeTurn.yaw)>.13,'right finger turns while left holds the edge');
    assert.equal(turned.scale,1,'two-finger play keeps the viewport at its initial scale');

    await page.evaluate(()=>{window.dropPointerEnds=true;});
    await touch('touchEnd',turn);
    assert.equal(await page.evaluate(()=>window.touchEnds.at(-1)),1,'one finger remains on glass');
    assert((await telemetry()).active,'lifting right must not release the still-held pad');
    await touch('touchStart',edge,right);
    await touch('touchMove',edge,turn);
    await touch('touchEnd',edge);
    assert.equal(await page.evaluate(()=>window.touchEnds.at(-1)),1);
    const released=await telemetry();
    assert(!released.active&&released.knob==='','lifting left centers the pad even if Pointer Events were lost');
    await touch('touchEnd');
    assert.equal(await page.evaluate(()=>window.touchEnds.at(-1)),0);
    assert(await page.evaluate(()=>window.dropped>1),'test must actually intercept terminal Pointer Events');
    await atTime(released.time+1.55);
    const settled=await telemetry();
    await atTime(settled.time+.55);
    const stopped=await telemetry();
    const glide=Math.hypot(...settled.pos.map((coord,i)=>coord-released.pos[i]));
    const drift=Math.hypot(...stopped.pos.map((coord,i)=>coord-settled.pos[i]));
    assert(glide>.22&&glide<1.37,'release preserves brief inertia: '+glide);
    assert(drift<.04,'all released controls must stop propulsion: '+drift);

    // A native viewport scale change is tested independently from the physical releases.
    await touch('touchStart',center);
    await touch('touchMove',edge);
    await page.waitForFunction(()=>document.body.dataset.sprint==='true');
    await session.send('Emulation.setPageScaleFactor',{pageScaleFactor:1.35});
    await page.waitForFunction(()=>visualViewport.scale>1.2
      &&!document.querySelector('#swim-pad').classList.contains('active'));
    await touch('touchEnd');
    await session.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
    await page.waitForFunction(()=>Math.abs(visualViewport.scale-1)<.01);
    await touch('touchStart',center);
    await touch('touchMove',edge);
    assert((await telemetry()).active,'a fresh touch works after the viewport interruption');
    await touch('touchCancel');
    assert(!(await telemetry()).active,'system touch cancellation releases the pad');
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({landscape,glide,drift,pinchScale:turned.scale,
      dropped:await page.evaluate(()=>window.dropped),hostZoomReleased:true}));
    await page.close();
  }
}finally{await browser.close();}
