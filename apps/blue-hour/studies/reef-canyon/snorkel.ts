import type { View } from './engine';
import { floorAt, blocksCaptureView } from './landscape';
import { shallowSite } from './open-water';
import type { ShallowLife } from './shallow-life';
import { awards, CatchLog, complete, countCatches, names, points, tasks, taskList, type Task } from './catch-log';

type Mode = 'reef' | 'surface' | 'diving' | 'underwater' | 'rising' | 'result';
type Point = [number, number, number];

const air = 32;
const atSurface = 9.15;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const node = <T extends HTMLElement>(id: string) => document.getElementById(id)! as T;

export class Snorkel {
  mode: Mode = 'reef';
  private remaining = air;
  private pending: string[] = [];
  private counts = countCatches([]);
  private previous?: View;
  private targetId?: string;
  private focusedFor = 0;
  private canCapture = false;
  private toastUntil = -1;
  private time = 0;
  private reportRevision = 0;
  private shownAir = -1;

  private readonly enter = node<HTMLButtonElement>('snorkel-open');
  private readonly toggle = node<HTMLButtonElement>('snorkel-toggle');
  private readonly close = node<HTMLButtonElement>('snorkel-close');
  private readonly take = node<HTMLButtonElement>('snorkel-take');
  private readonly report = node('snorkel-report');
  private readonly again = node<HTMLButtonElement>('snorkel-again');
  private readonly goalsHud = node('catch-hud');
  private readonly cue = node('catch-cue');
  private readonly airHud = node('catch-air');
  private readonly airTime = node('catch-time');
  private readonly bearing = node('catch-bearing');
  private readonly airFill = node('catch-air-fill');
  private readonly surfaceRecord = node<HTMLButtonElement>('catch-record-open');
  private readonly taskButton = node<HTMLButtonElement>('catch-task-open');
  private readonly taskPanel = node('catch-tasks');
  private taskReturn?: HTMLElement;
  private readonly record = node('catch-record');
  private readonly huntActions = node('snorkel-actions');
  private readonly reefActions = node('reef-actions');
  private recordReturn?: HTMLElement;

  constructor(private readonly view: View, private readonly life: ShallowLife, private readonly log: CatchLog,
    private readonly project: (point: Point) => Point, private readonly status: (text: string) => void,
    private readonly wake: () => void) {
    this.enter.disabled = false;
    this.enter.addEventListener('click', () => this.start());
    this.toggle.addEventListener('click', () => this.toggleDepth());
    this.take.addEventListener('click', () => this.collect());
    this.close.addEventListener('click', () => this.leave());
    this.again.addEventListener('click', () => this.continueFromSurface());
    node('snorkel-report-exit').addEventListener('click', () => this.leave());
    this.surfaceRecord.addEventListener('click', () => this.openRecord(this.surfaceRecord));
    node('catch-report-record').addEventListener('click', event => this.openRecord(event.currentTarget as HTMLElement));
    node('catch-record-close').addEventListener('click', () => this.closeRecord());
    this.taskButton.addEventListener('click', () => this.openTasks(this.taskButton));
    node('catch-tasks-close').addEventListener('click', () => this.closeTasks());
  }

  private start(recenter = false) {
    if (this.mode === 'reef') this.previous = { pos: [...this.view.pos], yaw: this.view.yaw, pitch: this.view.pitch };
    if (this.mode === 'reef' || recenter) {
      const { x, z } = shallowSite;
      this.view.pos = [x-.14, atSurface, z+3.6];
      this.view.yaw = 0;
      this.view.pitch = -.53;
    }
    this.wake();
    this.pending = [];
    this.counts = countCatches(this.log.ids);
    this.remaining = this.airLimit;
    this.shownAir = -1;
    this.toastUntil = -1;
    this.life.reset(this.log.ids);
    this.setMode('surface');
  }

  private continueFromSurface() {
    if (this.log.finished) {
      this.openTasks(this.again);
      return;
    }
    this.start();
    this.toggle.focus();
  }

