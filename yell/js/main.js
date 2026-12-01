// エールブースト！ — メイン
import { $, $$, clamp, rand, pick, shuffle, fmtClock, fmtJa, esc } from './util.js';
import { TTS_IDS, DURATIONS, INTERVALS, COMBO_MSGS, ANNOUNCE } from './data.js';
import { store, stats, getChar } from './store.js';
import { tts, unlockAudio, playSfx, playBuffer, stopBuffers, buffersPlaying, setSessionType } from './audio.js';
import { recs } from './rec.js';
import { CheerTimer } from './timer.js';
import { fx } from './fx.js';
import { initSettings, syncSettings, renderCharGrids, onSettingsOpen } from './settings.js';

const S = () => store.s;
const root = document.documentElement;
const app = $('#app');
const cheerBtn = $('#cheer-btn');
const sheets = { char: $('#char-sheet'), settings: $('#settings-sheet') };
const overlays = { welcome: $('#welcome'), prep: $('#prep'), finish: $('#finish') };
const WELCOMED_KEY = 'yellboost:welcomed';

const isReduced = () => root.classList.contains('rm');

/* =========================================================
 * 見た目
 * ======================================================= */
function applyLook() {
  const L = S().look;
  root.dataset.theme = L.theme;
  const cs = getComputedStyle(root);
  const v = (n) => cs.getPropertyValue(n).trim();
  $('meta[name="theme-color"]').setAttribute('content', v('--bg') || '#FFF3E8');
  const rm = L.motion === 'on' || (L.motion === 'auto' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  root.classList.toggle('rm', rm);
  const label = (L.label || '').trim() || 'がんばれ！';
  const el = $('#cheer-label');
  el.textContent = label;
  el.style.setProperty('--len', String(Math.max(4, [...label].length)));
  cheerBtn.setAttribute('aria-label', `声援をもらう（${label}）`);
  fx.setColors([v('--primary'), v('--yellow'), v('--mint'), v('--sky'), v('--orange'), v('--primary-2')], v('--line'));
}

function renderCharChip() {
  const c = getChar(S().char);
  const ava = $('#char-ava');
  ava.textContent = c.emoji;
  ava.style.setProperty('--c', c.color);
  $('#char-name').textContent = c.name;
}

function renderToday(bump = false) {
  $('#today-count').textContent = stats.today().toLocaleString();
  if (bump) restartAnim($('.today-chip'), 'bump');
}

function restartAnim(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

let toastTimer = 0;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

/* =========================================================
 * モード
 * ======================================================= */
function applyMode() {
  const m = S().mode;
  app.dataset.mode = m;
  for (const b of $$('.mode-tab')) b.setAttribute('aria-selected', String(b.dataset.mode === m));
}

function setMode(m) {
  if (m === S().mode) return;
  if (timer.active) {
    toast('タイマー中は切りかえできません（■ おわる で止めてね）');
    return;
  }
  store.set('mode', m);
}

/* =========================================================
 * セリフと声
 * ======================================================= */
function renderName(t) {
  const name = (S().name || '').trim();
  if (name) return t.replaceAll('{name}', name + S().honor);
  return t.replace(/\{name\}[、,，!！\s]*/g, '').trim() || 'がんばれー！';
}

const bags = new Map();
const seqIdx = new Map();
let lastPhrase = '';
function nextPhrase(ch, cat) {
  let list = ch.phrases?.[cat];
  if (!list || !list.length) list = ch.phrases?.normal || [];
  if (!list.length) return 'がんばれー！';
  const key = `${ch.id}:${cat}`;
  if (S().order === 'seq') {
    const i = ((seqIdx.get(key) ?? -1) + 1) % list.length;
    seqIdx.set(key, i);
    return list[i];
  }
  let bag = bags.get(key);
  if (!bag || !bag.items.length || bag.src !== list) {
    const items = shuffle(list.slice());
    if (items.length > 1 && items[items.length - 1] === lastPhrase) items.unshift(items.pop());
    bag = { src: list, items };
    bags.set(key, bag);
  }
  lastPhrase = bag.items.pop();
  return lastPhrase;
}

function voiceParams(ch) {
  const p = tts.pick(ch.gender, ch.voice);
  let pitch = ch.pitch;
  // 自動選択で希望の性別の声がない端末では、高さで寄せる
  if (!p.exact && p.match === false) pitch = ch.gender === 'male' ? pitch * 0.75 : pitch * 1.2;
  return { voice: p.voice, pitch: clamp(pitch, 0.1, 2), rate: ch.rate, volume: S().voiceVol };
}

function speakAs(ch, text, { interrupt = false } = {}) {
  if (!tts.supported) return;
  const vp = voiceParams(ch);
  if (interrupt && voiceBusy()) {
    tts.cancel();
    stopBuffers();
    setTimeout(() => tts.speak(text, vp), 70);
  } else {
    tts.speak(text, vp);
  }
}

const voiceBusy = () => tts.speaking() || buffersPlaying();
const announcerChar = () => getChar(TTS_IDS.includes(S().char) ? S().char : TTS_IDS[0]);

let lastRecId = null;
function pickRecording() {
  const items = recs.items;
  if (items.length <= 1) return items[0];
  let it;
  do { it = pick(items); } while (it.id === lastRecId);
  lastRecId = it.id;
  return it;
}

async function playRecording(item) {
  try {
    const buf = await recs.buffer(item);
    playBuffer(buf, S().recVol);
  } catch {
    toast('録音を再生できませんでした');
  }
}

// だれが応援するか（みんなで／マイ声援の解決）
function resolveSpeaker(cat) {
  const id = S().char;
  if (id === 'mix') {
    if (recs.items.length && cat !== 'finish' && Math.random() < 0.3) return { kind: 'rec', ch: getChar('my') };
    return { kind: 'tts', ch: getChar(pick(TTS_IDS)) };
  }
  if (id === 'my') {
    if (recs.items.length && cat !== 'finish') return { kind: 'rec', ch: getChar('my') };
    return { kind: 'tts', ch: getChar(TTS_IDS[0]), noRec: true };
  }
  return { kind: 'tts', ch: getChar(id) };
}

/* =========================================================
 * 声援！
 * ======================================================= */
let lastSfxAt = 0;
let warnedNoRec = false;
let warnedNoTts = false;

function cheer({ cat = 'normal', source = 'tap', sfx = true, intensity = 1 } = {}) {
  unlockAudio();
  const sp = resolveSpeaker(cat);
  if (sp.noRec && source === 'tap' && !warnedNoRec) {
    warnedNoRec = true;
    toast('マイ声援がまだないので「黄色い声援」で応援するね。録音はせっていから！');
  }
  if (sp.kind === 'tts' && !tts.supported && !warnedNoTts) {
    warnedNoTts = true;
    toast('この端末では読み上げ音声が使えません。マイ声援（録音）を使ってね');
  }
  const busy = voiceBusy();
  const playVoice = !(busy && S().overlap === 'wait' && source === 'tap');
  if (playVoice) {
    if (sp.kind === 'rec') {
      const item = pickRecording();
      if (busy) {
        tts.cancel();
        stopBuffers();
      }
      playRecording(item);
      showBubble(item.name, sp.ch);
    } else {
      const text = renderName(nextPhrase(sp.ch, cat));
      speakAs(sp.ch, text, { interrupt: busy });
      showBubble(text, sp.ch);
    }
  } else {
    nudgeBubble();
  }
  if (sfx && S().sfx.on) {
    const t = performance.now();
    if (t - lastSfxAt > 420) {
      lastSfxAt = t;
      playSfx(S().sfx.kind, S().sfx.vol);
    }
  }
  cheerFx(intensity);
  stats.addCheer();
  renderToday(true);
}

// 「！」「、」などの後ろでだけ改行されるように区切る（「ラ/スト」のような変な改行を防ぐ）
function phraseHTML(text) {
  const segs = String(text).match(/[^！？!?、。…]+[！？!?、。…]*|[！？!?、。…]+/g) || [text];
  return segs.map((s) => `<span class="seg">${esc(s)}</span>`).join('');
}

let bubbleTimer = 0;
function showBubble(text, who) {
  if (!S().look.bubble) return;
  const b = $('#bubble');
  $('#bubble-text').innerHTML = phraseHTML(text);
  $('#bubble-who').textContent = who.emoji;
  b.style.setProperty('--who', who.color);
  b.style.setProperty('--rot', `${rand(-4, 4).toFixed(1)}deg`);
  b.classList.remove('hide', 'nudge');
  restartAnim(b, 'show');
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => {
    b.classList.remove('show', 'nudge');
    b.classList.add('hide');
  }, 1700 + [...text].length * 70);
}

function nudgeBubble() {
  const b = $('#bubble');
  if (!b.classList.contains('show') && !b.classList.contains('nudge')) return;
  b.classList.remove('show');
  restartAnim(b, 'nudge');
}

function cheerFx(intensity = 1) {
  const r = cheerBtn.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  if (!isReduced()) {
    fx.burst(cx, cy, { kind: S().look.particle, n: Math.round(14 * intensity), r0: r.width * 0.42, power: 0.9 + intensity * 0.12 });
    const ring = document.createElement('span');
    ring.className = 'ripple';
    ring.addEventListener('animationend', () => ring.remove());
    $('#cheer-wrap').appendChild(ring);
  }
  if (S().look.flash && !isReduced()) restartAnim($('#flash'), 'go');
  if (S().look.vibrate && navigator.vibrate) {
    try { navigator.vibrate(intensity > 1.6 ? [30, 40, 50] : 22); } catch { /* noop */ }
  }
}

/* ---------- コンボ ---------- */
let combo = 0;
let lastTapAt = 0;
let comboTimer = 0;
function bumpCombo() {
  const t = performance.now();
  combo = t - lastTapAt < 1400 ? combo + 1 : 1;
  lastTapAt = t;
  const el = $('#combo');
  if (combo >= 2) {
    $('#combo-n').textContent = combo;
    $('#combo-msg').textContent = COMBO_MSGS[combo] || $('#combo-msg').dataset.keep || 'COMBO';
    if (COMBO_MSGS[combo]) {
      $('#combo-msg').dataset.keep = COMBO_MSGS[combo];
      if (combo >= 10 && !isReduced()) restartAnim($('.stage'), 'shake');
    }
    el.classList.add('show');
    restartAnim(el, 'bump');
    stats.combo(combo);
  }
  clearTimeout(comboTimer);
  comboTimer = setTimeout(() => {
    el.classList.remove('show', 'bump');
    delete $('#combo-msg').dataset.keep;
    combo = 0;
  }, 1500);
  return combo;
}

function onCheerTap() {
  const n = bumpCombo();
  timer.countTap();
  cheer({ cat: timer.spurt ? 'spurt' : 'normal', source: 'tap', intensity: 1 + Math.min(n, 20) * 0.06 });
}

/* ---------- 試聴 ---------- */
function previewChar(id) {
  unlockAudio();
  const ch = getChar(id);
  if (ch.type === 'rec') {
    if (!recs.items.length) {
      toast('まだ録音がありません。「🎙️ マイ声援」で録音してね');
      return;
    }
    tts.cancel();
    stopBuffers();
    playRecording(pickRecording());
    return;
  }
  if (ch.type === 'mix') {
    previewChar(pick(TTS_IDS));
    return;
  }
  if (!tts.supported) {
    toast('この端末では読み上げ音声が使えません');
    return;
  }
  tts.cancel();
  stopBuffers();
  speakAs(ch, renderName(nextPhrase(ch, 'normal')));
}

function previewPhrase(id, text) {
  unlockAudio();
  tts.cancel();
  stopBuffers();
  speakAs(getChar(id), renderName(text));
}

function selectChar(id, fromQuick) {
  store.set('char', id);
  previewChar(id);
  if (fromQuick) setTimeout(() => closeSheet(sheets.char), 420);
}

/* =========================================================
 * タイマー
 * ======================================================= */
const ring = $('.ring');
const ringProg = $('#ring-prog');
const ringEdge = $('#ring-edge');
let lastFace = '';

function setRing(p) {
  const off = (100 - clamp(p, 0, 1) * 100).toFixed(2);
  ringProg.style.strokeDashoffset = off;
  ringEdge.style.strokeDashoffset = off;
  ring.classList.toggle('zero', p <= 0.002);
}

function setFace(label, time, sub) {
  const key = `${label}|${time}|${sub}`;
  if (key === lastFace) return;
  lastFace = key;
  $('#t-label').textContent = label;
  $('#t-time').innerHTML = [...time].map((ch) => (ch === ':' ? '<span class="c">:</span>' : `<span class="d">${ch}</span>`)).join('');
  $('#t-sub').textContent = sub;
}

function renderTimerIdle() {
  const d = S().timer.duration;
  setFace('タイマー', d ? fmtClock(d) : '∞', 'スタートで自動エール');
  setRing(0);
}

function renderTimerRun(s) {
  let label = s.infinite ? 'けいか' : 'のこり';
  let sub = s.nextIn != null ? `次のエールまで ${Math.ceil(s.nextIn)}秒` : 'ラストまでがんばれ！';
  if (s.state === 'paused') {
    label = '一時停止中';
    sub = 'TAPで追加エール';
  }
  setFace(label, s.infinite ? fmtClock(s.el, 'floor') : fmtClock(s.rem), sub);
  setRing(s.progress);
}

function durLabel(d) {
  if (!d) return '∞';
  return d % 60 === 0 ? `${d / 60}分` : fmtJa(d);
}

function renderTimerChips() {
  const T = S().timer;
  const durs = DURATIONS.filter((d) => d);
  if (T.duration && !durs.includes(T.duration)) durs.push(T.duration);
  durs.sort((a, b) => a - b).push(0);
  $('#dur-chips').innerHTML = durs.map((d) => `<button class="chip" role="radio" data-v="${d}" aria-checked="${d === T.duration}">${durLabel(d)}</button>`).join('');
  const ints = INTERVALS.slice();
  if (!T.random && !ints.includes(T.interval)) ints.push(T.interval);
  ints.sort((a, b) => a - b);
  $('#int-chips').innerHTML = ints.map((v) => `<button class="chip" role="radio" data-v="${v}" aria-checked="${!T.random && v === T.interval}">${v}秒</button>`).join('')
    + `<button class="chip" role="radio" data-v="random" aria-checked="${T.random}">🎲 ランダム</button>`;
  const parts = [T.prep ? `準備${T.prep}秒` : '準備なし', T.spurt ? `スパート${T.spurtSec}秒` : '', T.announce ? 'アナウンス' : ''].filter(Boolean);
  $('#tp-note').textContent = `${parts.join(' · ')}　⚙ 細かく設定`;
}

const fxCanvas = $('#fx');

function showOverlay(el) {
  // ゴール画面では紙ふぶきを「背景の上・カードの下」に降らせる
  if (el === overlays.finish) el.prepend(fxCanvas);
  el.hidden = false;
  root.classList.add('locked');
}

function hideOverlay(el) {
  el.hidden = true;
  if (el === overlays.finish && fxCanvas.parentElement === el) document.body.appendChild(fxCanvas);
  if (!anyLayerOpen()) root.classList.remove('locked');
}

function anyLayerOpen() {
  return Object.values(sheets).some((s) => !s.hidden) || Object.values(overlays).some((o) => !o.hidden);
}

function setPrepNum(n) {
  const el = $('#prep-num');
  el.textContent = n;
  restartAnim(el, 'tick');
}

let wakeLock = null;
async function keepAwake(on) {
  if (!on) {
    const w = wakeLock;
    wakeLock = null;
    try { await w?.release(); } catch { /* noop */ }
    return;
  }
  if (!S().timer.wake || !('wakeLock' in navigator) || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { /* 省電力モードなど */ }
}

function announce(text, isSpurt) {
  const ch = announcerChar();
  speakAs(ch, renderName(text), { interrupt: true });
  showBubble(text, { emoji: '📣', color: '#FFE066' });
  if (isSpurt) {
    if (S().sfx.on) playSfx('horn', Math.max(0.3, S().sfx.vol));
    cheerFx(2.2);
  }
}

function finishRun(res) {
  app.classList.remove('running', 'spurt');
  setPauseLabel(false);
  keepAwake(false);
  hideOverlay(overlays.prep);
  renderTimerIdle();
  if (res.elapsed >= 5) stats.addSession(res.elapsed);
  const ch = announcerChar();
  const phrase = renderName(nextPhrase(ch, 'finish'));
  if (res.completed) {
    if (S().timer.finish) {
      playSfx('fanfare', Math.max(0.35, S().sfx.vol));
      setTimeout(() => playSfx('crowd', Math.max(0.3, S().sfx.vol)), 650);
      speakAs(ch, phrase, { interrupt: true });
      if (!isReduced()) fx.rain(2800, S().look.particle === 'none' ? 'none' : 'confetti');
    } else {
      playSfx('go', 0.7);
    }
  } else {
    tts.cancel();
    stopBuffers();
  }
  if (res.completed || res.elapsed >= 5) {
    $('#finish-title').textContent = res.completed ? 'ゴール！おつかれさま！' : 'おつかれさま！';
    $('#finish-msg').innerHTML = phraseHTML(phrase);
    $('#fin-time').textContent = fmtClock(res.elapsed, 'floor');
    $('#fin-cheers').textContent = res.cheers.toLocaleString();
    showOverlay(overlays.finish);
    setTimeout(() => $('#fin-again').focus({ preventScroll: true }), 80);
  }
}

const timer = new CheerTimer({
  onPrepStart(n) {
    showOverlay(overlays.prep);
    setPrepNum(n);
    app.classList.add('running');
    keepAwake(true);
  },
  onPrepCount(n) {
    setPrepNum(n);
    if (n <= 3) playSfx('tick', 0.7);
  },
  onRunStart() {
    hideOverlay(overlays.prep);
    app.classList.add('running');
    keepAwake(true);
    playSfx('go', 0.7);
    cheer({ cat: 'start', source: 'timer', sfx: false, intensity: 1.6 });
  },
  onCheer(cat) {
    cheer({ cat, source: 'timer', intensity: cat === 'spurt' ? 1.5 : 1.1 });
  },
  onAnnounce: announce,
  onSpurt(on) {
    app.classList.toggle('spurt', on);
    if (on && !isReduced()) restartAnim($('.stage'), 'shake');
  },
  onFinalCount() {
    playSfx('tick', 0.8);
    restartAnim($('#t-time'), 'pulse');
  },
  onTick: renderTimerRun,
  onFinish: finishRun,
  onCancel() {
    hideOverlay(overlays.prep);
    app.classList.remove('running', 'spurt');
    keepAwake(false);
    tts.cancel();
    renderTimerIdle();
  },
});

function startTimer() {
  unlockAudio();
  hideOverlay(overlays.finish);
  const prep = S().timer.prep;
  if (prep > 0) speakAs(announcerChar(), prep >= 5 ? ANNOUNCE.prepLong(prep) : ANNOUNCE.prepShort, { interrupt: true });
  timer.start();
}

const ICON_PLAY = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.6-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8z"/></svg>';
const ICON_PAUSE = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="4.5" width="4.5" height="15" rx="1.6"/><rect x="14" y="4.5" width="4.5" height="15" rx="1.6"/></svg>';
function setPauseLabel(paused) {
  $('#btn-pause').innerHTML = paused ? `${ICON_PLAY}再開` : `${ICON_PAUSE}一時停止`;
}

function togglePause() {
  if (timer.state === 'run') {
    timer.pause();
    tts.cancel();
    stopBuffers();
    setPauseLabel(true);
  } else if (timer.state === 'paused') {
    unlockAudio();
    timer.resume();
    setPauseLabel(false);
  }
}

/* =========================================================
 * シート・オーバーレイ
 * ======================================================= */
let lastFocus = null;
function openSheet(wrap) {
  if (!wrap.hidden) return;
  lastFocus = document.activeElement;
  wrap.classList.remove('closing');
  wrap.hidden = false;
  $('.sheet', wrap).style.transform = '';
  root.classList.add('locked');
  setTimeout(() => $('.sheet-head [data-close]', wrap)?.focus({ preventScroll: true }), 60);
}

function closeSheet(wrap) {
  if (!wrap || wrap.hidden || wrap.classList.contains('closing')) return;
  wrap.classList.add('closing');
  setTimeout(() => {
    wrap.hidden = true;
    wrap.classList.remove('closing');
    $('.sheet', wrap).style.transform = '';
    if (!anyLayerOpen()) root.classList.remove('locked');
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  }, 250);
}

function openSettings(section) {
  if (!overlays.welcome.hidden) dismissWelcome();
  if (!sheets.char.hidden) {
    sheets.char.hidden = true;
    sheets.char.classList.remove('closing');
  }
  openSheet(sheets.settings);
  onSettingsOpen(section);
}

function initDrag(wrap) {
  const head = $('[data-drag]', wrap);
  const sheet = $('.sheet', wrap);
  let y0 = null;
  let dy = 0;
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    y0 = e.clientY;
    dy = 0;
    head.setPointerCapture(e.pointerId);
    sheet.style.transition = 'none';
  });
  head.addEventListener('pointermove', (e) => {
    if (y0 == null) return;
    dy = Math.max(0, e.clientY - y0);
    sheet.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (y0 == null) return;
    y0 = null;
    sheet.style.transition = 'transform .25s ease';
    if (dy > 100) closeSheet(wrap);
    else sheet.style.transform = '';
    setTimeout(() => { sheet.style.transition = ''; }, 260);
  };
  head.addEventListener('pointerup', end);
  head.addEventListener('pointercancel', end);
}

function showWelcome() {
  for (const s of Object.values(sheets)) {
    s.hidden = true;
    s.classList.remove('closing');
  }
  showOverlay(overlays.welcome);
  setTimeout(() => $('#welcome-go').focus({ preventScroll: true }), 80);
}

function dismissWelcome() {
  try { localStorage.setItem(WELCOMED_KEY, '1'); } catch { /* noop */ }
  hideOverlay(overlays.welcome);
}

function closeTop() {
  if (!overlays.finish.hidden) hideOverlay(overlays.finish);
  else if (!overlays.prep.hidden) timer.stop();
  else if (!sheets.settings.hidden) closeSheet(sheets.settings);
  else if (!sheets.char.hidden) closeSheet(sheets.char);
  else if (!overlays.welcome.hidden) dismissWelcome();
}

/* =========================================================
 * イベント
 * ======================================================= */
function bindEvents() {
  // 大きなボタン
  cheerBtn.addEventListener('pointerdown', () => cheerBtn.classList.add('down'));
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) cheerBtn.addEventListener(ev, () => cheerBtn.classList.remove('down'));
  cheerBtn.addEventListener('click', () => {
    cheerBtn.classList.remove('down');
    restartAnim(cheerBtn, 'boing');
    onCheerTap();
  });
  cheerBtn.addEventListener('animationend', (e) => {
    if (e.animationName === 'boing') cheerBtn.classList.remove('boing');
  });
  cheerBtn.addEventListener('contextmenu', (e) => e.preventDefault());

  // モード
  for (const b of $$('.mode-tab')) b.addEventListener('click', () => setMode(b.dataset.mode));

  // タイマー
  $('#dur-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (b) store.set('timer.duration', Number(b.dataset.v));
  });
  $('#int-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    if (b.dataset.v === 'random') store.set('timer.random', true);
    else {
      S().timer.random = false;
      store.set('timer.interval', Number(b.dataset.v));
    }
  });
  $('#btn-start').addEventListener('click', startTimer);
  $('#btn-pause').addEventListener('click', togglePause);
  $('#btn-stop').addEventListener('click', () => timer.stop());
  $('#prep-skip').addEventListener('click', () => {
    unlockAudio();
    timer.skipPrep();
  });
  $('#prep-cancel').addEventListener('click', () => timer.stop());
  $('#fin-again').addEventListener('click', () => {
    fx.clear();
    startTimer();
  });
  $('#fin-close').addEventListener('click', () => {
    fx.clear();
    hideOverlay(overlays.finish);
  });

  // シート
  $('#btn-settings').addEventListener('click', () => openSettings());
  $('#char-chip').addEventListener('click', () => {
    renderCharGrids();
    openSheet(sheets.char);
  });
  initDrag(sheets.char);
  initDrag(sheets.settings);

  // はじめて
  $('#welcome-go').addEventListener('click', () => {
    unlockAudio();
    dismissWelcome();
    const ch = announcerChar();
    const text = renderName('{name}、いっしょにがんばろうね！');
    speakAs(ch, text);
    showBubble(text, ch);
    cheerFx(1.6);
  });

  // まとめて受けるクリック
  document.addEventListener('click', (e) => {
    const t = e.target;
    const closer = t.closest('[data-close]');
    if (closer) {
      closeSheet(closer.closest('.sheet-wrap'));
      return;
    }
    const go = t.closest('[data-goto]');
    if (go) {
      e.preventDefault();
      openSettings(go.dataset.goto);
      return;
    }
    const pv = t.closest('[data-preview-char]');
    if (pv) {
      previewChar(pv.dataset.previewChar);
      return;
    }
    const cc = t.closest('[data-char]');
    if (cc) selectChar(cc.dataset.char, !!cc.closest('#char-sheet'));
  });

  // キーボード・リモコン
  const CHEER_KEYS = new Set([' ', 'Enter', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp']);
  let swallowSpaceUp = false;
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeTop();
      return;
    }
    if (!CHEER_KEYS.has(e.key) || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    if (anyLayerOpen()) return;
    const t = e.target;
    if (t.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (t === cheerBtn && (e.key === ' ' || e.key === 'Enter')) return; // ボタン自身のクリックにまかせる
    if (e.key === 'Enter' && t !== document.body && t.closest?.('button, a')) return;
    e.preventDefault();
    if (e.key === ' ') swallowSpaceUp = true;
    restartAnim(cheerBtn, 'boing');
    onCheerTap();
  });
  document.addEventListener('keyup', (e) => {
    if (e.key === ' ' && swallowSpaceUp) {
      swallowSpaceUp = false;
      e.preventDefault();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    tts.resume();
    if (timer.active) keepAwake(true);
    renderToday();
  });

  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', applyLook);
}

/* =========================================================
 * はじめ
 * ======================================================= */
function onStore(path) {
  const all = path === '*';
  if (all || path.startsWith('look')) applyLook();
  if (all || path === 'char' || path.startsWith('chars')) {
    renderCharChip();
    renderCharGrids();
    if (S().char === 'my' || S().char === 'mix') preloadRecordings();
  }
  if (all || path.startsWith('timer')) {
    renderTimerChips();
    if (!timer.active) renderTimerIdle();
  }
  if (all || path === 'forceSound') setSessionType(S().forceSound);
  if (all || path === 'mode') applyMode();
}

function preloadRecordings() {
  for (const it of recs.items) recs.buffer(it).catch(() => {});
}

function init() {
  tts.init();
  setSessionType(S().forceSound);
  applyLook();
  applyMode();
  renderCharChip();
  renderToday();
  renderTimerChips();
  renderTimerIdle();
  initSettings({
    toast,
    previewChar,
    previewPhrase,
    renderName,
    unlock: unlockAudio,
    showWelcome,
    onStatsReset: () => renderToday(),
  });
  renderCharGrids();
  store.on(onStore);
  recs.on(() => {
    renderCharGrids();
    if (S().char === 'my' || S().char === 'mix') preloadRecordings();
  });
  recs.load();
  bindEvents();

  let welcomed = false;
  try { welcomed = !!localStorage.getItem(WELCOMED_KEY); } catch { welcomed = false; }
  if (!welcomed) showWelcome();

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      try {
        navigator.serviceWorker.register('sw.js').catch(() => {});
      } catch { /* 埋め込み表示などでは使えない */ }
    });
  }

  // テスト・デバッグ用の小さな入口
  window.__yell = { store, stats, timer, cheer, syncSettings };
}

init();
