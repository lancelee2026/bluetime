import type { View } from './engine';
import { shallowSite } from './open-water';
import type { ShallowLife } from './shallow-life';
import { CatchLog, complete, countCatches, names, taskList, type CatchKind, type Task } from './catch-log';

type Point = [number, number, number];
type Hint = 'down' | 'up' | 'seen';

const order: CatchKind[] = ['crab', 'scallop'];
const gauge = 32;

export class ShoreCatch {
  private pending: string[] = [];
  private hint: Hint;
  private hintAt = 0;
  private escapedAt = 0;
  private submersed = false;
  private attempt = 0;
  private exhausted = false;
  private focus?: string;
  private extraThisDive = false;
  private time = 0;
  private settled = 0;
  private nextAt = 0;
  private toastAt = 0;

  private readonly strip = document.querySelector<HTMLElement>('#task-strip')!;
  private readonly goal = document.querySelector<HTMLElement>('#task-goal')!;
  private readonly note = document.querySelector<HTMLElement>('#task-note')!;
  private readonly air = document.querySelector<HTMLElement>('#task-air')!;
  private readonly fill = document.querySelector<HTMLElement>('#task-air-fill')!;
  private readonly cue = document.querySelector<HTMLButtonElement>('#catch-cue')!;
  private readonly teach = document.querySelector<HTMLButtonElement>('#swim-guide')!;

  constructor(private readonly view: View, private readonly life: ShallowLife,
    private readonly log: CatchLog, private readonly project: (point: Point) => Point,
    private readonly gesture: (direction: 'down' | 'up') => void) {
    this.hint = this.log.guideSeen ? 'seen' : 'down';
    this.life.reset(this.log.ids);
    this.paintHint();
    this.cue.addEventListener('click', () => this.capture(this.time));
    this.teach.addEventListener('click', () => {
      if (this.hint !== 'seen') this.gesture(this.hint);
    });
  }

  private paintHint() {
    this.teach.hidden = this.hint === 'seen';
    this.teach.dataset.direction = this.hint;
    this.teach.setAttribute('aria-label', this.hint === 'up' ? '朝上游' : '朝下游');
  }

  private teachByMotion(t:number) {
    if (this.hint === 'down' && this.view.pos[1] < shallowSite.waterline - 1.23) {
      this.hint = 'up';
      this.hintAt = t;
      this.paintHint();
    }
    if (this.hint === 'up' && (this.view.pos[1] >= shallowSite.waterline - .21 || t - this.hintAt > 6)) {
      this.hint = 'seen';
      this.paintHint();
      this.log.markGuideSeen();
    }
  }

  private newTask(t:number) {
    const last = this.log.task;
    const candidates = taskList.filter(task => task !== last);
    const id: Task = this.log.assigned ? candidates[Math.floor(Math.random()*candidates.length)] : 'mixed';
    this.log.chooseTask(id);
    this.life.reset(this.log.ids,t);
    this.startAttempt();
    this.strip.classList.remove('done');
    this.note.textContent = '';
  }

  private startAttempt() {
    this.pending = [];
    this.extraThisDive = false;
    this.attempt = 0;
    this.exhausted = false;
    this.escapedAt = this.life.escapes;
  }

  private get counts() { return countCatches([...this.log.ids, ...this.pending]); }

  private progressText() {
    const counts = this.counts;
    const goals = this.log.rule.goals;
    const tally = (kind:CatchKind)=>names[kind]+' '+counts[kind]+'/'+goals[kind];
    if(this.log.task==='split')return counts.crab<goals.crab?'西侧礁脚　'+tally('crab'):'东侧海草　'+tally('scallop');
    if(this.log.task==='trail')return '追受惊的'+tally('crab');
    const text = order.filter(kind=>goals[kind]>0).map(tally).join('  ·  ');
    return (this.log.task==='quiet'?'别惊动　':this.log.task==='single'?'一潜　':'')+text;
  }

  private flash(t:number,text:string) {
    this.note.textContent = text;
    this.toastAt = t+1.5;
  }

