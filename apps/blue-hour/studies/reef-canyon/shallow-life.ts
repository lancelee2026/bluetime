import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import type { View } from './engine';
import { shallowSite } from './open-water';
import { floorAt } from './landscape';
import { Sediment } from './sediment';
import { names, type Catch, type CatchKind } from './catch-log';

type Sighting = Catch & { point: [number, number, number] };
type CaptureConditions = {
  bonuses: Record<CatchKind, boolean>;
  available: (kind: CatchKind, id: string) => boolean;
  followTrail: boolean;
  protectAll: boolean;
  visible: (point: [number, number, number]) => boolean;
};
type Animal = {
  id: string;
  kind: CatchKind;
  group: TT.Group;
  shell?: TT.Group;
  stride?: (time: number, effort: number) => void;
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
  private active: Animal | undefined;
  private footTime = 0;
  private direction = new T.Vector3();
  private geometries: TT.BufferGeometry[] = [];
  private lastDisturbance = 0;
  escapes = 0;
  lastEscape = '';
  get sedimentBursts() { return this.sediment.emitted; }

  constructor(scene: TT.Scene, crab: TT.BufferGeometry, crabMaterial: TT.Material,
    shell: TT.BufferGeometry, shellMaterial: TT.Material, mantleMaterial: TT.Material,
    private readonly sediment: Sediment) {
    scene.add(this.group);
    const wornShell = shell.clone();
    this.geometries.push(wornShell);
    const box = wornShell.boundingBox!;
    const hinge = box.max.z * .86;
    const rim = box.min.y*.84;
    wornShell.translate(0, -rim, -hinge);
    const skirt = new T.SphereGeometry(1, 32, 14);
    this.geometries.push(skirt);

    placements.forEach(([id, kind, dx, dz, size, yaw]) => {
      const group = new T.Group();
      group.rotation.y = yaw;
      group.scale.setScalar(size);
      const x = shallowSite.x + dx, z = shallowSite.z + dz;
      const origin = new T.Vector3(x, floorAt(x, z), z);
      const animal: Animal = { id, kind, group, origin,
        from: origin.clone(), to: origin.clone(), start: -9, until: -9, collected: false, restYaw: yaw, size };
      if (kind === 'crab') {
        const posed = crab.clone();
        this.geometries.push(posed);
        const position = posed.attributes.position as TT.BufferAttribute;
        position.setUsage(T.DynamicDrawUsage);
        const original=Float32Array.from(position.array);
        for(let i=0;i<position.count;i++){
          const j=i*3, x=original[j], y=original[j+1], z=original[j+2];
          const distal=T.MathUtils.smoothstep(Math.abs(x),.123,.268)
            *T.MathUtils.smoothstep(z,-.11,.05);
          position.setY(i,y*(.69-distal*.37)+.016*distal);
        }
        posed.computeVertexNormals();
        const base = Float32Array.from(position.array);
        const mesh = new T.Mesh(posed, crabMaterial);
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
        let moving = false;
        animal.stride = (time, effort) => {
          if (!moving && !effort) return;
          moving = effort > 0;
          for (let i = 0; i < position.count; i++) {
            const j = i * 3, x = base[j], y = base[j+1], z = base[j+2];
            const amount = T.MathUtils.smoothstep(Math.abs(x), .118, .26) * effort;
            const phase = time * 17 + z * 37 + (x < 0 ? Math.PI : 0);
            position.setXYZ(i, x + .017 * amount * Math.sin(phase),
              y + .026 * amount * Math.max(0, Math.cos(phase)), z + .027 * amount * Math.cos(phase));
          }
          position.needsUpdate = true;
        };
      } else {
        const joint = animal.shell = new T.Group();
        joint.position.set(0, .099, hinge);
        const top = new T.Mesh(wornShell, shellMaterial);
        top.castShadow = top.receiveShadow = true;
        joint.add(top);
        const lower = new T.Mesh(wornShell, shellMaterial);
        lower.position.set(0, .079, hinge);
        lower.scale.set(.99, -.62, 1);
        lower.castShadow = lower.receiveShadow = true;
        const mantle = new T.Mesh(skirt, mantleMaterial);
        mantle.scale.set((box.max.x-box.min.x)*.365, .016, (box.max.z-box.min.z)*.335);
        mantle.position.y = .090;
        group.add(joint, lower, mantle);
      }
      this.animals.push(animal);
      this.group.add(group);
    });
    this.reset();
  }

  reset(previouslyCaught: readonly string[] = [], time?: number) {
    this.active = undefined;
    this.footTime = this.lastDisturbance = -1;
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
        animal.stride?.(0, 0);
      }
    }
  }

  update(time: number, view: View, speed: number, hunting: boolean, conditions?: CaptureConditions) {
    const [x,y,z] = view.pos;
    this.group.visible = Math.hypot(x-shallowSite.x, z-shallowSite.z) < 24;
    this.active = undefined;
    if (!this.group.visible) return;
    const floor = floorAt(x,z);
    if (hunting && speed > .92 && y-floor < 1.34 && time > this.footTime+.38) {
      this.footTime = time;
      this.sediment.disturb(this.origin.set(x-.39*Math.sin(view.yaw),floor+.06,z+.39*Math.cos(view.yaw)),time,10,
        view.yaw+1.9);
    }
    this.direction.set(Math.sin(view.yaw)*Math.cos(view.pitch), Math.sin(view.pitch), -Math.cos(view.yaw)*Math.cos(view.pitch));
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
      const reward = conditions?.bonuses[animal.kind];
      const canTake = hunting && (!conditions || conditions.available(animal.kind, animal.id));
      const p = animal.group.position;
      const progress = T.MathUtils.clamp((time-animal.start)/(animal.kind==='crab'?1.25:1.85),0,1);
      const moving = animal.start >= 0 && progress < 1;
      const moved = animal.start >= 0;
      if (moved) {
        p.lerpVectors(animal.from, animal.to, 1-Math.pow(1-progress,2));
      } else p.copy(animal.origin);
      const legLift = moving && animal.kind==='scallop' ? Math.pow(Math.max(0,Math.sin(progress*Math.PI)),1.2)*.49 : 0;
      const bury = animal.kind==='crab' && !moved ? .071 : 0;
      p.y=floorAt(p.x,p.z)+legLift-bury;
      animal.stride?.(time, moving ? 1 : 0);
      if (animal.shell) animal.shell.rotation.x = .012+.052*Math.pow(.5+.5*Math.sin(time*1.5),2)
        +(moving ? .43*Math.pow(.5+.5*Math.sin((time-animal.start)*21),2)*Math.sin(progress*Math.PI) : 0);
      const distance = Math.hypot(x-p.x,y-p.y-.13,z-p.z);
      if ((canTake || (hunting && conditions?.protectAll)) && !moving && time > animal.until && distance < 1.64 && speed > (reward && animal.kind === 'crab' ? 1.12 : .90)) {
        const dx = p.x-x, dz = p.z-z, length = Math.max(.2,Math.hypot(dx,dz));
        const range = animal.kind==='crab'?1.65:1.27;
        animal.from.copy(p);
        animal.to.set(
          T.MathUtils.clamp(p.x+dx/length*range,shallowSite.x-7,shallowSite.x+7),
          p.y,
          T.MathUtils.clamp(p.z+dz/length*range,shallowSite.z-7,shallowSite.z+5),
        );
        animal.start = time;
        animal.until = time + 3.2;
        const heading = Math.atan2(dz,dx);
        if (animal.kind==='crab') animal.group.rotation.y = -heading;
        this.sediment.disturb(this.origin.set(p.x,floorAt(p.x,p.z)+.09,p.z),time,48,heading);
        this.lastDisturbance = time;
        this.escapes++;
        this.lastEscape=names[animal.kind];
        continue;
      }
      const reach = reward && animal.kind === 'scallop' ? 3.15 : 2.75;
      if (!canTake || moving || (conditions?.followTrail && !moved) || speed > .58 || distance > reach || distance > best) continue;
      const along = ((p.x-x)*this.direction.x+(p.y+.13-y)*this.direction.y+(p.z-z)*this.direction.z)/Math.max(distance,.001);
      if (along < .75 || (conditions && !conditions.visible([p.x, p.y + .11, p.z]))) continue;
      this.active = animal;
      best = distance;
    }
  }

  get target(): Sighting | undefined {
    const animal = this.active;
    if (!animal) return undefined;
    const { x, y, z } = animal.group.position;
    return { id: animal.id, kind: animal.kind, point: [x, y + .11, z] };
  }


  wasStartled(time: number) { return this.lastDisturbance >= 0 && time-this.lastDisturbance < 2.3; }

  collect(time: number) {
    const active = this.active;
    if (!active) return undefined;
    this.active = undefined;
    active.collected = true;
    active.collectedAt = time;
    const p = active.group.position;
    this.sediment.disturb(this.origin.set(p.x, floorAt(p.x, p.z) + .06, p.z), time, 7);
    return { id: active.id, kind: active.kind };
  }

  dispose() {
    for(const geometry of this.geometries) geometry.dispose();
  }
}
