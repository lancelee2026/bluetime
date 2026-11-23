import * as T from 'three';
import {bedHeight, bedVertex, floorStep, shallowSite, tileSize, hash, oasisForTile, type Oasis} from './open-water';
import {profileSize,reefProfiles} from './reef-profiles';
import {Octree} from 'three/examples/jsm/math/Octree.js';
import {mergeGeometries, mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type * as TT from '../../node_modules/@types/three/index';
export const centerAt=(z:number)=>Math.sin(z*.055)*2.5;
export function noise(x:number,y:number,z=0){return (Math.sin(x*1.31+Math.sin(z*.83))*Math.cos(y*1.17+z*.47)+.5*Math.sin(x*2.31-y*.71+z*1.23))/1.5;}
export const floorAt = bedHeight;
export const sandFloor=floorAt;
export const rockSpecs=[
 [-13,-1,5.0,4.7,6.0,.3], [13,-6,5.4,3.2,6.5,-.2],[-15,-23,5.8,4.0,7.2,.5],[16,-31,7.0,3.5,7.7,-.3],
 [0,-42,4.8,2.6,4.2,.4],[-17,-51,6.1,4.2,6.5,-.2],[18,-59,5.5,2.8,6.5,.7],[-8,-76,8.0,3.4,6.5,.2],
 [23,14,6.0,4.0,6.5,-.5],[-25,21,7.0,4.5,8.0,.3],[26,-84,8.0,4.8,10.0,.6], [shallowSite.x-4.2,shallowSite.z-6.6,2.7,1.1,3.3,.3], [shallowSite.x+4.1,shallowSite.z-7.6,2.6,1.5,3.0,-.2]
];
export interface Solid {
 center:TT.Vector3;
 scale:TT.Vector3;
 yaw:number;
 phase:number;
 profile:Uint8Array;
 span:number; minimum:number;
 gradeX:number;
 gradeZ:number;
}
const profiles=reefProfiles.map(encoded=>Uint8Array.from(atob(encoded),char=>char.charCodeAt(0)));
function rockSolid(x:number,z:number,width:number,height:number,depth:number,yaw:number,i:number):Solid {
 const grade=(high:number,low:number,span:number)=>T.MathUtils.clamp((high-low)/span,-.28,.28);
 return {
  center:new T.Vector3(x,floorAt(x,z)+height*.27,z),
  scale:new T.Vector3(width,height,depth),
  yaw,span:Math.max(width,depth),minimum:Math.min(width,height,depth),
  phase:i*1.37,
  profile:profiles[(i+(i>>1))%profiles.length],
  gradeX:grade(floorAt(x+width*.58,z),floorAt(x-width*.58,z),width*1.16),
  gradeZ:grade(floorAt(x,z+depth*.58),floorAt(x,z-depth*.58),depth*1.16),
 };
}
const rocks=rockSpecs.map(([x,z,width,height,depth,yaw],i)=>rockSolid(x,z,width,height,depth,yaw,i));
const point=new T.Vector3(),closest=new T.Vector3(),axis=new T.Vector3(),gradient=new T.Vector3();
function radius(n:TT.Vector3,rock:Solid){
 const [width,height]=profileSize;
 const u=(Math.atan2(n.z,n.x)/(2*Math.PI)+1)*width;
 const v=Math.acos(T.MathUtils.clamp(n.y,-1,1))*(height-1)/Math.PI;
 const col=Math.floor(u),row=Math.floor(v),next=Math.min(row+1,height-1);
 const sample=(x:number,y:number)=>rock.profile[y*width+(x%width)];
 const above=T.MathUtils.lerp(sample(col,row),sample(col+1,row),u-col);
 const below=T.MathUtils.lerp(sample(col,next),sample(col+1,next),u-col);
 const surface=.50+T.MathUtils.lerp(above,below,v-row)*(.76/255);
 const erosion=noise(n.x*10+rock.phase,n.y*9,n.z*11);
 return .96+(surface-.90)*.76+erosion*.018;
}
function local(p:TT.Vector3,s:Solid,target:TT.Vector3){target.subVectors(p,s.center);const x=target.x,z=target.z,c=Math.cos(s.yaw),si=Math.sin(s.yaw);target.x=(c*x-si*z)/s.scale.x;target.y=(target.y-x*s.gradeX-z*s.gradeZ)/s.scale.y;target.z=(si*x+c*z)/s.scale.z;return target;}
function rockDistance(s:Solid,distance:number){
 const lower=(Math.hypot(point.x-s.center.x,point.z-s.center.z)/s.span-1.26)*s.minimum;
 if(lower>=distance)return distance;
 local(point,s,axis);
 const length=axis.length();
 axis.multiplyScalar(1/Math.max(length,1e-8));
 return (length-radius(axis,s))*s.minimum;
}
type ReefTile={solids:Solid[];mesh:TT.Mesh;tree?:Octree;bounds:TT.Box3[]};
const reefTiles=new Map<string,ReefTile>();
const collisionTree=(tile:ReefTile)=>tile.tree??=new Octree().fromGraphNode(tile.mesh);
const reefKey=(tx:number,tz:number)=>tx+':'+tz;
const reefTile=(x:number,z:number)=>reefTiles.get(reefKey(Math.floor(x/tileSize),Math.floor(z/tileSize)));
export function rockField(x:number,y:number,z:number){
 point.set(x,y,z);
 let distance=2;
 for(const rock of rocks)distance=Math.min(distance,rockDistance(rock,distance));
 for(const rock of reefTile(x,z)?.solids??[])distance=Math.min(distance,rockDistance(rock,distance));
 return distance;
}
const swimObstacles:TT.Box3[]=[];
const tree=new Octree(),probe=new T.Sphere(new T.Vector3(),.95),triangles:TT.Triangle[]=[],cursor=new T.Vector3(),delta=new T.Vector3();
export const movingVolumes:{center:TT.Vector3;half:TT.Vector3;yaw?:number;rotation?:TT.Quaternion;object?:TT.Object3D}[]=[];
const animalUp=new T.Vector3(0,1,0),animalYaw=new T.Quaternion(),animalInverse=new T.Quaternion();
export const decorVolumes:{center:TT.Vector3;radius:number}[]=[];
function rockMesh(s:Solid,index:number,detail:number){
 const source=new T.IcosahedronGeometry(1,detail);
 source.deleteAttribute('normal');source.deleteAttribute('uv');
 const g=mergeVertices(source,1e-6),a=g.attributes.position;
 const tex:number[]=[];
 for(let i=0;i<a.count;i++){
  axis.fromBufferAttribute(a,i).normalize().multiplyScalar(radius(axis,s));
  a.setXYZ(i,axis.x,axis.y,axis.z);
  tex.push(axis.x,axis.z);
 }
 g.computeVertexNormals();
 g.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
 const {x,y,z}=s.center;
 const pose=new T.Matrix4().set(1,0,0,x,s.gradeX,1,s.gradeZ,y,0,0,1,z,0,0,0,1);
 pose.multiply(new T.Matrix4().makeRotationY(s.yaw).scale(s.scale));
 g.applyMatrix4(pose);
 source.dispose();
 const ao:number[]=[];
 for(let i=0;i<a.count;i++){
  const y=a.getY(i)-floorAt(a.getX(i),a.getZ(i));
  ao.push(.68+.32*T.MathUtils.smoothstep(y,0,1.1));
 }
 g.setAttribute('reefSeed',new T.BufferAttribute(new Float32Array(a.count).fill((.26+index*.618034)%1),1));
 g.setAttribute('reefOcclusion',new T.Float32BufferAttribute(ao,1));
 g.computeBoundingBox();g.computeBoundingSphere();
 return g;
}

export function terrain(wreck?:TT.Mesh){
 const group=new T.Group();
 movingVolumes.length=decorVolumes.length=0;
 reefTiles.clear();
 rocks.forEach((s,i)=>{
  const g=rockMesh(s,i,19),mesh=new T.Mesh(g);
  mesh.userData.reef=true;mesh.userData.bounds=g.boundingBox;
  mesh.castShadow=mesh.receiveShadow=true;
  group.add(mesh);
 });
 if(wreck){wreck.userData.bounds=wreck.geometry.boundingBox;group.add(wreck);}
 swimObstacles.length=0;
 for(const mesh of group.children)swimObstacles.push(mesh.userData.bounds);
 group.updateMatrixWorld(true);tree.clear();tree.fromGraphNode(group);
 return group;
}

const ringStones:readonly [number,number,number,number,number,number][]=[
 [-4.3,-4.0,2.7,2.8,2.5,.4], [1.3,-6.0,3.3,2.0,2.2,-.2],
 [5.9,-2.0,2.3,3.2,2.9,1], [4.0,4.4,2.8,1.7,2.6,.5],
 [-2.6,5.9,2.5,2.1,2.3,-.4],
];
const splitStones:typeof ringStones=[
 [-4.8,-.9,2.8,3.1,3.4,-.4], [-5.6,4.0,2.2,1.35,2.6,.6],
 [4.8,1.2,2.65,2.7,3.75,-.5], [5.5,-4.0,2.35,1.75,2.5,.4],
];

const ridgeStones:typeof ringStones=[
 [-5.1,-2.0,3.4,2.55,2.35,.33], [.2,-3.2,3.1,3.35,2.65,-.42], [4.4,-.9,2.8,1.8,2.1,.28],
];
const outcropStones:typeof ringStones=[
 [-3.6,-1.8,3.45,2.8,2.8,.3], [.7,2.8,2.7,1.8,2.1,-.45], [5.25,-2.6,1.8,1.3,2.0,.6],
];
const layouts={ring:ringStones,split:splitStones,ridge:ridgeStones,outcrop:outcropStones};

export function reefRefuge(site:Oasis){
 const [u,v]=site.layout==='ring'?[-1.6,-2.0]:[-1.95,-.45];
 const c=Math.cos(site.turn),s=Math.sin(site.turn);
 const x=site.x+u*c-v*s,z=site.z+u*s+v*c;
 return rockField(x,floorAt(x,z)+.42,z)>.37?{x,z,turn:site.turn}:site;
}

type AttachmentKind='abalone'|'urchin'|'anemone';
export type ReefAttachment={kind:AttachmentKind;slot:number;point:TT.Vector3;normal:TT.Vector3;turn:number;size:number};

function reefAttachments(site:Oasis,solids:Solid[],pieces:TT.BufferGeometry[],material:TT.Material){
 const output:ReefAttachment[]=[];
 const ray=new T.Raycaster(),out=new T.Vector3();
 const specimens=pieces.map(geometry=>new T.Mesh(geometry,material));
 const {tx,tz}=site;
 const start=Math.floor(hash(tx+31,tz-81)*solids.length);
 for(const [patch,kind] of (['abalone','urchin','anemone'] as const).entries()){
  const current=hash(tx*19+patch,tz*23-29);
  if(current<.19&&patch!==start%3)continue;
  const count=kind==='urchin'?2+Number(current>.63):1+Number(current>.40);
  for(let i=0;i<count;i++){
   for(let attempt=0;attempt<6;attempt++){
    const index=(start+patch+Math.floor(attempt/3))%solids.length;
    const solid=solids[index];
    const inner=Math.atan2(site.z-solid.center.z,site.x-solid.center.x);
    const face=inner+(kind==='anemone'?Math.PI:0)+(attempt%3-1)*.49+(i-1)*.44;
    const height=(kind==='anemone'?.73:kind==='abalone'?.20:.045)+.08*(attempt%3);
    out.set(Math.cos(face),height,Math.sin(face)).normalize();
    ray.set(new T.Vector3().copy(solid.center).addScaledVector(out,10),out.clone().negate());
    const hit=ray.intersectObject(specimens[index],false)[0];
    if(!hit?.face)continue;
    const normal=(hit.normal??hit.face.normal).clone().normalize(),point=hit.point;
    if(point.y-floorAt(point.x,point.z)<.17||normal.y<(kind==='anemone'?.34:-.28)
      ||output.some(other=>other.point.distanceToSquared(point)<.27))continue;
    const front=point.clone().addScaledVector(normal,.23);
    if(rockField(front.x,front.y,front.z)<-.04)continue;
    const size=.75+.26*hash(tx*11+patch*7+i,tz-191);
    output.push({kind,slot:patch*5+i,point,normal,size,turn:face+i*.61});
    break;
   }
  }
 }
 return output;
}

export function makeOasisReef(tx:number,tz:number,material:TT.Material){
 const site=oasisForTile(tx,tz);
 if(!site)return;
 const c=Math.cos(site.turn),s=Math.sin(site.turn);
 const seed=(Math.imul(tx,173)^Math.imul(tz,283))>>>0;
 const layout=layouts[site.layout];
 const solids=layout.map(([x,z,w,h,depth,yaw],i)=>{
  const weathering=.77+.42*hash(tx*31+i,tz-417);
  return rockSolid(site.x+x*c-z*s,site.z+x*s+z*c,w,h*weathering,depth,yaw-site.turn,seed%91+i);
 });
 const pieces=solids.map((rock,i)=>rockMesh(rock,seed%97+i,8));
 const bounds=pieces.map(piece=>piece.boundingBox!);
 const geometry=mergeGeometries(pieces)!;
 geometry.computeBoundingBox();geometry.computeBoundingSphere();
 const mesh=new T.Mesh(geometry,material);
 mesh.castShadow=mesh.receiveShadow=true;
 mesh.name='oasis-reef';
 const id=reefKey(tx,tz);
 const tile:ReefTile={solids,mesh,bounds};
 reefTiles.set(id,tile);
 const attachments=reefAttachments(site,solids,pieces,material);
 pieces.forEach(piece=>piece.dispose());
 return {mesh,attachments,release:()=>{reefTiles.delete(id);tile.tree?.clear();geometry.dispose();}};
}
export function swimmerExtent(geometry:TT.BufferGeometry,stroke:number) {
 const sphere=geometry.boundingSphere!;
 return sphere.radius+sphere.center.length()+stroke;
}

function reefPassHeight(x:number,y:number,z:number,reach:number,halfHeight:number) {
 let height=y;
 const consider=(box:TT.Box3)=>{
  const roof=box.max.y+halfHeight+.09;
  if(roof<=y)return;
  const dx=Math.max(box.min.x-x,0,x-box.max.x);
  const dz=Math.max(box.min.z-z,0,z-box.max.z);
  const approach=4.5;
  if(Math.max(dx,dz)>=reach+approach)return;
  const distance=Math.hypot(dx,dz)-reach;
  const lift=1-T.MathUtils.smoothstep(distance,0,approach);
  height=Math.max(height,y+(roof-y)*lift);
 };
 for(const box of swimObstacles)consider(box);
 const range=reach+4.5;
 for(let tz=Math.floor((z-range)/tileSize);tz<=Math.floor((z+range)/tileSize);tz++)
  for(let tx=Math.floor((x-range)/tileSize);tx<=Math.floor((x+range)/tileSize);tx++)
   for(const box of reefTiles.get(reefKey(tx,tz))?.bounds??[])consider(box);
 return height;
}

export function steerAboveReef(position:TT.Vector3,yaw:number,reach:number,halfHeight=reach) {
 const {x,y,z}=position;
 position.y=reefPassHeight(x,y,z,reach,halfHeight);
 if(position.y<=y)return 0;
 // Pitch along the same smooth trajectory used to position the rendered swimmer.
 const dx=Math.cos(yaw)*.6,dz=-Math.sin(yaw)*.6;
 const ahead=reefPassHeight(x+dx,y,z+dz,reach,halfHeight);
 const behind=reefPassHeight(x-dx,y,z-dz,reach,halfHeight);
 return T.MathUtils.clamp(Math.atan2(ahead-behind,1.2),-.64,.64);
}
// Check the point after reef clearance. Forcing a ceiling clamp here could put
// an animal back into a rock, so a blocked pose is skipped instead.
export function swimmerBelowSurface(y:number, reach:number) {
 return y + reach < shallowSite.waterline - .22;
}
const floorTriangle = new T.Triangle();
const bedPoint = new T.Vector3();
function bedTriangles(p: TT.Vector3, visit: (triangle: TT.Triangle) => void) {
  const x = Math.floor(p.x / floorStep) * floorStep;
  const z = Math.ceil(p.z / floorStep) * floorStep;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const a = x + dx * floorStep, b = z + dz * floorStep;
      const d = floorStep, tri = floorTriangle;
      tri.a.set(a, bedVertex(a, b), b);
      tri.b.set(a + d, bedVertex(a + d, b), b);
      tri.c.set(a, bedVertex(a, b - d), b - d);
      visit(tri);
      tri.a.copy(tri.b);
      tri.b.set(a + d, bedVertex(a + d, b - d), b - d);
      visit(tri);
    }
  }
}
function resolveBed(p: TT.Vector3, radius: number) {
  if (p.y > floorAt(p.x, p.z) + radius + .7) return;
  bedTriangles(p, tri => {
    tri.closestPointToPoint(p, bedPoint);
    const distance = bedPoint.distanceTo(p);
    if (distance < radius && distance > 1e-8)
      p.addScaledVector(bedPoint.sub(p), -(radius - distance + .001) / distance);
  });
}
function staticResolve(p:TT.Vector3,r:number){p.y=Math.max(p.y,floorAt(p.x,p.z)+r+.07);resolveBed(p,r);let d=rockField(p.x,p.y,p.z);if(d<.04){const e=.005;gradient.set(rockField(p.x+e,p.y,p.z)-rockField(p.x-e,p.y,p.z),rockField(p.x,p.y+e,p.z)-rockField(p.x,p.y-e,p.z),rockField(p.x,p.y,p.z+e)-rockField(p.x,p.y,p.z-e)).normalize();p.addScaledVector(gradient,Math.max(.05,r-d));}
 probe.center.copy(p);probe.radius=r;triangles.length=0;sphereTriangles();
 // Use true closest-point distance for faces, edges AND corners. No Octree triangleSphereIntersect approximation.
 for(const tri of triangles){tri.closestPointToPoint(p,closest);const dist=closest.distanceTo(p);if(dist<r&&dist>1e-8){axis.subVectors(p,closest).multiplyScalar(1/dist);p.addScaledVector(axis,r-dist+.0005);}}
 p.y=Math.max(p.y,floorAt(p.x,p.z)+r+.07);resolveBed(p,r);
}
function animalResolve(p:TT.Vector3,r:number){
 for(const v of movingVolumes){
  if(v.object&&!v.object.visible)continue;
  const orientation=v.rotation??animalYaw.setFromAxisAngle(animalUp,v.yaw??0);
  point.subVectors(p,v.center).applyQuaternion(animalInverse.copy(orientation).invert());
  closest.copy(point).clamp(axis.copy(v.half).negate(),v.half);
  gradient.subVectors(point,closest);
  let d=gradient.length();
  if(d>=r+.08)continue;
  if(d<1e-7){
   const gaps=[v.half.x-Math.abs(point.x),v.half.y-Math.abs(point.y),v.half.z-Math.abs(point.z)];
   const k=gaps.indexOf(Math.min(...gaps));
   gradient.set(0,0,0).setComponent(k,point.getComponent(k)>=0?1:-1);
   d=-gaps[k];
  }else gradient.multiplyScalar(1/d);
  point.addScaledVector(gradient,r+.08-d);
  p.copy(point.applyQuaternion(orientation).add(v.center));
 }
 for(const v of decorVolumes){
  axis.subVectors(p,v.center);
  const d=axis.length(),rr=r+v.radius;
  if(d<rr&&d>1e-6)p.addScaledVector(axis,(rr-d)/d);
 }
}

