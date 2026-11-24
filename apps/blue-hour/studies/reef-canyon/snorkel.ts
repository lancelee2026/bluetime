import type { View } from './engine';
import { shallowSite } from './open-water';
import type { ShallowLife, Sighting } from './shallow-life';
import { CatchLog, catchKinds, countCatches, names, taskList, type CatchKind, type Task } from './catch-log';

import {skillIcons} from './skill-icons';
import {rankCap,requiredLevel,skills,thresholds,titleAt,type Skill} from './progression';

const skillLabels:Record<Skill,string>={speed:'速度',endurance:'耐力',precision:'精准度',familiarity:'熟练度'};
const skillHints:Record<Skill,string>={
  speed:'游速 +4%',endurance:'冲刺 +0.75 秒，冷却 −0.4 秒',
  precision:'捕捞用时 −6%',familiarity:'可同时追踪的目标 +1',
};

type Point = [number, number, number];
type Hint = 'down' | 'up' | 'seen';
const captureTime=(target:{kind:CatchKind;pursuit?:boolean})=>target.kind==='fish'?2.10:target.kind==='jelly'?1.85:target.pursuit?1.55:.62;


export class ShoreCatch {
  private hint: Hint;
  private hintAt = 0;
  private escapedAt = 0;
  private summaryUntil = 0;
  private readonly summary = document.querySelector<HTMLElement>('#dive-summary')!;
  private submersed = false;
  private readonly locks=new Map<string,{elapsed:number;pursuit:boolean}>();
  private readonly rings=Array.from({length:4},()=>{
    const ring=document.createElement('span');
    ring.className='target-ring';
    ring.hidden=true;
    document.querySelector('#secondary-locks')!.append(ring);
    return ring;
  });
  private readonly rank=document.querySelector<HTMLButtonElement>('#dive-rank')!;
  private readonly rankLabel=this.rank.querySelector('span')!;
  private readonly rankHint=this.rank.querySelector('small')!;
  private readonly panel=document.querySelector<HTMLElement>('#skill-panel')!;
  private readonly bag=document.querySelector<HTMLElement>('#catch-bag')!;
  private readonly bagCount=this.bag.querySelector<HTMLElement>('#bag-count')!;
  private readonly riseHint=this.bag.querySelector<HTMLElement>('#bag-rise-hint')!;
  private readonly riseArrow=document.querySelector<HTMLElement>('#bag-rise-arrow')!;
  private readonly stage=document.querySelector<HTMLElement>('#dive-stage')!;
  private pressedTarget?: string;
  private time = 0;
  private nextAt = 0;
  private toastAt = 0;

  private readonly strip = document.querySelector<HTMLElement>('#task-strip')!;
  private readonly goal = document.querySelector<HTMLElement>('#task-goal')!;
  private readonly note = document.querySelector<HTMLElement>('#task-note')!;
  private readonly cue = document.querySelector<HTMLButtonElement>('#catch-cue')!;
  private readonly teach = document.querySelector<HTMLButtonElement>('#swim-guide')!;

