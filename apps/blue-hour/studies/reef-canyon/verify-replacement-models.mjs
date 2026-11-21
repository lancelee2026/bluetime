import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { browserLaunchOptions, factoryRoot } from '../../../../scripts/lib/factory.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here=dirname(fileURLToPath(import.meta.url)),evidence=resolve(here,'evidence');
const main=resolve(here,'main.ts');
const source=await readFile(main,'utf8');
// Inject the review camera into this browser session only. This code is not in the distribution.
const bundle=await build({
  stdin:{contents:source+`
  (window as any).__checkWildlife = (kind:string, side:number) => {
    paused=true;t=0;
    let cx,cy,cz;
    if(kind==='shell'){
      cx=3;cz=10;cy=floorAt(cx,cz)+.085;
      view.pos=[cx+side*.50,0,cz+side*.82];
      view.pos[1]=floorAt(view.pos[0],view.pos[2])+1.04;
    }else{
      const a=.25,x=7.8*Math.sin(a),z=-12+15*Math.cos(a);
      const y=Math.max(floorAt(x,z)+6.6,-9.0),yaw=Math.atan2(15*Math.sin(a),7.8*Math.cos(a));
      cx=x;cy=y;cz=z;
      view.pos=[x+side*Math.sin(yaw)*3.4+.55*Math.cos(yaw),y+.27,z+side*Math.cos(yaw)*3.4-.55*Math.sin(yaw)];
    }
    renderer.advance(0,view);collide(view.pos);
    const dx=cx-view.pos[0],dz=cz-view.pos[2];
    view.yaw=Math.atan2(dx,-dz);view.pitch=Math.atan2(cy-view.pos[1],Math.hypot(dx,dz));
    const camera=(renderer as any).camera;
    camera.fov=kind==='shell'?(side>0?11:8):62;camera.updateProjectionMatrix();
    renderer.render(view,0);
    document.querySelector('#depth')!.textContent=(9-view.pos[1]).toFixed(1)+' m';
    return {clearance:meshClearance(view.pos),position:view.pos};
  };`,resolveDir:here,loader:'ts'},
  bundle:true,format:'iife',target:['chrome61'],write:false,loader:{'.css':'empty'}
});
const browser=await chromium.launch(await browserLaunchOptions());
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errors.push(m.text());});
  page.on('request',r=>{if(new URL(r.url()).hostname!=='127.0.0.1')external.push(r.url());});
  await page.route(u=>u.pathname==='/assets/study.js',route=>route.fulfill({status:200,contentType:'text/javascript',body:bundle.outputFiles[0].text}));
  await page.goto('http://127.0.0.1:8772/');
  await page.waitForFunction(()=>document.body.dataset.ready==='true');
  const views=[];
  for(const kind of ['shell','dolphin'])for(const side of [1,-1]){
    const pose=await page.evaluate(([kind,side])=>window.__checkWildlife(kind,side),[kind,side]);
    assert(pose.clearance<.001);
    const name='replacement-'+kind+(side>0?'-a':'-b')+'.png';
    await page.screenshot({path:resolve(evidence,name)});
    views.push({kind,side,name,...pose});
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  const check={pass:true,scope:'Actual garden renderer and delivery meshes/textures. Review-only pose injection, no review API in delivery.',views};
  await writeFile(resolve(evidence,'replacement-model-checks.json'),JSON.stringify(check,null,2));
  console.log(check);
}finally{await browser.close();}
