// 音まわり：読み上げ（Web Speech API）・効果音（Web Audio で合成）・録音の再生
import { clamp, rand, pick } from './util.js';

/* =========================================================
 * 読み上げ
 * ======================================================= */
const FEMALE_RE = /(kyoko|o-?ren|haruka|ayumi|nanami|sayaka|mizuki|aoi|shiori|mayu|naomi|hikari|female|女性|google\s*日本語)/i;
const MALE_RE = /(otoya|hattori|ichiro|keita|daichi|naoki|takumi|kenji|\bmale\b|男性)/i;
const QUALITY_RE = /(natural|neural|premium|enhanced|拡張|高品質|online)/i;

export const tts = {
  supported: typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function',
  voices: [],
  live: new Set(), // 再生中の発話を保持（GCで onend が来なくなる不具合対策）
  fns: new Set(),

  init() {
    if (!this.supported) return;
    const load = () => {
      let all = [];
      try { all = speechSynthesis.getVoices() || []; } catch { all = []; }
      const seen = new Set();
      const ja = all.filter((v) => {
        if (!/^ja([-_]|$)/i.test(v.lang || '') || seen.has(v.voiceURI)) return false;
        seen.add(v.voiceURI);
        return true;
      });
      const sig = ja.map((v) => v.voiceURI).join('|');
      if (sig === this.sig) return;
      this.sig = sig;
      this.voices = ja;
      this.fns.forEach((fn) => fn());
    };
    load();
    if (typeof speechSynthesis.addEventListener === 'function') speechSynthesis.addEventListener('voiceschanged', load);
    else speechSynthesis.onvoiceschanged = load;
    // iOS などで voiceschanged が来ない場合に備えて少しだけ見に行く
    let n = 0;
    const iv = setInterval(() => {
      load();
      if (this.voices.length || ++n > 12) clearInterval(iv);
    }, 500);
  },

  onChange(fn) {
    this.fns.add(fn);
  },

  gender(v) {
    const s = `${v.name} ${v.voiceURI}`;
    if (MALE_RE.test(s)) return 'male';
    if (FEMALE_RE.test(s)) return 'female';
    return '?';
  },

  score(v) {
    return (QUALITY_RE.test(v.name) ? 4 : 0) + (v.localService ? 1 : 0) + (v.default ? 0.5 : 0);
  },

  // 希望の性別・URIから声を選ぶ。match: true=希望どおり / false=逆の性別しかない / null=不明
  pick(gender, uri) {
    const vs = this.voices;
    if (uri) {
      const v = vs.find((x) => x.voiceURI === uri);
      if (v) return { voice: v, match: true, exact: true };
    }
    if (!vs.length) return { voice: null, match: null };
    const best = (list) => list.slice().sort((a, b) => this.score(b) - this.score(a))[0];
    const same = vs.filter((v) => this.gender(v) === gender);
    if (same.length) return { voice: best(same), match: true };
    const unknown = vs.filter((v) => this.gender(v) === '?');
    if (unknown.length) return { voice: best(unknown), match: null };
    return { voice: best(vs), match: false };
  },

  speaking() {
    if (!this.supported) return false;
    try { return speechSynthesis.speaking || speechSynthesis.pending; } catch { return false; }
  },

  cancel() {
    if (!this.supported) return;
    try { speechSynthesis.cancel(); } catch { /* noop */ }
  },

  resume() {
    if (!this.supported) return;
    try { if (speechSynthesis.paused) speechSynthesis.resume(); } catch { /* noop */ }
  },

  speak(text, { voice = null, pitch = 1, rate = 1, volume = 1 } = {}) {
    if (!this.supported || !text) return Promise.resolve(false);
    return new Promise((resolve) => {
      let u;
      try { u = new SpeechSynthesisUtterance(text); } catch { resolve(false); return; }
      u.lang = voice?.lang || 'ja-JP';
      if (voice) u.voice = voice;
      u.pitch = clamp(pitch, 0, 2);
      u.rate = clamp(rate, 0.1, 4);
      u.volume = clamp(volume, 0, 1);
      let done = false;
      const end = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.live.delete(u);
        resolve(ok);
      };
      u.onend = () => end(true);
      u.onerror = () => end(false);
      const timer = setTimeout(() => end(false), 2500 + (text.length * 260) / Math.max(0.5, u.rate));
      this.live.add(u);
      try {
        speechSynthesis.speak(u);
        if (speechSynthesis.paused) speechSynthesis.resume();
      } catch {
        end(false);
      }
    });
  },
};

