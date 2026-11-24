import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import type {ShallowLife} from './shallow-life';
import {hash,shallowSite} from './open-water';
import {floorAt, steerAboveReef,swimmerBelowSurface} from './landscape';

const tau=Math.PI*2;
const bellRadius=.30;
export const jellySites=[
  [3.5,-10,5.9], [-11,-39,7.7], [25,-62,6.9], [47,-98,6.7],
] as const;
const cellSize=40;
type DriftSite={x:number;z:number;height:number;heading:number;seed:number;count:number;key:string};
function driftSite(cx:number,cz:number):DriftSite{
  const x=(cx+.28+.44*hash(cx+78,cz+36))*cellSize;
  const z=(cz+.28+.44*hash(cx-91,cz+173))*cellSize;
  const seed=hash(cx+182,cz-108);
  return {x,z,height:3.6+7*hash(cx+67,cz-43),heading:.52+.73*Math.sin(x*.024+z*.017),
    seed,count:1+Math.floor(seed*4),key:'j:'+cx+':'+cz+':'};
}
const drift=new T.Vector3();

type Surface={positions:number[];uvs:number[];tissue:number[];indices:number[]};
function surface():Surface {return {positions:[],uvs:[],tissue:[],indices:[]};}
function vertex(s:Surface,x:number,y:number,z:number,u:number,v:number,kind:number){
  s.positions.push(x,y,z);s.uvs.push(u,v);s.tissue.push(kind);
}
function geometry(s:Surface){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(s.positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(s.uvs,2));
  g.setAttribute('tissue',new T.Float32BufferAttribute(s.tissue,1));
  g.setIndex(s.indices);g.computeVertexNormals();g.computeBoundingSphere();
  g.boundingSphere!.radius+=.13;
  return g;
}

function bellPoint(r:number,a:number){
  const scallop=.991+.012*Math.cos(a*8)+.007*Math.sin(a*19);
  const edge=r**5*(.008*Math.sin(a*8)+.003*Math.sin(a*19));
  const height=.115*(1-r**2.32)+.020*Math.sin(r*Math.PI)+edge;
  return new T.Vector3(Math.cos(a)*r*scallop*bellRadius,height,Math.sin(a)*r*scallop*bellRadius);
}

function makeBell(){
  const s=surface(), segments=80,rings=19,columns=segments+1;
  for(let layer=0;layer<2;layer++){
    const start=s.positions.length/3;
    for(let ring=0;ring<=rings;ring++)for(let i=0;i<=segments;i++){
      const v=ring/rings,u=i/segments,r=Math.max(.001,v),p=bellPoint(r,u*tau);
      if(layer)p.y-=.0035+.028*(1-r*r);
      vertex(s,p.x,p.y,p.z,u,v,layer*.49);
      if(ring===rings||i===segments)continue;
      const k=start+ring*columns+i;
      if(layer)s.indices.push(k,k+columns,k+1,k+1,k+columns,k+columns+1);
      else s.indices.push(k,k+1,k+columns,k+1,k+columns+1,k+columns);
    }
  }
  const upper=rings*columns,lower=(2*rings+1)*columns;
  for(let i=0;i<segments;i++)s.indices.push(upper+i,lower+i,upper+i+1,upper+i+1,lower+i,lower+i+1);
  return geometry(s);
}

function filament(s:Surface,path:(t:number)=>TT.Vector3,width:(t:number)=>number,steps:number,sides:number,kind:number){
  const base=s.positions.length/3;
  const tangent=new T.Vector3(),side=new T.Vector3(),up=new T.Vector3(),axis=new T.Vector3(0,1,0);
  for(let j=0;j<=steps;j++){
    const t=j/steps,p=path(t);
    tangent.subVectors(path(Math.min(1,t+.007)),path(Math.max(0,t-.007))).normalize();
    side.crossVectors(tangent,axis);
    if(side.lengthSq()<.001)side.crossVectors(tangent,new T.Vector3(1,0,0));
    side.normalize();up.crossVectors(tangent,side).normalize();
    for(let k=0;k<sides;k++){
      const a=k/sides*tau,w=width(t);
      const q=p.clone().addScaledVector(side,w*Math.cos(a)).addScaledVector(up,w*Math.sin(a));
      vertex(s,q.x,q.y,q.z,k/sides,t,kind);
      if(j===steps)continue;
      const i=base+j*sides+k,next=base+j*sides+(k+1)%sides;
      s.indices.push(i,next,i+sides,next,next+sides,i+sides);
    }
  }
}

