// 画面エフェクト：ハート・星・紙ふぶきのパーティクル（キャンバス1枚）
const cv = document.getElementById('fx');
const g = cv.getContext('2d');

let W = 0;
let H = 0;
let DPR = 1;
let parts = [];
let raf = 0;
let lastT = 0;
let rainUntil = 0;
let rainKind = 'confetti';
let colors = ['#FF5C8D', '#FFD23F', '#2FD3AE', '#4FB2FF', '#FF8A3D', '#9B6BFF'];
let line = '#2E2347';

function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth;
  H = window.innerHeight;
  cv.width = Math.round(W * DPR);
  cv.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize);
resize();

const SHAPES = {
  heart(s) {
    g.beginPath();
    g.moveTo(0, s * 0.42);
    g.bezierCurveTo(-s * 1.05, -s * 0.2, -s * 0.52, -s * 1.02, 0, -s * 0.42);
    g.bezierCurveTo(s * 0.52, -s * 1.02, s * 1.05, -s * 0.2, 0, s * 0.42);
    g.closePath();
  },
  star(s) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? s * 0.46 : s;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
  },
  confetti(s) {
    g.beginPath();
    g.rect(-s * 0.7, -s * 0.36, s * 1.4, s * 0.72);
  },
  dot(s) {
    g.beginPath();
    g.arc(0, 0, s * 0.5, 0, Math.PI * 2);
  },
  spark(s) {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? s * 0.24 : s;
      const a = -Math.PI / 2 + (i * Math.PI) / 4;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
  },
};
const ALL = Object.keys(SHAPES);

function shapeFor(kind) {
  const r = Math.random();
  switch (kind) {
    case 'heart': return r < 0.82 ? 'heart' : 'spark';
    case 'star': return r < 0.78 ? 'star' : 'spark';
    case 'confetti': return r < 0.8 ? 'confetti' : 'dot';
    default: return ALL[Math.floor(r * ALL.length)];
  }
}

const color = () => colors[Math.floor(Math.random() * colors.length)];

function wake() {
  if (!raf) {
    lastT = performance.now();
    raf = requestAnimationFrame(loop);
  }
}

function spawn(p) {
  if (parts.length > 360) parts.shift();
  parts.push(p);
}

function loop(t) {
  const dt = Math.min(2.5, (t - lastT) / 16.667);
  lastT = t;
  if (t < rainUntil) {
    for (let i = 0; i < 2; i++) {
      spawn({
        x: Math.random() * W, y: -24, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3, g: 0.04,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.2, s: 8 + Math.random() * 8,
        life: 0, max: 420, shape: shapeFor(rainKind), c: color(), drag: 0.995, sway: Math.random() * 6.28,
      });
    }
  }
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, W, H);
  g.lineJoin = 'round';
  g.lineWidth = 2;
  g.strokeStyle = line;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life += dt;
    const drag = Math.pow(p.drag, dt);
    p.vx *= drag;
    p.vy = p.vy * drag + p.g * dt;
    if (p.sway !== undefined) {
      p.sway += 0.05 * dt;
      p.x += Math.sin(p.sway) * 0.8 * dt;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    if (p.life > p.max || p.y > H + 40) {
      parts.splice(i, 1);
      continue;
    }
    g.save();
    g.globalAlpha = Math.max(0, Math.min(1, (p.max - p.life) / 16, p.life / 3));
    g.translate(p.x, p.y);
    g.rotate(p.rot);
    if (p.shape === 'confetti') g.scale(1, Math.cos(p.life * 0.15 + p.rot) || 0.05);
    SHAPES[p.shape](p.s);
    g.fillStyle = p.c;
    g.fill();
    if (p.shape !== 'spark' && p.shape !== 'dot') g.stroke();
    g.restore();
  }
  if (parts.length || t < rainUntil) {
    raf = requestAnimationFrame(loop);
  } else {
    raf = 0;
    g.clearRect(0, 0, W, H);
  }
}

export const fx = {
  setColors(list, lineColor) {
    if (list?.length) colors = list;
    if (lineColor) line = lineColor;
  },

  // (x, y) を中心に、半径 r0 の円周からはじける
  burst(x, y, { kind = 'mix', n = 18, r0 = 0, power = 1 } = {}) {
    if (kind === 'none') return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (4 + Math.random() * 7) * power;
      spawn({
        x: x + Math.cos(a) * r0, y: y + Math.sin(a) * r0,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 3, g: 0.22,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3, s: 7 + Math.random() * 9,
        life: 0, max: 50 + Math.random() * 35, shape: shapeFor(kind), c: color(), drag: 0.975,
      });
    }
    wake();
  },

  // 上から紙ふぶき
  rain(ms = 2600, kind = 'confetti') {
    if (kind === 'none') return;
    rainUntil = performance.now() + ms;
    rainKind = kind;
    wake();
  },

  clear() {
    parts = [];
    rainUntil = 0;
  },
};
