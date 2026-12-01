// マイ声援：録音（MediaRecorder）と保存（IndexedDB、端末内のみ）
import { audioCtx, decodeRecording, forgetRecording } from './audio.js';

const DB_NAME = 'yellboost';
const STORE = 'voices';
let dbPromise = null;

function db() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB が使えません'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

async function run(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const recs = {
  items: [], // { id, name, type, data(ArrayBuffer), created }
  ready: false,
  error: null,
  fns: new Set(),

  async load() {
    try {
      const all = await run('readonly', (st) => st.getAll());
      this.items = (all || []).sort((a, b) => a.created - b.created);
      this.error = null;
    } catch (e) {
      this.items = [];
      this.error = e;
    }
    this.ready = true;
    this.emit();
  },

  async add({ name, type, data }) {
    const item = {
      id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name,
      type: type || 'audio/webm',
      data,
      created: Date.now(),
    };
    await run('readwrite', (st) => st.put(item));
    this.items.push(item);
    this.emit();
    return item;
  },

  async rename(id, name) {
    const item = this.items.find((i) => i.id === id);
    if (!item || item.name === name) return;
    item.name = name;
    await run('readwrite', (st) => st.put(item));
    this.emit();
  },

  async remove(id) {
    await run('readwrite', (st) => st.delete(id));
    this.items = this.items.filter((i) => i.id !== id);
    forgetRecording(id);
    this.emit();
  },

  buffer(item) {
    return decodeRecording(item.id, new Blob([item.data], { type: item.type }));
  },

  on(fn) {
    this.fns.add(fn);
  },

  emit() {
    this.fns.forEach((fn) => fn());
  },
};

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/aac', 'audio/ogg;codecs=opus', 'audio/webm'];

export class VoiceRecorder {
  static supported() {
    return !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  }

  async start({ maxSec = 6, onTime, onLevel, onStop } = {}) {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const mime = MIME_CANDIDATES.find((t) => window.MediaRecorder.isTypeSupported?.(t)) || '';
    this.mr = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.chunks = [];
    this.mr.ondataavailable = (e) => {
      if (e.data && e.data.size) this.chunks.push(e.data);
    };
    this.mr.onstop = () => {
      const type = this.mr?.mimeType || mime || 'audio/webm';
      const blob = new Blob(this.chunks, { type });
      this.cleanup();
      onStop?.(blob);
    };
    const c = audioCtx();
    if (c) {
      try {
        this.src = c.createMediaStreamSource(this.stream);
        this.an = c.createAnalyser();
        this.an.fftSize = 512;
        this.src.connect(this.an);
        this.buf = new Uint8Array(this.an.fftSize);
      } catch { this.an = null; }
    }
    this.mr.start();
    this.t0 = performance.now();
    const loop = () => {
      if (!this.mr || this.mr.state !== 'recording') return;
      const sec = (performance.now() - this.t0) / 1000;
      onTime?.(sec);
      if (this.an) {
        this.an.getByteTimeDomainData(this.buf);
        let peak = 0;
        for (let i = 0; i < this.buf.length; i++) peak = Math.max(peak, Math.abs(this.buf[i] - 128));
        onLevel?.(peak / 128);
      }
      if (sec >= maxSec) {
        this.stop();
        return;
      }
      this.raf = requestAnimationFrame(loop);
    };
    loop();
  }

  get recording() {
    return !!this.mr && this.mr.state === 'recording';
  }

  stop() {
    if (this.mr && this.mr.state === 'recording') this.mr.stop();
  }

  cleanup() {
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    try { this.src?.disconnect(); } catch { /* noop */ }
    this.mr = null;
    this.stream = null;
    this.src = null;
    this.an = null;
  }
}
