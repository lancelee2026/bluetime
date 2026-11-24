import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';

export const tileSize = 32;
export const floorStep = 1;
const cells = tileSize / floorStep;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function hash(x: number, z: number) {
  let n = Math.imul(x, 374761393) ^ Math.imul(z, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function field(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const u = x - ix, v = z - iz;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return mix(mix(hash(ix, iz), hash(ix + 1, iz), a),
    mix(hash(ix, iz + 1), hash(ix + 1, iz + 1), a), b);
}

export const shallowSite = { x: 0.8, z: 38, waterline: 9 } as const;
export type ReefLayout='spur'|'split'|'ridge'|'outcrop';
export type Oasis = {tx:number;tz:number;x:number;z:number;turn:number;layout:ReefLayout;den:boolean;dolphins:boolean};
export function authoredWaters(x:number,z:number){
  return Math.abs(x)<47&&z>-126&&z<63;
}

export function oasisForTile(tx:number,tz:number):Oasis|undefined {
  // One persistent reef in each 64 m region. Secondary outcrops follow rockier ground.
  const gx=Math.floor(tx/2),gz=Math.floor(tz/2);
  const primary=Math.floor(hash(gx-713,gz+391)*4);
  const quadrant=(tx-2*gx)+2*(tz-2*gz);
  if(quadrant!==primary&&hash(tx+337,tz-49)>.12+.35*field(tx*.29,tz*.29))return;
  const x=tx*tileSize+12+8*hash(tx+801,tz-495);
  const z=tz*tileSize+12+8*hash(tx-907,tz+331);
  if(authoredWaters(x,z))return;
  const shape=hash(tx-231,tz+808);
  const layout:ReefLayout=shape<.17?'spur':shape<.39?'split':shape<.73?'ridge':'outcrop';
  return {tx,tz,x,z,turn:hash(tx+507,tz+683)*Math.PI*2,layout,
    den:(layout==='spur'||layout==='split')&&hash(tx+192,tz+731)<.21,dolphins:hash(tx+316,tz-937)<.58};
}

export function nearestOasis(x:number,z:number,accept:(site:Oasis)=>boolean){
  const tx=Math.floor(x/tileSize),tz=Math.floor(z/tileSize);
  let nearest:Oasis|undefined,distance=Infinity;
  for(let dz=-2;dz<=2;dz++)for(let dx=-2;dx<=2;dx++){
    const site=oasisForTile(tx+dx,tz+dz);
    if(!site||!accept(site))continue;
    const d=(site.x-x)**2+(site.z-z)**2;
    if(d<distance){nearest=site;distance=d;}
  }
  return nearest;
}

export function shoreEntry(): {pos:[number,number,number];yaw:number;pitch:number} {
  return {pos:[shallowSite.x-.12,shallowSite.waterline-.47,shallowSite.z+3.3],yaw:0,pitch:-.18};
}

export function bedVertex(x: number, z: number) {
  const shelves = field(x * .029 + 8.6, z * .031 - 3.4);
  const dunes = field(x * .102, z * .094);
  const gravel = field(x * .28 - 6.2, z * .31 + 4.3);
  const ridge = Math.sin(x * .22 + z * .15 + 2.2 * dunes);
  const deep = -15.1 + (shelves - .5) * 6.5 + (dunes - .5) * 2.7
    + (gravel - .5) * .46 + ridge * .44;
  const distance = Math.hypot(x-shallowSite.x, z-shallowSite.z);
  if (distance >= 20) return deep;
  const falloff = Math.max(0, (distance - 8.8) / 11.2);
  const shelf = 5.94 + (dunes - .5) * .40 + (gravel - .5) * .21 + ridge * .10;
  return mix(shelf, deep, T.MathUtils.smootherstep(falloff, 0, 1));
}

export function bedHeight(x: number, z: number) {
  const i = Math.floor(x / floorStep) * floorStep;
  const j = Math.ceil(z / floorStep) * floorStep;
  const u = (x - i) / floorStep, v = (j - z) / floorStep;
  const a = bedVertex(i, j), b = bedVertex(i + floorStep, j);
  const c = bedVertex(i, j - floorStep), d = bedVertex(i + floorStep, j - floorStep);
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

export function bedTile(tx: number, tz: number) {
  const p: number[] = [], n: number[] = [], ao: number[] = [], uv: number[] = [], indices: number[] = [];
  const normal = new T.Vector3(), stride = cells + 1;
  // Sample a one-cell border too, so neighbors compute the same edge normals.
  const haloSize = stride + 2;
  const heights = new Float32Array(haloSize * haloSize);
  const originX = tx * tileSize, originZ = (tz + 1) * tileSize;
  for (let row = 0; row < haloSize; row++) {
    for (let col = 0; col < haloSize; col++) {
      heights[row * haloSize + col] = bedVertex(originX + (col - 1) * floorStep, originZ - (row - 1) * floorStep);
    }
  }
  for (let j = 0; j <= cells; j++) {
    for (let i = 0; i <= cells; i++) {
      const x = originX + i * floorStep, z = originZ - j * floorStep;
      const h = (j + 1) * haloSize + i + 1;
      p.push(x, heights[h], z);
      const dx = heights[h - 1] - heights[h + 1];
      const dz = heights[h + haloSize] - heights[h - haloSize];
      normal.set(dx, 2 * floorStep, dz).normalize();
      n.push(normal.x, normal.y, normal.z);
      uv.push(x * .16, z * .16);
      ao.push(.83 + field(x * .16, z * .16) * .17);
      if (i < cells && j < cells) {
        const a = j * stride + i, b = a + 1, c = a + stride;
        indices.push(a, b, c, b, c + 1, c);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('reefOcclusion', new T.Float32BufferAttribute(ao, 1));
  g.setIndex(indices);
  return g;
}

type Sector = { x: number; z: number; group: TT.Group; release: () => void };
const key = (x: number, z: number) => x + ':' + z;
export class OceanTiles {
  private tiles = new Map<string, Sector>();
  private lastX = Infinity;
  private lastZ = Infinity;
  private pending: { x: number; z: number }[] = [];

  constructor(
    private readonly scene: TT.Object3D,
    private readonly create: (x: number, z: number) => Omit<Sector, 'x' | 'z'>,
  ) {}

  get loaded() { return this.tiles.size; }
  get queued() { return this.pending.length; }

  update(worldX: number, worldZ: number) {
    const x = Math.floor(worldX / tileSize), z = Math.floor(worldZ / tileSize);
    let budget=2;
    if (x !== this.lastX || z !== this.lastZ) {
      for (const [id, sector] of this.tiles) {
        if (Math.max(Math.abs(sector.x - x), Math.abs(sector.z - z)) <= 3) continue;
        this.scene.remove(sector.group);
        sector.release();
        this.tiles.delete(id);
      }
      this.pending = [];
      for (let dz = -3; dz <= 3; dz++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (!this.tiles.has(key(x + dx, z + dz))) this.pending.push({ x: x + dx, z: z + dz });
        }
      }
      this.pending.sort((a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - (b.x - x) ** 2 - (b.z - z) ** 2);
      const first = !Number.isFinite(this.lastX);
      this.lastX = x;
      this.lastZ = z;
      // Prepare the visible surroundings on entry/return. At ordinary speed the camera
      // reaches a tile long after it was queued three tiles ahead of the local boundary.
      if(first||this.pending.length>30)budget=49;
    }
    this.fill(budget);
    for(const sector of this.tiles.values()){
      const dx=Math.max(sector.x*tileSize-worldX,0,worldX-(sector.x+1)*tileSize);
      const dz=Math.max(sector.z*tileSize-worldZ,0,worldZ-(sector.z+1)*tileSize);
      sector.group.visible=dx*dx+dz*dz<64*64;
    }
  }

  private fill(budget: number) {
    while (budget-- > 0 && this.pending.length) {
      const { x, z } = this.pending.shift()!;
      const sector = { x, z, ...this.create(x, z) };
      this.scene.add(sector.group);
      this.tiles.set(key(x, z), sector);
    }
  }

  dispose() {
    for (const { group, release } of this.tiles.values()) {
      this.scene.remove(group);
      release();
    }
    this.tiles.clear();
    this.pending = [];
    this.lastX = this.lastZ = Infinity;
  }
}

export type HabitatKind = 'kelp' | 'seagrass' | 'grooved' | 'branching';
export interface HabitatPlant {
  slot?:number;
  x: number;
  z: number;
  scale: number;
  turn: number;
  kind: HabitatKind;
  variety: number;
}

// Candidate patches share a band of substrate. Old collectible slots stay stable when a patch is bare.
export function sectorPlants(tx: number, tz: number): HabitatPlant[] {
  const plants: HabitatPlant[] = [];
  let slot=0;
  const mainBank=Math.floor(hash(tx+185,tz-288)*4);
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 2; col++) {
      const gx = tx * 2 + col, gz = tz * 2 + row;
      const sample = (salt: number) => hash(gx * 37 + salt * 17 + 84, gz * 41 - salt * 23);
      const cx = gx * 16 + 4.9 + 6.2 * sample(1);
      const cz = gz * 16 + 4.8 + 6.4 * sample(2);
      const current = field(gx * .34 + 6.3, gz * .34 - 8.5);
      const heading = sample(3) * Math.PI * 2;
      const ridge = current < .44;
      const larger = current > .58;
      const add = (kind: HabitatKind, offset: number, radius: number, scale: number, salt: number) => {
        const id=slot++;
        const gravel=field(cx*.038+8.2,cz*.035-7.5);
        if(!authoredWaters(cx,cz)&&row*2+col!==mainBank && (kind==='seagrass'?gravel>.68:gravel<.60))return;
        const yaw = heading + offset + (sample(salt+4)-.5)*.69;
        plants.push({
          slot:id,kind, x: cx + Math.cos(yaw) * radius, z: cz + Math.sin(yaw) * radius,
          scale, turn: sample(salt) * Math.PI * 2, variety: Math.floor(sample(salt + 1) * 3),
        });
      };
      add('kelp', 0, .5, (ridge ? .59 : .76) + sample(4) * .34, 11);
      add(ridge ? 'grooved' : 'branching', 2.3, 2.6, .57 + sample(5) * .32, 13);
      add('seagrass', -1.2, 3, 1.28 + sample(6) * .65, 15);
      if (ridge) add('branching', -.05, 3.8, .59 + sample(7) * .30, 17);
      if (larger) add('kelp', 2.9, 4.25, .50 + sample(7) * .29, 17);
      add('seagrass', -.35, 4.25, (larger ? .98 : 1.20) + sample(8) * .47, 19);
    }
  }
  const fringe: ReadonlyArray<readonly [number, number, HabitatKind, number]> = [
    [-1.33,1.25,'seagrass',1.19], [1.58,1.72,'seagrass',1.23], [-1.84,-.1,'seagrass',1.41],
    [-2.8,1.1,'seagrass',1.32], [-1.9,-1.3,'seagrass',1.1], [-3.3,-3.8,'kelp',.83],
    [-2.7,-4.6,'grooved',.57], [-1.6,-6.3,'seagrass',1.45], [2.8,1.4,'seagrass',1.19],
    [3.15,-.75,'seagrass',1.4], [2.4,-3.7,'seagrass',1.18], [3.3,-4.2,'kelp',.93],
    [3,-6.0,'branching',.59], [-4.4,-2.5,'seagrass',1.25], [5.2,-3.9,'seagrass',1.5],
    [.8,-7.8,'seagrass',1.6], [4.1,.35,'seagrass',1.05], [-2.4,-6.9,'kelp',.84],
  ];
  fringe.forEach(([dx,dz,kind,scale],i)=>{
    const x=shallowSite.x+dx,z=shallowSite.z+dz;
    if(Math.floor(x/tileSize)===tx&&Math.floor(z/tileSize)===tz)
      plants.push({slot:slot++,x,z,kind,scale,turn:i*1.74,variety:i%3});
  });
  const oasis=oasisForTile(tx,tz);
  if(oasis){
    for(let i=0;i<5;i++){
      const bank=i<3?-.85:1.63;
      const yaw=oasis.turn+bank+.66*hash(tx*11+i,tz+453);
      const radius=6.7+3.2*hash(tx+i*13,tz-765);
      plants.push({slot:slot++,x:oasis.x+radius*Math.cos(yaw),z:oasis.z+radius*Math.sin(yaw),
        kind:i%2===0?'kelp':'branching',scale:i%2===0?1.2:.88,turn:yaw,variety:i%3});
    }
  }
  return plants;
}
