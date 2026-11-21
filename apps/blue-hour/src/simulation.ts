import { V3,clamp,mix,floorAt,length,sub } from './math';
import { Subject } from './world';
export interface Input {forward: number;strafe: number;vertical: number;cruise: boolean;}
export class Dive {
 pos: V3=[0,1,7];yaw=0;pitch=-.09;targetYaw=0;targetPitch=-.09;
 time=0;distance=0;furthest=0;archPassed=false;whaleSeen=false;completed=false;speed=0;
 step(dt: number,input: Input){
  this.time+=dt;this.yaw=mix(this.yaw,this.targetYaw,Math.min(1,dt*5));this.pitch=mix(this.pitch,this.targetPitch,Math.min(1,dt*5));
  const ox=this.pos[0],oy=this.pos[1],oz=this.pos[2];
  if(input.cruise&&input.forward===0){const goalX=this.pos[2]>-70?0:-1.5;this.pos[0]=mix(this.pos[0],goalX,dt*.55);this.pos[2]-=dt*1.65;this.pos[1]=mix(this.pos[1],-1-Math.max(0,-this.pos[2])*.026,dt*.65);}
  else {const speed=input.forward*2.05,side=input.strafe*1.6;this.pos[0]+=(Math.sin(this.yaw)*Math.cos(this.pitch)*speed+Math.cos(this.yaw)*side)*dt;this.pos[2]+=(-Math.cos(this.yaw)*Math.cos(this.pitch)*speed+Math.sin(this.yaw)*side)*dt;this.pos[1]+=(Math.sin(this.pitch)*speed+input.vertical*1.3)*dt;}
  this.pos[0]=clamp(this.pos[0],-23,23);this.pos[2]=clamp(this.pos[2],-166,12);this.pos[1]=clamp(this.pos[1],floorAt(this.pos[0],this.pos[2])+1.4,6.8);
  if(Math.abs(this.pos[2]+61)<3.1){const ring=(this.pos[0]/9)**2+((this.pos[1]+8.8)/12)**2;if(ring>.58&&ring<1.45){this.pos[0]=ox;this.pos[1]=oy;this.pos[2]=oz;}}
  if(oz>=-61&&this.pos[2]<-61&&Math.abs(this.pos[0])<6.8&&this.pos[1]<.8)this.archPassed=true;
  if(this.pos[2]<-108&&this.archPassed)this.whaleSeen=true;
  const d=Math.sqrt((this.pos[0]-ox)**2+(this.pos[1]-oy)**2+(this.pos[2]-oz)**2);this.speed=d/Math.max(dt,.001);this.distance+=d;this.furthest=Math.max(this.furthest,7-this.pos[2]);
  if(this.pos[2]<-160&&this.whaleSeen)this.completed=true;
 }
 get zone(){return this.pos[2]<-108?2:this.pos[2]<-46?1:0;}
}
export function framing(subject: Subject,eye: V3,screen: V3,zone: number,whale: boolean): number {
 const d=length(sub(subject.position,eye));if((subject.id==='whale'&&!whale)||subject.zone>zone||screen[2]<=.5||Math.abs(screen[0])>.84||Math.abs(screen[1])>.8||d>44||d<subject.radius*.52)return 0;
 const center=clamp(1-Math.sqrt(screen[0]**2+screen[1]**2)*.75,0,1),size=clamp(subject.radius/d*3.4,.1,1);return Math.round(clamp(center*63+size*37,1,100));
}