function makeTissue(){
  const s=surface();
  for(let i=0;i<4;i++){
    const a=(i+.5)*tau/4,cos=Math.cos(a),sin=Math.sin(a);
    // Four incomplete horseshoes are visible through the mesoglea.
    filament(s,t=>{
      const arc=(t-.5)*4.63,d=.064-.033*Math.cos(arc);
      const w=.032*Math.sin(arc);
      return new T.Vector3(cos*d-sin*w,.067+.004*Math.sin(t*11),sin*d+cos*w);
    },t=>.0037+.0046*Math.sin(t*Math.PI)**.67,25,7,1);
    filament(s,t=>{
      const arc=(t-.5)*4.63,d=.065-.033*Math.cos(arc);
      const w=.031*Math.sin(arc);
      return new T.Vector3(cos*d-sin*w,.070+.004*Math.sin(t*11),sin*d+cos*w);
    },t=>.0016+.0021*Math.sin(t*Math.PI),25,5,1.32);

    // Oral arms twist into folded ribbons below the centre.
    const base=s.positions.length/3;
    for(let j=0;j<=17;j++)for(let k=0;k<=6;k++){
      const t=j/17,u=k/6,v=u*2-1;
      const angle=a+t*1.45+.35*Math.sin(5*t+i);
      const outward=.012+.059*t+.016*Math.sin(t*5);
      const spread=(.007+.029*Math.sin(t*Math.PI)**.65)*(1+.16*Math.sin(t*31+i));
      const margin=v*spread, fold=.0052*Math.sin(v*6+t*20)*(1-t*.65);
      vertex(s,Math.cos(angle)*outward-Math.sin(angle)*margin,
        .044-t*(.19+.017*i)+fold,
        Math.sin(angle)*outward+Math.cos(angle)*margin,u,t,2);
      if(j<17&&k<6){
        const n=base+j*7+k;
        s.indices.push(n,n+1,n+7,n+1,n+8,n+7);
      }
    }
  }

  for(let i=0;i<16;i++){
    const a=(i+.10)*tau/16;
    filament(s,t=>{
      const r=.28+.69*t,theta=a+.037*Math.sin(t*5+i)*(1-t*.4);
      const p=bellPoint(r,theta);p.y-=.009;
      return p;
    },t=>.00085-.00042*t,11,4,4);
  }
  // Short flexible marginal tentacles, with staggered lengths around the bell.
  for(let i=0;i<72;i++){
    const a=(i+.3)*tau/72,root=bellPoint(1,a);
    const length=.024+.046*(.5+.5*Math.sin(i*7.43))**.9;
    filament(s,t=>{
      const sweep=(.008+.009*Math.sin(i*2.7))*t*t;
      return new T.Vector3(root.x-Math.cos(a)*sweep-Math.sin(a)*.012*t*t,
        root.y-.003-t*length,root.z-Math.sin(a)*sweep+Math.cos(a)*.012*t*t);
    },t=>.0014*(1-.86*t),6,3,3);
  }
  return geometry(s);
}