  leave() {
    if (this.mode !== 'surface' && this.mode !== 'result') return;
    this.closeOverlay();
    this.wake();
    if (this.previous) {
      this.view.pos = this.previous.pos;
      this.view.yaw = this.previous.yaw;
      this.view.pitch = this.previous.pitch;
    }
    this.life.reset();
    this.setMode('reef');
    this.enter.focus();
  }

  private toggleDepth() {
    if (this.mode === 'surface') {
      if (this.log.finished) {
        this.openTasks(this.toggle);
        return;
      }
      this.wake();
      this.setMode('diving');
    } else if (this.mode === 'underwater' || this.mode === 'diving') {
      this.wake();
      this.setMode('rising');
    }
  }

  private collect() {
    if (this.mode !== 'underwater' || !this.canCapture) return;
    const caught = this.life.collect(this.time);
    if (!caught || this.counts[caught.kind] >= this.log.rule.goals[caught.kind]) return;
    this.pending.push(caught.id);
    this.counts[caught.kind]++;
    this.toastUntil = this.time + 1.8;
    this.clearTarget();
    this.syncHud();
    const count = node(caught.kind + '-goal');
    count.classList.remove('caught');
    void count.offsetWidth;
    count.classList.add('caught');
    this.status(names[caught.kind] + ' +1' + (this.log.oneDive ? '' : '　积分 +' + points[caught.kind]));
  }

  private clearTarget() {
    this.targetId = undefined;
    this.focusedFor = 0;
    this.canCapture = false;
    this.take.hidden = true;
    this.take.disabled = true;
    this.cue.hidden = true;
  }

  private setMode(mode: Mode) {
    this.mode = mode;
    const reef = mode === 'reef', surface = mode === 'surface', result = mode === 'result';
    this.reefActions.hidden = !reef;
    this.huntActions.hidden = reef || result;
    this.report.hidden = !result;
    this.goalsHud.hidden = reef || result;
    this.airHud.hidden = mode !== 'underwater';
    this.bearing.hidden = this.log.task !== 'split' || (mode !== 'surface' && mode !== 'underwater');
    this.surfaceRecord.hidden = !surface;
    this.taskButton.hidden = !surface;
    this.close.hidden = !surface;
    this.clearTarget();
    this.toggle.textContent = surface ? (this.log.finished ? '开始新任务' : '潜下去') : '上浮';
    this.toggle.disabled = mode === 'rising';
    this.syncHud();
    const message = {
      reef: '按住前游，拖动转向',
      surface: this.log.rule.detail,
      diving: '正在下潜',
      underwater: '靠近后松手，对准目标',
      rising: '正在上浮',
      result: '',
    }[mode];
    this.status(message);
    if (result) this.finishDive();
  }

  private syncHud() {
    const { title, goals } = this.log.rule;
    node('catch-task-name').textContent = title;
    for (const kind of ['crab', 'scallop'] as const) {
      const goal = node(kind + '-goal');
      goal.textContent = this.counts[kind] + '/' + goals[kind];
      goal.parentElement!.hidden = goals[kind] === 0;
    }
    const pending = this.log.oneDive && !complete(this.counts, goals) ? [] : this.pending;
    node('catch-score').textContent = String(this.log.score + pending.reduce(
      (total, id) => total + points[id[0] === 'c' ? 'crab' : 'scallop'], 0));
  }

  private progress() {
    const labels = [];
    for (const kind of ['crab', 'scallop'] as const)
      if (this.log.rule.goals[kind]) labels.push(names[kind] + ' ' + this.counts[kind] + '/' + this.log.rule.goals[kind]);
    return labels.join('　');
  }

