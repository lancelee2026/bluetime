import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import {browserLaunchOptions} from '../../../../scripts/lib/factory.mjs';

const base=process.env.REEF_URL||'http://127.0.0.1:8873/';
const evidence=process.env.REEF_EVIDENCE;
if(evidence)await mkdir(evidence,{recursive:true});
const browser=await chromium.launch(await browserLaunchOptions());
try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const key='blue-hour.snorkel.v1';
    if(localStorage.getItem(key))return;
    // Leave a single slot and let the player capture the last crab through the normal UI.
    const bag=['c2','c3','c5','s1','s2','s3','s4','s5','s6'];
    const depleted=Object.fromEntries(bag.map(id=>[id,Date.now()+600000]));
    localStorage.setItem(key,JSON.stringify({version:3,task:'mixed',assigned:true,guideSeen:false,
      catches:{mixed:[],trail:[],single:[]},totals:{crab:3,scallop:6},score:210,tasks:0,
      bag,depleted,divePoints:120}));
  });
  const ready=()=>page.waitForFunction(()=>document.body.dataset.ready==='true');
  const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('blue-hour.snorkel.v1')));
  const count=page.locator('#bag-count');
  const hint=page.locator('#bag-rise-hint');
  const summary=page.locator('#dive-summary');
  const shoot=async name=>{if(evidence)await page.screenshot({path:resolve(evidence,name+'.png')});};
  await page.goto(base);
  await ready();
  assert.equal((await state()).bag.length,9);
  await page.locator('#swim-guide').tap();
  await hint.waitFor();
  assert.equal(await count.textContent(),'口袋 10/10');
  assert.equal(await page.locator('#dive-stage').evaluate(el=>el.classList.contains('bag-full')),true);
  assert.equal(await page.locator('#bag-rise-arrow').evaluate(el=>el.hidden),false);
  assert.equal(await page.locator('#catch-cue').isVisible(),false);
  assert.equal(await page.locator('.target-ring:visible').count(),0);
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('blue-hour.snorkel.v1')).bag.length===10);
  const filled=await state();
  assert(filled.bag.includes('c1'));
  assert.equal(filled.score,230);
  assert.equal(filled.divePoints,140);
  await shoot('portrait');
  await page.locator('#landscape').tap();
  assert.equal(await hint.isVisible(),true);
  assert.equal(await page.locator('#catch-cue').isVisible(),false);
  await shoot('landscape');
  await page.reload();
  await ready();
  await hint.waitFor();
  assert.equal(await count.textContent(),'口袋 10/10');

  await page.keyboard.down('e');
  try{await summary.waitFor({timeout:10000});}
  finally{await page.keyboard.up('e');}
  assert.equal(await summary.textContent(),'本趟收获 10 件 · 140 分');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('blue-hour.snorkel.v1')).bag.length===0);
  const surfaced=await state();
  assert.equal(surfaced.score,filled.score);
  assert.equal(surfaced.divePoints,0);
  assert.deepEqual(surfaced.catches,filled.catches);
  assert.equal(await hint.isVisible(),false);
  await shoot('surface');
  await page.keyboard.down('q');
  try{await page.waitForFunction(()=>document.querySelector('#bag-count').textContent==='口袋 0/10'
    && Number(document.body.dataset.waterOffset)<-.6);}
  finally{await page.keyboard.up('q');}
  assert.equal(await count.isVisible(),true);
  assert.equal(await hint.isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('PASS real last catch, full bag hint, hidden rings, landscape, restored full bag, surface summary, score and task preserved, next dive');
}finally{await browser.close();}