/* =========================================================
 * Web Audio（効果音・録音の再生）
 * ======================================================= */
let ctx = null;
let master = null;
const noiseCache = new WeakMap();
const voices = new Set(); // 再生中の録音

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC({ latencyHint: 'interactive' });
  } catch {
    try { ctx = new AC(); } catch { return null; }
  }
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -8;
  comp.knee.value = 10;
  comp.ratio.value = 5;
  comp.attack.value = 0.002;
  comp.release.value = 0.18;
  master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(comp);
  comp.connect(ctx.destination);
  return ctx;
}

export function audioCtx() {
  return ensure();
}

// ユーザー操作の中で呼ぶ（iOS などで音を出せるようにする）
export function unlockAudio() {
  const c = ensure();
  if (!c) return;
  if (c.state !== 'running') c.resume().catch(() => {});
  try {
    const b = c.createBuffer(1, 1, c.sampleRate);
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(c.destination);
    s.start(0);
  } catch { /* noop */ }
}

// iPhone(Safari 17+) の消音スイッチ対策。playback にすると消音モードでも鳴る
export function setSessionType(force) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = force ? 'playback' : 'auto';
  } catch { /* noop */ }
}
export const hasAudioSession = () => typeof navigator !== 'undefined' && !!navigator.audioSession;