  private finishDive() {
    const revision = ++this.reportRevision;
    const report = this.log.finishDive(this.pending, this.life.escapes);
    this.pending = [];
    this.counts = countCatches(this.log.ids);
    node('snorkel-summary').textContent = report.task ? '任务完成' : '浮潜小结';
    const displayed = report.task ? this.counts : report.counts;
    node('catch-landed-crab').textContent = String(displayed.crab);
    node('catch-landed-scallop').textContent = String(displayed.scallop);
    node('catch-landed-crab').parentElement!.hidden = !this.log.rule.goals.crab;
    node('catch-landed-scallop').parentElement!.hidden = !this.log.rule.goals.scallop;
    node('catch-score-label').textContent = report.task ? '任务积分' : '积分';
    node('catch-gained').textContent = report.task
      ? String(displayed.crab * points.crab + displayed.scallop * points.scallop + this.log.rule.bonus)
      : '+' + report.gained;
    node('catch-total').textContent = String(this.log.score);
    const message = node('snorkel-result');
    message.textContent = report.task ? '任务奖励 +' + this.log.rule.bonus + ' 积分'
      : report.startled ? '有生物被惊跑了。下潜后慢一点，靠近就松手。'
      : report.incomplete ? '要在同一潜捞够数量才计分。'
      : report.gained === 0 ? '在沙地和海草边找找。靠近后松手，等捕捞按钮亮起。' : '';
    message.hidden = !message.textContent;
    node('catch-report-progress').textContent = this.log.rule.title + (report.task ? '' : '　' + this.progress());
    node('catch-unlocks').textContent = '';
    for (const award of report.unlocked) {
      const li = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = '解锁成就「' + award.title + '」';
      li.appendChild(title);
      if (award.reward) {
        const detail = document.createElement('span');
        detail.textContent = award.reward;
        li.appendChild(detail);
      }
      node('catch-unlocks').appendChild(li);
    }
    this.again.textContent = this.log.finished ? '接新任务' : '继续浮潜';
    this.again.focus();
    const notice = node('catch-save-notice');
    notice.hidden = this.log.canSave;
    void report.saved.then(() => { if (revision === this.reportRevision) notice.hidden = this.log.canSave; });
  }

  private openTasks(from: HTMLElement) {
    this.taskReturn = from;
    this.taskPanel.hidden = false;
    const list = node('catch-task-list');
    list.textContent = '';
    for (const task of taskList) {
      const rule = tasks[task];
      const button = document.createElement('button');
      const heading = document.createElement('strong');
      const description = document.createElement('span');
      const state = document.createElement('small');
      const current = task === this.log.task;
      heading.textContent = rule.title;
      description.textContent = rule.detail;
      const progress = this.log.taskCounts(task);
      const total = progress.crab + progress.scallop;
      const goal = rule.goals.crab + rule.goals.scallop;
      state.textContent = this.log.taskFinished(task) ? '已完成 · 可重开'
        : total ? total + '/' + goal : current ? '进行中' : '达标 +' + rule.bonus;
      button.type = 'button';
      button.className = 'task-option';
      button.dataset.task = task;
      button.setAttribute('aria-label', (this.log.taskFinished(task) ? '重新开始' : '选择') + rule.title);
      button.addEventListener('click', () => this.chooseTask(task));
      button.append(heading, state, description);
      list.appendChild(button);
    }
    node('catch-tasks-close').focus();
  }

  private chooseTask(task: Task) {
    this.closeTasks();
    const recenter = task !== this.log.task || this.log.finished;
    this.log.chooseTask(task);
    this.start(recenter);
    this.toggle.focus();
  }

  private closeTasks() {
    if (this.taskPanel.hidden) return false;
    this.taskPanel.hidden = true;
    this.taskReturn?.focus();
    return true;
  }

  private openRecord(from: HTMLElement) {
    this.recordReturn = from;
    const list = node('catch-awards');
    list.textContent = '';
    this.log.unlocked.forEach((unlocked, i) => {
      const award = awards[i];
      const li = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = award.title;
      const label = document.createElement('small');
      label.textContent = unlocked ? '已达成' : '待达成';
      const desc = document.createElement('span');
      desc.textContent = award.description + (award.reward ? ' ' + award.reward : '');
      li.classList.toggle('earned', unlocked);
      li.append(title, label, desc);
      list.appendChild(li);
    });
    node('catch-record-score').textContent = String(this.log.score);
    node('catch-record-storage').hidden = this.log.canSave;
    this.record.hidden = false;
    node('catch-record-close').focus();
  }

  closeRecord() {
    if (this.record.hidden) return false;
    this.record.hidden = true;
    this.recordReturn?.focus();
    return true;
  }

