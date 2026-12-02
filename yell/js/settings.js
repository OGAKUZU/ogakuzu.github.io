// せってい画面：data-key でつないだコントロールの同期・セリフ編集・録音・きろく
import { $, $$, clamp, esc, fmtJa } from './util.js';
import {
  CHARACTERS, TTS_IDS, PHRASE_CATS, HONORS, SFX_KINDS, THEMES, PARTICLES, PREPS, SPURTS,
} from './data.js';
import { store, stats, getChar } from './store.js';
import { tts, playSfx, playBuffer, setSessionType, hasAudioSession } from './audio.js';
import { recs, VoiceRecorder } from './rec.js';

let api = null; // main.js から受け取る { toast, previewChar, previewPhrase, renderName, unlock, showWelcome, onStatsReset }
const body = () => $('#set-body');

const SETTING_DURATIONS = [60, 180, 300, 600, 1200, 1800, 0];

const chip = (v, label) => `<button class="chip" role="radio" data-v="${esc(v)}">${label}</button>`;
const OPTIONS = {
  honors: () => HONORS.map((h) => chip(h.v, esc(h.label))).join(''),
  sfx: () => SFX_KINDS.map((k) => chip(k.id, `${k.emoji} ${esc(k.label)}`)).join(''),
  durations: () => SETTING_DURATIONS.map((d) => chip(d, d ? `${d / 60}分` : '∞ エンドレス')).join(''),
  preps: () => PREPS.map((p) => chip(p, p ? `${p}秒` : 'なし')).join(''),
  spurts: () => SPURTS.map((s) => chip(s, `${s}秒`)).join(''),
  particles: () => PARTICLES.map((p) => chip(p.id, esc(p.label))).join(''),
  themes: () => THEMES.map((t) => `<button class="swatch" role="radio" data-v="${t.id}" aria-label="${esc(t.name)}"><i style="--sw:${t.color}"></i>${esc(t.name)}</button>`).join(''),
};

const charType = (id) => CHARACTERS.find((c) => c.id === id)?.type || 'tts';

/* ---------- 値の読み書き（char.* は選択中キャラの上書き設定） ---------- */
function keyGet(key) {
  if (key.startsWith('char.')) return getChar(store.s.char)[key.slice(5)];
  return store.get(key);
}

function keySet(key, value) {
  if (key.startsWith('char.')) {
    const id = store.s.char;
    store.over(id)[key.slice(5)] = value;
    store.save();
    store.emit(`chars.${id}`);
    return;
  }
  store.set(key, value);
}

function fmtValue(key, v) {
  const el = $(`input[type="range"][data-key="${key}"]`, body());
  const f = el?.dataset.fmt;
  if (typeof v !== 'number') return '';
  if (f === 'pct') return `${Math.round(v * 100)}%`;
  if (f === 'x') return `×${v.toFixed(2)}`;
  if (f === 'sec') return `${Math.round(v)}秒`;
  return String(v);
}

function fillRange(el) {
  const min = Number(el.min) || 0;
  const max = Number(el.max) || 1;
  el.style.setProperty('--p', `${((Number(el.value) - min) / (max - min)) * 100}%`);
}

