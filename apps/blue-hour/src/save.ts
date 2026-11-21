import { Dive } from './simulation';
import { Photo } from './photography';
import { clamp } from './math';
export interface Snapshot {version:1;position:number[];yaw:number;pitch:number;time:number;distance:number;furthest:number;archPassed:boolean;whaleSeen:boolean;completed:boolean;photos:Photo[];discoveries:string[];muted:boolean;motion:boolean;simple:boolean;}
export function snapshot(d: Dive,photos: Photo[],discoveries: string[],muted: boolean,motion: boolean,simple: boolean): Snapshot {return {version:1,position:d.pos.slice(),yaw:d.yaw,pitch:d.pitch,time:d.time,distance:d.distance,furthest:d.furthest,archPassed:d.archPassed,whaleSeen:d.whaleSeen,completed:d.completed,photos:photos.slice(-3),discoveries:discoveries.slice(),muted,motion,simple};}
export function readSnapshot(raw: unknown): Snapshot|null {
 if(!raw||typeof raw!=='object')return null;const r=raw as any;
 if(r.version!==1||!Array.isArray(r.position)||r.position.length!==3||!r.position.every((n: unknown)=>typeof n==='number'&&Number.isFinite(n)))return null;
 for(const k of ['yaw','pitch','time','distance','furthest'])if(typeof r[k]!=='number'||!Number.isFinite(r[k]))return null;
 const ids=['shoal','turtle','whale'];
 const photos=(Array.isArray(r.photos)?r.photos:[]).filter((p: any)=>p&&typeof p.image==='string'&&p.image.length<180000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.image)&&typeof p.subject==='string'&&[...ids,'landscape'].includes(p.subject)&&typeof p.name==='string'&&p.name.length<30&&Number.isFinite(p.score)&&Number.isFinite(p.depth)&&Number.isFinite(p.time)).slice(-3);
 return {version:1,position:[clamp(r.position[0],-23,23),clamp(r.position[1],-20,6.8),clamp(r.position[2],-166,12)],yaw:r.yaw%(Math.PI*2),pitch:clamp(r.pitch,-.7,.7),time:clamp(r.time,0,86400),distance:clamp(r.distance,0,100000),furthest:clamp(r.furthest,0,173),archPassed:r.archPassed===true,whaleSeen:r.whaleSeen===true&&r.archPassed===true,completed:r.completed===true,photos,discoveries:(Array.isArray(r.discoveries)?r.discoveries:[]).filter((id: unknown)=>typeof id==='string'&&ids.includes(id)).filter((id: string,i: number,a: string[])=>a.indexOf(id)===i),muted:r.muted===true,motion:r.motion!==false,simple:r.simple===true};
}
export function restore(s: Snapshot): Dive {const d=new Dive();d.pos=[s.position[0],s.position[1],s.position[2]];d.yaw=d.targetYaw=s.yaw;d.pitch=d.targetPitch=s.pitch;d.time=s.time;d.distance=s.distance;d.furthest=s.furthest;d.archPassed=s.archPassed;d.whaleSeen=s.whaleSeen;d.completed=s.completed;return d;}
