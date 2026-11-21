import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import type { View } from './engine';
import { shallowSite } from './open-water';
import { blocksCaptureView, floorAt } from './landscape';
import { rigCrab, rigScallop, scallopValves } from './shore-models';
import { Sediment } from './sediment';
import { names, type Catch, type CatchKind } from './catch-log';

type Sighting = Catch & { screen: [number, number]; settled: boolean; fled:boolean };
type CaptureView = {
  bonuses: Record<CatchKind, boolean>;
  project: (point: [number, number, number]) => [number, number, number];
};
type Animal = {
  id: string;
  kind: CatchKind;
  group: TT.Group;
  shell?: ReturnType<typeof rigScallop>['pose'];
  stride?: ReturnType<typeof rigCrab>['stride'];
  moveYaw: number;
  baseYaw: number;
  lastPose: number;
  fleeing: boolean;
  alerted: boolean;
  origin: TT.Vector3;
  from: TT.Vector3;
  to: TT.Vector3;
  restYaw: number;
  start: number;
  until: number;
  collected: boolean;
  collectedAt?: number;
  appearingAt?: number;
  size: number;
};

const placements: ReadonlyArray<readonly [string, CatchKind, number, number, number, number]> = [
  ['c1', 'crab', -.12, .28, .90, 2.90],
  ['s1', 'scallop', 1.65, -1.3, .90, .38],
  ['c2', 'crab', -3.0, -2.4, .83, 2.35],
  ['s2', 'scallop', 4.7, 2.0, .82, -.40],
  ['s3', 'scallop', -5.0, 1.5, .76, .80],
  ['c3', 'crab', 4.5, -4.5, .95, 1.30],
  ['c4', 'crab', -3.9, 4.35, .76, 1.05],
  ['c5', 'crab', 3.6, .5, .86, -2.10],
  ['s4', 'scallop', -1.55, 2.35, .79, -.34],
  ['s5', 'scallop', 2.65, 4.85, .83, 1.67],
  ['s6', 'scallop', 5.7, -.8, .87, 2.2],
  ['s7', 'scallop', -2.0, -4.0, .79, 1.07],
];

export class ShallowLife {
  readonly group = new T.Group();
  private readonly animals: Animal[] = [];
  private readonly origin = new T.Vector3();
  private active?: { animal: Animal; sighting: Sighting };
  private footTime = 0;
  private geometries: TT.BufferGeometry[] = [];
  escapes = 0;
  lastEscape = '';
  lastFled?: string;
  lastCaught?: string;
  private readonly pathOffsets = [0, .46, -.46, .91, -.91, 1.44, -1.44, 2.15, -2.15];
  escapeSample?: {id: string; kind: CatchKind; x: number; y: number; z: number; pitch: number; gape: number};
  get sedimentBursts() { return this.sediment.emitted; }

  constructor(scene: TT.Object3D, crab: TT.BufferGeometry, crabMaterial: TT.MeshStandardMaterial,
    shell: TT.BufferGeometry, shellMaterial: TT.Material, mantleMaterial: TT.Material,
    private readonly sediment: Sediment) {
    scene.add(this.group);
    const valve = scallopValves(shell);
    const ligament = new T.CapsuleGeometry(.012, .12, 4, 10);
    const mantle = new T.SphereGeometry(1, 28, 12);
    this.geometries.push(valve, ligament, mantle);

    placements.forEach(([id, kind, dx, dz, size, yaw]) => {
      const group = new T.Group();
      group.rotation.y = yaw;
      group.scale.setScalar(size);
      const x = shallowSite.x + dx, z = shallowSite.z + dz;
      const origin = new T.Vector3(x, floorAt(x, z), z);
      const animal: Animal = { id, kind, group, origin, from: origin.clone(), to: origin.clone(),
        start: -9, until: -9, collected: false, restYaw: yaw, size, moveYaw: yaw, baseYaw: yaw,
        lastPose: -1, fleeing: false, alerted: false };
      if (kind === 'crab') {
        const rig = rigCrab(crab, crabMaterial);
        this.geometries.push(...rig.geometries);
        group.add(rig.mesh);
        animal.stride = rig.stride;
      } else {
        const rig = rigScallop(valve, ligament, mantle, shellMaterial, mantleMaterial);
        group.add(rig.body);
        animal.shell = rig.pose;
      }
      this.animals.push(animal);
      this.group.add(group);
    });
    this.reset();
  }