/* ---------- 画面への反映 ---------- */
export function syncSettings() {
  const root = body();
  if (!root) return;
  for (const el of $$('[data-key]', root)) {
    const key = el.dataset.key;
    const v = keyGet(key);
    if (el.classList.contains('toggle')) {
      el.setAttribute('aria-checked', String(!!v));
    } else if (el.matches('input[type="range"]')) {
      if (typeof v === 'number') el.value = String(v);
      fillRange(el);
    } else if (el.matches('select')) {
      if (key !== 'char.voice') el.value = v ?? '';
    } else if (el.matches('input[type="text"]')) {
      if (document.activeElement !== el) el.value = v ?? '';
    } else {
      for (const o of $$('[data-v]', el)) {
        const ov = el.dataset.type === 'num' ? Number(o.dataset.v) : o.dataset.v;
        o.setAttribute('aria-checked', String(ov === v));
      }
    }
  }
  for (const out of $$('output[data-for]', root)) out.textContent = fmtValue(out.dataset.for, keyGet(out.dataset.for));
  for (const el of $$('[data-show]', root)) {
    const k = el.dataset.show;
    const neg = k.startsWith('!');
    const v = !!keyGet(neg ? k.slice(1) : k);
    el.hidden = neg ? v : !v;
  }
  const type = charType(store.s.char);
  for (const el of $$('[data-show-char]', root)) el.hidden = el.dataset.showChar !== type;
  for (const el of $$('[data-only="audiosession"]', root)) el.hidden = !hasAudioSession();

  const d = store.s.timer.duration;
  $('#dur-out').textContent = d ? fmtJa(d) : '∞（エンドレス）';
  $('#voice-char-name').textContent = getChar(store.s.char).name;
  $('#tts-warn').hidden = tts.supported;
  $('#wake-note').textContent = 'wakeLock' in navigator
    ? 'タイマー中にスマホがスリープしないようにします'
    : 'この端末・ブラウザでは使えません。画面の自動ロックを長めにしておいてね';
  buildVoiceSelect();
  renderPhrases();
  renderRecList();
  renderStats();
}

/* ---------- キャラえらび（設定画面とクイック選択で共用） ---------- */
export function renderCharGrids() {
  const active = store.s.char;
  for (const grid of $$('[data-char-grid]')) {
    grid.innerHTML = CHARACTERS.map((c) => {
      const on = c.id === active;
      let desc = c.desc;
      if (c.id === 'my') desc = recs.items.length ? `録音 ${recs.items.length}件の声で応援してくれる` : 'まだ録音なし。せっていから録音してね';
      return `<div class="char-card${on ? ' on' : ''}" style="--c:${c.color}">
        <button class="char-main" role="radio" aria-checked="${on}" data-char="${c.id}">
          <span class="ava">${c.emoji}</span>
          <span class="nm">${esc(c.name)}</span>
          <span class="ds">${esc(desc)}</span>
        </button>
        <button class="char-pv" data-preview-char="${c.id}" aria-label="${esc(c.name)}を試聴">▶</button>
        ${on ? '<span class="char-check" aria-hidden="true">✓</span>' : ''}
      </div>`;
    }).join('');
  }
}

/* ---------- 読み上げボイスの選択肢 ---------- */
function buildVoiceSelect() {
  const sel = $('#voice-select');
  if (!sel) return;
  const ch = getChar(store.s.char);
  const vs = tts.voices;
  const sig = vs.map((v) => v.voiceURI).join('|');
  if (sel.dataset.sig !== sig || !sel.options.length) {
    const groups = { female: [], male: [], '?': [] };
    vs.forEach((v) => groups[tts.gender(v)].push(v));
    const opt = (v) => `<option value="${esc(v.voiceURI)}">${esc(v.name)}</option>`;
    let html = '<option value="">自動（キャラに合う声）</option>';
    if (groups.female.length) html += `<optgroup label="女性の声">${groups.female.map(opt).join('')}</optgroup>`;
    if (groups.male.length) html += `<optgroup label="男性の声">${groups.male.map(opt).join('')}</optgroup>`;
    if (groups['?'].length) html += `<optgroup label="そのほかの声">${groups['?'].map(opt).join('')}</optgroup>`;
    sel.innerHTML = html;
    sel.dataset.sig = sig;
  }
  const exists = ch.voice && vs.some((v) => v.voiceURI === ch.voice);
  sel.value = exists ? ch.voice : '';
  const note = $('#voice-note');
  if (!tts.supported) note.textContent = '';
  else if (!vs.length) note.textContent = '日本語の読み上げ音声が見つかりませんでした（端末の標準の声で話します）。';
  else if (!exists) {
    const p = tts.pick(ch.gender, '');
    note.textContent = p.voice ? `いまは「${p.voice.name}」で話します。` : '';
    if (p.match === false) note.textContent += ` この端末には${ch.gender === 'male' ? '男性' : '女性'}の声がないので、高さを調整して近づけています。`;
  } else note.textContent = '';
}

