import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const moduleUrl=async name=>{
  const {outputFiles}=await build({entryPoints:[fileURLToPath(new URL(name,import.meta.url))],bundle:true,write:false,format:'esm'});
  return 'data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64');
};
const code=await moduleUrl('./catch-log.ts');
const { CatchLog, taskList } = await import(code);

const storage = new Map();
globalThis.window = { setTimeout };
globalThis.localStorage = {
  getItem(key) { return storage.get(key) ?? null; },
  setItem(key, value) { storage.set(key, value); },
};

const log = new CatchLog();
await log.load();
assert.equal(taskList.length, 12);
assert.equal(log.task, 'mixed');
const first = log.finishDive(['c1','c1','bad-id']);
assert.equal(first.gained,20);
await first.saved;
log.chooseTask('split');
assert.equal(log.finishDive(['c1','s3','s4']).gained,0,'wrong side of the shallows');
assert.equal(log.finishDive(['c2','s2','s5']).gained,115);
log.chooseTask('mixed');
assert.deepEqual(log.ids,['c1'],'switching away and back preserves unfinished work');
const complete = log.finishDive(['c1','c2','c3','s1','s2','s3','s4','s5']);
assert.equal(complete.gained,190);
assert.equal(log.score,325);
assert(log.bonuses.crab && log.bonuses.scallop);
assert.equal(log.finishDive(['c2','s2']).gained,0,'task bonus and catches only settle once');
log.chooseTask('trail');
assert.equal(log.finishDive(['c1','c2','c3','s4']).gained,140);
log.chooseTask('single');
assert.equal(log.finishDive(['s1','s2']).gained,20);
assert.deepEqual(log.ids,['s1','s2'],'partial progress is banked');
assert.equal(log.finishDive(['s1','s2','s3']).gained,80);
log.chooseTask('quiet');
assert.equal(log.finishDive(['c1','s1'],1).gained,30,'an escape does not block quiet-task progress');
const quiet = log.finishDive(['s2'],1);
assert.equal(quiet.gained,100);
await quiet.saved;
assert.equal(log.bonuses.endurance,true);
log.chooseTask('quiet');
assert.equal(log.finishDive(['c1','s1','s2'],0).gained,160,'finishing without an escape earns a bonus');
const view={pos:[4.5,-7,-22.1],yaw:.52,pitch:-.4};
log.deplete('b42',720);
await log.checkpoint(view);

const reopened = new CatchLog();
await reopened.load();
assert.equal(reopened.task,'quiet');
assert.equal(reopened.score,855);
assert.deepEqual(reopened.position,view);
assert(reopened.depleted.b42>Date.now()+700000);
assert.equal(reopened.bonuses.endurance,true);
log.chooseTask('quiet');
assert.deepEqual(log.ids,[],'replay resets only the selected task');
assert.equal(log.score,855);

const incidental = new CatchLog();
await incidental.load();
incidental.chooseTask('split');
const extraBefore = incidental.score;
assert.equal(incidental.recordExtra({id:'s2',kind:'scallop'}),10);
assert.equal(incidental.recordExtra({id:'s2',kind:'scallop'}),0);
assert.deepEqual(incidental.ids,[]);
const split = incidental.finishDive(['c2','s2','s5']);
assert(split.task);
assert.equal(incidental.score-extraBefore,115,'an extra and a subsequent goal only award base points once');
await split.saved;
await log.finishDive([]).saved;
const resources=new CatchLog();
await resources.load();
for(const [kind,code,goal] of [['cucumber','h',8],['urchin','u',8],['abalone','b',6],['anemone','a',6],['coral','r',8]]){
  resources.chooseTask(kind);
  const ids=Array.from({length:goal},(_,i)=>code+':-1:0:'+(10+i));
  const almost=resources.finishDive(ids.slice(0,-1));
  assert.equal(almost.task,false);
  assert.equal(resources.finishDive([ids[0]]).gained,0);
  const last=resources.finishDive(ids.slice(-1));
  assert.equal(last.task,true);
  await last.saved;
  assert.equal(resources.taskCounts(kind)[kind],goal);
}
resources.setLandscape(true);
await resources.finishDive([]).saved;
const updated=new CatchLog();
await updated.load();
assert.equal(updated.landscape,true);
assert.equal(updated.taskCounts('coral').coral,8);

const keys = [...storage.keys()];
storage.set(keys[0],'{incomplete');
const corrupt = new CatchLog();
await corrupt.load();
assert.equal(corrupt.canSave,false);
await corrupt.finishDive(['c1','s1','s2']).saved;
assert.equal(storage.get(keys[0]),'{incomplete','unreadable history is preserved');
console.log('PASS existing task rules, duplicate protection, independent progress, score and bonus effects, restore, corrupted save');

const {levelAt,thresholds,Sprint,requiredLevel,rankCap}=await import(await moduleUrl('./progression.ts'));
for(const [level,score] of [[1,0],[4,165],[5,250],[10,900],[11,1070],[21,3210],[31,6205],[40,9715]]){
  assert.equal(thresholds[level-1],score);
  assert.equal(levelAt(score),level);
  if(level>1)assert.equal(levelAt(score-1),level-1);
}
assert.equal(requiredLevel({kind:'fish',id:'f:1:0:22'}),8);
assert.equal(requiredLevel({kind:'fish',id:'f:1:0:40'}),11);