  reset(previouslyCaught: readonly string[] = [], time?: number) {
    this.active = undefined;
    this.footTime = -1;
    this.escapes = 0;
    this.lastEscape = '';
    this.sediment.clear();
    for (const animal of this.animals) {
      const wasCollected=animal.collected;
      animal.collected = previouslyCaught.includes(animal.id);
      animal.collectedAt = undefined;
      animal.appearingAt = time !== undefined && wasCollected && !animal.collected
        ? time + .24 + Number(animal.id[1]) * .11 : undefined;
      animal.group.scale.setScalar(animal.appearingAt === undefined ? animal.size : 0);
      animal.group.visible = !animal.collected && animal.appearingAt === undefined;
      if(time===undefined || wasCollected){
        animal.group.position.copy(animal.origin);
        animal.group.rotation.y = animal.restYaw;
        animal.start = animal.until = -9;
        animal.stride?.(0, 0, 1);
        animal.shell?.(0, .018);
        animal.alerted = animal.fleeing = false;
      }
    }
  }

  update(time: number, view: View, speed: number, captureView: CaptureView) {
    const [x,y,z] = view.pos;
    this.group.visible = Math.hypot(x-shallowSite.x, z-shallowSite.z) < 24;
    this.active = undefined;
    this.escapeSample = undefined;
    if (!this.group.visible) return;
    const floor = floorAt(x,z);
    const under = y < shallowSite.waterline - .06;
    if (under && speed > .92 && y-floor < 1.34 && time > this.footTime+.38) {
      this.footTime = time;
      this.sediment.disturb(this.origin.set(x-.39*Math.sin(view.yaw),floor+.06,z+.39*Math.cos(view.yaw)),time,10,
        view.yaw+1.9);
    }
    let best = Infinity;
    for (const animal of this.animals) {
      if (animal.collected) {
        if (animal.collectedAt !== undefined) {
          const u = Math.min(1, (time - animal.collectedAt) / .28);
          animal.group.scale.setScalar(animal.size * (1 - u * u));
          if (u >= 1) {
            animal.collectedAt = undefined;
            animal.group.visible = false;
          }
        }
        continue;
      }
      if(animal.appearingAt!==undefined){
        const u=T.MathUtils.smoothstep(time,animal.appearingAt,animal.appearingAt+.45);
        animal.group.visible=u>0;
        animal.group.scale.setScalar(animal.size*u);
        if(u<1)continue;
        animal.appearingAt=undefined;
      }
      const reward = captureView.bonuses[animal.kind];
      const p = animal.group.position;
      const crab = animal.kind === 'crab';
      const elapsed = time - animal.start;
      const progress = Math.min(1, elapsed / (crab ? 1.19 : 1.58));
      const moving = animal.start >= 0 && progress < 1;
      if (animal.start >= 0) {
        const stroke = elapsed * 3.5;
        const pulse = Math.min(1, progress + Math.sin(stroke * Math.PI * 2) * .019 * Math.sin(progress * Math.PI));
        p.lerpVectors(animal.from, animal.to, crab ? 1 - (1 - progress)**2 : pulse);
      } else p.copy(animal.origin);
      const lift = !crab && moving ? Math.sin(progress * Math.PI)**1.4 * .47 : 0;
      p.y = floorAt(p.x, p.z) + lift;
      if (moving) {
        const turn = Math.atan2(Math.sin(animal.moveYaw-animal.baseYaw),Math.cos(animal.moveYaw-animal.baseYaw));
        animal.group.rotation.y=animal.baseYaw+turn*T.MathUtils.smoothstep(progress,0,.24);
      }
      const distance = Math.hypot(x-p.x,y-p.y-.12,z-p.z);
      if (animal.stride && distance < 8 && time-animal.lastPose > (moving ? .026 : .055)) {
        animal.lastPose = time;
        const yaw=animal.group.rotation.y, scale=animal.size, c=Math.cos(yaw)*scale, s=Math.sin(yaw)*scale;
        animal.stride(moving ? elapsed : time+animal.restYaw, moving ? 1-progress*.4 : .055,
          Math.cos(animal.moveYaw-animal.baseYaw) >= 0 ? 1 : -1,
          (x,z)=>(floorAt(p.x+x*c+z*s,p.z-x*s+z*c)-p.y)/scale);
      }
      let pitch = 0, gape = 0;
      if (animal.shell) {
        const envelope = moving ? T.MathUtils.smoothstep(progress,0,.16)*(1-T.MathUtils.smoothstep(progress,.68,1)) : 0;
        const cycle = elapsed * 3.5 % 1;
        // Open gradually, snap shut, then glide on the jet with the hinge trailing.
        const clap = T.MathUtils.smoothstep(cycle,0,.54)*(1-T.MathUtils.smoothstep(cycle,.59,.79));
        pitch = envelope * (.43 + .11 * clap);
        gape = .018 + .025 * Math.pow(.5+.5*Math.sin(time*1.7+animal.restYaw),3)
          + (moving ? envelope * clap * .46 : 0);
        animal.shell(pitch, gape);
      }
      if (moving) {
        this.escapeSample = {id:animal.id,kind:animal.kind,x:p.x,y:p.y,z:p.z,pitch,gape};
      } else if (animal.fleeing) {
        animal.fleeing = false;
        this.sediment.disturb(this.origin.set(p.x,p.y+.045,p.z),time,crab?9:15);
      }
      if (!under || distance > 3.15) continue;
      const [sx,sy,depth] = captureView.project([p.x,p.y+.13,p.z]);
      const seen = depth > .12 && Math.abs(sx) < .90 && Math.abs(sy) < .89;
      if (!seen && distance > 1.7) continue;
      const point: [number, number, number] = [p.x, p.y+.13, p.z];
      if (blocksCaptureView(view.pos, point)) continue;
      if (!moving && time > animal.until && distance < (crab ? 1.72 : 1.58)
        && (speed > (crab && reward ? 1.32 : .94) || distance < .89)) {
        this.flee(animal, x, z, time, crab);
        continue;
      }
      const reach = reward && !crab ? 3.15 : 2.75;
      if (!seen || moving || distance > reach) continue;
      const score = Math.hypot(sx,sy+.04)*2 + distance*.20;
      if (score >= best) continue;
      this.active = {animal,sighting:{id:animal.id,kind:animal.kind,screen:[sx,sy],fled:animal.alerted,
        settled:Math.abs(sx)<.67&&Math.abs(sy+.04)<.72}};
      best = score;
    }
  }

