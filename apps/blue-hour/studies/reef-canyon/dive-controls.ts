import { holdInput } from './hold-input';

export function installDiveControls(
  wake: () => void,
  resetInput: () => void,
  resize: () => void,
  saveLandscape: (enabled: boolean) => void,
  releaseSprint: () => void,
) {
  const stage = document.querySelector<HTMLElement>('#dive-stage')!;
  const pad = document.querySelector<HTMLElement>('#swim-pad')!;
  const knob = pad.querySelector<HTMLElement>('i')!;
  const orientation = document.querySelector<HTMLButtonElement>('#landscape')!;
  let rotated = false;
  let landscape = false;
  let cx = 0, cy = 0, radius = 1;
  const axis = { forward: 0, lateral: 0 };

  function release() {
    axis.forward = axis.lateral = 0;
    knob.style.transform = '';
    pad.classList.remove('active');
    releaseSprint();
  }

  function refresh() {
    const next=landscape&&innerHeight>innerWidth;
    if(next!==rotated)resetInput();
    rotated=next;
    stage.classList.toggle('rotated',rotated);
    resize();
  }

  function setLandscape(enabled: boolean) {
    landscape = enabled;
    orientation.setAttribute('aria-pressed',String(enabled));
    orientation.setAttribute('aria-label',enabled?'退出横屏':'开启横屏');
    refresh();
  }

  function move(event: {clientX:number;clientY:number}) {
    const dx=event.clientX-cx,dy=event.clientY-cy;
    const x=rotated?dy:dx,y=rotated?-dx:dy;
    const length=Math.hypot(x,y);
    const amount=Math.min(1,length/radius);
    if(amount<.85)releaseSprint();
    const live=Math.max(0,(amount-.12)/.88);
    axis.lateral=length?x/length*live:0;
    axis.forward=length?-y/length*live:0;
    const limit=length?Math.min(1,radius/length):1;
    knob.style.transform='translate('+x*limit+'px,'+y*limit+'px)';
    wake();
  }

  const hold=holdInput(pad,event=>{
    const box=pad.getBoundingClientRect();
    cx=box.left+box.width/2;
    cy=box.top+box.height/2;
    radius=box.width*.31;
    pad.classList.add('active');
    move(event);
    return true;
  },move,release);
  orientation.addEventListener('click',()=>{
    setLandscape(!landscape);
    saveLandscape(landscape);
  });
  window.addEventListener('resize',refresh);

  return {
    axis, release:hold.release, setLandscape,
    get engaged(){return hold.engaged;},
    get rotated(){return rotated;},
  };
}
