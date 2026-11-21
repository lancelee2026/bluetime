import assert from 'node:assert/strict';import {chromium} from 'playwright';import {browserLaunchOptions,factoryRoot,walk} from '../../../../scripts/lib/factory.mjs';import {relative,resolve} from 'node:path';import {mkdir,writeFile} from 'node:fs/promises';
const base=process.env.REEF_URL||'http://127.0.0.1:8772/';
const root=process.env.REEF_EVIDENCE||resolve(factoryRoot,'apps/blue-hour/studies/reef-canyon/evidence');await mkdir(root,{recursive:true});const browser=await chromium.launch(await browserLaunchOptions()),checks=[],samples=[];
const bundleDirectory=process.env.REEF_BUNDLE_DIR;
const expected=bundleDirectory?(await walk(bundleDirectory)).map(file=>relative(bundleDirectory,file)).sort():null;
let soundEvidence,requests;
try{
 for(const [name,width,height] of [['wide',1280,800],['mobile',390,844]]){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1}),page=await context.newPage(),errors=[],external=[],served=new Set();page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error'&&!e.text().includes('404'))errors.push(e.text().slice(0,700));});page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.status()+' '+r.url());});await page.route('**/*',r=>{const url=new URL(r.request().url());if(url.origin!==new URL(base).origin){external.push(url.href);return r.abort();}if(url.pathname!=='/favicon.ico')served.add(url.pathname.slice(1)||'index.html');return r.continue();});
  await page.addInitScript(()=>{
    window.diveSoundTest=[];
    const ids=new WeakMap();
    let nextId=0;
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      const result=start.apply(this,args);
      if(this.buffer){
        const pcm=this.buffer.getChannelData(0);
        let squares=0,peak=0;
        for(const value of pcm){squares+=value*value;peak=Math.max(peak,Math.abs(value));}
        if(!ids.has(this.buffer))ids.set(this.buffer,nextId++);
        const tail=pcm.subarray(pcm.length-Math.round(this.buffer.sampleRate*.25));
        const tailRms=Math.sqrt(tail.reduce((sum,value)=>sum+value*value,0)/tail.length);
        window.diveSoundTest.push({loop:this.loop,duration:this.buffer.duration,
          clipId:ids.get(this.buffer),started:this.context.currentTime,tailRms,
          rms:Math.sqrt(squares/pcm.length),peak,state:this.context.state});
      }
      return result;
    };
  });
  const start=Date.now();await page.goto(base);await page.waitForFunction(()=>document.body.dataset.ready==='true',{},{timeout:30000});samples.push({name,readyMs:Date.now()-start,entry:await page.evaluate(()=>({...document.body.dataset}))});await page.screenshot({path:resolve(root,'entry-'+name+'.png')});
  assert.equal(await page.evaluate(()=>window.diveSoundTest.length),0,'sound must wait for a user gesture');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('button')).some(b=>b.getClientRects().length>0&&(b.getBoundingClientRect().width<44||b.getBoundingClientRect().height<44))),false);
  if(name==='wide'){
   await page.locator('.brand').click();assert(await page.locator('#credits').isVisible());
   await page.getByRole('link',{name:'返回海底'}).click();assert(!await page.locator('#credits').isVisible());
  }
  await page.locator('#tour').click();
  await page.waitForFunction(()=>Number(document.body.dataset.diverBreaths)>0);
  await page.waitForFunction(()=>window.diveSoundTest.some(sample=>!sample.loop&&sample.state==='running'));
  if(name==='wide'){
   await page.waitForFunction(()=>Number(document.body.dataset.diverBubbles)>=83);
   await page.screenshot({path:resolve(root,'diver-bubbles.jpg'),type:'jpeg',quality:90});
   checks.push('Ordinary tour movement releases a dense plume of world-space diver bubbles');
  }
  if(name==='mobile'){
   await page.waitForFunction(()=>Number(document.body.dataset.diverBubbles)>=83);
   await page.screenshot({path:resolve(root,'diver-bubbles-mobile.jpg'),type:'jpeg',quality:90});
  }
  await page.waitForTimeout(7800);
  await page.screenshot({path:resolve(root,'mid-'+name+'.png')});await page.waitForFunction(()=>document.querySelector('#tour').textContent==='重新巡游',{},{timeout:23000});await page.waitForTimeout(100);samples.push({name,end:await page.evaluate(()=>({...document.body.dataset}))});await page.screenshot({path:resolve(root,'tour-end-'+name+'.png')});const still=await page.locator('body').getAttribute('data-frame');await page.waitForTimeout(400);assert.equal(await page.locator('body').getAttribute('data-frame'),still,'tour ends without continuous GPU drawing');
  assert.equal(await page.locator('.caption h1').textContent(),'沉船湾');
  assert.equal(await page.locator('body').getAttribute('data-octopus'),'true','the ordinary tour reaches the octopus habitat');
  if(name==='wide'){
   const sources=await page.evaluate(()=>window.diveSoundTest);
   const [ambient,...breaths]=sources;
   assert(ambient.loop&&ambient.rms>.001&&ambient.peak<1);
   assert.equal(breaths.length,Number(await page.locator('body').getAttribute('data-diver-breaths')));
   assert(breaths.length>=4);
   assert(Number(await page.locator('body').getAttribute('data-diver-bubbles'))>breaths.length*105,'each breath emits a dense plume with time to rise');
   assert(breaths.every(voice=>!voice.loop&&voice.duration>=3.5&&voice.duration<4.5&&voice.state==='running'&&voice.rms>.012&&voice.peak<1));
   assert(breaths.every(voice=>voice.tailRms<voice.rms*.10),'bubble tails settle before playback ends');
   assert.equal(new Set(breaths.map(voice=>voice.clipId)).size,breaths.length,'clips do not repeat on the first tour');
   const intervals=breaths.slice(1).map((voice,i)=>voice.started-breaths[i].started);
   assert(intervals.every(interval=>interval>4.4));
   soundEvidence={ambient,breaths:breaths.length,firstBreath:breaths[0],intervals,tailRms:breaths.map(voice=>voice.tailRms)};
   await page.locator('#sound').click();
   assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),'false');
   await page.keyboard.down('w');
   try{await page.waitForFunction(()=>Number(document.body.dataset.position.split(',')[2])<-30.8);}
   finally{await page.keyboard.up('w');}
   assert(Number(await page.locator('body').getAttribute('data-clearance'))<.002);
   await page.screenshot({path:resolve(root,'wreck-approach.jpg'),type:'jpeg',quality:89});
   await page.locator('#reset').click();
   await page.waitForFunction(()=>document.body.dataset.diverBreaths==='0'&&document.body.dataset.diverBubbles==='0');
   await page.keyboard.down('w');
   try{await page.waitForFunction(()=>Number(document.body.dataset.diverBreaths)>0);}
   finally{await page.keyboard.up('w');}
   assert.equal(await page.evaluate(()=>window.diveSoundTest.length),sources.length,'muting suppresses new sounds while bubbles still appear');
   await page.locator('#sound').click();
   assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),'true');
   checks.push('Audio unlocks on input, follows breath events, and mutes independently of visuals');
   checks.push('Real tour reaches Wreck Bay; ordinary keyboard movement approaches its hull');
  }
  await page.locator('#reset').click();await page.waitForTimeout(150);const z0=Number((await page.locator('body').getAttribute('data-position')).split(',')[2]);await page.keyboard.down('w');await page.waitForTimeout(650);await page.keyboard.up('w');await page.waitForTimeout(100);assert(Number((await page.locator('body').getAttribute('data-position')).split(',')[2])<z0-.5);
  await page.keyboard.press('Escape');const frame=await page.locator('body').getAttribute('data-frame');await page.waitForTimeout(350);assert.equal(await page.locator('body').getAttribute('data-frame'),frame);await page.keyboard.press('Escape');
  if(await page.locator('body').getAttribute('data-quality')!=='0')await page.locator('#quality').click();await page.waitForTimeout(150);assert.equal(await page.locator('body').getAttribute('data-quality'),'0');assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>{const c=document.querySelector('canvas'),g=c.getContext('webgl2')||c.getContext('webgl');return g.getError();}),0);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);if(name==='mobile')await page.screenshot({path:resolve(root,'low-mobile.png')});checks.push(`${name}: full real-render tour, actual movement, pause, reset, low quality, 44px controls, offline requests, no GL/page errors`);await context.close();
  requests=[...served].sort();
  if(expected)assert.deepEqual(requests,expected,'every file in the archive is requested and no extra file is used');
 }
 const legacy=await browser.newContext({viewport:{width:390,height:844}});await legacy.addInitScript(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...a){return kind==='webgl2'?null:get.call(this,kind,...a);};});const lp=await legacy.newPage();await lp.goto(base);await lp.waitForFunction(()=>document.body.dataset.ready==='true',{},{timeout:30000});assert.equal(await lp.evaluate(()=>document.querySelector('canvas').getContext('webgl').getError()),0);checks.push('Forced WebGL 1: actual shaders and textures rendered, GL error 0');await lp.evaluate(()=>document.querySelector('canvas').getContext('webgl').getExtension('WEBGL_lose_context').loseContext());await lp.waitForFunction(()=>document.querySelector('#status').textContent.includes('中断'));checks.push('Context loss simulation: stops and explains refresh recovery');await legacy.close();
 const missing=await browser.newContext();await missing.addInitScript(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,...a){if(k==='webgl'||k==='webgl2')return null;return get.call(this,k,...a);};});const mp=await missing.newPage();await mp.goto(base);await mp.waitForFunction(()=>document.body.dataset.failure);assert(await mp.locator('#tour').isDisabled());checks.push('No WebGL simulation: explicit failure, no fake 2D substitute');await missing.close();
 await writeFile(resolve(root,'checks.json'),JSON.stringify({pass:true,checks,samples,requests,soundEvidence,scope:'Desktop Chrome actual rendering; viewport emulation and capability mocks are not phone/host acceptance. Visual acceptance remains manual.'},null,2));console.log(JSON.stringify({pass:true,checks,samples,soundEvidence,filesUsed:requests.length},null,2));
}finally{await browser.close();}