/* ---------- セリフ編集 ---------- */
let peChar = null;
let peCat = 'normal';
const editId = () => peChar || (TTS_IDS.includes(store.s.char) ? store.s.char : TTS_IDS[0]);

function setPhrases(id, cat, arr) {
  const o = store.over(id);
  o.phrases = o.phrases && typeof o.phrases === 'object' ? o.phrases : {};
  if (arr) o.phrases[cat] = arr;
  else delete o.phrases[cat];
  store.save();
  store.emit(`chars.${id}`);
}

function renderPhrases() {
  const list = $('#pe-list');
  if (!list) return;
  const id = editId();
  $('#pe-char').value = id;
  const ch = getChar(id);
  const items = ch.phrases[peCat] || [];
  for (const b of $$('#pe-tabs [data-cat]')) b.setAttribute('aria-selected', String(b.dataset.cat === peCat));
  list.innerHTML = items.map((p, i) => `<li>
      <button class="mini-round" data-act="play" data-i="${i}" aria-label="再生">▶</button>
      <span class="tx">${esc(p).replaceAll('{name}', '<mark>呼び名</mark>')}</span>
      <button class="mini-round del" data-act="del" data-i="${i}" aria-label="削除"${items.length <= 1 ? ' disabled' : ''}>✕</button>
    </li>`).join('');
  $('#pe-reset').hidden = !ch.edited(peCat);
}

function initPhraseEditor() {
  $('#pe-char').innerHTML = TTS_IDS.map((id) => {
    const c = CHARACTERS.find((x) => x.id === id);
    return `<option value="${id}">${c.emoji} ${esc(c.name)}</option>`;
  }).join('');
  $('#pe-tabs').innerHTML = PHRASE_CATS.map((c) => `<button role="tab" data-cat="${c.id}" aria-selected="${c.id === peCat}">${esc(c.label)}</button>`).join('');
  $('#pe-char').addEventListener('change', (e) => {
    peChar = e.target.value;
    renderPhrases();
  });
  $('#pe-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    peCat = b.dataset.cat;
    renderPhrases();
  });
  $('#pe-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = editId();
    const items = getChar(id).phrases[peCat] || [];
    const i = Number(b.dataset.i);
    if (b.dataset.act === 'play') api.previewPhrase(id, items[i]);
    else if (b.dataset.act === 'del' && items.length > 1) {
      const next = items.slice();
      next.splice(i, 1);
      setPhrases(id, peCat, next);
      renderPhrases();
    }
  });
  $('#pe-add').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#pe-input');
    const text = input.value.trim().slice(0, 40);
    if (!text) return;
    const id = editId();
    const items = (getChar(id).phrases[peCat] || []).slice();
    items.push(text);
    setPhrases(id, peCat, items);
    input.value = '';
    renderPhrases();
    api.previewPhrase(id, text);
    const list = $('#pe-list');
    list.lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  $('#pe-name').addEventListener('click', () => {
    const input = $('#pe-input');
    const pos = input.selectionStart ?? input.value.length;
    input.value = `${input.value.slice(0, pos)}{name}、${input.value.slice(pos)}`;
    input.focus();
    const at = pos + '{name}、'.length;
    input.setSelectionRange(at, at);
  });
  $('#pe-reset').addEventListener('click', () => {
    setPhrases(editId(), peCat, null);
    renderPhrases();
    api.toast('初期セリフにもどしました');
  });
}

/* ---------- 録音 ---------- */
let recorder = null;
const meterHist = [];

function drawMeter(level) {
  const cv = $('#rec-meter');
  const g = cv.getContext('2d');
  meterHist.push(level);
  if (meterHist.length > 40) meterHist.shift();
  const w = cv.width;
  const h = cv.height;
  g.clearRect(0, 0, w, h);
  g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#FF5C8D';
  const bw = w / 40;
  meterHist.forEach((v, i) => {
    const bh = Math.max(4, Math.min(1, v * 1.8) * h);
    g.fillRect(i * bw + 1, (h - bh) / 2, bw - 2, bh);
  });
}

