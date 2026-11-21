export type V3 = [number, number, number];
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const length = (v: V3) => Math.sqrt(v[0]*v[0]+v[1]*v[1]+v[2]*v[2]);
export const sub = (a: V3,b: V3): V3 => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const norm = (v: V3): V3 => {const l=length(v)||1;return [v[0]/l,v[1]/l,v[2]/l];};
export const dot = (a: V3,b: V3) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross = (a: V3,b: V3): V3 => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function rng(seed=7419) {return () => {seed|=0;seed=seed+0x6D2B79F5|0;let n=Math.imul(seed^seed>>>15,1|seed);n^=n+Math.imul(n^n>>>7,61|n);return ((n^n>>>14)>>>0)/4294967296;};}
export function perspective(out: Float32Array,fov: number,aspect: number,near=.15,far=160) {
 out.fill(0);const f=1/Math.tan(fov/2);out[0]=f/aspect;out[5]=f;out[10]=(far+near)/(near-far);out[11]=-1;out[14]=2*far*near/(near-far);
}
export function view(out: Float32Array,p: V3,yaw: number,pitch: number) {
 const f: V3=[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)];
 const r=norm(cross(f,[0,1,0])),u=cross(r,f);
 out.set([r[0],u[0],-f[0],0,r[1],u[1],-f[1],0,r[2],u[2],-f[2],0,-dot(r,p),-dot(u,p),dot(f,p),1]);
}
export function model(out: Float32Array,p: V3,yaw=0,scale=1) {const c=Math.cos(yaw)*scale,s=Math.sin(yaw)*scale;out.set([c,0,-s,0,0,scale,0,0,s,0,c,0,p[0],p[1],p[2],1]);}
export function multiply(out: Float32Array,a: Float32Array,b: Float32Array) {for(let col=0;col<4;col++)for(let row=0;row<4;row++)out[col*4+row]=a[row]*b[col*4]+a[4+row]*b[col*4+1]+a[8+row]*b[col*4+2]+a[12+row]*b[col*4+3];}
export function project(p: V3,m: Float32Array): V3 {const w=m[3]*p[0]+m[7]*p[1]+m[11]*p[2]+m[15];return [(m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12])/w,(m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13])/w,w];}
// Raised reef banks leave a broad, continuous sand channel. Shared by rendering and collision.
export const floorAt = (x: number,z: number) => -7-Math.max(0,-z)*.035+Math.sin(x*.22+z*.08)*.55+Math.sin(x*.54-z*.13)*.19
 +Math.max(0,Math.min(1,(Math.abs(x)-5.6)/6.5))* (4.1+Math.sin(z*.095+x*.13)*1.1);
