import {recordedBreaths,recordedWater} from './scuba-recording';

const sampleRate=16000;
type SoundState = 'on' | 'off' | 'unavailable';

function recordedBuffer(context:AudioContext,encoded:string){
  const bytes=atob(encoded);
  const buffer=context.createBuffer(1,bytes.length,sampleRate);
  const samples=buffer.getChannelData(0);
  const scale=Math.log(256)/127;
  for(let i=0;i<samples.length;i++){
    const code=bytes.charCodeAt(i)-128;
    samples[i]=Math.sign(code)*Math.expm1(Math.abs(code)*scale)/255;
  }
  return buffer;
}

export class DiveSound {
  private context?:AudioContext;
  private master?:GainNode;
  private current?:GainNode;
  private breaths=new Map<AudioBufferSourceNode,GainNode>();
  private recordings:AudioBuffer[]=[];
  private remaining:AudioBuffer[]=[];
  private previousRecording?:AudioBuffer;
  private active=true;
  private mode: SoundState = typeof window.AudioContext==='function'||'webkitAudioContext' in window
    ? 'on' : 'unavailable';

  get state() { return this.mode; }
  get enabled() { return this.mode==='on'; }

  unlock(){
    if(!this.enabled||!this.active)return;
    try{
      if(!this.context){
        const Context=window.AudioContext||(window as Window&{webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
        if(!Context){this.mode='unavailable';return;}
        const context=this.context=new Context();
        const master=this.master=context.createGain();
        const current=this.current=context.createGain();
        master.gain.value=0;
        current.gain.value=.46;
        const ambient=context.createBufferSource();
        ambient.buffer=recordedBuffer(context,recordedWater);
        this.recordings=recordedBreaths.map(clip=>recordedBuffer(context,clip));
        ambient.loop=true;
        ambient.connect(current);
        current.connect(master);
        master.connect(context.destination);
        ambient.start();
      }
      this.syncVolume();
      if(this.context.state!=='running')void this.context.resume().catch(()=>{});
    }catch{
      this.mode='unavailable';
    }
  }

  setActive(active:boolean){
    this.active=active;
    if(!active)this.clearBreaths();
    this.syncVolume();
  }

  toggle(){
    if(this.mode==='unavailable')return;
    this.mode=this.mode==='on'?'off':'on';
    if(this.enabled)this.unlock();
    else this.clearBreaths();
    this.syncVolume();
  }

  setCurrent(speed:number,depth:number){
    const context=this.context,current=this.current;
    if(!context||!current||context.state!=='running')return;
    current.gain.setTargetAtTime(.44+Math.min(1,speed*.57)*.04+Math.max(0,Math.min(20,depth))*.001,
      context.currentTime,.55);
  }

  private nextBreathClip(){
    if(!this.remaining.length){
      this.remaining=this.recordings.slice();
      for(let i=this.remaining.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [this.remaining[i],this.remaining[j]]=[this.remaining[j],this.remaining[i]];
      }
      const last=this.remaining.length-1;
      if(last>0&&this.remaining[last]===this.previousRecording){
        [this.remaining[0],this.remaining[last]]=[this.remaining[last],this.remaining[0]];
      }
    }
    this.previousRecording=this.remaining.pop();
    return this.previousRecording;
  }

  breath(side:number){
    const context=this.context,master=this.master;
    if(!context||!master||context.state!=='running'||!this.enabled||!this.active)return;
    const clip=this.nextBreathClip();
    if(!clip)return;
    const source=context.createBufferSource(),volume=context.createGain();
    source.buffer=clip;
    volume.gain.value=.92+Math.random()*.10;
    source.connect(volume);
    if(typeof context.createStereoPanner==='function'){
      const pan=context.createStereoPanner();
      pan.pan.value=side*.14;
      volume.connect(pan);
      pan.connect(master);
      source.onended=()=>{this.breaths.delete(source);source.disconnect();volume.disconnect();pan.disconnect();};
    }else{
      volume.connect(master);
      source.onended=()=>{this.breaths.delete(source);source.disconnect();volume.disconnect();};
    }
    this.breaths.set(source,volume);
    source.start();
  }

  clearBreaths(){
    if(!this.context)return;
    const now=this.context.currentTime;
    for(const [breath,volume] of this.breaths){
      const gain=volume.gain;
      gain.setValueAtTime(gain.value,now);
      gain.linearRampToValueAtTime(0,now+.32);
      breath.stop(now+.34);
    }
    this.breaths.clear();
  }

  private syncVolume(){
    if(!this.context||!this.master)return;
    const time=this.context.currentTime;
    const gain=this.master.gain;
    gain.cancelScheduledValues(time);
    gain.setTargetAtTime(this.enabled&&this.active?.68:0,time,.085);
  }
}
