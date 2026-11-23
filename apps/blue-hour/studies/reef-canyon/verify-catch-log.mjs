import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';

const source = await readFile(new URL('./catch-log.ts', import.meta.url), 'utf8');
const {code}=await transform(source,{loader:'ts',format:'esm'});
const { CatchLog, taskList } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

const storage = new Map();
globalThis.window = { setTimeout };
globalThis.localStorage = {
  getItem(key) { return storage.get(key) ?? null; },
  setItem(key, value) { storage.set(key, value); },
};

const log = new CatchLog();
await log.load();
assert.equal(taskList.length, 10);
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
console.log('PASS ten task rules, duplicate protection, independent progress, score and bonus effects, restore, corrupted save');