  private flee(animal: Animal, x: number, z: number, time: number, crab: boolean) {
    const p = animal.group.position;
    const away = Math.atan2(p.z-z,p.x-x);
    const range = crab ? 1.70 : 1.38;
    for (const offset of this.pathOffsets) {
      const turn = away + offset;
      const nx = T.MathUtils.clamp(p.x+Math.cos(turn)*range,shallowSite.x-7,shallowSite.x+7);
      const nz = T.MathUtils.clamp(p.z+Math.sin(turn)*range,shallowSite.z-7,shallowSite.z+5.7);
      if (Math.hypot(p.x-nx,p.z-nz)<.70) continue;
      if (blocksCaptureView([p.x,floorAt(p.x,p.z)+.22,p.z],[nx,floorAt(nx,nz)+.22,nz])) continue;
      animal.from.copy(p);
      animal.to.set(nx,p.y,nz);
      const heading = Math.atan2(nz-p.z,nx-p.x);
      animal.baseYaw = animal.group.rotation.y;
      if (crab) {
        const side = Math.cos(heading+animal.baseYaw)>=0 ? 0 : Math.PI;
        animal.moveYaw = -heading+side;
      } else animal.moveYaw = Math.atan2(p.x-nx,p.z-nz);
      animal.start = time;
      animal.until = time + (crab?1.65:2.04);
      animal.fleeing = animal.alerted = true;
      this.sediment.disturb(this.origin.set(p.x,floorAt(p.x,p.z)+.075,p.z),time,crab?30:24,heading+Math.PI);
      this.escapes++;
      this.lastEscape = names[animal.kind];
      this.lastFled = animal.id;
      return;
    }
  }

  get target() { return this.active?.sighting; }

  collect(time: number) {
    const active = this.active?.animal;
    if (!active) return undefined;
    this.active = undefined;
    this.lastCaught = active.id;
    active.collected = true;
    active.collectedAt = time;
    const p = active.group.position;
    this.sediment.disturb(this.origin.set(p.x, floorAt(p.x, p.z) + .06, p.z), time, 7);
    return { id: active.id, kind: active.kind, fled: active.alerted };
  }

  dispose() {
    for(const geometry of this.geometries) geometry.dispose();
  }
}
