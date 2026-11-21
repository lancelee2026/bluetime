import { Renderer,Camera } from './render';
import { Dive,framing } from './simulation';
import { subjects,Subject } from './world';
export interface Photo {id: string;subject: string;name: string;score: number;depth: number;time: number;image: string;}
export function bestSubject(renderer: Renderer,dive: Dive): {subject: Subject;score: number}|null {
 let best: {subject: Subject;score: number}|null=null;
 for(const s of subjects){const score=framing(s,dive.pos,renderer.project(s.position),dive.zone,dive.whaleSeen);if(score&&(!best||score>best.score))best={subject:s,score};}return best;
}
export function capture(renderer: Renderer,dive: Dive,camera: Camera): Photo {
 renderer.render(camera,dive.time,dive.whaleSeen);
 const canvas=document.createElement('canvas'),source=renderer.canvas;canvas.width=420;canvas.height=Math.min(760,Math.round(420*source.height/source.width));
 canvas.getContext('2d')!.drawImage(source,0,0,canvas.width,canvas.height);
 const target=bestSubject(renderer,dive);
 return {id:Date.now().toString(36)+'-'+Math.round(dive.time*100),subject:target?target.subject.id:'landscape',name:target?target.subject.name:'海底一瞥',score:target?target.score:0,depth:9-dive.pos[1],time:dive.time,image:canvas.toDataURL('image/jpeg',.76)};
}
export async function postcard(canvas: HTMLCanvasElement,photo: Photo,dive: Dive,discoveries: string[],completed: boolean) {
 const image=new Image();await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(Error('照片读取失败'));image.src=photo.image;});
 canvas.width=720;canvas.height=910;const c=canvas.getContext('2d')!;
 c.fillStyle='#ecf0df';c.fillRect(0,0,720,910);c.fillStyle='#234c50';c.font='16px monospace';c.fillText('BLUE HOUR / FIELD NOTES',36,48);
 const ih=650,iw=648;const ratio=Math.max(iw/image.width,ih/image.height),sw=iw/ratio,sh=ih/ratio;
 c.drawImage(image,(image.width-sw)/2,(image.height-sh)/2,sw,sh,36,73,iw,ih);
 c.fillStyle='#163c43';c.font='35px "Songti SC",serif';c.fillText(photo.name,36,780);c.font='16px monospace';c.fillStyle='#58716c';
 c.fillText(`${photo.depth.toFixed(1)} M   /   ${photo.score?'构图 '+photo.score:'一片蓝色'}`,36,816);
 c.fillText(`游过 ${Math.floor(dive.distance)} 米 · 拍下 ${discoveries.length} 种相遇`,36,850);
 c.strokeStyle='#bdc9b7';c.beginPath();c.moveTo(36,871);c.lineTo(684,871);c.stroke();c.font='13px sans-serif';c.fillText(completed?'走过浅礁与拱门，遇见蓝色巨影。':'海还在那里，下次再慢慢游。',36,895);
 return canvas.toDataURL('image/png');
}
