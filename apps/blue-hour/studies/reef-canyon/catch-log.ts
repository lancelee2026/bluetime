import {capacityAt,freshRanks,levelAt,rankCap,requiredLevel,skillPoints,skills,unlocks,type Skill} from './progression';

export const catchCodes = { crab: 'c', scallop: 's', cucumber: 'h', urchin: 'u', abalone: 'b', anemone: 'a', coral: 'r', star: 't', fish: 'f', jelly: 'j', conch: 'n' } as const;
export type CatchKind = keyof typeof catchCodes;
export const catchKinds = Object.keys(catchCodes) as CatchKind[];
export type Catch = { id: string; kind: CatchKind };
export type CatchCounts = Record<CatchKind, number>;

const tasks = {
  mixed: { title: '海底采集', goals: { crab: 3, scallop: 5 }, bonus: 100, detail: '螃蟹 3 只、扇贝 5 枚。可以分几潜完成。' },
  trail: { title: '循迹找蟹', goals: { crab: 3, scallop: 0 }, bonus: 80, detail: '捞到 3 只受惊逃跑的螃蟹，顺着泥沙追。' },
  single: { title: '浅滩拾贝', goals: { crab: 0, scallop: 3 }, bonus: 70, detail: '采集 3 枚扇贝。' },
  quiet: { title: '轻潜捕捞', goals: { crab: 1, scallop: 2 }, bonus: 90, detail: '捕捞 1 只螃蟹、2 枚扇贝。安静完成可额外得分。' },
  split: { title: '礁脚寻获', goals: { crab: 1, scallop: 2 }, bonus: 75, detail: '先捞 1 只螃蟹，再捞 2 枚扇贝。' },
  cucumber: { title: '沙地寻参', goals: { cucumber: 8 }, bonus: 100 },
  urchin: { title: '礁间海胆', goals: { urchin: 8 }, bonus: 100 },
  abalone: { title: '礁脚拾鲍', goals: { abalone: 6 }, bonus: 95 },
  anemone: { title: '海葵采集', goals: { anemone: 6 }, bonus: 95 },
  coral: { title: '珊瑚采集', goals: { coral: 8 }, bonus: 100 },
  jelly: { title: '随流寻踪', goals: { jelly: 3 }, bonus: 85 },
  conch: { title: '礁间拾螺', goals: { conch: 5 }, bonus: 85 },
} as const;
export type Task = keyof typeof tasks;
export const taskList = Object.keys(tasks) as Task[];
const emptyCounts = (): CatchCounts => ({ crab:0, scallop:0, cucumber:0, urchin:0, abalone:0, anemone:0, coral:0, star:0, fish:0, jelly:0, conch:0 });
export const points: CatchCounts = { crab:20, scallop:10, cucumber:7, urchin:7, abalone:9, anemone:8, coral:7, star:8, fish:12, jelly:14, conch:9 };
export const names: Record<CatchKind, string> = { crab:'螃蟹', scallop:'扇贝', cucumber:'海参', urchin:'海胆', abalone:'鲍鱼', anemone:'海葵', coral:'珊瑚', star:'海星', fish:'鱼', jelly:'水母', conch:'海螺' };

const catches = /^[cshubartfjn](?:[1-9]\d?|:-?\d{1,7}:-?\d{1,7}:\d{1,2})$/;
const extraLimit = 256;
const kindOf = (id: string) => catchKinds.find(kind=>catchCodes[kind]===id[0]);
const reefFoot = ['c2', 'c4', 's1', 's2', 's5', 's6'];

export const awards = [
  { title: '初有收获', description: '首次带回海底收获。', reward: '' },
  { title: '悄悄靠近', description: '累计捕捞 3 只螃蟹。', reward: '游快一点也不容易惊跑螃蟹。' },
  { title: '贝壳行家', description: '累计捕捞 5 枚扇贝。', reward: '捕捞扇贝的距离增加 0.4 米。' },
  { title: '满载而归', description: '首次完成任意一种捕捞任务。', reward: '' },
  { title: '轻潜高手', description: '完成「轻潜捕捞」。', reward: '' },
] as const;