function setRecUI(state) {
  const btn = $('#rec-btn');
  btn.classList.toggle('on', state === 'rec');
  btn.setAttribute('aria-pressed', String(state === 'rec'));
  $('#rec-label').textContent = state === 'rec' ? 'ストップ' : state === 'starting' ? '準備中…' : '録音する';
  if (state === 'idle') {
    meterHist.length = 0;
    const cv = $('#rec-meter');
    cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
    $('#rec-time').textContent = 'タップして録音（最大6秒）';
  }
}

async function saveBlob(blob, name) {
  if (!blob || !blob.size) {
    api.toast('録音できませんでした');
    return;
  }
  if (blob.size > 8 * 1024 * 1024) {
    api.toast('ファイルが大きすぎます（8MBまで）');
    return;
  }
  let item;
  try {
    item = await recs.add({ name: (name || `声援 ${recs.items.length + 1}`).slice(0, 20), type: blob.type, data: await blob.arrayBuffer() });
  } catch {
    api.toast('保存できませんでした（プライベートブラウズでは保存できないことがあります）');
    return;
  }
  try {
    const buf = await recs.buffer(item);
    playBuffer(buf, store.s.recVol);
    api.toast(`「${item.name}」を保存しました`);
  } catch {
    await recs.remove(item.id).catch(() => {});
    api.toast('この音声は再生できない形式でした');
  }
}

async function toggleRecording() {
  if (recorder?.recording) {
    recorder.stop();
    return;
  }
  if (recorder) return;
  api.unlock();
  recorder = new VoiceRecorder();
  setRecUI('starting');
  try {
    await recorder.start({
      maxSec: 6,
      onTime: (s) => { $('#rec-time').textContent = `録音中… ${s.toFixed(1)} / 6.0秒`; },
      onLevel: drawMeter,
      onStop: async (blob) => {
        recorder = null;
        setRecUI('idle');
        setSessionType(store.s.forceSound);
        await saveBlob(blob);
      },
    });
    setRecUI('rec');
  } catch (err) {
    recorder?.cleanup();
    recorder = null;
    setRecUI('idle');
    api.toast(err?.name === 'NotAllowedError' ? 'マイクの使用が許可されていません。ブラウザの設定を確認してね' : '録音を開始できませんでした');
  }
}

function renderRecList() {
  const ul = $('#rec-list');
  if (!ul) return;
  const focused = document.activeElement?.closest?.('#rec-list');
  if (!focused) {
    ul.innerHTML = recs.items.map((it) => `<li data-id="${esc(it.id)}">
        <button class="mini-round" data-act="play" aria-label="再生">▶</button>
        <input class="text sm" type="text" value="${esc(it.name)}" maxlength="20" aria-label="録音の名前">
        <button class="mini-round del" data-act="del" aria-label="削除">🗑</button>
      </li>`).join('');
  }
  $('#rec-empty').hidden = recs.items.length > 0;
  $('#rec-empty').textContent = recs.error ? 'この環境では録音を保存できません' : 'まだ録音がありません';
  $('#rec-use').hidden = !recs.items.length || store.s.char === 'my';
}