function jellyMaterial(water:string,time:{value:number},seed:number){
  return new T.ShaderMaterial({
    uniforms:{uOceanTime:time,phase:{value:seed},fade:{value:0}},
    vertexShader:`
      uniform float uOceanTime,phase;
      attribute float tissue;
      varying vec3 world,viewNormal;
      varying vec2 bodyUV;
      varying float tissueKind,stroke;
      void main(){
        bodyUV=uv;tissueKind=tissue;
        vec3 p=position;
        float wave=6.2831853*(uOceanTime*(.37+phase*.055)+phase);
        stroke=pow(.5+.5*cos(wave),3.1);
        float radial=clamp(length(position.xz)/.30,0.,1.);
        p.xz*=1.-.225*stroke*radial;
        p.y-=.042*stroke*radial*radial;
        p.y+=.012*stroke*(1.-radial);
        float trailing=max(0.,-position.y);
        p.x+=sin(wave-18.*trailing+phase*11.)*trailing*.19;
        p.z+=cos(wave*.83-13.*trailing)*trailing*.11;
        world=(modelMatrix*vec4(p,1.)).xyz;
        viewNormal=normalize(normalMatrix*normal);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      ${water}
      uniform float fade;
      varying vec3 world,viewNormal;
      varying vec2 bodyUV;
      varying float tissueKind,stroke;
      void main(){
        vec3 eye=(viewMatrix*vec4(world,1.)).xyz;
        vec3 n=normalize(viewNormal);
        float facing=abs(dot(n,normalize(-eye)));
        float rim=pow(1.-facing,2.1);
        vec3 toSun=normalize(mat3(viewMatrix)*vec3(-.45,.86,-.25));
        float light=.39+.61*abs(dot(n,toSun));
        float radius=bodyUV.y;
        vec3 color;
        float alpha;
        if(tissueKind<.6){
          float radialPhase=bodyUV.x*100.531+sin(bodyUV.y*17.+bodyUV.x*25.1327)*.23;
          float web=pow(.5+.5*cos(radialPhase),8.)*smoothstep(.29,.63,radius)*.18;
          float edge=smoothstep(.87,.99,radius);
          float granule=.5+.5*sin(bodyUV.x*338.+sin(radius*153.)*2.)*sin(radius*170.4);
          color=mix(vec3(.15,.36,.42),vec3(.58,.75,.73),pow(rim,.72)*.69+edge*.13+web*.15);
          alpha=(.044+rim*.34+edge*.12+web*.12+granule*.026)*(1.-.28*step(.15,tissueKind));
        }else if(tissueKind<1.6){
          float folds=.5+.5*sin(bodyUV.y*73.+bodyUV.x*9.+sin(bodyUV.y*109.)*2.);
          color=mix(vec3(.34,.16,.22),vec3(.72,.45,.39),light*.55+folds*.25);
          alpha=.38+folds*.19+rim*.09;
        }else if(tissueKind<2.8){
          float ruffle=pow(.5+.5*cos(bodyUV.x*18.+bodyUV.y*20.),2.);
          color=mix(vec3(.15,.39,.39),vec3(.70,.75,.56),ruffle*.52+rim*.26);
          alpha=.18+ruffle*.26+rim*.15;
        }else{
          color=mix(vec3(.28,.51,.51),vec3(.68,.78,.69),light*.74+rim*.19);
          alpha=(tissueKind>3.5?.155:.43)*(1.-.45*bodyUV.y);
        }
        float distanceToEye=length(world-cameraPosition);
        float haze=1.-smoothstep(22.,49.,distanceToEye);
        gl_FragColor=vec4(underwater(color*(.72+.28*light),world,cameraPosition),alpha*fade*haze);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
  });
}

export class MoonJellies {
  private readonly bell=makeBell();
  private cellX=Infinity;
  private cellZ=Infinity;
  private readonly currents:DriftSite[]=[];
  private readonly tissue=makeTissue();
  readonly specimens:{group:TT.Group;material:TT.ShaderMaterial;site:number;member:number}[]=[];

  constructor(private readonly scene:TT.Object3D,waterShader:string,time:{value:number}){
    for(let site=0;site<jellySites.length+9;site++)for(let member=0;member<(site<jellySites.length?5:4);member++){
      const group=new T.Group();
      const material=jellyMaterial(waterShader,time,((member+1)*.382+site*.211)%1);
      const bell=new T.Mesh(this.bell,material),tissue=new T.Mesh(this.tissue,material);
      const scale=member===0?1.05:.58+((member*7+site*3)%11)*.037;
      group.scale.setScalar(scale);
      // Internal anatomy is drawn first; the translucent bell veils it.
      tissue.renderOrder=2;bell.renderOrder=3;
      group.add(tissue,bell);scene.add(group);
      this.specimens.push({group,material,site,member});
    }
  }

  update(t:number,x:number,y:number,z:number,quality:number,catching?:ShallowLife){
    const cx=Math.floor(x/cellSize),cz=Math.floor(z/cellSize);
    if(cx!==this.cellX||cz!==this.cellZ){
      this.cellX=cx;this.cellZ=cz;
      for(let iz=cz-1;iz<=cz+1;iz++)for(let ix=cx-1;ix<=cx+1;ix++){
        const index=((iz%3+3)%3)*3+(ix%3+3)%3;
        this.currents[index]=driftSite(ix,iz);
      }
    }
    for(const {group,site,member,material} of this.specimens){
      const legacy=site<jellySites.length?jellySites[site]:undefined;
      const current=legacy?undefined:this.currents[site-jellySites.length];
      const atX=legacy?legacy[0]:current!.x,atZ=legacy?legacy[1]:current!.z;
      const dx=atX-x,dz=atZ-z;
      const id=legacy?'j:'+site+':0:'+member:current!.key+(10+member);
      group.visible=dx*dx+dz*dz<43*43&&member<(current?.count??5)
        &&(quality>0||member<3)&&(catching?.fishAvailable(id)??true);
      if(!group.visible)continue;
      const phase=member*2.39996+(current?current.seed*6.28:site*.7);
      const radius=member===0?.35:1.05+member*.75;
      const along=(member-1)*2.1+2.6*Math.sin(t*.093+phase*.19);
      const across=Math.sin(phase)*1.7+.72*Math.cos(t*.13+phase);
      const px=current?atX+along*Math.cos(current.heading)-across*Math.sin(current.heading):
        atX+Math.cos(phase)*radius+.64*Math.sin(t*.18+phase);
      const pz=current?atZ+along*Math.sin(current.heading)+across*Math.cos(current.heading):
        atZ+Math.sin(phase)*radius*.71+.46*Math.cos(t*.17+phase*.62);
      const bed=floorAt(px,pz);
      const py=Math.min(shallowSite.waterline-1.05,bed+(legacy?legacy[2]:current!.height)+member*.32+.28*Math.sin(t*.55+phase));
      drift.set(px,py,pz);steerAboveReef(drift,0,.36);
      if(!swimmerBelowSurface(drift.y,.36)){group.visible=false;continue;}
      group.userData.catchId=id;
      group.position.copy(drift);
      group.rotation.set(.18+.27*Math.sin(t*.35+phase),phase+t*.075,.19*Math.cos(t*.34+phase));
      const range=Math.hypot(px-x,drift.y-y,pz-z);
      if(range<3.55)catching?.offerSwimmer(id,'jelly',drift.x,drift.y+.06,drift.z);
      material.uniforms.fade.value=T.MathUtils.smoothstep(range,.16,.42)*(1-T.MathUtils.smoothstep(range,31,41));
    }
  }

  dispose(){
    for(const {group,material} of this.specimens){this.scene.remove(group);material.dispose();}
    this.bell.dispose();this.tissue.dispose();
  }
}
