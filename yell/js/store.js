// 設定と記録の保存（localStorage が使えない環境でも動くように）
import { DEFAULTS, CHARACTERS, THEMES } from './data.js';
import { clone, getPath, setPath, dayKey } from './util.js';

const KEY = 'yellboost:settings:v1';
const STATS_KEY = 'yellboost:stats:v1';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// 既定値の形に合わせて、保存値のうち型が合うものだけ取り込む
function merge(base, over) {
  const out = {};
  for (const k of Object.keys(base)) {
    const b = base[k];
    const o = isObj(over) ? over[k] : undefined;
    if (k === 'chars') out[k] = isObj(o) ? o : {};
    else if (isObj(b)) out[k] = merge(b, o);
    else out[k] = o !== undefined && typeof o === typeof b ? o : b;
  }
  return out;
}

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* 保存できなくても使える */ }
}

function sanitize(s) {
  if (!CHARACTERS.some((c) => c.id === s.char)) s.char = DEFAULTS.char;
  if (!THEMES.some((t) => t.id === s.look.theme)) s.look.theme = DEFAULTS.look.theme;
  if (s.mode !== 'tap' && s.mode !== 'timer') s.mode = 'tap';
  return s;
}

export const store = {
  s: sanitize(merge(clone(DEFAULTS), read(KEY))),
  fns: new Set(),
  get(path) {
    return getPath(this.s, path);
  },
  set(path, value) {
    setPath(this.s, path, value);
    this.save();
    this.emit(path);
  },
  save() {
    write(KEY, this.s);
  },
  emit(path) {
    for (const fn of this.fns) {
      try { fn(path); } catch (e) { console.error(e); }
    }
  },
  on(fn) {
    this.fns.add(fn);
  },
  reset() {
    this.s = clone(DEFAULTS);
    this.save();
    this.emit('*');
  },
  // キャラごとの上書き設定（なければ作る）
  over(id) {
    if (!isObj(this.s.chars[id])) this.s.chars[id] = {};
    return this.s.chars[id];
  },
};

// キャラの基本データ＋ユーザーの上書きを合成
export function getChar(id) {
  const base = CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
  const o = isObj(store.s.chars[base.id]) ? store.s.chars[base.id] : {};
  const phrases = {};
  if (base.phrases) {
    for (const cat of Object.keys(base.phrases)) {
      const ov = o.phrases?.[cat];
      phrases[cat] = Array.isArray(ov) && ov.length ? ov : base.phrases[cat];
    }
  }
  return {
    ...base,
    voice: typeof o.voice === 'string' ? o.voice : '',
    pitch: typeof o.pitch === 'number' ? o.pitch : base.pitch,
    rate: typeof o.rate === 'number' ? o.rate : base.rate,
    phrases,
    edited: (cat) => Array.isArray(o.phrases?.[cat]),
  };
}

const STATS_DEF = { total: 0, day: '', today: 0, sessions: 0, seconds: 0, longest: 0, maxCombo: 0 };

export const stats = {
  d: merge(STATS_DEF, read(STATS_KEY)),
  roll() {
    const k = dayKey();
    if (this.d.day !== k) {
      this.d.day = k;
      this.d.today = 0;
    }
  },
  today() {
    this.roll();
    return this.d.today;
  },
  addCheer() {
    this.roll();
    this.d.total += 1;
    this.d.today += 1;
    this.save();
  },
  addSession(sec) {
    const s = Math.round(sec);
    this.d.sessions += 1;
    this.d.seconds += s;
    this.d.longest = Math.max(this.d.longest, s);
    this.save();
  },
  combo(n) {
    if (n > this.d.maxCombo) {
      this.d.maxCombo = n;
      this.save();
    }
  },
  save() {
    write(STATS_KEY, this.d);
  },
  reset() {
    this.d = { ...STATS_DEF, day: dayKey() };
    this.save();
  },
};
