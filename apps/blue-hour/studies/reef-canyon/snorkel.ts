import type { View } from './engine';
import { floorAt } from './landscape';
import { shallowSite } from './open-water';
import type { ShallowLife } from './shallow-life';

type Mode = 'reef' | 'surface' | 'diving' | 'underwater' | 'rising' | 'result';

const air = 24;
const atSurface = 9.15;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export class Snorkel {
  mode: Mode = 'reef';
  private remaining = air;
  private caught: string | undefined;
  private previous: View | undefined;

  private readonly toggle = document.querySelector<HTMLButtonElement>('#snorkel-toggle')!;
  private readonly close = document.querySelector<HTMLButtonElement>('#snorkel-close')!;
  private readonly take = document.querySelector<HTMLButtonElement>('#snorkel-take')!;
  private readonly report = document.querySelector<HTMLElement>('#snorkel-report')!;
  private readonly result = document.querySelector<HTMLElement>('#snorkel-result')!;
  private readonly huntActions = document.querySelector<HTMLElement>('#snorkel-actions')!;
  private readonly reefActions = document.querySelector<HTMLElement>('#reef-actions')!;

  constructor(private readonly view: View, private readonly life: ShallowLife, private readonly status: (text: string) => void,
    private readonly wake: () => void) {
    const enter = document.querySelector<HTMLButtonElement>('#snorkel-open')!;
    enter.disabled = false;
    enter.addEventListener('click', () => this.start());
    this.toggle.addEventListener('click', () => this.toggleDepth());
    this.take.addEventListener('click', () => this.collect());
    this.close.addEventListener('click', () => this.leave());
    this.report.querySelector('button')!.addEventListener('click', () => this.start());
    this.report.querySelector('#snorkel-report-exit')!.addEventListener('click', () => this.leave());
  }

  private start() {
    if (this.mode === 'reef') {
      this.previous = { pos: [...this.view.pos], yaw: this.view.yaw, pitch: this.view.pitch };
    }
    this.wake();
    this.caught = undefined;
    this.remaining = air;
    this.life.reset();
    const {x,z} = shallowSite;
    this.view.pos = [x-.14, atSurface, z+3.6];
    this.view.yaw = 0;
    this.view.pitch = -.53;
    this.setMode('surface');
  }

  leave() {
    if (this.mode === 'reef') return;
    this.wake();
    if (this.previous) {
      this.view.pos = this.previous.pos;
      this.view.yaw = this.previous.yaw;
      this.view.pitch = this.previous.pitch;
    }
    this.life.reset();
    this.setMode('reef');
    document.querySelector<HTMLButtonElement>('#snorkel-open')!.focus();
  }

  toggleDepth() {
    if (this.mode === 'surface') {
      this.wake();
      this.setMode('diving');
    } else if (this.mode === 'underwater' || this.mode === 'diving') {
      this.wake();
      this.setMode('rising');
    }
  }

  private collect() {
    if (this.mode !== 'underwater' || this.caught) return;
    const caught = this.life.collect();
    if (!caught) return;
    this.caught = caught;
    this.status('采到' + caught + ' · 浮出水面查看');
    this.take.hidden = true;
    this.toggle.focus();
  }

  private setMode(mode: Mode) {
    this.mode = mode;
    const reef = mode === 'reef', result = mode === 'result';
    this.reefActions.hidden = !reef;
    this.huntActions.hidden = reef || result;
    this.report.hidden = !result;
    this.take.hidden = true;
    this.toggle.textContent = mode === 'surface' ? '潜下去' : '上浮';
    this.toggle.disabled = mode === 'rising';
    this.status({
      reef: '按住前游 · 拖动转向',
      surface: '浅滩水面 · 看准位置，再潜下去',
      diving: '正在下潜',
      underwater: '贴近海床寻找 · 松手可停稳',
      rising: '正在上浮',
      result: '',
    }[mode]);
    if (result) {
      this.result.textContent = this.caught ? '这次找到了一只' + this.caught : '这次空手回到水面';
      this.report.querySelector('button')!.focus();
    }
  }

  move(dt: number, time: number, front: number, lateral: number, vertical: number) {
    const v = this.view;
    const range = 8.8;
    const speed = this.mode === 'underwater' ? 1.26 : .95;
    const moving = this.mode === 'underwater' || this.mode === 'surface';
    if (moving) {
      const x = v.pos[0] + (Math.sin(v.yaw) * front + Math.cos(v.yaw) * lateral) * dt * speed;
      const z = v.pos[2] + (-Math.cos(v.yaw) * front + Math.sin(v.yaw) * lateral) * dt * speed;
      v.pos[0] = clamp(x, shallowSite.x-range, shallowSite.x+range);
      v.pos[2] = clamp(z, shallowSite.z-range, shallowSite.z+range);
    }
    if (this.mode === 'surface' || this.mode === 'result') v.pos[1] = atSurface + Math.sin(time*1.7)*.046;
    if (this.mode === 'diving') {
      const nearBottom = floorAt(v.pos[0], v.pos[2]) + 1.32;
      v.pos[1] = Math.max(nearBottom, v.pos[1]-dt*1.25);
      if (v.pos[1] <= nearBottom) this.setMode('underwater');
    }
    if (this.mode === 'underwater') {
      v.pos[1] = clamp(v.pos[1]+vertical*dt*.8, floorAt(v.pos[0],v.pos[2])+1.16, 8.77);
      this.remaining = Math.max(0,this.remaining-dt);
      if (this.remaining === 0) this.setMode('rising');
    }
    if (this.mode === 'rising') {
      v.pos[1] = Math.min(atSurface, v.pos[1]+dt*1.30);
      if (v.pos[1] >= atSurface) this.setMode('result');
    }
  }

  update(time: number, speed: number) {
    const canForage = this.mode === 'underwater' && !this.caught;
    this.life.update(time, this.view, speed, canForage);
    if (this.mode !== 'underwater') return;
    const target = this.life.target;
    this.take.hidden = !target || !canForage;
    if (target) this.take.textContent = '拾取' + target;
    const hint = this.caught ? '带着' + this.caught + '浮出水面' : target ? '可以拾取 · ' + target
      : this.life.wasStartled(time) ? '它跑了 · 顺着扬沙方向找'
      : '贴近海床寻找 · 松手可停稳';
    this.status(hint + ' · ' + Math.ceil(this.remaining) + ' 秒');
  }

  get active() { return this.mode !== 'reef'; }
}