function noiseBuffer(c) {
  let b = noiseCache.get(c);
  if (!b) {
    const len = Math.floor(c.sampleRate * 1.5);
    b = c.createBuffer(1, len, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(c, b);
  }
  return b;
}

function noise(c, t, dur, dest) {
  const s = c.createBufferSource();
  s.buffer = noiseBuffer(c);
  s.loop = true;
  s.connect(dest);
  s.start(t, Math.random() * 1.2);
  s.stop(t + dur);
  return s;
}

function env(param, t, attack, peak, hold, release) {
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  param.setValueAtTime(Math.max(0.0002, peak), t + attack + hold);
  param.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
}

function bus(c, dest, vol) {
  const g = c.createGain();
  g.gain.value = vol;
  g.connect(dest);
  return g;
}

// 合成効果音。どれも (context, 出力先, 開始時刻, 音量) を受け取る
export const SYNTHS = {
  // 歓声「わーっ！」：帯域ノイズ＋上がっていく声っぽい音
  crowd(c, dest, t, v) {
    const o = bus(c, dest, v);
    for (const [f, q, g] of [[1300, 0.8, 0.5], [550, 0.9, 0.35]]) {
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = q;
      const ga = c.createGain();
      env(ga.gain, t, 0.16, g, 0.5, 1.0);
      noise(c, t, 1.9, bp);
      bp.connect(ga);
      ga.connect(o);
    }
    for (let i = 0; i < 10; i++) {
      const st = t + rand(0, 0.2);
      const f0 = rand(330, 760);
      const osc = c.createOscillator();
      osc.type = i % 3 === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(f0, st);
      osc.frequency.exponentialRampToValueAtTime(f0 * rand(1.2, 1.5), st + rand(0.2, 0.4));
      osc.frequency.exponentialRampToValueAtTime(f0 * rand(0.85, 1.05), st + 1.3);
      const lfo = c.createOscillator();
      lfo.frequency.value = rand(5, 8);
      const lg = c.createGain();
      lg.gain.value = f0 * 0.03;
      lfo.connect(lg);
      lg.connect(osc.frequency);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = rand(800, 1400);
      bp.Q.value = 1.4;
      const ga = c.createGain();
      env(ga.gain, st, 0.1, rand(0.05, 0.09), rand(0.35, 0.6), rand(0.5, 0.8));
      osc.connect(bp);
      bp.connect(ga);
      ga.connect(o);
      osc.start(st);
      lfo.start(st);
      osc.stop(st + 1.8);
      lfo.stop(st + 1.8);
    }
    return 1.9;
  },

  // 拍手：短いノイズの粒をたくさん
  clap(c, dest, t, v) {
    const o = bus(c, dest, v * 1.6);
    for (let i = 0; i < 34; i++) {
      const st = t + Math.pow(Math.random(), 1.35) * 1.5;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = rand(1000, 2400);
      bp.Q.value = rand(0.8, 1.8);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, st);
      g.gain.exponentialRampToValueAtTime(rand(0.3, 0.7), st + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, st + rand(0.05, 0.11));
      noise(c, st, 0.14, bp);
      bp.connect(g);
      g.connect(o);
    }
    return 1.7;
  },

  // たいこ「ドン、ドドン！」
  drum(c, dest, t, v) {
    const o = bus(c, dest, v * 0.8);
    const hit = (st, a) => {
      for (const [type, f1, f2, k] of [['sine', 190, 70, 1], ['triangle', 330, 120, 0.35]]) {
        const osc = c.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(f1, st);
        osc.frequency.exponentialRampToValueAtTime(f2, st + 0.22);
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, st);
        g.gain.exponentialRampToValueAtTime(a * k, st + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 0.45);
        osc.connect(g);
        g.connect(o);
        osc.start(st);
        osc.stop(st + 0.5);
      }
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1200;
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.0001, st);
      ng.gain.exponentialRampToValueAtTime(a * 0.4, st + 0.003);
      ng.gain.exponentialRampToValueAtTime(0.0001, st + 0.1);
      noise(c, st, 0.14, lp);
      lp.connect(ng);
      ng.connect(o);
    };
    hit(t, 0.9);
    hit(t + 0.32, 0.7);
    hit(t + 0.48, 1);
    return 1.0;
  },

  // パフパフ（ラッパ）
  horn(c, dest, t, v) {
    const o = bus(c, dest, v * 0.8);
    const honk = (st) => {
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1150;
      bp.Q.value = 1.2;
      const g = c.createGain();
      env(g.gain, st, 0.012, 0.5, 0.1, 0.07);
      for (const [type, det] of [['sawtooth', 0], ['square', 7]]) {
        const osc = c.createOscillator();
        osc.type = type;
        osc.detune.value = det;
        osc.frequency.setValueAtTime(440, st);
        osc.frequency.exponentialRampToValueAtTime(350, st + 0.17);
        osc.connect(bp);
        osc.start(st);
        osc.stop(st + 0.26);
      }
      bp.connect(g);
      g.connect(o);
    };
    honk(t);
    honk(t + 0.24);
    return 0.6;
  },

  // ホイッスル「ピッ、ピッ、ピーッ」
  whistle(c, dest, t, v) {
    const o = bus(c, dest, v * 0.4);
    const blast = (st, dur) => {
      const osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 2650;
      const lfo = c.createOscillator();
      lfo.type = 'square';
      lfo.frequency.value = 36;
      const lg = c.createGain();
      lg.gain.value = 130;
      lfo.connect(lg);
      lg.connect(osc.frequency);
      const g = c.createGain();
      env(g.gain, st, 0.015, 0.6, dur, 0.05);
      osc.connect(g);
      g.connect(o);
      osc.start(st);
      lfo.start(st);
      osc.stop(st + dur + 0.1);
      lfo.stop(st + dur + 0.1);
      const hp = c.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3200;
      const ng = c.createGain();
      env(ng.gain, st, 0.01, 0.08, dur, 0.04);
      noise(c, st, dur + 0.08, hp);
      hp.connect(ng);
      ng.connect(o);
    };
    blast(t, 0.08);
    blast(t + 0.2, 0.08);
    blast(t + 0.4, 0.42);
    return 0.95;
  },

  // ファンファーレ「パパパ パーン！」
  fanfare(c, dest, t, v) {
    const o = bus(c, dest, v * 0.42);
    const notes = [[523.25, 0, 0.1], [659.25, 0.12, 0.1], [783.99, 0.24, 0.1], [1046.5, 0.36, 0.62]];
    for (const [f, off, d] of notes) {
      for (const det of [-7, 7]) {
        const osc = c.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f;
        osc.detune.value = det;
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(f * 1.5, t + off);
        lp.frequency.linearRampToValueAtTime(f * 5, t + off + 0.05);
        const g = c.createGain();
        env(g.gain, t + off, 0.015, 0.3, d, 0.14);
        osc.connect(lp);
        lp.connect(g);
        g.connect(o);
        osc.start(t + off);
        osc.stop(t + off + d + 0.2);
      }
    }
    // 最後に和音を重ねる
    for (const f of [659.25, 783.99]) {
      const osc = c.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = c.createGain();
      env(g.gain, t + 0.36, 0.02, 0.18, 0.55, 0.2);
      osc.connect(g);
      g.connect(o);
      osc.start(t + 0.36);
      osc.stop(t + 1.2);
    }
    return 1.2;
  },

  // カウントダウンの「ピッ」
  tick(c, dest, t, v) {
    const o = bus(c, dest, v);
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 880;
    const g = c.createGain();
    env(g.gain, t, 0.005, 0.55, 0.07, 0.08);
    osc.connect(g);
    g.connect(o);
    osc.start(t);
    osc.stop(t + 0.2);
    return 0.2;
  },

  // スタートの「ピーン！」
  go(c, dest, t, v) {
    const o = bus(c, dest, v);
    for (const [f, type, a] of [[1320, 'square', 0.18], [660, 'triangle', 0.45]]) {
      const osc = c.createOscillator();
      osc.type = type;
      osc.frequency.value = f;
      const g = c.createGain();
      env(g.gain, t, 0.006, a, 0.32, 0.2);
      osc.connect(g);
      g.connect(o);
      osc.start(t);
      osc.stop(t + 0.6);
    }
    return 0.6;
  },
};

