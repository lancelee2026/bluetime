import type { View } from './engine';
import { shallowSite } from './open-water';
import type { ShallowLife } from './shallow-life';
import { CatchLog, catchKinds, countCatches, names, taskList, type CatchKind, type Task } from './catch-log';

type Point = [number, number, number];
type Hint = 'down' | 'up' | 'seen';
const captureTime=(target:{kind:CatchKind;pursuit?:boolean})=>target.kind==='fish'?2.10:target.pursuit?1.55:.62;


export class ShoreCatch {
  private hint: Hint;
  private hintAt = 0;
  private escapedAt = 0;
  private haul = 0;
  private diveScore = 0;
  private summaryUntil = 0;
  private readonly summary = document.querySelector<HTMLElement>('#dive-summary')!;
  private submersed = false;
  private focus?: string;
  private tracking=false;
  private pressedTarget?: string;
  private time = 0;
  private settled = 0;
  private nextAt = 0;
  private toastAt = 0;

  private readonly strip = document.querySelector<HTMLElement>('#task-strip')!;
  private readonly goal = document.querySelector<HTMLElement>('#task-goal')!;
  private readonly note = document.querySelector<HTMLElement>('#task-note')!;
  private readonly cue = document.querySelector<HTMLButtonElement>('#catch-cue')!;
  private readonly teach = document.querySelector<HTMLButtonElement>('#swim-guide')!;

  constructor(private readonly view: View, private readonly life: ShallowLife,
    private readonly log: CatchLog, private readonly project: (point: Point) => Point,
    private readonly gesture: (direction: 'down' | 'up') => void) {
    this.hint = this.log.guideSeen ? 'seen' : 'down';
    this.life.reset(this.log.ids);
    this.paintHint();
    this.cue.addEventListener('pointerdown',event=>{
      this.pressedTarget=this.life.target?.id;
      if(this.life.target?.pursuit)this.cue.setPointerCapture(event.pointerId);
    });
    this.cue.addEventListener('pointercancel',()=>{this.pressedTarget=undefined;});
    this.cue.addEventListener('click',event=>{
      if(event.detail===0||this.pressedTarget===this.life.target?.id)this.capture(this.time);
      this.pressedTarget=undefined;
    });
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
    this.escapedAt=this.life.escapes;
    this.strip.classList.remove('done');
    this.note.textContent = '';
  }

  private startAttempt() {
    this.haul=0;
    this.diveScore=this.log.score;
    this.escapedAt=this.life.escapes;
  }

  private get counts() { return countCatches(this.log.ids); }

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
    if(this.log.task==='single')return tally('scallop');
    if(this.log.task==='trail')return '追受惊的'+tally('crab');
    const text = catchKinds.filter(kind=>goals[kind]>0).map(tally).join('  ·  ');
    return (this.log.task==='quiet'?(this.life.escapes===this.escapedAt?'轻潜奖励 +30　':'轻潜捕捞　'):'')+text;
  }

  private flash(t:number,text:string) {
    this.note.textContent = text;
    this.toastAt = t+1.5;
  }

  private countsForTask({id,kind,fled}:{id:string;kind:CatchKind;fled:boolean}) {
    const goals=this.log.rule.goals, counts=this.counts;
    return !this.log.finished && counts[kind]<goals[kind] && this.log.allows(id)
      && (this.log.task!=='split'||kind==='crab'||counts.crab>=goals.crab)
      && (this.log.task!=='trail'||fled);
  }

  private capture(t: number) {
    const target=this.life.target;
    if(!target||(target.pursuit&&this.settled<captureTime(target)))return;
    const caught = this.life.collect(t);
    if (!caught) return;
    this.cue.hidden = true;
    this.settled = 0;
    this.focus = undefined;
    if (!this.countsForTask(caught)) {
      this.haul++;
      const gained = this.log.recordExtra(caught);
      if (!this.log.finished) this.flash(t,gained ? names[caught.kind]+' +'+gained : '✓');
      return;
    }
    this.haul++;
    const report = this.log.finishDive([caught.id],this.life.escapes-this.escapedAt);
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
        };
        this.flash(t,(report.task?'✓ 已完成　+'+report.gained+'　·　':'+'+report.gained+'　·　')+(boost[reward.title]??reward.title));
      }
    }
  }

  update(t:number,dt:number,speed:number,wake:number,turning:boolean,surfaced=this.view.pos[1]>=shallowSite.waterline) {
    this.time = t;
    this.teachByMotion(t);
    const nearShore = Math.hypot(this.view.pos[0]-shallowSite.x,this.view.pos[2]-shallowSite.z) < 13;
    const under = this.view.pos[1] < shallowSite.waterline - .06;
    if ((nearShore||under) && (!this.log.assigned || this.log.finished) && t >= this.nextAt) this.newTask(t);
    this.strip.hidden = !(nearShore||under);
    if (this.view.pos[1] < shallowSite.waterline-.52 && !this.submersed) {
      this.submersed = true;
      this.summary.hidden=true;
      this.startAttempt();
    } else if (this.submersed && surfaced) {
      this.submersed=false;
      this.summary.textContent=this.haul
        ? '本趟收获 '+this.haul+' 件 · +'+(this.log.score-this.diveScore)+' 分'
        : '本趟未采集 · 累计 '+this.log.score+' 分';
      this.summary.hidden=false;
      this.summaryUntil=t+4.5;
    }
    if(t>=this.summaryUntil)this.summary.hidden=true;
    this.life.update(t,this.view,wake,{bonuses:this.log.bonuses,project:this.project});
    const target=this.life.target;
    this.cue.hidden=!target;
    if(target) {
      if(this.focus!==target.id||this.tracking!==!!target.pursuit) {
        this.settled=0;
        this.cue.setAttribute('aria-label',(target.pursuit?'追踪':target.kind==='crab'||target.kind==='scallop'?'捕捞':'采集')+names[target.kind]);
      }
      this.focus=target.id;
      this.tracking=!!target.pursuit;
      this.cue.classList.toggle('goal',this.countsForTask(target));
      this.cue.classList.toggle('pursuit',!!target.pursuit);
      const [x,y]=target.screen;
      const dwell=captureTime(target);
      this.settled=!target.settled||(!target.pursuit&&(turning||speed>.39))?0:this.settled+dt;
      this.cue.style.left=50+x*50+'%';
      this.cue.style.top=50-y*50+'%';
      this.cue.style.setProperty('--lock',Math.min(1,this.settled/dwell).toFixed(3));
      if(this.settled>=dwell) this.capture(t);
    } else {
      this.focus=undefined;
      this.settled=0;
    }
    const progress=this.progressText();
    if(this.goal.textContent!==progress)this.goal.textContent=progress;
    if(t>=this.toastAt&&this.note.textContent)this.note.textContent='';
  }
}
