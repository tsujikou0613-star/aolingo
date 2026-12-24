// 演出（効果音・紙ふぶき・振動）。音はその場で合成するので、音声ファイルも外部通信も使わない。
let audio = null;
let enabled = { sound: true, effects: true };

export function configureFx(settings) {
  enabled = { sound: settings.sound !== false, effects: settings.effects !== false };
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function ctx() {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  if (!audio) audio = new AC();
  if (audio.state === 'suspended') audio.resume().catch(() => {});
  return audio;
}

/** 音を1つ鳴らす: [周波数Hz, 開始(秒), 長さ(秒), 波形, 音量] */
function tone(ac, [freq, at, len, type = 'sine', vol = 0.16]) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  const t = ac.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + len + 0.02);
}

const SOUNDS = {
  correct: [[660, 0, 0.12, 'triangle'], [990, 0.09, 0.2, 'triangle']],
  combo: [[660, 0, 0.1, 'triangle'], [880, 0.08, 0.1, 'triangle'], [1320, 0.16, 0.26, 'triangle']],
  wrong: [[220, 0, 0.16, 'sine', 0.2], [175, 0.12, 0.24, 'sine', 0.2]],
  tap: [[520, 0, 0.05, 'sine', 0.06]],
  finish: [[523, 0, 0.14, 'triangle'], [659, 0.12, 0.14, 'triangle'], [784, 0.24, 0.14, 'triangle'], [1047, 0.36, 0.4, 'triangle']],
};

export function playSound(name) {
  if (!enabled.sound || !SOUNDS[name]) return;
  try {
    const ac = ctx();
    if (ac) for (const n of SOUNDS[name]) tone(ac, n);
  } catch { /* 音が出せない環境では何もしない */ }
}

export function vibrate(pattern) {
  if (!enabled.effects) return;
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch { /* 非対応 */ }
}

const COLORS = ['c1', 'c2', 'c3', 'c4', 'c5'];
/** 紙ふぶき。count を増やすと派手になる */
export function confetti(count = 28) {
  if (!enabled.effects || reducedMotion() || typeof document === 'undefined') return;
  const layer = document.createElement('div');
  layer.className = 'confetti';
  layer.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    p.className = `confetti__p confetti__p--${COLORS[i % COLORS.length]}`;
    p.style.setProperty('--x', `${Math.random() * 100}%`);
    p.style.setProperty('--dx', `${(Math.random() - 0.5) * 30}vw`);
    p.style.setProperty('--rot', `${Math.random() * 720 - 360}deg`);
    p.style.setProperty('--delay', `${Math.random() * 0.25}s`);
    p.style.setProperty('--dur', `${1.3 + Math.random() * 0.9}s`);
    layer.append(p);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 2800);
}

/** 数字を0から目標値までカウントアップ表示する */
export function countUp(el, to, { prefix = '', duration = 700 } = {}) {
  if (!enabled.effects || reducedMotion() || !(to > 0)) { el.textContent = `${prefix}${to}`; return; }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    el.textContent = `${prefix}${Math.round(to * (1 - (1 - t) ** 3))}`;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