function initRecorder() {
  const btn = $('#rec-btn');
  if (!VoiceRecorder.supported()) {
    btn.disabled = true;
    $('#rec-time').textContent = 'この端末・ブラウザでは録音できません（音声ファイルの追加はできます）';
  }
  btn.addEventListener('click', toggleRecording);
  $('#rec-file').addEventListener('change', async (e) => {
    api.unlock();
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    for (const f of files) await saveBlob(f, f.name.replace(/\.[^.]+$/, ''));
  });
  $('#rec-use').addEventListener('click', () => {
    store.set('char', 'my');
    api.toast('マイ声援で応援するよ！');
  });
  const list = $('#rec-list');
  list.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('li')?.dataset.id;
    const item = recs.items.find((i) => i.id === id);
    if (!item) return;
    if (b.dataset.act === 'play') {
      api.unlock();
      try { playBuffer(await recs.buffer(item), store.s.recVol); } catch { api.toast('再生できませんでした'); }
    } else if (b.dataset.act === 'del') {
      if (!b.classList.contains('armed')) {
        b.classList.add('armed');
        b.textContent = '削除？';
        setTimeout(() => {
          b.classList.remove('armed');
          b.textContent = '🗑';
        }, 2600);
        return;
      }
      await recs.remove(id).catch(() => api.toast('削除できませんでした'));
    }
  });
  list.addEventListener('change', (e) => {
    const input = e.target.closest('input');
    const id = input?.closest('li')?.dataset.id;
    if (id) recs.rename(id, input.value.trim().slice(0, 20) || '声援').catch(() => {});
  });
}

/* ---------- きろく ---------- */
function renderStats() {
  const d = stats.d;
  stats.roll();
  const set = (k, v) => {
    const el = $(`[data-stat="${k}"]`);
    if (el) el.textContent = v;
  };
  set('today', d.today.toLocaleString());
  set('total', d.total.toLocaleString());
  set('sessions', d.sessions.toLocaleString());
  set('seconds', d.seconds ? fmtJa(d.seconds) : '0秒');
  set('longest', d.longest ? fmtJa(d.longest) : '-');
  set('maxCombo', d.maxCombo.toLocaleString());
}

/* ---------- 項目ナビ ---------- */
let scrollAnim = 0;
let navLockUntil = 0; // ボタンで移動中は、スクロール位置による目次の切りかえを止める
export function showSection(id, smooth = true) {
  const root = body();
  const el = document.getElementById(id);
  if (!root || !el) return;
  const to = Math.min(Math.max(0, el.offsetTop - 6), root.scrollHeight - root.clientHeight);
  cancelAnimationFrame(scrollAnim);
  markNav(id);
  navLockUntil = performance.now() + (smooth ? 420 : 120);
  if (!smooth || document.documentElement.classList.contains('rm')) {
    root.scrollTop = to;
    return;
  }
  // ブラウザ標準のなめらかスクロールは遠いと1秒以上かかるので、短く動かす
  const from = root.scrollTop;
  const t0 = performance.now();
  const dur = 320;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    root.scrollTop = from + (to - from) * (1 - Math.pow(1 - k, 3));
    if (k < 1) scrollAnim = requestAnimationFrame(step);
  };
  scrollAnim = requestAnimationFrame(step);
}

function markNav(id) {
  for (const b of $$('#sec-nav [data-sec]')) {
    const on = b.dataset.sec === id;
    b.classList.toggle('on', on);
    if (on) b.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }
}

function initNav() {
  $('#sec-nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sec]');
    if (b) showSection(b.dataset.sec);
  });
  const root = body();
  let ticking = false;
  root.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      if (performance.now() < navLockUntil) return;
      const top = root.scrollTop + 40;
      let current = null;
      for (const c of $$('.card[id]', root)) if (c.offsetTop <= top) current = c.id;
      if (root.scrollTop + root.clientHeight >= root.scrollHeight - 4) current = $$('.card[id]', root).pop()?.id;
      if (current) markNav(current);
    });
  }, { passive: true });
}

/* ---------- 2回押しで確定（うっかり防止） ---------- */
function confirmTap(btn, armedLabel, action) {
  if (btn.dataset.armed) {
    clearTimeout(Number(btn.dataset.timer));
    delete btn.dataset.armed;
    btn.classList.remove('armed');
    btn.textContent = btn.dataset.label;
    action();
    return;
  }
  btn.dataset.label = btn.textContent;
  btn.dataset.armed = '1';
  btn.classList.add('armed');
  btn.textContent = armedLabel;
  btn.dataset.timer = String(setTimeout(() => {
    delete btn.dataset.armed;
    btn.classList.remove('armed');
    btn.textContent = btn.dataset.label;
  }, 3000));
}

