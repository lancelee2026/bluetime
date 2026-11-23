export function installDiveControls(
  wake: () => void,
  resize: () => void,
  saveLandscape: (enabled: boolean) => void,
  releaseSprint: () => void,
) {
  const stage = document.querySelector<HTMLElement>('#dive-stage')!;
  const pad = document.querySelector<HTMLElement>('#swim-pad')!;
  const knob = pad.querySelector<HTMLElement>('i')!;
  const orientation = document.querySelector<HTMLButtonElement>('#landscape')!;
  let pointer: number | null = null;
  let rotated = false;
  let landscape = false;
  let cx = 0, cy = 0, radius = 1;
  const axis = { forward: 0, lateral: 0 };

  function release() {
    const active = pointer;
    pointer = null;
    axis.forward = axis.lateral = 0;
    knob.style.transform = '';
    pad.classList.remove('active');
    releaseSprint();
    if(active!==null&&pad.hasPointerCapture(active))pad.releasePointerCapture(active);
  }

  function refresh() {
    const next=landscape&&innerHeight>innerWidth;
    if(next!==rotated)release();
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

  function move(event: PointerEvent) {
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

  pad.addEventListener('pointerdown',event=>{
    if(pointer!==null || event.button!==0)return;
    event.preventDefault();
    pointer=event.pointerId;
    const box=pad.getBoundingClientRect();
    cx=box.left+box.width/2;
    cy=box.top+box.height/2;
    radius=box.width*.31;
    pad.setPointerCapture(pointer);
    pad.classList.add('active');
    move(event);
  });
  pad.addEventListener('pointermove',event=>{if(event.pointerId===pointer)move(event);});
  for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)
    pad.addEventListener(name,event=>{if(event.pointerId===pointer)release();});
  orientation.addEventListener('click',()=>{
    setLandscape(!landscape);
    saveLandscape(landscape);
  });
  window.addEventListener('resize',refresh);
  window.addEventListener('blur',release);

  return {
    axis, release, setLandscape,
    get engaged(){return pointer!==null;},
    get rotated(){return rotated;},
  };
}
