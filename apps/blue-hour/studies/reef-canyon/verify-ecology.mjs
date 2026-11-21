import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserLaunchOptions, factoryRoot } from '../../../../scripts/lib/factory.mjs';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';

const evidence=resolve(factoryRoot,'apps/blue-hour/studies/reef-canyon/evidence');
const browser=await chromium.launch(await browserLaunchOptions());
try {
  const context=await browser.newContext({viewport:{width:1280,height:800}});
  const page=await context.newPage(), errors=[], remote=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errors.push(m.text());});
  page.on('request',r=>{if(new URL(r.url()).hostname!=='127.0.0.1')remote.push(r.url());});
  await page.goto('http://127.0.0.1:8772/');
  await page.waitForFunction(()=>document.body.dataset.ready==='true');
  const state=()=>page.evaluate(()=>({...document.body.dataset}));
  const entrance=await state();
  assert.equal(Number(entrance.dolphins),2);
  assert(Number(entrance.reefFish)>0 && Number(entrance.reefFish)<8);
  assert(Number(entrance.schools)>0 && Number(entrance.schoolFish)>0);
  await page.screenshot({path:resolve(evidence,'wildlife-entry.png')});
  const { width,height }=page.viewportSize();
  await page.mouse.move(width*.48,height*.40);
  await page.mouse.down();
  await page.mouse.move(width*.48,height*.66,{steps:12});
  await page.mouse.up();
  await page.keyboard.down('w');
  await page.waitForFunction(()=>Number(document.body.dataset.position.split(',')[2])<14.9);
  await page.keyboard.up('w');
  const bottom=await state();
  assert(Number(bottom.pitch)<-.55 && Number(bottom.clearance)<.001, JSON.stringify(bottom));
  await page.screenshot({path:resolve(evidence,'wildlife-seabed.png')});
  const schoolCount=Number(bottom.schoolFish);
  await page.locator('#quality').click();
  await page.waitForFunction(()=>document.body.dataset.quality==='0');
  const low=await state();
  assert(Number(low.schoolFish)<schoolCount);
  assert.equal(await page.evaluate(()=>{
    const canvas=document.querySelector('canvas');
    return (canvas.getContext('webgl2')||canvas.getContext('webgl')).getError();
  }),0);
  assert.deepEqual(errors,[]);
  assert.deepEqual(remote,[]);
  const result={pass:true,scope:'Real desktop WebGL, ordinary UI and keyboard. Population values are submitted for rendering, not pixel visibility or phone performance.',entrance,bottom,low};
  await writeFile(resolve(evidence,'wildlife-checks.json'),JSON.stringify(result,null,2));
  console.log({pass:true,entranceSchoolCount:entrance.schools,entranceSchoolFish:entrance.schoolFish,entranceTriangles:entrance.triangles,lowSchoolFish:low.schoolFish});
} finally { await browser.close(); }
