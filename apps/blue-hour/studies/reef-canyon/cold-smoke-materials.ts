/* Adapted from Cold Smoke by Huisky. Source commit d659e6b5fef32733ec35afae65737e10ee8f0f21.
 * src/00_util.js hash helpers, src/04_terrain.js makeNoiseTextures and strataAt,
 * src/03_course.js C.strata. Rendering adapter and underwater scale are local changes.
MIT License

Copyright (c) 2026 Huisky

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
interface Desc{w:number;h:number;data:Uint8Array;mips?:boolean;[k:string]:unknown}
interface Adapter{texture(d:Desc):TT.Texture;genMips(t:TT.Texture):void}
const Tex:Record<string,TT.Texture>={};
const TAU=Math.PI*2;
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
function hashU(x:number) { x = x >>> 0; x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0; x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0; x ^= x >>> 16; return x >>> 0; }
function hash2U(x:number, y:number) { return hashU((x | 0) + Math.imul(hashU(y | 0), 0x9e3779b1) | 0); }
function hash3U(x:number, y:number, z:number) { return hashU((x | 0) + Math.imul(hash2U(y, z), 0x9e3779b1) | 0); }
const U2F = 1 / 4294967296;
const hash1 = (x:number) => hashU(x) * U2F;
const hash2 = (x:number, y:number) => hash2U(x, y) * U2F;
const hash3 = (x:number, y:number, z:number) => hash3U(x, y, z) * U2F;

function makeNoiseTextures(gfx:Adapter) {
  // tNoise: 256^2 white noise; G = R shifted by (37,17) so one bilinear fetch yields two z-slices of 3D value noise
  { const n = 256, d = new Uint8Array(n * n * 4), r = new Uint8Array(n * n), b = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) { r[i] = hashU(i * 2 + 1) >>> 24; b[i] = hashU(i * 2 + 0x9e3779) >>> 24; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, j = ((y + 17) & 255) * n + ((x + 37) & 255); d[i * 4] = r[i]; d[i * 4 + 1] = r[j]; d[i * 4 + 2] = b[i]; d[i * 4 + 3] = b[j]; }
    Tex.noise = gfx.texture({ w: n, h: n, format: 'rgba8', wrap: 'repeat', filter: 'linear', data: d }); }
  Tex.black = gfx.texture({ w: 1, h: 1, format: 'rgba8', wrap: 'clamp', filter: 'linear', data: new Uint8Array([0, 0, 0, 0]) });
  // tDetail: 512^2 tiling fbm height (B) with its slopes (R,G) and per-texel white noise (A); mipmapped
  { const n = 512, h = new Float32Array(n * n), d = new Uint8Array(n * n * 4);
    const oct = [[6, 1.0], [12, 0.5], [24, 0.27], [48, 0.15], [96, 0.085], [192, 0.05]];
    for (let o = 0; o < oct.length; o++) {
      const P = oct[o][0], amp = oct[o][1], lat = new Float32Array(P * P); for (let i = 0; i < P * P; i++) lat[i] = hash2(i, 977 + o) * 2 - 1;
      for (let y = 0; y < n; y++) { const fy = y * P / n, iy = Math.floor(fy), ty = fy - iy, uy = ty * ty * ty * (ty * (ty * 6 - 15) + 10), y0 = (iy % P) * P, y1 = ((iy + 1) % P) * P;
        for (let x = 0; x < n; x++) { const fx = x * P / n, ix = Math.floor(fx), tx = fx - ix, ux = tx * tx * tx * (tx * (tx * 6 - 15) + 10), x0 = ix % P, x1 = (ix + 1) % P;
          h[y * n + x] += amp * lerp(lerp(lat[y0 + x0], lat[y0 + x1], ux), lerp(lat[y1 + x0], lat[y1 + x1], ux), uy); } }
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, gx = (h[y * n + ((x + 1) & 511)] - h[y * n + ((x + 511) & 511)]) * 0.5 * n / 48, gy = (h[((y + 1) & 511) * n + x] - h[((y + 511) & 511) * n + x]) * 0.5 * n / 48;
      d[i * 4] = clamp(128 + gx * 127, 0, 255); d[i * 4 + 1] = clamp(128 + gy * 127, 0, 255); d[i * 4 + 2] = clamp(128 + h[i] * 110, 0, 255); d[i * 4 + 3] = hashU(i + 31337) >>> 24;
    }
    Tex.detail = gfx.texture({ w: n, h: n, format: 'rgba8', wrap: 'repeat', filter: 'linear', mips: true, data: d }); gfx.genMips(Tex.detail); }
}

export function strataAt(x:number,y:number,z:number) {
    const k = TAU / 1024;
    const u = y / 64 + 0.84 * Math.sin(k * (x + z) + 1.1 * Math.sin(k * (x - z) + 0.7)) + 0.32 * Math.sin(2 * k * x + 1.7 * Math.sin(k * z)) + 0.20 * Math.sin(3 * k * z + 1.3 * Math.sin(k * x) + 1.1) + 0.09 * Math.sin(4 * k * (x - z) + 2.0 * Math.sin(k * (x + z)));
    const ph = 2.1 * Math.sin(k * (x - z) + 0.4) + 1.3 * Math.sin(2 * k * z + 1.1 * Math.sin(k * x));
    return u + 0.22 * Math.sin(1.9634954 * u + 1.7 + ph) + 0.035 * Math.sin(5.1050881 * u + 0.6 - 0.8 * ph);
  }

export const strataGLSL=`
float strataAt(vec2 p, float y) {
  float k = 0.0061359232;
  float u = y / 64.0 + 0.84 * sin(k * (p.x + p.y) + 1.1 * sin(k * (p.x - p.y) + 0.7)) + 0.32 * sin(2.0 * k * p.x + 1.7 * sin(k * p.y)) + 0.20 * sin(3.0 * k * p.y + 1.3 * sin(k * p.x) + 1.1) + 0.09 * sin(4.0 * k * (p.x - p.y) + 2.0 * sin(k * (p.x + p.y)));
  float ph = 2.1 * sin(k * (p.x - p.y) + 0.4) + 1.3 * sin(2.0 * k * p.y + 1.1 * sin(k * p.x));
  return u + 0.22 * sin(1.9634954 * u + 1.7 + ph) + 0.035 * sin(5.1050881 * u + 0.6 - 0.8 * ph);
}
`;
export function coldSmokeTextures(){makeNoiseTextures({texture(d){const t=new T.DataTexture(d.data,d.w,d.h,T.RGBAFormat);t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=d.mips?T.LinearMipmapLinearFilter:T.LinearFilter;t.generateMipmaps=!!d.mips;t.colorSpace=T.NoColorSpace;t.needsUpdate=true;return t;},genMips(t){t.generateMipmaps=true;t.needsUpdate=true;}});return Tex;}