storage.clear();
const beginner=new CatchLog();
await beginner.load();
assert.equal(beginner.capacity,8);
assert.equal(beginner.land({id:'j:0:0:0',kind:'jelly'},false,0),undefined);
for(const id of ['c1','c2','c3','s1','s2','s3','s4','s5']){
  assert(beginner.land({id,kind:id[0]==='c'?'crab':'scallop'},true,0));
}
assert.equal(beginner.bagSize,8);
assert.equal(beginner.score,210);
assert.equal(beginner.level,4);
assert.equal(beginner.availablePoints,1);
beginner.spend('speed');
beginner.spend('endurance');
await beginner.checkpoint(view);
const restored=new CatchLog();
await restored.load();
assert.deepEqual(restored.position,view);
assert.equal(restored.ranks.speed,1);
assert.equal(restored.ranks.endurance,0);
assert.deepEqual(restored.unload(),{count:8,points:210});
assert.equal(restored.score,210);
assert.equal(restored.canLand({id:'c1',kind:'crab'}),false);
assert.equal(restored.land({id:'c4',kind:'crab'},false,0)?.gained,20);

await restored.checkpoint(view);
const v2=JSON.parse(storage.get(keys[0]));
delete v2.ranks;
delete v2.bag;
delete v2.divePoints;
v2.version=2;
v2.score=9715;
storage.set(keys[0],JSON.stringify(v2));
const veteran=new CatchLog();
await veteran.load();
assert.equal(veteran.bagSize,0);
assert.equal(veteran.availablePoints,11);
assert.equal(veteran.capacity,28);
assert.equal(veteran.land({id:'j:0:0:0',kind:'jelly'},false,0)?.gained,14);
veteran.respec();
assert.equal(veteran.score,9729);
for(let i=1;i<=27;i++)assert(veteran.land({id:'t:1:0:'+i,kind:'star'},false,0));
assert.equal(veteran.land({id:'t:1:0:28',kind:'star'},false,0),undefined);

const sprint=new Sprint();
const hold=(pressure,frames)=>{for(let i=0;i<frames;i++)sprint.update(.02,pressure,0);};
hold(.90,40);
assert.equal(sprint.active,false);
hold(.99,7);
assert.equal(sprint.active,false);
hold(.99,2);
assert.equal(sprint.active,true);
hold(.99,300);
assert.equal(sprint.active,false);
hold(.99,220);
assert.equal(sprint.active,false);
assert.equal(sprint.remaining,1);
hold(.50,1);
hold(.99,9);
assert.equal(sprint.active,true);
hold(.50,1);
assert.equal(sprint.active,false);
assert(sprint.boost>0,'speed decays instead of dropping immediately');
for(const rank of [1,4]){
  const diver=new Sprint();
  let seconds=0;
  while(diver.state!=='cooldown'&&seconds<11){
    diver.update(.01,1,rank);
    seconds+=.01;
  }
  assert(Math.abs(seconds-(6+.75*rank+.15))<.03);
  diver.update(.01,1,0); // A skill change during recovery must preserve the current bar.
  const first=diver.remaining;
  diver.update(.01,1,4);
  assert(first>0&&diver.remaining>first&&diver.remaining<.02);
  for(let i=0;i<405;i++)diver.update(.01,1,rank);
  assert.equal(diver.state,'recenter');
  assert.equal(diver.remaining,1);
  diver.release(); // The release may happen between two render frames.
  for(let i=0;i<16;i++)diver.update(.01,1,rank);
  assert.equal(diver.state,'sprint');
}
console.log('PASS level tiers, legacy migration, bag settlement, skill budget, unlocks, sprint hysteresis and cooldown');

await veteran.checkpoint(view);
const existing=JSON.parse(storage.get(keys[0]));
existing.version=2;
delete existing.bag;
delete existing.divePoints;
delete existing.totals.conch;
existing.score=94;
storage.set(keys[0],JSON.stringify(existing));
const beforeConch=new CatchLog();
await beforeConch.load();
assert.equal(beforeConch.level,2);
assert.equal(beforeConch.taskAvailable('conch'),false);
assert.equal(beforeConch.land({id:'n:0:0:1',kind:'conch'},false,0),undefined);
existing.score=95;
storage.set(keys[0],JSON.stringify(existing));
const conch=new CatchLog();
await conch.load();
assert.equal(conch.taskAvailable('conch'),true);
assert.equal(conch.bagSize,0);
conch.chooseTask('conch');
for(let i=0;i<5;i++){
  const id='n:0:'+i+':1';
  const report=conch.land({id,kind:'conch'},true,0);
  assert.equal(report.gained,i===4?94:9);
  assert.equal(report.task,i===4);
  assert(conch.depleted[id]>Date.now()+700000);
}
assert.deepEqual(conch.unload(),{count:5,points:130});
await conch.checkpoint(view);
const reopenedConch=new CatchLog();
await reopenedConch.load();
assert.equal(reopenedConch.taskCounts('conch').conch,5);
assert.equal(reopenedConch.score,225);
assert.equal(reopenedConch.bagSize,0);

assert.deepEqual([1,7,8,13,14,21,22,40].map(rankCap),[1,1,2,2,3,3,4,4]);
const capped=JSON.parse(storage.get(keys[0]));
capped.score=250;
capped.ranks={speed:1,endurance:0,precision:0,familiarity:0};
storage.set(keys[0],JSON.stringify(capped));
const earlySkills=new CatchLog();
await earlySkills.load();
assert.equal(earlySkills.availablePoints,1);
earlySkills.spend('speed');
assert.equal(earlySkills.ranks.speed,1);
assert.equal(earlySkills.availablePoints,1);
earlySkills.spend('endurance');
assert.equal(earlySkills.ranks.endurance,1);
assert.equal(earlySkills.availablePoints,0);
