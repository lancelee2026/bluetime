import type { Catch, CatchKind } from './catch-log';

const costs = [40,55,70,85,100,115,130,145,160];
for (const [base,step] of [[170,8],[250,9],[340,10]]) {
  for (let i=0;i<10;i++) costs.push(base+i*step);
}
export const thresholds = costs.reduce((all,cost)=>[...all,all[all.length-1]+cost],[0]);
export const levelAt = (score:number) => {
  const next=thresholds.findIndex(value=>score<value);
  return next<0?thresholds.length:next;
};
export const titleAt = (level:number) =>
  ['浅湾潜者','礁湾寻访者','深潜向导','深海领航员'][Math.floor((level-1)/10)];

export const skills = ['speed','endurance','precision','familiarity'] as const;
export type Skill = typeof skills[number];
export type Ranks = Record<Skill,number>;
export const freshRanks = ():Ranks => ({speed:0,endurance:0,precision:0,familiarity:0});
export const skillPoints = (level:number) => [3,5,8,10,14,18,22,27,32,37,40].filter(n=>n<=level).length;
export const rankCap = (level:number) => level>=22?4:level>=14?3:level>=8?2:1;
export const capacityAt = (level:number) => {
  const levels=[3,5,8,11,16,21,26,31,36,40];
  return 8+2*levels.filter(n=>n<=level).length;
};
export const unlocks:Record<CatchKind,number> = {
  crab:1,scallop:1,star:2,cucumber:2,urchin:3,abalone:3,coral:4,anemone:4,fish:5,jelly:5,conch:3,
};
export function requiredLevel({kind,id}:Catch) {
  if(kind==='fish'&&id.startsWith('f:')) return Number(id.split(':')[3])>=40?11:8;
  return unlocks[kind];
}

export class Sprint {
  remaining=1;
  active=false;
  boost=0;
  private hold=0;
  private cooldown=0;
  private cooldownDuration=0;
  private recovery=0;
  private armed=true;

  get state(){
    if(this.active)return 'sprint';
    if(this.cooldown>0)return 'cooldown';
    return this.armed?'ready':'recenter';
  }

  release(){
    this.active=false;
    this.armed=true;
    this.hold=0;
  }

  update(dt:number,pressure:number,endurance:number) {
    const duration=6+.75*endurance;
    if(pressure<.85)this.release();
    if(this.cooldown>0){
      this.cooldown=Math.max(0,this.cooldown-dt);
      this.remaining=1-this.cooldown/this.cooldownDuration;
    }
    this.hold=this.armed&&this.cooldown===0&&pressure>=.96?this.hold+dt:0;
    if(this.hold>=.15&&this.remaining>=.12)this.active=true;
    if(this.active){
      this.remaining=Math.max(0,this.remaining-dt/duration);
      this.recovery=.55;
      if(this.remaining===0){
        this.active=false;
        this.armed=false;
        this.hold=0;
        this.cooldown=this.cooldownDuration=4-.4*endurance;
      }
    }else{
      this.recovery=Math.max(0,this.recovery-dt);
      if(this.cooldown===0&&this.recovery===0)
        this.remaining=Math.min(1,this.remaining+dt/3.4);
    }
    this.boost+=(Number(this.active)-this.boost)*(1-Math.exp(-dt*5.5));
  }
}
