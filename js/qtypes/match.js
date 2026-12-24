// 組み合わせ問題（左と右を正しく結ぶ）
import { shuffle } from '../engine/session.js';

export const match = {
  type: 'match',
  label: '組み合わせ',
  instant: false,

  validate(q) {
    if (!Array.isArray(q.pairs) || q.pairs.length < 2) return ['pairs は2組以上必要です'];
    const errs = [];
    const L = new Set(), R = new Set();
    q.pairs.forEach((p, i) => {
      if (!Array.isArray(p) || p.length !== 2 || !p[0] || !p[1]) return errs.push(`pairs[${i}] は [左, 右] の形にします`);
      if (L.has(p[0]) || R.has(p[1])) errs.push(`pairs[${i}] が重複しています`);
      L.add(p[0]); R.add(p[1]);
    });
    return errs;
  },

  /** answer[i] = 左i番に結んだ右の番号 */
  grade(q, answer) {
    return { correct: Array.isArray(answer) && q.pairs.every((_, i) => answer[i] === i) };
  },

  answerText(q) {
    return q.pairs.map(([l, r]) => `${l} ― ${r}`).join('\n');
  },

  render(q, ctx) {
    const { h } = ctx;
    const n = q.pairs.length;
    const link = new Array(n).fill(null); // 左i → 右j
    let activeLeft = null;
    let locked = false;
    const leftBtns = [], rightBtns = [];

    const refresh = () => {
      leftBtns.forEach((b, i) => {
        b.classList.toggle('is-active', activeLeft === i);
        b.classList.toggle('is-paired', link[i] != null);
        b.dataset.pair = link[i] != null ? String((i % 6) + 1) : '';
      });
      rightBtns.forEach((b, j) => {
        const i = link.indexOf(j);
        b.classList.toggle('is-paired', i >= 0);
        b.dataset.pair = i >= 0 ? String((i % 6) + 1) : '';
      });
      ctx.onChange(link.every((v) => v != null));
    };

    const tapLeft = (i) => {
      if (locked) return;
      if (link[i] != null) link[i] = null; // 結び直し
      activeLeft = i;
      refresh();
    };
    const tapRight = (j) => {
      if (locked) return;
      const owner = link.indexOf(j);
      if (activeLeft == null) {
        if (owner >= 0) { link[owner] = null; refresh(); }
        return;
      }
      if (owner >= 0) link[owner] = null;
      link[activeLeft] = j;
      const next = link.findIndex((v) => v == null);
      activeLeft = next >= 0 ? next : null;
      refresh();
    };

    q.pairs.forEach(([l], i) => {
      leftBtns[i] = h('button', { type: 'button', class: 'match__item', onclick: () => tapLeft(i) }, l);
    });
    q.pairs.forEach(([, r], j) => {
      rightBtns[j] = h('button', { type: 'button', class: 'match__item', onclick: () => tapRight(j) }, r);
    });
    const rightOrder = shuffle(q.pairs.map((_, j) => j), ctx.rng);
    const el = h('div', { class: 'match' },
      h('p', { class: 'hint' }, '左をえらんでから、合う右をタップ'),
      h('div', { class: 'match__cols' },
        h('div', { class: 'match__col' }, leftBtns),
        h('div', { class: 'match__col' }, rightOrder.map((j) => rightBtns[j]))));
    activeLeft = 0;
    refresh();

    return {
      el,
      getAnswer: () => [...link],
      reveal() {
        locked = true;
        activeLeft = null;
        leftBtns.forEach((b, i) => {
          b.disabled = true;
          b.classList.remove('is-active');
          b.classList.add(link[i] === i ? 'is-correct' : 'is-wrong');
        });
        rightBtns.forEach((b, j) => {
          b.disabled = true;
          b.classList.add(link[j] === j ? 'is-correct' : 'is-wrong');
        });
      },
    };
  },
};