export function collide(p:[number,number,number],previous:[number,number,number]=p,maxHeight=7){cursor.set(...previous);point.set(p[0],Math.min(maxHeight,p[1]),p[2]);const n=Math.max(1,Math.ceil(cursor.distanceTo(point)/.12));delta.subVectors(point,cursor).multiplyScalar(1/n);for(let step=0;step<n;step++){cursor.add(delta);for(let k=0;k<4;k++){animalResolve(cursor,.95);staticResolve(cursor,.95);}}p[0]=cursor.x;p[1]=cursor.y;p[2]=cursor.z;}
export function meshClearance(p:[number,number,number],r=.94){probe.center.set(...p);probe.radius=r;triangles.length=0;sphereTriangles();let depth=0;if(p[1]<floorAt(p[0],p[2])+r+.7)bedTriangles(probe.center,tri=>{tri.closestPointToPoint(probe.center,bedPoint);depth=Math.max(depth,r-bedPoint.distanceTo(probe.center));});for(const tri of triangles){tri.closestPointToPoint(probe.center,closest);depth=Math.max(depth,r-closest.distanceTo(probe.center));}return Math.max(depth,0);}

function sphereTriangles(){
 tree.getSphereTriangles(probe,triangles);
 const {x,z}=probe.center,r=probe.radius;
 for(let tz=Math.floor((z-r)/tileSize);tz<=Math.floor((z+r)/tileSize);tz++){
  for(let tx=Math.floor((x-r)/tileSize);tx<=Math.floor((x+r)/tileSize);tx++){
   const tile=reefTiles.get(reefKey(tx,tz));
   if(tile?.bounds.some(box=>box.intersectsSphere(probe)))collisionTree(tile).getSphereTriangles(probe,triangles);
  }
 }
}

