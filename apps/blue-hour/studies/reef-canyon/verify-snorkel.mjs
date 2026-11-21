import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { browserLaunchOptions } from '../../../../scripts/lib/factory.mjs';

const evidence = resolve(process.env.REEF_EVIDENCE || 'evidence/snorkel');
await mkdir(evidence,{recursive:true});
const browser = await chromium.launch(await browserLaunchOptions());
try {
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true});
  const runtimeErrors=[];
  page.on('pageerror', error=>runtimeErrors.push(error.message));
  page.on('console',message=>{if(message.type()==='error'&&!message.text().includes('404'))runtimeErrors.push(message.text());});
  await page.addInitScript(()=>{
    let first=true;
    window.xhs={miniTool:{getStorage:async({key})=>({data:localStorage.getItem(key)}),
      setStorage:async({key,data})=>{localStorage.setItem(key,data);},
      getWindowInfo:async()=>{
      if(first){first=false;return {safeArea:{top:49},menuButtons:{capsule:{width:94,height:39,bottom:129}}};}
      return {safeArea:{top:49},statusBarHeight:58,menuButtons:{capsule:{width:0,height:0,bottom:101},back:{width:42,height:42,bottom:143}}};
    }}};
  });
  await page.goto(process.env.REEF_URL || 'http://127.0.0.1:8873/');
  await page.waitForFunction(()=>document.body.dataset.ready==='true');
  for(const selector of ['.head .brand','#depth','#sound']) assert((await page.locator(selector).boundingBox()).y>=143,selector);
  await page.setViewportSize({width:378,height:820});
  await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--host-top')==='157px');
  await page.locator('.head .brand').click();
  assert((await page.locator('#credits-title').boundingBox()).y>=157);
  await page.getByText('返回海底',{exact:true}).click();
  assert.equal(await page.locator('#credits').isVisible(),false);
  const phase = async value => {
    await page.waitForFunction(value=>document.body.dataset.snorkel===value,value);
    assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('button')).some(button=>{
      const rect=button.getBoundingClientRect();
      return button.getClientRects().length && (rect.width<44 || rect.height<44);
    })),false);
  };
  await page.getByRole('button',{name:'浅滩浮潜'}).click();
  await phase('surface');
  await page.getByRole('button',{name:'任务',exact:true}).click();
  for(const task of ['浅滩采集','循迹找蟹','一潜拾贝','轻潜捕捞','礁脚寻获'])
    await page.getByRole('button',{name:'选择'+task}).waitFor();
  assert.equal(await page.locator('.task-option').count(),5);
  await page.screenshot({path:resolve(evidence,'tasks.jpg')});
  await page.getByRole('button',{name:'关闭',exact:true}).click();
  await page.screenshot({path:resolve(evidence,'shallow-surface.jpg')});
  await page.getByRole('button',{name:'潜下去'}).click();
  await phase('underwater');
  await page.screenshot({path:resolve(evidence,'shallow-underwater.jpg')});
  await page.keyboard.down('w');
  await page.waitForFunction(()=>Number(document.body.dataset.escapes)>=1,undefined,{timeout:10000});
  await page.keyboard.up('w');
  assert.equal(await page.evaluate(()=>document.body.dataset.lastEscape),'螃蟹');
  const disturbedAt=Number(await page.locator('body').getAttribute('data-simulation-time'));
  await page.waitForFunction(time=>Number(document.body.dataset.simulationTime)>time+.40,disturbedAt);
  await page.screenshot({path:resolve(evidence,'sediment.jpg')});
  await page.getByRole('button',{name:'上浮'}).click();
  await phase('result');
  await page.getByRole('heading',{name:'浮潜小结'}).waitFor();
  assert.equal(await page.locator('#catch-gained').textContent(),'+0');
  await page.getByRole('button',{name:'继续浮潜'}).click();
  await phase('surface');
  assert.equal(await page.evaluate(()=>document.body.dataset.escapes),'0');
  await page.getByRole('button',{name:'潜下去'}).click();
  await phase('underwater');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>Number(document.body.dataset.position.split(',')[2])<56.55);
  await page.keyboard.up('w');
  const catchable=page.getByRole('button',{name:/^捕捞螃蟹/});
  await catchable.waitFor();
  await page.screenshot({path:resolve(evidence,'catch-ready.jpg')});
  await catchable.click();
  assert.equal(await catchable.isVisible(),false);
  assert.equal(await page.locator('#crab-goal').textContent(),'1/3');
  await page.getByRole('button',{name:'上浮'}).click();
  await phase('result');
  await page.getByRole('heading',{name:'浮潜小结'}).waitFor();
  assert.equal(await page.locator('#catch-gained').textContent(),'+20');
  assert.equal(await page.locator('#catch-landed-crab').textContent(),'1');
  await page.getByText('解锁成就「初有收获」',{exact:true}).waitFor();
  await page.screenshot({path:resolve(evidence,'catch-complete.jpg')});
  await page.getByRole('button',{name:'查看成就'}).click();
  await page.getByRole('heading',{name:'浮潜成就'}).waitFor();
  await page.getByRole('button',{name:'关闭',exact:true}).click();
  await page.getByRole('button',{name:'继续浮潜'}).click();
  await phase('surface');
  assert.equal(await page.locator('#crab-goal').textContent(),'1/3');
  await page.keyboard.down('d');
  await page.waitForFunction(()=>Number(document.body.dataset.position.split(',')[0])>88.58);
  await page.keyboard.up('d');
  await page.getByRole('button',{name:'潜下去'}).click();
  await phase('underwater');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>Number(document.body.dataset.position.split(',')[2])<54.42);
  await page.keyboard.up('w');
  await page.getByRole('button',{name:'捕捞扇贝'}).waitFor();
  await page.screenshot({path:resolve(evidence,'live-scallop.jpg')});
  await page.keyboard.down('w');
  await page.waitForFunction(()=>document.body.dataset.lastEscape==='扇贝',undefined,{timeout:5000});
  await page.keyboard.up('w');
  assert(Number(await page.locator('body').getAttribute('data-sediment'))>=48);
  await page.getByRole('button',{name:'上浮'}).click();
  await phase('result');
  await page.getByRole('button',{name:'回海藻花园'}).click();
  await phase('reef');
  await page.reload();
  await page.locator('#snorkel-open:not([disabled])').click();
  await phase('surface');
  assert.equal(await page.locator('#crab-goal').textContent(),'1/3');
  assert.equal(await page.locator('#catch-score').textContent(),'20');
  const choose = async name => {
    await page.getByRole('button',{name:'任务',exact:true}).click();
    await page.getByRole('button',{name:'选择'+name,exact:true}).click();
    assert.equal(await page.locator('#catch-task-name').textContent(),name);
  };
  await choose('礁脚寻获');
  await page.getByText('西侧礁脚',{exact:true}).waitFor();
  await choose('一潜拾贝');
  assert.equal(await page.locator('#scallop-goal').textContent(),'0/3');
  await choose('循迹找蟹');
  await page.getByRole('button',{name:'潜下去'}).click();
  await phase('underwater');
  await page.keyboard.down('Shift');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>Number(document.body.dataset.position.split(',')[2])<56.20);
  await page.keyboard.up('w');
  await page.keyboard.up('Shift');
  assert.equal(await page.getByRole('button',{name:'捕捞螃蟹'}).isVisible(),false,'trail crab must be startled before it can be caught');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>document.body.dataset.lastEscape==='螃蟹',undefined,{timeout:5000});
  await page.keyboard.up('w');
  await page.keyboard.down('Shift');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>Number(document.body.dataset.position.split(',')[2])<54.35);
  await page.keyboard.up('w');
  await page.keyboard.up('Shift');
  await page.getByRole('button',{name:'捕捞螃蟹'}).click({timeout:6500});
  await page.getByRole('button',{name:'上浮'}).click();
  await phase('result');
  assert.equal(await page.locator('#catch-gained').textContent(),'+20');
  await page.getByRole('button',{name:'继续浮潜'}).click();
  await phase('surface');
  await choose('轻潜捕捞');
  await page.getByRole('button',{name:'潜下去'}).click();
  await phase('underwater');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>document.body.dataset.lastEscape==='螃蟹',undefined,{timeout:5000});
  await page.keyboard.up('w');
  await page.getByText('惊动了生物，上浮后再试',{exact:true}).waitFor();
  await page.getByRole('button',{name:'上浮'}).click();
  await phase('result');
  await page.getByText('有生物被惊跑了。下潜后慢一点，靠近就松手。',{exact:true}).waitFor();
  await page.getByRole('button',{name:'继续浮潜'}).click();
  await phase('surface');
  await choose('浅滩采集');
  assert.equal(await page.locator('#crab-goal').textContent(),'1/3');

  if (process.argv.includes('--finish-task')) {
    const swimAxis = async (axis, wanted) => {
      const actual = Number((await page.locator('body').getAttribute('data-position')).split(',')[axis]);
      if (Math.abs(actual-wanted)<.06) return;
      const increasing=actual<wanted;
      const key=axis===0?(increasing?'d':'a'):(increasing?'s':'w');
      await page.keyboard.down(key);
      try {
        await page.waitForFunction(({axis,wanted,increasing})=>{
          const current=Number(document.body.dataset.position.split(',')[axis]);
          return increasing?current>=wanted-.04:current<=wanted+.04;
        },{axis,wanted,increasing},{timeout:16000});
      } finally { await page.keyboard.up(key); }
    };
    const route = [
      ['扇贝',85.45,56.35], ['螃蟹',83.10,58.35], ['扇贝',82,55.5], ['螃蟹',84,51.6],
      ['扇贝',88.65,52.7], ['扇贝',91.70,56], ['扇贝',89.65,58.85],
    ];
    for(const [index,[name,x,z]] of route.entries()) {
      await swimAxis(0,x);
      await swimAxis(2,z+2.05);
      await page.getByRole('button',{name:'潜下去'}).click();
      await phase('underwater');
      await page.getByRole('button',{name:'捕捞'+name}).click({timeout:5000});
      await page.getByRole('button',{name:'上浮'}).click();
      await phase('result');
      if(index<route.length-1){
        await page.getByRole('button',{name:'继续浮潜'}).click();
        await phase('surface');
      }
    }
    await page.getByRole('heading',{name:'任务完成'}).waitFor();
    assert.equal(await page.locator('#catch-total').textContent(),'230');
    assert.equal(await page.locator('#catch-gained').textContent(),'210');
    assert.equal(await page.locator('#catch-landed-crab').textContent(),'3');
    assert.equal(await page.locator('#catch-landed-scallop').textContent(),'5');
    await page.getByText('任务奖励 +100 积分',{exact:true}).waitFor();
    await page.getByText('解锁成就「贝壳行家」',{exact:true}).waitFor();
    await page.screenshot({path:resolve(evidence,'task-complete.jpg')});
    await page.getByRole('button',{name:'接新任务'}).click();
    await page.getByRole('button',{name:'重新开始浅滩采集'}).click();
    await phase('surface');
    assert.equal(await page.locator('#crab-goal').textContent(),'0/3');
    assert.equal(await page.locator('#catch-score').textContent(),'230');

    await choose('轻潜捕捞');
    await swimAxis(2,56.36);
    await page.getByRole('button',{name:'潜下去'}).click();
    await phase('underwater');
    await page.getByRole('button',{name:'捕捞螃蟹'}).click({timeout:5500});
    await page.keyboard.down('Shift');
    await swimAxis(0,88.65); await swimAxis(2,54.80);
    await page.keyboard.up('Shift');
    await page.getByRole('button',{name:'捕捞扇贝'}).click({timeout:5500});
    await page.keyboard.down('Shift');
    await swimAxis(2,58.43); await swimAxis(0,85.45);
    await page.keyboard.up('Shift');
    await page.getByRole('button',{name:'捕捞扇贝'}).click({timeout:5500});
    assert.equal(await page.locator('body').getAttribute('data-escapes'),'0');
    await page.getByRole('button',{name:'上浮'}).click();
    await phase('result');
    await page.getByText('解锁成就「轻潜高手」',{exact:true}).waitFor();
    await page.getByText('每次下潜多 4 秒。',{exact:true}).waitFor();
    assert.equal(await page.locator('#catch-total').textContent(),'360');
    await page.getByRole('button',{name:'接新任务'}).click();
    await page.getByRole('button',{name:'选择一潜拾贝'}).click();
    await phase('surface');
    await page.getByRole('button',{name:'潜下去'}).click();
    await phase('underwater');
    assert.equal(await page.locator('#catch-time').textContent(),'36 秒');
    await page.getByRole('button',{name:'上浮'}).click();
    await phase('result');
    await page.getByRole('button',{name:'继续浮潜'}).click();
    await phase('surface');
  }

  await page.getByRole('button',{name:'回花园',exact:true}).click();
  await phase('reef');
  assert.equal(await page.getByRole('button',{name:'沿花园巡游'}).isVisible(),true);
  assert.deepEqual(runtimeErrors,[]);
  console.log('PASS capsule/legacy resize and credits, dive, escape and sediment, retry, capture, score and badges, ascent result, native storage reload and return to garden');
} finally { await browser.close(); }
