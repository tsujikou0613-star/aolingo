// レッスンに出す問題の選び方（純粋なロジック）
import { statusOf, STATUS } from './srs.js';

export function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 出題の優先順：要復習 → 未学習 → 学習中 → 定着 */
const PRIORITY = [STATUS.REVIEW, STATUS.NEW, STATUS.LEARNING, STATUS.MASTERED];

export function buildSession({ questions, progress, now, size, rng = Math.random, onlyReview = false }) {
  const groups = Object.fromEntries(PRIORITY.map((s) => [s, []]));
  for (const q of questions) groups[statusOf(progress.get(q.id), now)].push(q);
  const order = onlyReview ? [STATUS.REVIEW] : PRIORITY;
  const picked = [];
  // 同じ形式ばかりにならないよう、1回のレッスンで同じ種類は4割までにする（ほかに選べる問題があるとき）
  const cap = Math.max(2, Math.ceil(size * 0.4));
  const counts = new Map();
  const deferred = [];
  for (const s of order) {
    for (const q of shuffle(groups[s], rng)) {
      if (picked.length >= size) break;
      const k = varietyKey(q);
      if ((counts.get(k) || 0) >= cap) { deferred.push(q); continue; }
      counts.set(k, (counts.get(k) || 0) + 1);
      picked.push(q);
    }
    // この優先度の中で足りなければ、見送った問題で埋める（優先度の順は守る）
    while (picked.length < size && deferred.length) picked.push(deferred.shift());
    deferred.length = 0;
  }
  // 優先度で選んだあと、出題順は混ぜる（同じ種類がなるべく続かないように）
  return spread(shuffle(picked, rng));
}

/** 問題の「見た目の種類」。形式と、図（地図・年表など）の有無で分ける */
export function varietyKey(q) {
  return `${q.type || ''}${q.material ? `+${q.material.kind}` : ''}`;
}

/** 同じ種類が連続しないように並べ替える（無理なときはそのまま） */
export function spread(list) {
  const rest = [...list];
  const out = [];
  while (rest.length) {
    const last = out.length ? varietyKey(out[out.length - 1]) : null;
    let i = rest.findIndex((q) => varietyKey(q) !== last);
    if (i < 0) i = 0;
    out.push(rest.splice(i, 1)[0]);
  }
  return out;
}
