import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { browserLaunchOptions } from '../../../../scripts/lib/factory.mjs';

const base=process.env.REEF_URL||'http://127.0.0.1:8873/';
const files=process.argv.slice(2);
assert(files.length,'pass paths to the compact reef.js bundles');
const browser=await chromium.launch(await browserLaunchOptions());
const percentile=(values,p)=>values.sort((a,b)=>a-b)[Math.min(values.length-1,Math.floor(p*values.length))];
const round=value=>Math.round(value*10)/10;
try{
  for(const file of files){
    const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true});
    const source=await readFile(file);
    await page.route('**/reef.js',route=>route.fulfill({contentType:'text/javascript',body:source}));
    await page.addInitScript(()=>{
      window.samples=[];
      let shadowCalls=0,shadowTris=0,onScreen=0,fbo=null,lastFrame=0;
      const getContext=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        const gl=getContext.call(this,type,...args);
        if(!gl||!type.startsWith('webgl')||gl.instrumented)return gl;
        gl.instrumented=true;
        const bind=gl.bindFramebuffer.bind(gl);
        gl.bindFramebuffer=(target,value)=>{fbo=value;return bind(target,value);};
        for(const key of ['drawElements','drawElementsInstanced','drawArrays','drawArraysInstanced']){
          const method=gl[key]?.bind(gl);
          if(!method)continue;
          gl[key]=(...args)=>{
            if(fbo){
              shadowCalls++;
              shadowTris+=Math.trunc(args[key.includes('Elements')?1:2]/3)
                *(key.endsWith('Instanced')?args.at(-1):1);
            }else onScreen++;
            return method(...args);
          };
        }
        return gl;
      };
      addEventListener('DOMContentLoaded',()=>{
        const capture=new MutationObserver(()=>{
          const now=performance.now();
          if(window.running&&lastFrame){
            window.samples.push({delta:now-lastFrame,shadowCalls,shadowTris,onScreen,
              quality:Number(document.body.dataset.quality),z:Number(document.body.dataset.position.split(',')[2])});
          }
          lastFrame=now;
          shadowCalls=shadowTris=onScreen=0;
        });
        capture.observe(document.body,{attributeFilter:['data-frame']});
      });
    });
    await page.goto(base);
    await page.waitForFunction(()=>document.body.dataset.ready==='true');
    await page.waitForTimeout(800);
    await page.mouse.move(240,230);
    await page.mouse.down();
    await page.mouse.move(240,337,{steps:8});
    await page.mouse.up();
    await page.keyboard.down('w');
    await page.evaluate(()=>{window.running=true;});
    await page.waitForTimeout(9200);
    await page.keyboard.up('w');
    const data=await page.evaluate(()=>window.samples);
    assert(data.length>50);
    const frames=data.slice(10);
    const value=(prop,p)=>round(percentile(frames.map(frame=>frame[prop]),p));
    console.log(JSON.stringify({file,frames:frames.length,lastZ:round(frames.at(-1).z),
      p50ms:value('delta',.5),p90ms:value('delta',.9),p99ms:value('delta',.99),
      above33ms:frames.filter(frame=>frame.delta>35).length,quality:frames.at(-1).quality,
      shadowCalls:value('shadowCalls',.5),shadowTris:value('shadowTris',.5),screenCalls:value('onScreen',.5)}));
    await page.close();
  }
}finally{await browser.close();}
