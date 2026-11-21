import {recordedBreaths,recordedWater} from './scuba-recording';
import {recordedGulls,recordedSwell} from './surface-recordings';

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
  private waterBus?:GainNode;
  private airBus?:GainNode;
  private gull?:AudioBuffer;
  private airLoading=false;
  private airAmount=0;
  private mixedAt=-1;
  private nextGull=Infinity;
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
        const water=this.waterBus=context.createGain(),air=this.airBus=context.createGain();
        water.gain.value=1-this.airAmount;
        air.gain.value=this.airAmount;
        master.gain.value=0;
        current.gain.value=.46;
        const ambient=context.createBufferSource();
        ambient.buffer=recordedBuffer(context,recordedWater);
        this.recordings=recordedBreaths.map(clip=>recordedBuffer(context,clip));
        ambient.loop=true;
        ambient.connect(current);
        current.connect(water);
        water.connect(master);
        air.connect(master);
        master.connect(context.destination);
        ambient.start();
      }
      this.syncVolume();
      if(this.context.state!=='running')void this.context.resume().catch(()=>{});
      if(this.airAmount>.03)this.openAir();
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
    const water=this.waterBus;
    if(!context||!master||!water||context.state!=='running'||!this.enabled||!this.active||this.airAmount>.44)return;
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
      pan.connect(water);
      source.onended=()=>{this.breaths.delete(source);source.disconnect();volume.disconnect();pan.disconnect();};
    }else{
      volume.connect(water);
      source.onended=()=>{this.breaths.delete(source);source.disconnect();volume.disconnect();};
    }
    this.breaths.set(source,volume);
    source.start();
  }

  setMedium(air:number){
    const wasOpen=this.airAmount>.75;
    this.airAmount=air;
    const context=this.context,water=this.waterBus,breeze=this.airBus;
    if(!context||!water||!breeze)return;
    const now=context.currentTime;
    if(air>.025)this.openAir();
    if(Math.abs(air-this.mixedAt)>.023 || (air===0||air===1)&&air!==this.mixedAt){
      water.gain.setTargetAtTime(1-air,now,.12);
      breeze.gain.setTargetAtTime(air,now,.16);
      this.mixedAt=air;
    }
    if(air>.75&&!wasOpen)this.nextGull=now+1.1+Math.random()*1.6;
    if(air>.75&&this.gull&&this.enabled&&this.active&&context.state==='running'&&now>=this.nextGull){
      this.flyBy(this.gull,breeze,context);
      this.nextGull=now+12+Math.random()*14;
    }
  }

  private openAir(){
    const context=this.context,breeze=this.airBus;
    if(!context||!breeze||this.airLoading)return;
    this.airLoading=true;
    const decode=(data:string)=>new Promise<AudioBuffer>((resolve,reject)=>{
      const bytes=Uint8Array.from(atob(data),character=>character.charCodeAt(0));
      context.decodeAudioData(bytes.buffer,resolve,reject);
    });
    void decode(recordedSwell).then(buffer=>{
      const wave=context.createBufferSource(),level=context.createGain();
      wave.buffer=buffer;
      wave.loop=true;
      level.gain.value=.51;
      wave.connect(level);
      level.connect(breeze);
      wave.start(0,Math.random()*buffer.duration);
    }).catch(()=>{});
    void decode(recordedGulls).then(buffer=>{
      this.gull=buffer;
      if(!Number.isFinite(this.nextGull))this.nextGull=context.currentTime+1.7;
    }).catch(()=>{});
  }

  private flyBy(buffer:AudioBuffer,breeze:GainNode,context:AudioContext){
    const call=context.createBufferSource(),level=context.createGain();
    const now=context.currentTime, side=Math.random()>.5?1:-1;
    call.buffer=buffer;
    call.playbackRate.value=.96+Math.random()*.09;
    level.gain.setValueAtTime(0,now);
    level.gain.linearRampToValueAtTime(.30+Math.random()*.10,now+.43);
    level.gain.setTargetAtTime(0,now+buffer.duration-1.3,.52);
    call.connect(level);
    if(typeof context.createStereoPanner==='function'){
      const pan=context.createStereoPanner();
      pan.pan.setValueAtTime(.66*side,now);
      pan.pan.linearRampToValueAtTime(-.52*side,now+buffer.duration);
      level.connect(pan);pan.connect(breeze);
      call.onended=()=>{call.disconnect();level.disconnect();pan.disconnect();};
    }else{
      level.connect(breeze);
      call.onended=()=>{call.disconnect();level.disconnect();};
    }
    call.start();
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
