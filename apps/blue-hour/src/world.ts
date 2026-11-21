import { reefArt } from './art/reef';
import { V3, cross, norm, sub, rng, floorAt } from './math';
export type RGB = [number,number,number];
export class Geometry {
 data: number[]=[];
 vertex(p: V3,n: V3,c: RGB,flex=0) {this.data.push(...p,...n,...c,flex,0,0);}
 tri(a: V3,b: V3,c: V3,col: RGB,flex=0) {const n=norm(cross(sub(b,a),sub(c,a)));this.vertex(a,n,col,flex);this.vertex(b,n,col,flex);this.vertex(c,n,col,flex);}
 ellipsoid(center: V3,size: V3,color: RGB,segments=12,rings=7,rough=0) {
  const point=(i: number,j: number): V3=> {const a=i/segments*Math.PI*2,b=j/rings*Math.PI;const r=1+rough*Math.sin(a*3+b*5)*Math.sin(b);return [center[0]+Math.cos(a)*Math.sin(b)*size[0]*r,center[1]+Math.cos(b)*size[1]*r,center[2]+Math.sin(a)*Math.sin(b)*size[2]*r];};
  const v=(p: V3)=>this.vertex(p,norm([(p[0]-center[0])/(size[0]*size[0]),(p[1]-center[1])/(size[1]*size[1]),(p[2]-center[2])/(size[2]*size[2])]),color);
  for(let j=0;j<rings;j++)for(let i=0;i<segments;i++) {const a=point(i,j),b=point(i+1,j),c=point(i,j+1),d=point(i+1,j+1);v(a);v(c);v(b);v(b);v(c);v(d);}
 }
 branch(a: V3,b: V3,r1: number,r2: number,color: RGB,sides=6,flex=0) {
  const dir=norm(sub(b,a)),axis=norm(cross(dir,Math.abs(dir[1])>.95?[1,0,0]:[0,1,0])),other=cross(dir,axis);
  const p=(c: V3,r: number,i: number): V3=>[c[0]+r*(axis[0]*Math.cos(i/sides*Math.PI*2)+other[0]*Math.sin(i/sides*Math.PI*2)),c[1]+r*(axis[1]*Math.cos(i/sides*Math.PI*2)+other[1]*Math.sin(i/sides*Math.PI*2)),c[2]+r*(axis[2]*Math.cos(i/sides*Math.PI*2)+other[2]*Math.sin(i/sides*Math.PI*2))];
  const start=this.data.length;
  for(let i=0;i<sides;i++) {this.tri(p(a,r1,i),p(a,r1,i+1),p(b,r2,i),color,flex);this.tri(p(a,r1,i+1),p(b,r2,i+1),p(b,r2,i),color,flex);}
  if(flex)for(let k=start+9;k<this.data.length;k+=12)this.data[k]=Math.max(0,this.data[k-8]-a[1]);
 }
 tube(points:V3[],radius:number,color:RGB,sides=7){
  const rings=points.map((p,i)=>{const tangent=norm(sub(points[Math.min(i+1,points.length-1)],points[Math.max(i-1,0)])),axis=norm(cross(tangent,Math.abs(tangent[1])>.95?[1,0,0]:[0,1,0])),other=cross(tangent,axis),r=radius*Math.pow(1-i/points.length,.65);return Array.from({length:sides},(_,j)=>{const a=j/sides*Math.PI*2,n:V3=[axis[0]*Math.cos(a)+other[0]*Math.sin(a),axis[1]*Math.cos(a)+other[1]*Math.sin(a),axis[2]*Math.cos(a)+other[2]*Math.sin(a)];return {p:[p[0]+n[0]*r,p[1]+n[1]*r,p[2]+n[2]*r] as V3,n};});});
  const v=(i:number,j:number)=>{const r=rings[i][j%sides];this.vertex(r.p,r.n,color);};
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<sides;j++){v(i,j);v(i+1,j);v(i,j+1);v(i,j+1);v(i+1,j);v(i+1,j+1);}
 }
 blade(root:V3,h:number,w:number,angle:number,color:RGB){
  for(let j=0;j<8;j++){const points:V3[]=[];for(const t of [j/8,(j+1)/8])for(const side of [-1,1]){const bend=Math.sin(t*1.8)*h*.27,width=Math.pow(Math.sin(Math.PI*t),.7)*w;points.push([root[0]+Math.cos(angle)*bend+Math.sin(angle)*side*width,root[1]+t*h,root[2]+Math.sin(angle)*bend-Math.cos(angle)*side*width]);}const start=this.data.length;this.tri(points[0],points[2],points[1],color);this.tri(points[1],points[2],points[3],color);for(let k=start+9;k<this.data.length;k+=12)this.data[k]=Math.max(0,this.data[k-8]-root[1]);}
 }
}
export interface Subject {id: string;name: string;latin: string;position: V3;radius: number;zone: number;description: string;}
export const subjects: Subject[]=[
 {id:'shoal',name:'小丑鱼群',latin:'CLOWNFISH',position:[0,-1,-17],radius:3.5,zone:0,description:'橘色的身影，在礁石之间缓缓穿行。'},
 {id:'turtle',name:'绿海龟',latin:'GREEN SEA TURTLE',position:[-2,-3.7,-79],radius:2.4,zone:1,description:'它不急着去任何地方，你也可以慢一点。'},
 {id:'whale',name:'座头鲸',latin:'HUMPBACK WHALE',position:[0,1,-141],radius:10,zone:2,description:'海忽然安静下来。一整个世界，从头顶经过。'}
];
// Specimen geometry is shared across colonies; warm/cool tints are art direction, not scientific reconstructions.
export function reefColonies(){const r=rng(811),colors:RGB[]=[[.85,.67,.47],[.69,.54,.68],[.58,.72,.62],[.88,.63,.48]],items=[];for(let i=0;i<84;i++){const x=(i%2?1:-1)*(4.3+r()*5.4),z=13-Math.floor(i/2)*4.5+r()*2;items.push({pos:[x,floorAt(x,z)-.15,z] as V3,yaw:r()*Math.PI*2,scale:.85+r()*.75,kind:i%3===0?'brain':'acropora',color:colors[i%colors.length]});}return items;}
// Positions are deliberately composed in groups: open sand, reef shelves, then open blue.
export function createWorld() {
 const rand=rng(),sand=new Geometry(),rocks=new Geometry(),scans=new Geometry(),coral=new Geometry(),plants=new Geometry();
 const width=74,depth=225,nx=64,nz=134;
 const point=(i:number,j:number):V3=>{const x=-width/2+i/nx*width,z=20-j/nz*depth;return [x,floorAt(x,z),z];};
 const ground=(p:V3)=>{const e=.1,n=norm([floorAt(p[0]-e,p[2])-floorAt(p[0]+e,p[2]),2*e,floorAt(p[0],p[2]-e)-floorAt(p[0],p[2]+e)]);const ao=.82+.18*Math.exp(-Math.max(0,Math.abs(p[0])-4)*.09);sand.vertex(p,n,[ao,ao,ao]);};
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const a=point(i,j),b=point(i+1,j),c=point(i,j+1),d=point(i+1,j+1);ground(a);ground(b);ground(c);ground(b);ground(d);ground(c);}
 // Scanned limestone outcrops; inverse-transpose normals preserve actual surface relief.
 const outcrops:{x:number;z:number;y:number;s:number}[]=[];
 for(let i=0;i<18;i++){
  const side=i%2?1:-1,z=14-Math.floor(i/2)*23+(side>0?-8:0),x=side*(9.2+rand()*3.2),y=floorAt(x,z)-.65,s=.85+rand()*.65,sy=2.1+rand()*2.1,yaw=rand()*6.28,c=Math.cos(yaw),sn=Math.sin(yaw);outcrops.push({x,z,y:y+1.15*sy,s});
  for(const id of reefArt.indices){const k=id*8,v=reefArt.vertices,px=v[k]*s,pz=v[k+2]*s,normal=norm([v[k+3]/s,v[k+4]/sy,v[k+5]/s]);scans.data.push(x+c*px+sn*pz,y+v[k+1]*sy,z-sn*px+c*pz,c*normal[0]+sn*normal[2],normal[1],-sn*normal[0]+c*normal[2],1,1,1,0,v[k+6],v[k+7]);}
 }
 // A single eroded arch surface, rather than a necklace of intersecting stones.
 const ap=(a:number,b:number):V3=>{const r=1.85+.37*Math.sin(a*3+.4)+.2*Math.sin(a*9)+.16*Math.sin(b*5+a*7)+.11*Math.sin(b*9-a*13)+.08*Math.sin(a*19+b*11),nx=Math.cos(a)*12,ny=Math.sin(a)*9,l=Math.hypot(nx,ny);return [Math.cos(a)*9+nx/l*Math.cos(b)*r,-8.8+Math.sin(a)*12+ny/l*Math.cos(b)*r,-61+Math.sin(b)*r*1.55+.35*Math.sin(a*4)];};
 const av=(a:number,b:number)=>{const p=ap(a,b),n=norm(cross(sub(ap(a+.001,b),ap(a-.001,b)),sub(ap(a,b+.001),ap(a,b-.001))));rocks.vertex(p,n,[.72,.74,.65]);};
 for(let i=0;i<72;i++)for(let j=0;j<24;j++){const a=i/72*Math.PI,b=j/24*Math.PI*2,da=Math.PI/72,db=Math.PI*2/24;av(a,b);av(a+da,b);av(a,b+db);av(a,b+db);av(a+da,b);av(a+da,b+db);}
 // Seagrass grows in drifts along the bank, leaving the centre navigable.
 for(let i=0;i<135;i++){const x=(i%2?1:-1)*(5+rand()*12),z=12-rand()*175,y=floorAt(x,z),h=.45+rand()*1.1;for(let j=0;j<3;j++)plants.blade([x+(rand()-.5)*.4,y,z+(rand()-.5)*.4],h*(.7+rand()*.4),.05+rand()*.045,rand()*6.28,[.15,.29+rand()*.1,.13]);}
 const surface=new Geometry();surface.tri([-180,9,80],[180,9,-270],[-180,9,-270],[.3,.7,.65]);surface.tri([-180,9,80],[180,9,80],[180,9,-270],[.3,.7,.65]);
 return {sand,rocks,scans,coral,plants,surface};
}