  closeOverlay() { return this.closeTasks() || this.closeRecord(); }

  private get airLimit() { return air + (this.log.bonuses.endurance ? 4 : 0); }

  move(dt: number, time: number, front: number, lateral: number, vertical: number) {
    const v = this.view;
    const range = 8.8;
    const speed = this.mode === 'underwater' ? 1.26 : .95;
    const moving = this.mode === 'underwater' || this.mode === 'surface';
    if (moving && this.record.hidden && this.taskPanel.hidden) {
      v.pos[0] = clamp(v.pos[0] + (Math.sin(v.yaw) * front + Math.cos(v.yaw) * lateral) * dt * speed,
        shallowSite.x-range, shallowSite.x+range);
      v.pos[2] = clamp(v.pos[2] + (-Math.cos(v.yaw) * front + Math.sin(v.yaw) * lateral) * dt * speed,
        shallowSite.z-range, shallowSite.z+range);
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

  update(time: number, speed: number, dt: number) {
    this.time = time;
    if (!this.bearing.hidden) {
      const east = this.counts.crab > 0;
      const angle = Math.atan2(shallowSite.x + (east ? 4.2 : -4.1) - this.view.pos[0],
        this.view.pos[2] - shallowSite.z) - this.view.yaw;
      node('catch-bearing-arrow').style.transform = 'rotate(' + angle + 'rad)';
      node('catch-bearing-label').textContent = east ? '东侧海草' : '西侧礁脚';
    }
    const goals = this.log.rule.goals;
    const quiet = this.log.task === 'quiet';
    const done = complete(this.counts, goals);
    const hunting = this.mode === 'underwater' && (!done || quiet) && !(quiet && this.life.escapes > 0);
    this.life.update(time, this.view, speed, hunting, hunting ? {
      bonuses: this.log.bonuses,
      followTrail: this.log.task === 'trail',
      protectAll: quiet,
      available: (kind, id) => this.counts[kind] < goals[kind] && this.log.allows(id),
      visible: point => {
        const [x, y, d] = this.project(point);
        return d > 0 && Math.abs(x) < .83 && y > -.68 && y < .60 && !blocksCaptureView(this.view.pos, point);
      },
    } : undefined);
    if (this.mode !== 'underwater') return;
    const seconds = Math.ceil(this.remaining);
    if (seconds !== this.shownAir) {
      this.shownAir = seconds;
      this.airTime.textContent = seconds + ' 秒';
      this.airFill.style.width = 100 * this.remaining / this.airLimit + '%';
      this.airHud.classList.toggle('low', seconds <= 7);
    }
    const target = this.life.target;
    if (target) {
      this.focusedFor = this.targetId === target.id ? this.focusedFor + dt : 0;
      this.targetId = target.id;
      this.canCapture = this.focusedFor >= .32;
      this.take.textContent = '捕捞' + names[target.kind];
      this.take.hidden = false;
      this.take.disabled = !this.canCapture;
      const [x, y] = this.project(target.point);
      this.cue.style.left = 50 + x * 50 + '%';
      this.cue.style.top = 50 - y * 50 + '%';
      this.cue.classList.toggle('locked', this.canCapture);
      this.cue.hidden = false;
    } else this.clearTarget();
    if (quiet && this.life.escapes) this.status('惊动了生物，上浮后再试');
    else if (done) this.status('数量够了，上浮交任务');
    else if (time < this.toastUntil) return;
    else if (target) this.status(this.canCapture ? '可以捕捞' : '停稳，瞄准目标');
    else if (this.life.wasStartled(time)) this.status('顺着沙雾找');
    else {
      const hints = {
        mixed: '靠近后松手，对准目标',
        trail: '快速靠近惊动螃蟹，再顺着沙雾找',
        single: '沙地和海草边有扇贝',
        quiet: '慢慢靠近，别惊动它们',
        split: this.counts.crab ? '去东侧海草边找扇贝' : '去西侧礁脚找螃蟹',
      };
      this.status(hints[this.log.task]);
    }
  }

  get active() { return this.mode !== 'reef'; }
}