export const SFX_IDS = ['crowd', 'clap', 'drum', 'horn', 'whistle', 'fanfare'];

export function playSfx(kind, vol = 0.6) {
  const c = ensure();
  if (!c || vol <= 0) return 0;
  if (c.state !== 'running') c.resume().catch(() => {});
  const k = kind === 'random' ? pick(SFX_IDS) : kind;
  const fn = SYNTHS[k];
  if (!fn) return 0;
  try {
    return fn(c, master, c.currentTime + 0.02, vol);
  } catch (e) {
    console.warn('sfx', e);
    return 0;
  }
}

/* ---------- 録音の再生 ---------- */
const bufCache = new Map();

function decode(c, arrayBuffer) {
  return new Promise((resolve, reject) => {
    const p = c.decodeAudioData(arrayBuffer, resolve, reject);
    if (p && typeof p.then === 'function') p.then(resolve, reject);
  });
}

// 前後の無音を切って、音量をそろえる（タップしてすぐ声が出るように）
function trimNormalize(c, raw) {
  const ch = raw.numberOfChannels;
  const len = raw.length;
  const sr = raw.sampleRate;
  let peak = 0;
  for (let k = 0; k < ch; k++) {
    const d = raw.getChannelData(k);
    for (let i = 0; i < len; i++) {
      const a = Math.abs(d[i]);
      if (a > peak) peak = a;
    }
  }
  if (peak < 1e-4) return raw;
  const th = Math.max(0.015, peak * 0.08);
  let start = len;
  let end = 0;
  for (let k = 0; k < ch; k++) {
    const d = raw.getChannelData(k);
    for (let i = 0; i < len; i++) if (Math.abs(d[i]) > th) { start = Math.min(start, i); break; }
    for (let i = len - 1; i >= 0; i--) if (Math.abs(d[i]) > th) { end = Math.max(end, i); break; }
  }
  start = Math.max(0, start - Math.floor(sr * 0.04));
  end = Math.min(len, end + Math.floor(sr * 0.15));
  if (end - start < sr * 0.05) return raw;
  const gain = Math.min(6, 0.9 / peak);
  const out = c.createBuffer(ch, end - start, sr);
  const fade = Math.min(256, out.length >> 2);
  for (let k = 0; k < ch; k++) {
    const src = raw.getChannelData(k);
    const dst = out.getChannelData(k);
    for (let i = start, j = 0; i < end; i++, j++) dst[j] = src[i] * gain;
    for (let i = 0; i < fade; i++) {
      const f = i / fade;
      dst[i] *= f;
      dst[dst.length - 1 - i] *= f;
    }
  }
  return out;
}

export async function decodeRecording(id, blob) {
  if (bufCache.has(id)) return bufCache.get(id);
  const c = ensure();
  if (!c) throw new Error('Web Audio が使えません');
  const raw = await decode(c, await blob.arrayBuffer());
  const buf = trimNormalize(c, raw);
  bufCache.set(id, buf);
  return buf;
}

export function forgetRecording(id) {
  bufCache.delete(id);
}

export function playBuffer(buf, vol = 1) {
  const c = ensure();
  if (!c) return Promise.resolve(false);
  if (c.state !== 'running') c.resume().catch(() => {});
  const s = c.createBufferSource();
  s.buffer = buf;
  const g = c.createGain();
  g.gain.value = vol;
  s.connect(g);
  g.connect(master);
  voices.add(s);
  return new Promise((resolve) => {
    s.onended = () => {
      voices.delete(s);
      resolve(true);
    };
    s.start();
  });
}

export function stopBuffers() {
  for (const s of voices) {
    try { s.stop(); } catch { /* noop */ }
  }
  voices.clear();
}

export const buffersPlaying = () => voices.size > 0;