const captureRay=new T.Ray();
export function blocksCaptureView(source:[number,number,number], target:[number,number,number]){
 const [x,y,z]=source,[tx,ty,tz]=target;
 const length=Math.hypot(tx-x,ty-y,tz-z);
 if(length<.001)return false;
 for(const t of [.25,.5,.75]){
  if(floorAt(x+(tx-x)*t,z+(tz-z)*t)>y+(ty-y)*t)return true;
 }
 captureRay.origin.set(x,y,z);
 captureRay.direction.set((tx-x)/length,(ty-y)/length,(tz-z)/length);
 const limit=length-.08;
 const hit=tree.rayIntersect(captureRay);
 if(hit&&hit.distance<limit)return true;
 for(let iz=Math.floor(Math.min(z,tz)/tileSize);iz<=Math.floor(Math.max(z,tz)/tileSize);iz++){
  for(let ix=Math.floor(Math.min(x,tx)/tileSize);ix<=Math.floor(Math.max(x,tx)/tileSize);ix++){
   const tile=reefTiles.get(reefKey(ix,iz));
   if(!tile?.bounds.some(box=>captureRay.intersectsBox(box)))continue;
   const result=collisionTree(tile).rayIntersect(captureRay);
   if(result&&result.distance<limit)return true;
  }
 }
 return false;
}
