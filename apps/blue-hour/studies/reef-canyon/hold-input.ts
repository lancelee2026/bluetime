// Touch identifiers belong to the finger. Pointer capture is only needed
// for mouse/pen, where the cursor can leave the original element.
export function holdInput(
  element: HTMLElement,
  begin: (point: {clientX:number;clientY:number}) => boolean,
  move: (point: {clientX:number;clientY:number}) => void,
  end: () => void,
) {
  let finger: number | null = null;
  let pointer: number | null = null;
  const find = (list: TouchList) => Array.from(list).find(touch => touch.identifier === finger);

  function release() {
    const captured=pointer;
    if(finger===null&&captured===null)return;
    finger=pointer=null;
    end();
    if(captured!==null&&element.hasPointerCapture(captured))element.releasePointerCapture(captured);
  }

  function validate(event:TouchEvent) {
    if(finger!==null&&!find(event.touches))release();
  }

  element.addEventListener('touchstart',event=>{
    if(event.cancelable)event.preventDefault();
    if(finger!==null||pointer!==null)return;
    const point=event.changedTouches[0];
    if(point&&begin(point))finger=point.identifier;
  },{passive:false});
  element.addEventListener('touchmove',event=>{
    const point=find(event.changedTouches);
    if(point){
      if(event.cancelable)event.preventDefault();
      move(point);
    }
  },{passive:false});

  // The host may send a touch ending event even if it drops the pointer ending event.
  // Recheck the live list on each touch event in case an earlier end was swallowed.
  for(const type of ['touchstart','touchmove','touchend','touchcancel'] as const)
    window.addEventListener(type,validate,{capture:true,passive:true});

  element.addEventListener('pointerdown',event=>{
    if(event.pointerType==='touch'||event.button!==0||pointer!==null||finger!==null)return;
    if(!begin(event))return;
    event.preventDefault();
    pointer=event.pointerId;
    if(element.setPointerCapture){
      try{element.setPointerCapture(pointer);}catch{ /* Window listeners still end the hold. */ }
    }
  });
  window.addEventListener('pointermove',event=>{
    if(event.pointerId!==pointer)return;
    if(!(event.buttons&1))release();
    else move(event);
  },true);
  for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)
    window.addEventListener(type,event=>{if(event.pointerId===pointer)release();},true);

  return {release,get engaged(){return finger!==null||pointer!==null;}};
}
