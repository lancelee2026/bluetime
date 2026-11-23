import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { chromium } from 'playwright';
import { browserLaunchOptions, walk } from '../../../../scripts/lib/factory.mjs';

const base=process.env.REEF_URL || 'http://127.0.0.1:8873/';
const evidence=resolve(process.env.REEF_EVIDENCE || 'evidence/release');
const bundle=process.env.REEF_BUNDLE_DIR;
const expected=bundle?(await walk(bundle)).map(path=>relative(bundle,path)).sort():null;
await mkdir(evidence,{recursive:true});
const results=[];
const browser=await chromium.launch(await browserLaunchOptions());
try{
  for(const [name,width,height] of [['wide',1280,800],['mobile',390,844]]){
    const page=await browser.newPage({viewport:{width,height}});
    const errors=[],files=new Set();
    page.on('pageerror',err=>errors.push(err.message));
    page.on('console',log=>{if(log.type()==='error'&&!log.text().includes('404'))errors.push(log.text());});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==new URL(base).origin){errors.push(url.href);return route.abort();}
      if(!url.pathname.endsWith('favicon.ico'))files.add(url.pathname.slice(1)||'index.html');
      return route.continue();
    });
    await page.addInitScript(()=>{
      window.voices=[];
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        const result=start.apply(this,args);
        if(this.buffer)window.voices.push({loop:this.loop,duration:this.buffer.duration,at:performance.now()});
        return result;
      };
    });
    await page.goto(base);
    await page.waitForFunction(()=>document.body.dataset.ready==='true');
    assert.equal(await page.evaluate(()=>window.voices.length),0);
    const sound=page.getByRole('button',{name:'水下音效'});
    await sound.click();
    assert.equal(await sound.getAttribute('aria-pressed'),'false');
    assert.equal(await sound.getAttribute('data-state'),'off');
    assert.equal(await sound.locator('.sound-waves').isVisible(),false);
    assert.equal(await sound.locator('.sound-mute').isVisible(),true);
    assert.equal(await page.evaluate(()=>window.voices.length),0);
    await sound.click();
    assert.equal(await sound.getAttribute('aria-pressed'),'true');
    assert.equal(await sound.getAttribute('data-state'),'on');
    assert.equal(await sound.locator('.sound-waves').isVisible(),true);
    assert.equal(await sound.locator('.sound-mute').isVisible(),false);
    if(name==='mobile'){
      assert.equal(await page.evaluate(()=>window.voices.some(v=>v.loop&&v.duration>24)),false);
      await page.keyboard.down('e');
      try{
        await page.waitForFunction(()=>Number(document.body.dataset.waterOffset)>.14,undefined,{timeout:5000});
      }finally{await page.keyboard.up('e');}
      await page.waitForFunction(()=>window.voices.some(v=>v.loop&&v.duration>24));
      await page.waitForFunction(()=>window.voices.some(v=>!v.loop&&v.duration>9));
    }
    await page.mouse.move(width*.50,height*.26);
    await page.mouse.down();
    await page.mouse.move(width*.50,height*.26+106,{steps:12});
    await page.mouse.up();
    await page.keyboard.down('w');
    try{
      await page.waitForFunction(()=>Number(document.body.dataset.position.split(',')[1])<-1.5,undefined,{timeout:30000});
      await page.waitForFunction(()=>Number(document.body.dataset.diverBubbles)>=70,undefined,{timeout:14000});
    }finally{await page.keyboard.up('w');}
    assert(await page.evaluate(()=>window.voices.some(v=>v.loop&&v.duration>7)));
    assert(await page.evaluate(()=>window.voices.some(v=>!v.loop&&v.duration>3.5)));
    if(name==='mobile'){
      await page.waitForTimeout(1900);
      const idle=await page.evaluate(()=>({
        position:document.body.dataset.position,
        breaths:Number(document.body.dataset.diverBreaths),
        bubbles:Number(document.body.dataset.diverBubbles),
        sounds:window.voices.filter(v=>!v.loop&&v.duration>3.5&&v.duration<9).length,
      }));
      await page.waitForFunction(({breaths,bubbles,sounds})=>Number(document.body.dataset.diverBreaths)>=breaths+2
        &&Number(document.body.dataset.diverBubbles)>bubbles+100
        &&window.voices.filter(v=>!v.loop&&v.duration>3.5&&v.duration<9).length>=sounds+2,idle,{timeout:24500});
      assert.equal(await page.locator('body').getAttribute('data-position'),idle.position,'diver breathes and emits bubbles while stationary');
      const interval=await page.evaluate(()=>{
        const clips=window.voices.filter(v=>!v.loop&&v.duration>3.5&&v.duration<9).slice(-2);
        return (clips[1].at-clips[0].at)/1000;
      });
      assert(interval>=6.6&&interval<12,'stationary audio interval is relaxed: '+interval);
      results.push({name:'Stationary scuba',audioIntervalSeconds:+interval.toFixed(2)});
    }
    await page.screenshot({path:resolve(evidence,'swimming-'+name+'.jpg')});
    await page.keyboard.press('Escape');
    const current=await page.locator('body').getAttribute('data-frame');
    await page.waitForTimeout(250);
    assert.equal(await page.locator('body').getAttribute('data-frame'),current);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    assert.equal(await page.evaluate(()=>{
      const c=document.querySelector('canvas'),g=c.getContext('webgl2')||c.getContext('webgl');
      return g.getError();
    }),0);
    assert.deepEqual(errors,[]);
    if(expected)assert.deepEqual([...files].sort(),expected);
    results.push({name,assets:files.size});
    await page.close();
  }
  const legacy=await browser.newPage();
  await legacy.addInitScript(()=>{
    const context=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(kind,...args){
      return kind==='webgl2'?null:context.call(this,kind,...args);
    };
  });
  await legacy.goto(base);
  await legacy.waitForFunction(()=>document.body.dataset.ready==='true');
  assert.equal(await legacy.evaluate(()=>document.querySelector('canvas').getContext('webgl').getError()),0);
  await legacy.evaluate(()=>document.querySelector('canvas').getContext('webgl').getExtension('WEBGL_lose_context').loseContext());
  await legacy.getByText(/画面中断/).waitFor();
  results.push({name:'WebGL 1 and context loss'});
  const missing=await browser.newPage();
  await missing.addInitScript(()=>{
    const context=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(kind,...args){
      return /webgl/.test(kind)?null:context.call(this,kind,...args);
    };
  });
  await missing.goto(base);
  await missing.getByText('海底未能载入，请刷新',{exact:true}).waitFor();
  assert.equal(await missing.locator('#swim-guide').isVisible(),false);
  results.push({name:'no WebGL fallback'});
  await writeFile(resolve(evidence,'checks.json'),JSON.stringify({pass:true,results},null,2)+'\n');
  console.log(JSON.stringify({pass:true,results},null,2));
}finally{await browser.close();}
