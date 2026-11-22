// Replace the baked, folded ends with tapered sections that can uncurl.
// Cut the connected skin once and use each cut edge as the first ring.
import * as T from '../../../node_modules/three/build/three.module.js';

export function rebuildArmSections(skin, arms) {
  const v3=(a,i)=>new T.Vector3().fromArray(a,i);
  const verts=[], welded=new Map(), ids=[];
  for(let i=0;i<skin.position.length;i+=3){
    const p=v3(skin.position,i);
    const key=p.toArray().map(v=>Math.round(v*200000)).join(',');
    if(!welded.has(key)){
      welded.set(key,verts.length);
      verts.push({p,n:v3(skin.normal,i),c:v3(skin.colors,i)});
    }
    ids.push(welded.get(key));
  }
  const guides=arms.map(arm=>arm.map(d=>v3(d,0)));
  const faces=[], seams=arms.map(()=>[]), intersections=new Map();
  const station=7;
  for(const v of verts){
    let nearest=Infinity,at=0;
    for(const [a,guide] of guides.entries())for(let j=0;j<guide.length-1;j++){
      const line=guide[j+1].clone().sub(guide[j]);
      const u=T.MathUtils.clamp(v.p.clone().sub(guide[j]).dot(line)/line.lengthSq(),0,1);
      const gap=guide[j].clone().addScaledVector(line,u).distanceToSquared(v.p);
      if(gap<nearest){nearest=gap;v.arm=a;at=j+u;}
    }
    v.side=v.p.y>.12&&v.p.z<0?-1:at-station;
  }
  function intersect(a,b){
    const key=Math.min(a,b)+','+Math.max(a,b);
    if(intersections.has(key))return intersections.get(key);
    const u=verts[a].side/(verts[a].side-verts[b].side);
    const v={};
    for(const k of ['p','n','c'])v[k]=verts[a][k].clone().lerp(verts[b][k],u);
    v.n.normalize();
    const id=verts.push(v)-1;
    intersections.set(key,id);
    return id;
  }
  for(let i=0;i<skin.indices.length;i+=3){
    const tri=skin.indices.slice(i,i+3).map(v=>ids[v]), polygon=[],cut=[];
    if(new Set(tri).size<3)continue;
    for(let k=0;k<3;k++){
      const a=tri[k],b=tri[(k+1)%3];
      if(verts[a].side<=0)polygon.push(a);
      if((verts[a].side<=0)!==(verts[b].side<=0)){
        const p=intersect(a,b);polygon.push(p);cut.push(p);
      }
    }
    for(let k=1;k<polygon.length-1;k++)faces.push(polygon[0],polygon[k],polygon[k+1]);
    if(cut.length===2){
      const edge=polygon.findIndex((v,k)=>cut.includes(v)&&cut.includes(polygon[(k+1)%polygon.length]));
      seams[verts[tri.find(id=>verts[id].side>0)].arm].push([polygon[(edge+1)%polygon.length],polygon[edge]]);
    }
  }
  for(const [a,edges] of seams.entries()){
    const next=new Map(edges), ring=[edges[0][0]];
    while(next.get(ring.at(-1))!==ring[0]){
      const n=next.get(ring.at(-1));
      if(n===undefined||ring.includes(n))throw Error('Open wrist cut '+a);
      ring.push(n);
    }
    if(ring.length!==edges.length)throw Error('Multiple wrist cuts '+a);
    let perimeter=0;
    const center=new T.Vector3();
    for(const [i,j] of edges){
      const length=verts[i].p.distanceTo(verts[j].p);
      center.addScaledVector(verts[i].p,length/2).addScaledVector(verts[j].p,length/2);
      perimeter+=length;
    }
    center.divideScalar(perimeter);
    const tangent=guides[a][station+1].clone().sub(guides[a][station-1]).setY(0).normalize();
    const across=new T.Vector3(tangent.z,0,-tangent.x);
    const section=ring.map(id=>{const d=verts[id].p.clone().sub(center);return [d.dot(across),d.y];});
    const halfWidth=Math.max(...section.map(d=>Math.abs(d[0])));
    const halfDepth=Math.max(...section.map(d=>Math.abs(d[1])));
    const length=guides[a].slice(station+1).reduce((sum,p,j)=>sum+p.distanceTo(guides[a][station+j]),0);
    let previous=ring;
    for(let j=station;j<24;j++){
      const u=(j-station)/(23-station);
      const scale=.065+.935*Math.pow(1-u,1.08);
      const mid=center.clone().addScaledVector(tangent,length*u);
      mid.y=halfDepth*scale+.002+(center.y-halfDepth-.002)*(1-u);
      const cup=halfWidth*scale*.27;
      const rim=mid.clone();rim.y-=halfDepth*scale*.67;
      arms[a][j]=[...mid.toArray(),...rim.toArray(),0,-1,0,...across.clone().multiplyScalar(halfWidth*scale*.94).toArray(),cup]
        .map(v=>Number(v.toFixed(5)));
      if(!u)continue;
      const current=section.map(([x,y],k)=>{
        const point=mid.clone().addScaledVector(across,x*scale);
        point.y+=y*scale;
        const n=across.clone().multiplyScalar(x/(halfWidth**2)).setY(y/(halfDepth**2)).normalize();
        const ventral=T.MathUtils.smoothstep(-y/halfDepth,.12,.92)*T.MathUtils.smoothstep(u,0,.23);
        const pigment=verts[ring[k]].c.clone().lerp(new T.Vector3(.42,.23,.16),ventral*.72);
        return verts.push({p:point,n,c:pigment})-1;
      });
      for(let k=0;k<ring.length;k++){
        const h=(k+1)%ring.length;
        faces.push(previous[k],previous[h],current[h],previous[k],current[h],current[k]);
      }
      previous=current;
    }
    const tip=v3(arms[a][23],0).addScaledVector(tangent,.004);
    const end=verts.push({p:tip,n:tangent,c:verts[ring[0]].c})-1;
    for(let k=0;k<ring.length;k++)faces.push(previous[k],previous[(k+1)%ring.length],end);
  }
  const used=[...new Set(faces)], lookup=new Map(used.map((id,k)=>[id,k]));
  return {position:used.flatMap(i=>verts[i].p.toArray()),normal:used.flatMap(i=>verts[i].n.toArray()),
    colors:used.flatMap(i=>verts[i].c.toArray()),indices:faces.map(i=>lookup.get(i))};
}