/* ---------- 開いたとき ---------- */
export function onSettingsOpen(section) {
  peChar = null;
  syncSettings();
  requestAnimationFrame(() => showSection(section || 's-voice', false));
}

/* ---------- イベント ---------- */
let previewTimer = 0;
function previewSoon() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => api.previewChar(store.s.char), 220);
}

function onClick(e) {
  const t = e.target;
  const toggle = t.closest('.toggle[data-key]');
  if (toggle) {
    keySet(toggle.dataset.key, !keyGet(toggle.dataset.key));
    syncSettings();
    return;
  }
  const opt = t.closest('[data-v]');
  const group = opt?.parentElement?.closest('[data-key]');
  if (opt && group) {
    const v = group.dataset.type === 'num' ? Number(opt.dataset.v) : opt.dataset.v;
    keySet(group.dataset.key, v);
    if (group.dataset.key === 'sfx.kind') {
      api.unlock();
      playSfx(v, Math.max(0.2, store.s.sfx.vol));
    }
    syncSettings();
    return;
  }
  const step = t.closest('[data-step]');
  if (step) {
    const cur = store.s.timer.duration || 60;
    store.set('timer.duration', clamp(cur + Number(step.dataset.step), 10, 7200));
    syncSettings();
  }
}

let dragging = false; // スライダー操作中は画面全体の再描画をしない（重くならないように）

function onInput(e) {
  const el = e.target;
  const key = el.dataset?.key;
  if (!key) return;
  if (el.matches('input[type="range"]')) {
    let v = Number(el.value);
    // ランダム間隔は 最短 ≦ 最長 を保つ
    if (key === 'timer.rmin' && v > store.s.timer.rmax) store.s.timer.rmax = v;
    if (key === 'timer.rmax' && v < store.s.timer.rmin) store.s.timer.rmin = v;
    v = Math.round(v * 100) / 100;
    dragging = true;
    try { keySet(key, v); } finally { dragging = false; }
    fillRange(el);
    for (const out of $$(`output[data-for="${key}"]`, body())) out.textContent = fmtValue(key, v);
    if (key.startsWith('timer.r')) syncSettings();
  } else if (el.matches('input[type="text"]')) {
    keySet(key, el.value.slice(0, Number(el.maxLength) > 0 ? Number(el.maxLength) : 40));
  }
}

function onChange(e) {
  const el = e.target;
  const key = el.dataset?.key;
  if (!key) return;
  if (el.matches('select')) {
    keySet(key, el.value);
    syncSettings();
    if (key === 'char.voice') previewSoon();
  } else if (el.matches('input[type="range"]') && el.hasAttribute('data-preview')) {
    previewSoon();
  }
}

export function initSettings(hooks) {
  api = hooks;
  for (const el of $$('[data-options]')) el.innerHTML = OPTIONS[el.dataset.options]?.() || '';
  const root = body();
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  $('#voice-preview').addEventListener('click', () => api.previewChar(store.s.char));
  $('#char-reset').addEventListener('click', () => {
    const o = store.over(store.s.char);
    delete o.voice;
    delete o.pitch;
    delete o.rate;
    store.save();
    store.emit(`chars.${store.s.char}`);
    syncSettings();
    api.previewChar(store.s.char);
  });
  $('#stats-reset').addEventListener('click', (e) => confirmTap(e.currentTarget, 'もう一度押すとリセット', () => {
    stats.reset();
    renderStats();
    api.onStatsReset();
    api.toast('きろくをリセットしました');
  }));
  $('#settings-reset').addEventListener('click', (e) => confirmTap(e.currentTarget, 'もう一度押すと初期化（録音・きろくは残ります）', () => {
    store.reset();
    syncSettings();
    api.toast('設定を初期化しました');
  }));
  $('#show-welcome').addEventListener('click', () => api.showWelcome());
  initPhraseEditor();
  initRecorder();
  initNav();
  tts.onChange(() => buildVoiceSelect());
  recs.on(() => renderRecList());
  store.on(() => {
    if (!dragging && !$('#settings-sheet').hidden) syncSettings();
  });
}
