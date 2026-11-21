import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type * as TT from '../../node_modules/@types/three/index';

const tau=2*Math.PI;
const rng=(seed:number)=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
type Plant={p:number[];uv:number[];indices:number[];height:number[];flex:number[];part:number[];side:number[]};
const plant=():Plant=>({p:[],uv:[],indices:[],height:[],flex:[],part:[],side:[]});

function setPlantAttributes(g:TT.BufferGeometry,height:number[],flex:number[],part:number[],side:number[]){
  g.setAttribute('plantHeight',new T.Float32BufferAttribute(height,1));
  g.setAttribute('plantFlex',new T.Float32BufferAttribute(flex,1));
  g.setAttribute('plantPart',new T.Float32BufferAttribute(part,1));
  g.setAttribute('plantSide',new T.Float32BufferAttribute(side,1));
}

function finish(s:Plant){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(s.p,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(s.uv,2));
  setPlantAttributes(g,s.height,s.flex,s.part,s.side);
  g.setIndex(s.indices);g.computeVertexNormals();g.computeBoundingSphere();
  return g;
}

function strip(s:Plant,rows:number,cuts:number,closed:boolean,part:number,
    sample:(length:number,across:number,thickness:number)=>[number,number,number]){
  const base=s.p.length/3;
  const columns=closed?cuts:cuts+1;
  for(let row=0;row<=rows;row++)for(let i=0;i<columns;i++){
    const t=row/rows,span=i/cuts;
    const across=closed?Math.cos(span*tau):span*2-1;
    const thickness=closed?Math.sin(span*tau):0;
    const p=sample(t,across,thickness);
    s.p.push(...p);
    s.uv.push((across+1)*.5,t);s.height.push(p[1]);s.flex.push(part<.5?t*t:0);s.part.push(part);s.side.push(closed?thickness:1);
    if(row===rows||(!closed&&i===cuts))continue;
    const a=base+row*columns+i,b=base+row*columns+(i+1)%columns;
    s.indices.push(a,a+columns,b,b,a+columns,b+columns);
  }
}

export function kelpGeometry(seed=31,height=7.5,detail=true){
  const rand=rng(seed),s=plant();
  const path=new T.CatmullRomCurve3([
    new T.Vector3(0,0,0),new T.Vector3(.18,height*.32,.06),
    new T.Vector3(-.12,height*.66,.18),new T.Vector3(.24,height,.14),
  ]);
  const stipe=new T.TubeGeometry(path,detail?25:14,.032,7,false);
  const stipePositions=stipe.attributes.position;
  const heights=Array.from({length:stipePositions.count},(_,i)=>stipePositions.getY(i));
  setPlantAttributes(stipe,heights,heights.map(()=>0),heights.map(()=>1),heights.map(()=>0));

  for(let i=0;i<13;i++){
    const origin=path.getPoint(.12+i*.062);
    const angle=i*2.399963+rand()*.7,dx=Math.cos(angle),dz=Math.sin(angle);
    const length=1.26+rand()*.99,width=.19+rand()*.23;
    const roll=(rand()-.5)*1.12,bend=.25+rand()*.33;
    const ruffle=rand()*tau;
    strip(s,detail?14:5,detail?10:6,true,0,(t,v,side)=>{
      const envelope=Math.max(.016,T.MathUtils.smoothstep(t,0,.31)*Math.sqrt(1-T.MathUtils.smoothstep(t,.67,1)));
      const edge=1+.12*Math.sin(t*24+ruffle)+.047*Math.sin(t*52+ruffle*1.4);
      const span=v*width*envelope*edge*(1+.09*v*Math.sin(ruffle));
      const twist=roll+t*.73+.20*Math.sin(t*5+ruffle);
      const ripple=(.058*Math.sin(t*23+ruffle+2*v)+.017*Math.sin(t*43-v*3)+.051*v)*Math.abs(v)**2*envelope;
      const midrib=.047*(1-Math.abs(v))**3*envelope;
      const tissue=(.016+.021*(1-v*v))*Math.sqrt(envelope)*side;
      const arm=length*t*(.86+.08*Math.sin(t*3+ruffle))+.024;
      const across=span*Math.cos(twist)-(ripple+midrib+tissue)*Math.sin(twist)+.16*t*t*Math.sin(ruffle);
      const y=origin.y+length*(bend*t+.27*Math.sin(t*Math.PI)-.38*t**2.2)
        +span*Math.sin(twist)+(ripple+midrib+tissue)*Math.cos(twist);
      return [origin.x+dx*arm-dz*across,y,origin.z+dz*arm+dx*across];
    });
    // Each blade begins at a small tapered gas bladder on its stipe.
    strip(s,detail?6:4,detail?8:5,true,2,(t,v,side)=>{
      const radial=Math.max(.019,Math.sin(Math.PI*t)**.71)*(.039+.018*t);
      const along=.018+t*.17;
      return [origin.x+dx*along-dz*v*radial,
        origin.y+t*.037+.006*Math.sin(t*Math.PI)+side*radial*.75,
        origin.z+dz*along+dx*v*radial];
    });
  }
  const blades=finish(s),g=mergeGeometries([stipe,blades])!;
  stipe.dispose();blades.dispose();g.computeBoundingSphere();return g;
}

export function meadowGeometry(seed=731,detail=true){
  const rand=rng(seed),s=plant();
  const shoots=detail?16:12;
  for(let i=0;i<shoots;i++){
    const rootAngle=i*2.399963+rand()*.5,radius=.79*Math.sqrt(rand());
    const x=Math.cos(rootAngle)*radius,z=Math.sin(rootAngle)*radius*.81;
    const baseline=.39+rand()*.38, lean=rand()*tau;
    const blades=i%4===0?3:2;
    for(let j=0;j<blades;j++){
      const a=lean+(j-.75)*.80+(rand()-.5)*.7;
      const height=baseline*(.69+.38*rand()),width=.013+.011*rand(),bend=.12+.39*rand();
      const twist=(rand()-.5)*2.6, age=rand()*.31;
      strip(s,detail?8:5,detail?6:2,detail,age,(t,v,side)=>{
        const axis=a+twist*t;
        const taper=(.59+.41*Math.sin(Math.PI*t*.84))*Math.max(.10,1-Math.max(0,(t-.88)/.12)**1.65);
        const span=v*width*taper;
        const round=(.0017+.0022*(1-v*v))*side*Math.sqrt(taper);
        const fold=(.0065*Math.abs(v)**1.4+.0037*Math.sin(t*18+i))*taper;
        const shift=bend*t**1.76;
        const riser=height*(t-.23*t**3)+.028*Math.sin(t*Math.PI);
        return [x+Math.cos(a)*shift+Math.sin(axis)*span+Math.cos(axis)*(fold+round),
          riser+.008*v*Math.sin(t*10+i),
          z+Math.sin(a)*shift-Math.cos(axis)*span+Math.sin(axis)*(fold+round)];
      });
    }
  }
  return finish(s);
}
