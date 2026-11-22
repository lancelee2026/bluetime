import type { View } from './engine';
import { shallowSite } from './open-water';
import type { ShallowLife } from './shallow-life';
import { CatchLog, catchKinds, complete, countCatches, names, taskList, type CatchKind, type Task } from './catch-log';

type Point = [number, number, number];
type Hint = 'down' | 'up' | 'seen';

const gauge = 32;

export class ShoreCatch {
  private pending: string[] = [];
  private hint: Hint;
  private hintAt = 0;
  private escapedAt = 0;
  private submersed = false;
  private attempt = 0;
  private quietFailure?: 'startled' | 'time';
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
    this.quietFailure = undefined;
    this.escapedAt = this.life.escapes;
  }

  private get counts() { return countCatches([...this.log.ids, ...this.pending]); }

  private progressText() {
    const counts = this.counts;
    const goals = this.log.rule.goals;
    const tally = (kind:CatchKind)=>names[kind]+' '+counts[kind]+'/'+goals[kind];
    if(this.log.task==='split'){
      const atShore=Math.hypot(this.view.pos[0]-shallowSite.x,this.view.pos[2]-shallowSite.z)<10;
      return counts.crab<goals.crab
        ?(atShore?'西侧礁脚　':'先捞　')+tally('crab')
        :(atShore?'东侧海草　':'再捞　')+tally('scallop');
    }
    if(this.log.task==='single')return '上浮前捞齐　'+tally('scallop');
    if(this.log.task==='trail')return '追受惊的'+tally('crab');
    if(this.quietFailure)return this.quietFailure==='startled'?'惊动了生物，浮出水面再试':'浮出水面换气后再试';
    const text = catchKinds.filter(kind=>goals[kind]>0).map(tally).join('  ·  ');
    return (this.log.task==='quiet'?'别惊动　':'')+text;
  }

  private flash(t:number,text:string) {
    this.note.textContent = text;
    this.toastAt = t+1.5;
  }

  private countsForTask({id,kind,fled}:{id:string;kind:CatchKind;fled:boolean}) {
    const goals=this.log.rule.goals, counts=this.counts;
    return !this.log.finished && !this.quietFailure && counts[kind]<goals[kind] && this.log.allows(id)
      && (this.log.task!=='split'||kind==='crab'||counts.crab>=goals.crab)
      && (this.log.task!=='trail'||fled);
  }

  private capture(t: number) {
    const caught = this.life.collect(t);
    if (!caught) return;
    this.cue.hidden = true;
    this.settled = 0;
    this.focus = undefined;
    if (!this.countsForTask(caught)) {
      this.extraThisDive = true;
      const gained = this.log.recordExtra(caught);
      if (!this.log.finished) this.flash(t,gained ? names[caught.kind]+' +'+gained : '✓');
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
    } else if (report.gained) this.flash(t,names[caught.kind]+' +'+report.gained);
    if (report.unlocked.length) {
      const reward=report.unlocked.find(award=>award.reward);
      if (reward) {
        const boost: Record<string,string> = {
          '悄悄靠近':'螃蟹更不易受惊',
          '贝壳行家':'拾贝距离 +0.4 m',
          '轻潜高手':'轻潜多 4 秒',
        };
        this.flash(t,(report.task?'✓ 已完成　+'+report.gained+'　·　':'+'+report.gained+'　·　')+(boost[reward.title]??reward.title));
      }
    }
  }

  update(t:number,dt:number,speed:number,wake:number,turning:boolean) {
    this.time = t;
    this.teachByMotion(t);
    const nearShore = Math.hypot(this.view.pos[0]-shallowSite.x,this.view.pos[2]-shallowSite.z) < 13;
    const under = this.view.pos[1] < shallowSite.waterline - .06;
    if ((nearShore||under) && (!this.log.assigned || this.log.finished) && t >= this.nextAt) this.newTask(t);
    this.strip.hidden = !(nearShore||under);
    if (under && !this.submersed) {
      this.submersed = true;
      this.startAttempt();
    } else if (this.submersed && this.view.pos[1] >= shallowSite.waterline) {
      if(this.pending.length || this.extraThisDive) this.life.reset(this.log.ids,t);
      this.submersed=false;
      this.startAttempt();
    }
    const quiet=this.log.task==='quiet' && !this.log.finished && this.submersed;
    const clocked=quiet && !this.quietFailure && (this.attempt>0 || (this.life.nearCatchBed && (this.pending.length>0 || wake>.24)));
    const limit=gauge+(this.log.bonuses.endurance?4:0);
    if(clocked){
      this.attempt+=dt;
      if(this.attempt>=limit)this.quietFailure='time';
    }
    this.air.hidden=!clocked||!!this.quietFailure;
    if(!this.air.hidden)this.fill.style.width=100*Math.max(0,1-this.attempt/limit)+'%';
    this.life.update(t,this.view,wake,{bonuses:this.log.bonuses,project:this.project});
    if(quiet&&!this.quietFailure&&this.life.escapes>this.escapedAt)this.quietFailure='startled';
    const target=this.life.target;
    this.cue.hidden=!target;
    if(target) {
      if(this.focus!==target.id) {
        this.settled=0;
        this.cue.setAttribute('aria-label',(target.kind==='crab'||target.kind==='scallop'?'捕捞':'采集')+names[target.kind]);
      }
      this.focus=target.id;
      this.cue.classList.toggle('goal',this.countsForTask(target));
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