  constructor(private readonly view: View, private readonly life: ShallowLife,
    private readonly log: CatchLog, private readonly project: (point: Point) => Point,
    private readonly gesture: (direction: 'down' | 'up') => void,
    private readonly stopSwimming:()=>void) {
    this.hint = this.log.guideSeen ? 'seen' : 'down';
    this.life.reset(this.log.ids);
    this.rank.addEventListener('click',()=>this.showSkills(this.panel.hasAttribute('hidden')));
    this.panel.addEventListener('click',event=>{
      const action=(event.target as HTMLElement).closest('button')?.dataset.action;
      if(action==='close')this.dismissSkills();
      else if(action==='reset')this.log.respec();
      else if(skills.includes(action as Skill))this.log.spend(action as Skill);
      else return;
      if(!this.panel.hidden)this.paintSkills(action);
    });
    this.paintHint();
    this.cue.addEventListener('pointerdown',event=>{
      this.pressedTarget=this.life.target?.id;
      if(this.life.target?.pursuit)this.cue.setPointerCapture(event.pointerId);
    });
    this.cue.addEventListener('pointercancel',()=>{this.pressedTarget=undefined;});
    this.cue.addEventListener('click',event=>{
      if(event.detail===0||this.pressedTarget===this.life.target?.id)this.capture(this.time,this.life.target);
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
    const candidates = taskList.filter(task => task !== last && this.log.taskAvailable(task));
    const id: Task = this.log.assigned ? candidates[Math.floor(Math.random()*candidates.length)] : 'mixed';
    this.log.chooseTask(id);
    this.life.reset(this.log.ids,t);
    this.escapedAt=this.life.escapes;
    this.strip.classList.remove('done');
    this.note.textContent = '';
  }

  private showSkills(open:boolean) {
    this.panel.hidden=!open;
    this.rank.setAttribute('aria-expanded',String(open));
    if(open){
      this.stopSwimming();
      this.paintSkills('close');
    }
  }

  get skillsOpen(){return !this.panel.hasAttribute('hidden');}

  dismissSkills(){
    if(!this.skillsOpen)return false;
    this.showSkills(false);
    this.rank.focus({preventScroll:true});
    return true;
  }

  private paintSkills(focus?:string){
    const {level,availablePoints,score,ranks,capacity}=this.log;
    const next=thresholds[level];
    const total=next===undefined?'满级':score+' / '+next+' 分';
    this.panel.innerHTML='<header><strong>'+titleAt(level)+' · Lv.'+level+'</strong>'
      +'<button type="button" data-action="close" aria-label="关闭">×</button></header>'
      +'<p>'+total+'　·　口袋 '+capacity+'　·　技能点 '+availablePoints+'</p>'
      +skills.map(skill=>'<div class="skill-row"><span class="skill-caption">'+skillIcons[skill]+'<span>'+skillLabels[skill]
        +' <small>'+skillHints[skill]+'</small></span></span>'
        +'<button type="button" data-action="'+skill+'" aria-label="提升'+skillLabels[skill]+'"'
        +(availablePoints===0||ranks[skill]>=rankCap(level)?' disabled':'')+'>'+ranks[skill]+' / '+rankCap(level)+'　+</button></div>').join('')
      +'<button type="button" data-action="reset"'+(skills.some(key=>ranks[key]>0)?'':' disabled')+'>重置加点</button>';
    if(focus){
      (this.panel.querySelector<HTMLButtonElement>('button[data-action="'+focus+'"]:enabled')
        ??this.panel.querySelector<HTMLButtonElement>('button'))?.focus({preventScroll:true});
    }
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

  private dwell(target:Sighting) {
    return captureTime(target)*(1-this.log.ranks.precision*.06);
  }

  private capture(t:number,target?:Sighting) {
    if(!target||this.skillsOpen||!this.log.canLand(target))return;
    if(target.pursuit&&(this.locks.get(target.id)?.elapsed??0)<this.dwell(target))return;
    const level=this.log.level;
    const caught=this.life.collect(t,target.id,false);
    if(!caught)return;
    const report=this.log.land(caught,this.countsForTask(caught),this.life.escapes-this.escapedAt);
    if(!report)return;
    this.locks.delete(target.id);
    if(this.life.target===undefined)this.cue.hidden=true;
    if(report.task){
      this.nextAt=t+1.65;
      this.strip.classList.add('done');
    }
    const result=report.task?'✓ 已完成':names[caught.kind];
    const reward=report.unlocked.find(award=>award.reward)?.title;
    const rank=this.log.level>level?'Lv.'+this.log.level+' '+titleAt(this.log.level):'';
    const text=[result+(report.gained?' +'+report.gained:''),rank||reward].filter(Boolean).join(' · ');
    if(!this.log.finished||report.task||rank||this.log.bagFull)this.flash(t,text);
    if(this.log.bagFull){
      this.paintBag(true,true);
      this.clearTracking();
    }
  }

  private paintBag(under:boolean,full:boolean) {
    this.bag.hidden=!under&&!full;
    const label='口袋 '+this.log.bagSize+'/'+this.log.capacity;
    if(this.bagCount.textContent!==label)this.bagCount.textContent=label;
    if(this.riseHint.hidden===full){
      this.riseHint.hidden=this.riseArrow.hidden=!full;
      this.bag.classList.toggle('full',full);
      this.stage.classList.toggle('bag-full',full);
    }
  }

  private clearTracking() {
    this.cue.hidden=true;
    for(const ring of this.rings)ring.hidden=true;
    this.locks.clear();
  }

  private track(t:number,dt:number,speed:number,turning:boolean,under:boolean) {
    const primary=under&&!this.log.bagFull?this.life.target:undefined;
    if(!primary){this.clearTracking();return;}
    const others=this.life.secondary(this.log.ranks.familiarity,target=>this.log.canLand(target));
    const targetIds=new Set([primary?.id,...others.map(target=>target.id)]);
    for(const id of this.locks.keys())if(!targetIds.has(id))this.locks.delete(id);
    for(let index=0;index<=this.rings.length;index++){
      const target=index===0?primary:others[index-1];
      const marker=index===0?this.cue:this.rings[index-1];
      marker.hidden=!target;
      if(!target)continue;
      const needed=requiredLevel(target);
      const eligible=this.log.canLand(target);
      const previous=this.locks.get(target.id);
      const pursuit=!!target.pursuit;
      const holding=eligible&&target.settled&&(pursuit||!turning&&speed<=.39);
      const elapsed=holding?dt+(previous?.pursuit===pursuit?previous.elapsed:0):0;
      this.locks.set(target.id,{elapsed,pursuit});
      const [x,y]=target.screen;
      marker.style.left=50+x*50+'%';
      marker.style.top=50-y*50+'%';
      marker.style.setProperty('--lock',Math.min(1,elapsed/this.dwell(target)).toFixed(3));
      marker.classList.toggle('pursuit',pursuit);
      if(index===0){
        const message=needed>this.log.level?'Lv.'+needed+' 解锁':'';
        const nearHint=Math.hypot(x,y)<.48?message:'';
        if(this.cue.dataset.hint!==nearHint)this.cue.dataset.hint=nearHint;
        this.cue.classList.toggle('goal',this.countsForTask(target));
        this.cue.setAttribute('aria-label',message||(pursuit?'追踪':'采集')+names[target.kind]);
        this.cue.setAttribute('aria-disabled',String(!eligible));
      }
      if(eligible&&elapsed>=this.dwell(target)){
        this.capture(t,target);
        marker.hidden=true;
        if(this.log.bagFull)break;
      }
    }
  }

  update(t:number,dt:number,speed:number,wake:number,turning:boolean,surfaced=this.view.pos[1]>=shallowSite.waterline) {
    this.time = t;
    this.teachByMotion(t);
    const nearShore = Math.hypot(this.view.pos[0]-shallowSite.x,this.view.pos[2]-shallowSite.z) < 13;
    const under = this.view.pos[1] < shallowSite.waterline - .06;
    if ((!this.log.taskAvailable(this.log.task)||(nearShore||under)&&(!this.log.assigned||this.log.finished))
      && t>=this.nextAt) this.newTask(t);
    this.strip.hidden=!(nearShore||under);
    this.rank.hidden=!surfaced;
    const rankText='Lv.'+this.log.level+' '+titleAt(this.log.level);
    if(this.rankLabel.textContent!==rankText)this.rankLabel.textContent=rankText;
    const hasPoints=this.log.availablePoints>0;
    const accessibleRank=rankText+'，潜水技能'+(hasPoints?'，可加点':'');
    if(this.rank.getAttribute('aria-label')!==accessibleRank)this.rank.setAttribute('aria-label',accessibleRank);
    this.rankHint.hidden=!hasPoints;
    if(!surfaced&&!this.panel.hidden)this.showSkills(false);
    if(this.view.pos[1]<shallowSite.waterline-.52&&!this.submersed){
      this.submersed=true;
      this.summary.hidden=true;
      this.escapedAt=this.life.escapes;
    }else if(surfaced&&(this.submersed||this.log.bagSize)){
      this.submersed=false;
      const haul=this.log.unload();
      if(haul.count){
        this.summary.textContent='本趟收获 '+haul.count+' 件 · '+haul.points+' 分';
        this.summary.hidden=false;
        this.summaryUntil=t+4.5;
      }
    }
    if(t>=this.summaryUntil)this.summary.hidden=true;
    this.paintBag(under&&!surfaced,!surfaced&&this.log.bagFull);
    this.life.update(t,this.view,wake,{bonuses:this.log.bonuses,project:this.project});
    this.track(t,dt,speed,turning,under&&!surfaced&&!this.skillsOpen);
    const progress=this.progressText();
    if(this.goal.textContent!==progress)this.goal.textContent=progress;
    if(t>=this.toastAt&&this.note.textContent)this.note.textContent='';
  }
}