export type DivePosition = {pos:[number,number,number];yaw:number;pitch:number};

type Profile = {
  version: 3;
  task: Task;
  catches: Record<Task, string[]>;
  totals: CatchCounts;
  score: number;
  tasks: number;
  cleared: Task[];
  assigned: boolean;
  guideSeen: boolean;
  landscape: boolean;
  extras: string[];
  position?: DivePosition;
  depleted: Record<string,number>;
  bag: string[];
  divePoints: number;
  ranks: ReturnType<typeof freshRanks>;
};

const empty = (): Profile => ({ version: 3, bag: [], divePoints: 0, ranks: freshRanks(), task: 'mixed', catches: Object.fromEntries(taskList.map(task=>[task,[] as string[]])) as Profile['catches'], totals: emptyCounts(), score: 0, tasks: 0, cleared: [], assigned: false, guideSeen: false, landscape: false, extras: [], depleted: {} });
const key = 'blue-hour.snorkel.v1';
type Host = {
  getStorage?: (input: { key: string }) => Promise<{ data?: string | null }>;
  setStorage?: (input: { key: string; data: string }) => Promise<unknown>;
};

function within<T>(promise: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Storage timed out')), 1300);
    promise.then(value => {
      clearTimeout(timer);
      resolve(value);
    }, error => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function parse(raw: string | null | undefined): Profile {
  if (!raw) return empty();
  const value = JSON.parse(raw);
  const count = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  const validIds = (ids: unknown, limit=24): ids is string[] => Array.isArray(ids) &&
    ids.length <= limit && ids.every(id => typeof id === 'string' && catches.test(id));
  if (!value || !count(value.score) || !count(value.tasks) || !count(value.totals?.crab) || !count(value.totals?.scallop)) {
    throw new Error('Stored catch log is invalid');
  }
  const fresh = empty();
  const profile: Profile = { ...fresh, totals: fresh.totals, score: value.score, tasks: value.tasks };
  for(const kind of catchKinds) if(count(value.totals[kind])) profile.totals[kind]=value.totals[kind];
  if (value.version === 1 && validIds(value.ids)) {
    profile.catches.mixed = Array.from(new Set(value.ids));
    profile.assigned = profile.catches.mixed.length > 0;
    return profile;
  }
  if ((value.version !== 2 && value.version !== 3) || !taskList.includes(value.task) ||
      !(['mixed', 'trail', 'single'] as const).every(id => validIds(value.catches?.[id]))) throw new Error('Stored catch log is invalid');
  profile.task = value.task;
  for (const id of taskList) {
    const ids = value.catches?.[id] ?? [];
    if (!validIds(ids)) throw new Error('Stored catch log is invalid');
    profile.catches[id] = Array.from(new Set(ids));
  }
  if (Array.isArray(value.cleared)) profile.cleared = value.cleared.filter((task: Task) => taskList.includes(task));
  profile.assigned = value.assigned === true || (value.assigned !== false && Object.values(profile.catches).some(ids => ids.length > 0));
  profile.landscape = value.landscape === true;
  profile.guideSeen = value.guideSeen === true;
  const position=value.position;
  if(Array.isArray(position?.pos)&&position.pos.length===3&&position.pos.every((n:unknown)=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<1e6)
    &&Number.isFinite(position.yaw)&&Math.abs(position.pitch)<=1.28)profile.position=position;
  if(value.depleted&&typeof value.depleted==='object'){
    for(const [id,until] of Object.entries(value.depleted).slice(-768)){
      if(catches.test(id)&&typeof until==='number'&&Number.isFinite(until)&&until>Date.now())profile.depleted[id]=until;
    }
  }
  const extras: unknown = value.extras;
  if (validIds(extras,extraLimit)) profile.extras = [...new Set(extras)];
  const level=levelAt(profile.score);
  if (validIds(value.bag,capacityAt(level))) profile.bag=[...new Set<string>(value.bag)];
  if (count(value.divePoints)&&value.divePoints<=profile.score&&profile.bag.length) profile.divePoints=value.divePoints;
  let remaining=skillPoints(level);
  for(const skill of skills){
    const rank=value.ranks?.[skill];
    if(!count(rank))continue;
    const accepted=Math.min(rank,rankCap(level),remaining);
    profile.ranks[skill]=accepted;
    remaining-=accepted;
  }
  return profile;
}

export function countCatches(ids: readonly string[]): CatchCounts {
  const totals = emptyCounts();
  for (const id of ids) {
    const kind=kindOf(id);
    if(kind)totals[kind]++;
  }
  return totals;
}

export function complete(totals: CatchCounts, goals: Partial<CatchCounts>) {
  return catchKinds.every(kind=>totals[kind]>=(goals[kind]??0));
}

export class CatchLog {
  private profile = empty();
  private writes: Promise<void> = Promise.resolve();
  private saveFailed=false;
  private host?: Host;
  private inHost = false;
  canSave = true;

  async load() {
    try {
      const xhs = (window as Window & { xhs?: { miniTool?: Host } }).xhs;
      this.inHost = !!xhs?.miniTool;
      this.host = xhs?.miniTool;
      let raw: string|null|undefined;
      if(this.inHost){
        const host=this.host;
        if(typeof host?.getStorage!=='function'||typeof host.setStorage!=='function')throw new Error('Storage unavailable');
        const read=async ()=>(await within(host.getStorage!({key}))).data;
        try {raw=await read();} catch {raw=await read();}
        if(raw!==null&&typeof raw!=='string')throw new Error('Unexpected storage response');
      }else raw=localStorage.getItem(key);
      this.profile = parse(raw);
    } catch {
      this.canSave = false;
    }
  }

  get position(){return this.profile.position;}
  get depleted(){return this.profile.depleted;}
  private markDepleted(id:string,seconds:number){
    const now=Date.now();
    for(const [key,until] of Object.entries(this.depleted))if(until<=now)delete this.depleted[key];
    const ids=Object.keys(this.depleted);
    if(ids.length>=768)delete this.depleted[ids[0]];
    this.depleted[id]=now+seconds*1000;
  }
  deplete(id:string,seconds:number){
    this.markDepleted(id,seconds);
    void this.save();
  }
  checkpoint(view:DivePosition){
    const before=this.profile.position;
    if(!this.saveFailed&&before && before.yaw===view.yaw&&before.pitch===view.pitch&&before.pos.every((n,i)=>n===view.pos[i]))return this.writes;
    this.profile.position={pos:[...view.pos],yaw:view.yaw,pitch:view.pitch};
    return this.save();
  }
  private save() {
    const data = JSON.stringify(this.profile);
    this.writes = this.writes.then(async () => {
      if (!this.canSave) return;
      try {
        if (this.inHost) await within(this.host!.setStorage!({ key, data }));
        else localStorage.setItem(key, data);
        this.saveFailed=false;
      } catch {
        this.saveFailed=true;
        // A later checkpoint can still save the complete current profile.
      }
    });
    return this.writes;
  }

  get assigned() { return this.profile.assigned; }
  get landscape() { return this.profile.landscape; }
  setLandscape(enabled:boolean) {
    this.profile.landscape=enabled;
    void this.save();
  }
  get guideSeen() { return this.profile.guideSeen; }
  markGuideSeen() {
    if (this.profile.guideSeen) return;
    this.profile.guideSeen = true;
    void this.save();
  }
  get task() { return this.profile.task; }
  get rule() {
    const rule=tasks[this.task];
    return {...rule,goals:{...emptyCounts(),...rule.goals}};
  }
  allows(id: string) { return this.task !== 'split' || id[1]===':' || reefFoot.includes(id); }
  get ids() { return this.profile.catches[this.task]; }
  get score() { return this.profile.score; }
  get level() { return levelAt(this.score); }
  get bagSize() { return this.profile.bag.length; }
  get capacity() { return capacityAt(this.level); }
  get bagFull() { return this.bagSize>=this.capacity; }
  get ranks() { return this.profile.ranks; }
  get availablePoints() { return skillPoints(this.level)-skills.reduce((n,key)=>n+this.ranks[key],0); }
  taskAvailable(task:Task) {
    const goals:Partial<CatchCounts>=tasks[task].goals;
    return catchKinds.every(kind=>!goals[kind]||unlocks[kind]<=this.level);
  }
  canLand(target:Catch) {
    return requiredLevel(target)<=this.level&&!this.bagFull
      &&!this.profile.bag.includes(target.id)&&!(this.depleted[target.id]>Date.now());
  }
  spend(skill:Skill) {
    if(this.availablePoints<1||this.ranks[skill]>=rankCap(this.level))return;
    this.ranks[skill]++;
    void this.save();
  }
  respec() {
    this.profile.ranks=freshRanks();
    void this.save();
  }
  land(caught:Catch,forTask:boolean,escapes:number) {
    if(!catches.test(caught.id)||kindOf(caught.id)!==caught.kind||!this.canLand(caught))return;
    this.profile.bag.push(caught.id);
    const {id,kind}=caught;
    this.markDepleted(id,['crab','scallop','fish','jelly'].includes(kind)?300:720);
    const report=forTask?this.finishDive([id],escapes,false):undefined;
    const gained=report?.gained??this.recordExtra(caught,false);
    this.profile.divePoints+=gained;
    void this.save();
    return {gained,task:report?.task??false,unlocked:report?.unlocked??[]};
  }
  unload() {
    const report={count:this.bagSize,points:this.profile.divePoints};
    if(report.count){
      this.profile.bag=[];
      this.profile.divePoints=0;
      void this.save();
    }
    return report;
  }
  get unlocked() {
    const { totals, tasks } = this.profile;
    return [catchKinds.some(kind=>totals[kind]>0), totals.crab >= 3, totals.scallop >= 5, tasks > 0, this.profile.cleared.includes('quiet')];
  }
  get bonuses() {
    const [,crab,scallop,,endurance] = this.unlocked;
    return { crab, scallop, endurance };
  }
  get finished() { return complete(countCatches(this.ids), this.rule.goals); }

  taskCounts(task: Task) { return countCatches(this.profile.catches[task]); }
  taskFinished(task: Task) { return complete(this.taskCounts(task), tasks[task].goals); }

  recordExtra({id,kind}: Catch,persist=true) {
    if (!catches.test(id)||kindOf(id)!==kind||this.ids.includes(id)||this.profile.extras.includes(id)||this.profile.extras.length>=extraLimit) return 0;
    this.profile.extras.push(id);
    this.profile.totals[kind]++;
    const gained = points[kind];
    this.profile.score += gained;
    if(persist)void this.save();
    return gained;
  }

  finishDive(ids: readonly string[], escapes = 0,persist=true) {
    const previousAwards = this.unlocked;
    const wasFinished = this.finished;
    const existing = new Set(this.ids);
    const remaining = { ...this.rule.goals };
    for (const id of this.ids) remaining[kindOf(id)!]--;
    const landed = [];
    for (const id of new Set(ids)) {
      if (!catches.test(id) || existing.has(id) || !this.allows(id)) continue;
      const kind = kindOf(id)!;
      if (remaining[kind] <= 0) continue;
      remaining[kind]--;
      landed.push(id);
    }
    const counts = countCatches(landed);

    if (landed.length) {
      this.profile.catches[this.task].push(...landed);
      for(const id of landed) if(!this.profile.extras.includes(id)) this.profile.totals[kindOf(id)!]++;
    }
    const task = !wasFinished && this.finished;
    const gained = landed.reduce((sum,id)=>sum+(this.profile.extras.includes(id)?0:points[kindOf(id)!]),0)
      + (task ? this.rule.bonus+(this.task==='quiet'&&escapes===0?30:0) : 0);
    if (task) {
      this.profile.tasks++;
      if (!this.profile.cleared.includes(this.task)) this.profile.cleared.push(this.task);
    }
    this.profile.score += gained;
    const unlocked = awards.filter((_, i) => !previousAwards[i] && this.unlocked[i]);
    const saved = landed.length && persist ? this.save() : this.writes;
    return { counts, gained, task, unlocked, saved };
  }

  chooseTask(task: Task) {
    this.profile.task = task;
    this.profile.assigned = true;
    this.profile.extras = [];
    if (this.taskFinished(task)) this.profile.catches[task] = [];
    void this.save();
  }
}
