// 手ぶらタイマー：準備カウント → 一定間隔で自動エール → ラストスパート → ゴール
import { store } from './store.js';
import { ANNOUNCE } from './data.js';
import { rand } from './util.js';

const nowS = () => performance.now() / 1000;
const QUIET = 3.2; // アナウンスのあと、次のエールまで空ける秒数

export class CheerTimer {
  constructor(hooks) {
    this.h = hooks;
    this.state = 'idle'; // idle | prep | run | paused
    this.iv = 0;
    this.spurt = false;
    this.cheers = 0;
  }

  get active() {
    return this.state !== 'idle';
  }

  get cfg() {
    return store.s.timer;
  }

  start() {
    this.stop(true);
    this.cheers = 0;
    const prep = this.cfg.prep;
    this.iv = setInterval(() => this.tick(), 100);
    if (prep > 0) {
      this.state = 'prep';
      this.prepEnd = nowS() + prep;
      this.prepShown = null;
      this.h.onPrepStart?.(prep);
      this.tick();
    } else {
      this.run();
    }
  }

  skipPrep() {
    if (this.state === 'prep') this.run();
  }

  run() {
    const c = this.cfg;
    this.state = 'run';
    this.duration = c.duration; // 0 = ∞
    this.acc = 0;
    this.t0 = nowS();
    this.lastTick = this.t0;
    this.finalShown = null;
    this.nextLap = 300;
    this.plan = this.makePlan();
    this.quietUntil = QUIET;
    this.nextAt = Math.max(QUIET, this.gap(false));
    this.setSpurt(false);
    this.cheers += 1; // スタートの声援
    this.h.onRunStart?.();
    this.h.onTick?.(this.snapshot());
  }

  makePlan() {
    const c = this.cfg;
    const d = this.duration;
    const list = [];
    const spurtOn = c.spurt && d > 0 && d > c.spurtSec + 10;
    if (spurtOn) list.push({ at: d - c.spurtSec, text: ANNOUNCE.spurt(c.spurtSec), spurt: true });
    if (c.announce && d > 0) {
      const dup = (s) => spurtOn && c.spurtSec === s;
      if (d >= 240) list.push({ at: d / 2, text: ANNOUNCE.half });
      if (d > 90 && !dup(60)) list.push({ at: d - 60, text: ANNOUNCE.min1 });
      if (d > 45 && !dup(30)) list.push({ at: d - 30, text: ANNOUNCE.sec30 });
      if (d > 20 && !dup(10)) list.push({ at: d - 10, text: ANNOUNCE.sec10 });
    }
    return list.sort((a, b) => a.at - b.at);
  }

  gap(spurt) {
    const c = this.cfg;
    let g;
    if (spurt) g = c.spurtEvery;
    else if (c.random) g = rand(Math.min(c.rmin, c.rmax), Math.max(c.rmin, c.rmax));
    else g = c.interval;
    g = Math.max(3, g);
    this.lastGap = g;
    return g;
  }

  elapsed() {
    if (this.state !== 'run' && this.state !== 'paused') return 0;
    return this.acc + (this.state === 'run' ? nowS() - this.t0 : 0);
  }

  tick() {
    const t = nowS();
    if (this.state === 'prep') {
      const left = this.prepEnd - t;
      if (left <= 0) {
        this.run();
        return;
      }
      const n = Math.ceil(left);
      if (n !== this.prepShown) {
        this.prepShown = n;
        this.h.onPrepCount?.(n);
      }
      return;
    }
    if (this.state !== 'run') return;

    const gapT = t - this.lastTick;
    this.lastTick = t;
    const el = this.elapsed();
    const d = this.duration;
    const rem = d > 0 ? d - el : Infinity;
    if (d > 0 && rem <= 0) {
      this.finish();
      return;
    }

    // バックグラウンドから戻ったとき：取りこぼしたアナウンスは静かに済ませる
    if (gapT > 2.5) {
      for (const a of this.plan) {
        if (!a.done && a.at < el - 1) {
          a.done = true;
          if (a.spurt) this.setSpurt(true);
        }
      }
      if (this.nextAt < el) this.nextAt = el + 1.5;
    }

    // アナウンス（1回の tick で1つまで）
    for (const a of this.plan) {
      if (!a.done && el >= a.at) {
        a.done = true;
        if (a.spurt) this.setSpurt(true);
        this.h.onAnnounce?.(a.text, !!a.spurt);
        this.quiet(el);
        break;
      }
    }
    if (d === 0 && this.cfg.announce && el >= this.nextLap) {
      this.h.onAnnounce?.(ANNOUNCE.lap(Math.round(this.nextLap / 60)), false);
      this.nextLap += 300;
      this.quiet(el);
    }

    // ラスト3秒のカウント
    if (d > 0 && rem <= 3) {
      const n = Math.ceil(rem);
      if (n !== this.finalShown) {
        this.finalShown = n;
        this.h.onFinalCount?.(n);
      }
    }

    // 自動エール
    if (el >= this.nextAt) {
      const soon = this.plan.find((a) => !a.done && a.at > el && a.at - el < 2.6);
      if (d > 0 && rem < 4) this.nextAt = Infinity;
      else if (soon) this.nextAt = soon.at + QUIET;
      else if (el < this.quietUntil) this.nextAt = this.quietUntil;
      else {
        this.cheers += 1;
        this.h.onCheer?.(this.spurt ? 'spurt' : 'normal');
        this.nextAt = el + this.gap(this.spurt);
      }
    }

    this.h.onTick?.(this.snapshot(el));
  }

  quiet(el) {
    this.quietUntil = el + QUIET;
    if (this.nextAt < this.quietUntil) this.nextAt = this.quietUntil;
  }

  countTap() {
    if (this.state === 'run' || this.state === 'paused') this.cheers += 1;
  }

  snapshot(el = this.elapsed()) {
    const d = this.duration;
    const rem = d > 0 ? Math.max(0, d - el) : null;
    const nextIn = Number.isFinite(this.nextAt) ? Math.max(0, this.nextAt - el) : null;
    let progress = 0;
    if (d > 0) progress = Math.min(1, el / d);
    else if (nextIn != null) progress = Math.min(1, Math.max(0, 1 - nextIn / (this.lastGap || 20)));
    return { state: this.state, el, rem, nextIn, progress, spurt: this.spurt, infinite: d === 0, cheers: this.cheers };
  }

  pause() {
    if (this.state !== 'run') return;
    this.acc += nowS() - this.t0;
    this.state = 'paused';
    this.h.onTick?.(this.snapshot());
  }

  resume() {
    if (this.state !== 'paused') return;
    this.t0 = nowS();
    this.lastTick = this.t0;
    this.state = 'run';
    this.h.onTick?.(this.snapshot());
  }

  setSpurt(on) {
    if (this.spurt === on) return;
    this.spurt = on;
    this.h.onSpurt?.(on);
  }

  finish() {
    const el = this.duration;
    clearInterval(this.iv);
    this.iv = 0;
    this.state = 'idle';
    this.setSpurt(false);
    this.h.onFinish?.({ elapsed: el, cheers: this.cheers, completed: true });
  }

  // silent=true のときは通知しない（やり直し時など）
  stop(silent = false) {
    const was = this.state;
    clearInterval(this.iv);
    this.iv = 0;
    if (was === 'idle') return;
    const el = this.elapsed();
    this.state = 'idle';
    this.setSpurt(false);
    if (silent) return;
    if (was === 'prep') this.h.onCancel?.();
    else this.h.onFinish?.({ elapsed: el, cheers: this.cheers, completed: false });
  }
}
