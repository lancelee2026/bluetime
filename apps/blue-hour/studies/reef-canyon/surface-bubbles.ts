import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';

const bubbleLight=`
      varying float bubbleAlpha;
      varying vec2 glintCenter;
      void main(){
        vec2 p=vec2(gl_PointCoord.x,1.-gl_PointCoord.y)*2.-1.;
        float r=length(p);
        if(r>1.||bubbleAlpha<.005)discard;
        float rim=smoothstep(.76,.92,r)*(1.-smoothstep(.92,1.,r));
        float lit=.33+.55*clamp(.5+dot(p,vec2(-.44,.52)),0.,1.);
        vec2 g=(p-glintCenter)*vec2(1.,1.25);
        float glint=exp(-dot(g,g)*55.)*.86;
        float counter=exp(-dot(p+glintCenter,p+glintCenter)*45.)*.26;
        float thin=exp(-pow((r-.67)*11.,2.))*.08;
        vec3 color=mix(vec3(.27,.64,.69),vec3(.83,1.,.96),max(glint,lit*.44));
        gl_FragColor=vec4(color,bubbleAlpha*clamp(rim*lit+glint+counter+thin,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `;

export function surfaceBubbles(time:{value:number}, eye:{value:TT.Vector3}) {
  const seeds:number[]=[],anchors:number[]=[];
  let seed=8371;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let j=0;j<12;j++){
    const x=(j%4)*9+random()*3,z=Math.floor(j/4)*12+random()*4,phase=random();
    for(let i=0;i<9;i++){
      anchors.push(x,z,phase);
      seeds.push(random(),random(),random());
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(seeds,3));
  geometry.setAttribute('bubbleAnchor',new T.Float32BufferAttribute(anchors,3));
  const pixelHeight={value:480};
  const material=new T.ShaderMaterial({
    uniforms:{uTime:time,uEye:eye,uPixelHeight:pixelHeight},
    vertexShader:`
      uniform float uTime,uPixelHeight;
      uniform vec3 uEye;
      attribute vec3 bubbleAnchor;
      varying float bubbleAlpha;
      varying vec2 glintCenter;
      void main(){
        float period=4.6+2.6*bubbleAnchor.z;
        float pulse=fract(uTime/period+bubbleAnchor.z);
        float age=(pulse-position.y*.22)/.68;
        float t=clamp(age,0.,1.);
        float life=smoothstep(0.,.10,age)*(1.-smoothstep(.80,1.,age));
        vec2 origin=(fract((bubbleAnchor.xy-uEye.xz)/36.+.5)-.5)*36.+uEye.xz;
        vec2 spread=vec2(position.x-.5,position.z-.5)*vec2(2.5,2.8);
        vec2 sway=vec2(sin(16.*t+position.z*5.),cos(12.*t+position.x*7.))*.12;
        vec2 horizontal=origin+spread+sway+t*vec2(1.18,-.69);
        float dip=sin(t*3.141593)*(1.04+2.4*position.z);
        vec3 point=vec3(horizontal.x,8.96-dip,horizontal.y);
        vec4 viewPoint=viewMatrix*vec4(point,1.);
        gl_Position=projectionMatrix*viewPoint;
        float radius=.014+.065*position.x*position.x;
        gl_PointSize=clamp(radius*uPixelHeight*1.62/max(-viewPoint.z,.22),.75,28.);
        float edge=1.-smoothstep(13.,17.4,length(origin-uEye.xz));
        bubbleAlpha=.84*life*edge*(1.-smoothstep(17.,31.,length(point-uEye)));
        glintCenter=vec2(-.38,.38)+vec2(position.x-.5,position.z-.5)*.18;
      }
    `,
    fragmentShader:bubbleLight,
    transparent:true,depthWrite:false,
  });
  const mesh=new T.Points(geometry,material);
  mesh.frustumCulled=false;
  return {mesh, pixelHeight};
}

type SwimmerView={pos:[number,number,number];yaw:number;pitch:number};
// Closely spaced surges build the head of the plume and thin into the last bubbles.
const packets=[16,26,30,26,21,15,9,5];
const maximumBubbles=packets.reduce((sum,count)=>sum+Math.round(count*1.14),0)*3;
type BubbleBirth={at:number;radius:number;seed:number;side:number};