  private capture(t: number) {
    const caught = this.life.collect(t);
    if (!caught) return;
    this.cue.hidden = true;
    this.settled = 0;
    this.focus = undefined;
    const goals = this.log.rule.goals;
    const counts = this.counts;
    const quietFailed = this.log.task==='quiet' && this.life.escapes>this.escapedAt;
    const countsForTask = !this.log.finished && !this.exhausted && !quietFailed
      && counts[caught.kind]<goals[caught.kind] && this.log.allows(caught.id)
      && (this.log.task!=='split'||caught.kind==='crab'||counts.crab>=goals.crab)
      && (this.log.task!=='trail'||caught.fled);
    if (!countsForTask) {
      this.extraThisDive = true;
      const gained = this.log.recordExtra(caught);
      if (!this.log.finished) this.flash(t,gained ? '+'+gained : '✓');
      return;
    }
    const ids = this.log.oneDive ? [...this.pending,caught.id] : [caught.id];
    if (this.log.oneDive) {
      this.pending = ids;
      if (!complete(this.counts,this.log.rule.goals)) {
        this.flash(t,'+1');
        return;
      }
    }
    const report = this.log.finishDive(ids,this.life.escapes-this.escapedAt);
    this.pending = [];
    if (report.task) {
      this.nextAt=t+1.65;
      this.strip.classList.add('done');
      this.flash(t,'✓ 已完成　+'+report.gained);
    } else if (report.gained) this.flash(t,'+'+report.gained);
    if (report.unlocked.length) {
      const reward=report.unlocked.find(award=>award.reward);
      if (reward) {
        const boost: Record<string,string> = {
          '悄悄靠近':'螃蟹更不易受惊',
          '贝壳行家':'拾贝距离 +0.4 m',
          '轻潜高手':'下潜 +4 秒',
        };
        this.flash(t,(report.task?'✓ 已完成　+'+report.gained+'　·　':'+'+report.gained+'　·　')+(boost[reward.title]??reward.title));
      }
    }
  }

  update(t:number,dt:number,speed:number,wake:number,turning:boolean) {
    this.time = t;
    this.teachByMotion(t);
    const near = Math.hypot(this.view.pos[0]-shallowSite.x,this.view.pos[2]-shallowSite.z) < 13;
    const under = this.view.pos[1] < shallowSite.waterline - .22;
    if (near && (!this.log.assigned || this.log.finished) && t >= this.nextAt) this.newTask(t);
    this.strip.hidden = !near;
    if (!near) {
      if(this.submersed && (this.pending.length || this.extraThisDive)) this.life.reset(this.log.ids,t);
      this.submersed=false;
      this.startAttempt();
    } else if (under && !this.submersed) {
      this.submersed = true;
      this.startAttempt();
    } else if (!under && this.view.pos[1] > shallowSite.waterline - .23 && this.submersed) {
      if(this.pending.length || this.extraThisDive) this.life.reset(this.log.ids,t);
      this.submersed=false;
      this.startAttempt();
    }
    const quiet=this.log.task==='quiet';
    const clocked=this.log.oneDive && near && under && !this.log.finished;
    const limit=gauge+(this.log.bonuses.endurance?4:0);
    if(clocked) {
      this.attempt+=dt;
      if(!this.exhausted && this.attempt>=limit) {
        this.exhausted=true;
        this.flash(t,'↑');
      }
    }
    this.air.hidden=!clocked;
    if(clocked)this.fill.style.width=100*Math.max(0,1-this.attempt/limit)+'%';
    const escapes = this.life.escapes;
    this.life.update(t,this.view,wake,{bonuses:this.log.bonuses,project:this.project});
    if(quiet&&clocked&&escapes===this.escapedAt&&this.life.escapes>escapes)this.flash(t,'↑');
    const target=this.life.target;
    this.cue.hidden=!target;
    if(target) {
      if(this.focus!==target.id) {
        this.settled=0;
        this.cue.setAttribute('aria-label','捕捞'+names[target.kind]);
      }
      this.focus=target.id;
      const [x,y]=target.screen;
      this.settled=turning||speed>.39||!target.settled?0:this.settled+dt;
      this.cue.style.left=50+x*50+'%';
      this.cue.style.top=50-y*50+'%';
      this.cue.style.setProperty('--lock',Math.min(1,this.settled/.62).toFixed(3));
      if(this.settled>=.62) this.capture(t);
    } else {
      this.focus=undefined;
      this.settled=0;
    }
    const progress=this.progressText();
    if(this.goal.textContent!==progress)this.goal.textContent=progress;
    if(t>=this.toastAt&&this.note.textContent)this.note.textContent='';
  }
}