const breathLight=`
  varying float bubbleAlpha,phase,flattening,shape;
  varying vec3 upInView,sunInView;

  void main(){
    if(bubbleAlpha<.005)discard;
    vec2 p=(vec2(gl_PointCoord.x,1.-gl_PointCoord.y)*2.-1.)*1.18;
    vec2 up=upInView.xy+vec2(.0001,.0002);
    up*=inversesqrt(max(dot(up,up),.014));
    p-=up*dot(up,p)*flattening;
    float angle=atan(p.y,p.x+.0001);
    float wobble=.085*sin(angle*2.-phase)+.048*sin(angle*3.+phase*.67)
      +.027*sin(angle*5.-phase*.38);
    float ripple=mix(.014,wobble,shape);
    float radius=length(p)/(1.+ripple);
    if(radius>=1.)discard;

    float facing=sqrt(max(0.,1.-radius*radius));
    vec3 normal=normalize(vec3(p,facing));
    vec3 mirror=reflect(vec3(0.,0.,-1.),normal);
    const float eta=1.333;
    float fresnel=.0204+.9796*pow(1.-facing,5.);
    float internallyReflected=smoothstep(1./eta-.16,1./eta-.05,radius);
    float overhead=smoothstep(-.41,.93,dot(mirror,upInView));
    float sun=max(0.,dot(mirror,sunInView));
    float shard=pow(sun,22.)+.32*pow(sun,8.);
    float edgeFlicker=.63+.37*sin(angle*3.+phase*.72);
    float rim=smoothstep(.70,.96,radius)*(1.-smoothstep(.96,1.,radius));
    float darkBand=exp(-pow((radius-.79)*14.,2.))*(1.-overhead);
    vec3 silver=vec3(.60,.86,.90);
    vec3 bounced=mix(vec3(.008,.058,.078),silver,overhead);
    bounced=mix(bounced,vec3(.018,.098,.11),darkBand*.65);
    bounced+=vec3(.85,.98,1.)*shard;
    float alpha=.018+internallyReflected*(.09+.47*overhead)+fresnel*.13+rim*.17*edgeFlicker+shard*.49;
    alpha+=darkBand*.15+(1.-shape)*overhead*.11;
    gl_FragColor=vec4(bounced,bubbleAlpha*min(.88,alpha)*(1.-smoothstep(.91,1.,radius)));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class DiverBubbles {
  readonly mesh:TT.Points<TT.BufferGeometry,TT.ShaderMaterial>;
  private readonly origins=new Float32Array(maximumBubbles*3);
  private readonly births=new Float32Array(maximumBubbles*3);
  private readonly flow=new Float32Array(maximumBubbles*2);
  private readonly previous=new T.Vector3();
  private queued:BubbleBirth[]=[];
  private queuedIndex=0;
  private previousTime=-1;
  private cycleLeft=0;
  private effort=0;
  private index=0;
  emitted=0;
  particlesEmitted=0;

  get active(){return this.previousTime>=0;}

  constructor(time:{value:number},eye:{value:TT.Vector3},pixelHeight:{value:number},
    private readonly onBreath?:(side:number)=>void){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(this.origins,3).setUsage(T.DynamicDrawUsage));
    const events=new T.BufferAttribute(this.births,3).setUsage(T.DynamicDrawUsage);
    for(let i=0;i<maximumBubbles;i++)events.setXYZ(i,-40,0,0);
    geometry.setAttribute('bubbleEvent',events);
    geometry.setAttribute('bubbleFlow',new T.BufferAttribute(this.flow,2).setUsage(T.DynamicDrawUsage));
    const material=new T.ShaderMaterial({
      uniforms:{uTime:time,uEye:eye,uPixelHeight:pixelHeight},
      vertexShader:`
        uniform float uTime,uPixelHeight;
        uniform vec3 uEye;
        attribute vec3 bubbleEvent;
        attribute vec2 bubbleFlow;
        varying float bubbleAlpha,phase,flattening,shape;
        varying vec3 upInView,sunInView;
        void main(){
          float seed=bubbleEvent.z;
          float age=uTime-bubbleEvent.x;
          float lifetime=2.9+seed*2.1;
          if(age<0.||age>=lifetime){
            bubbleAlpha=0.;
            gl_Position=vec4(2.,2.,2.,1.);
            gl_PointSize=1.;
            return;
          }
          float t=age/lifetime;
          float life=smoothstep(0.,.075,age)*(1.-smoothstep(.57,1.,t));
          float radius=bubbleEvent.y*(1.+.16*t);
          float large=smoothstep(.009,.042,radius);
          float eddy=seed*39.+age*mix(8.,4.2,large);
          float opening=1.-exp(-age*1.75);
          vec2 swirl=vec2(sin(eddy)+.32*sin(eddy*.46),cos(eddy*.82+seed));
          vec2 drift=vec2(.085,-.055)*age+bubbleFlow*opening
            +swirl*(.025+.093*large)*opening;
          float rise=age*(.27+.28*large+seed*.11)+.12*opening;
          vec3 point=position+vec3(drift.x,rise,drift.y);
          vec4 viewPoint=viewMatrix*vec4(point,1.);
          gl_Position=projectionMatrix*viewPoint;
          float distanceToEye=length(point-uEye);
          gl_PointSize=clamp(radius*uPixelHeight*1.77/max(-viewPoint.z,.26),.8,48.);
          float surface=1.-smoothstep(8.74,9.0,point.y);
          bubbleAlpha=life*surface*smoothstep(.18,.36,distanceToEye)*(1.-smoothstep(10.,19.,distanceToEye));
          phase=eddy;
          flattening=-large*(.24+.16*cos(eddy*.88));
          shape=large;
          upInView=mat3(viewMatrix)*vec3(.12,1.,-.09);
          sunInView=normalize(mat3(viewMatrix)*vec3(-.45,.86,-.25));
        }
      `,
      fragmentShader:breathLight,transparent:true,depthWrite:false,
    });
    this.mesh=new T.Points(geometry,material);
    this.mesh.frustumCulled=false;
  }

  update(time:number,view:SwimmerView,effort=0){
    const x=view.pos[0],y=view.pos[1],z=view.pos[2];
    const starting=!this.active;
    const dt=time-this.previousTime;
    const distance=Math.hypot(x-this.previous.x,y-this.previous.y,z-this.previous.z);
    this.previous.set(x,y,z);
    this.previousTime=time;
    if(starting||dt<0||dt>.55||distance>1.4){
      this.clear();
      this.effort=0;
      this.cycleLeft=.18; // Leave room for an inhalation after entering the water.
      return;
    }
    if(dt===0)return;
    const response=effort>this.effort?1.15:.38;
    this.effort+=(effort-this.effort)*(1-Math.exp(-dt*response));
    const swim=Math.min(1,this.effort),sprint=Math.max(0,this.effort-1);
    const period=8-2*swim-1.17*sprint;
    // Advancing the same cycle keeps a change of pace from restarting a breath.
    this.cycleLeft-=dt/period;
    if(this.cycleLeft<=0){
      this.queueBreath(time);
      this.cycleLeft=.9+Math.random()*.2;
    }
    if(this.queuedIndex===this.queued.length||this.queued[this.queuedIndex].at>time)return;

    const forward=Math.cos(view.pitch),sin=Math.sin(view.yaw),cos=Math.cos(view.yaw);
    const {position,bubbleEvent,bubbleFlow}=this.mesh.geometry.attributes;
    while(this.queuedIndex<this.queued.length){
      const {at,radius,seed,side}=this.queued[this.queuedIndex];
      if(at>time)break;
      this.queuedIndex++;
      const index=this.index++%maximumBubbles;
      const ahead=1.02+(Math.random()-.5)*.23+radius*1.5;
      const lateral=side*.195+(Math.random()-.5)*.16;
      const height=y+ahead*Math.sin(view.pitch)-.28+(Math.random()-.5)*.12;
      position.setXYZ(index,x+ahead*forward*sin+lateral*cos,height,z-ahead*forward*cos+lateral*sin);
      bubbleEvent.setXYZ(index,at,radius,seed);
      const spread=side*(.105+.23*Math.random())+(Math.random()-.5)*.30;
      const depthDrift=(Math.random()-.38)*.46;
      bubbleFlow.setXY(index,spread*cos+depthDrift*sin,spread*sin-depthDrift*cos);
      this.particlesEmitted++;
    }
    position.needsUpdate=true;
    bubbleEvent.needsUpdate=true;
    bubbleFlow.needsUpdate=true;
  }

  private queueBreath(time:number){
    this.queued=[];
    this.queuedIndex=0;
    const dominantSide=Math.random()<.5?-1:1;
    const volume=.90+Math.random()*.24;
    let delay=0;
    for(const count of packets){
      const size=Math.round(count*volume);
      for(let i=0;i<size;i++){
        const seed=Math.random(),kind=Math.random();
        const radius=kind<.63?.0034+.008*seed:kind<.91?.012+.014*seed:.027+.024*seed;
        const side=Math.random()<.79?dominantSide:-dominantSide;
        this.queued.push({at:time+delay+Math.random()*.15,radius,seed,side});
      }
      delay+=.115+Math.random()*.078;
    }
    this.queued.sort((a,b)=>a.at-b.at);
    this.emitted++;
    this.onBreath?.(dominantSide);
  }

  reset(){
    this.effort=0;
    this.clear();
    this.previousTime=-1;
  }

  private clear(){
    const events=this.mesh.geometry.attributes.bubbleEvent;
    for(let i=0;i<maximumBubbles;i++)events.setX(i,-40);
    events.needsUpdate=true;
    this.index=0;
    this.queued=[];
    this.queuedIndex=0;
    this.emitted=0;
    this.particlesEmitted=0;
  }
}
