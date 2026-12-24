// 並べ替え問題（items は正しい順番で書いておく。表示時に混ぜる）
import { shuffle } from '../engine/session.js';

export const order = {
  type: 'order',
  label: '並べ替え',
  instant: false,

  validate(q) {
    if (!Array.isArray(q.items) || q.items.length < 2) return ['items は2つ以上必要です'];
    if (q.items.some((x) => typeof x !== 'string' || !x)) return ['items は文字列で指定します'];
    return new Set(q.items).size === q.items.length ? [] : ['items が重複しています'];
  },

  /** answer = ユーザーが並べた順の、元の番号の配列 */
  grade(q, answer) {
    return { correct: Array.isArray(answer) && answer.length === q.items.length && answer.every((v, i) => v === i) };
  },

  answerText(q) {
    return q.items.map((x, i) => `${i + 1}. ${x}`).join('\n');
  },

  render(q, ctx) {
    const { h } = ctx;
    let placed = [];
    let locked = false;
    let poolOrder = shuffle(q.items.map((_, i) => i), ctx.rng);
    // たまたま正解順に並んでしまったら混ぜ直す
    if (poolOrder.every((v, i) => v === i)) poolOrder = [...poolOrder.slice(1), poolOrder[0]];
    const slots = h('ol', { class: 'order__slots' });
    const pool = h('div', { class: 'order__pool' });

    const refresh = () => {
      slots.replaceChildren(...placed.map((i, pos) =>
        h('li', null, h('button', {
          type: 'button', class: 'order__item is-placed', disabled: locked,
          onclick: () => { placed = placed.filter((x) => x !== i); refresh(); },
        }, h('span', { class: 'order__num' }, String(pos + 1)), q.items[i]))));
      if (!placed.length) slots.append(h('li', { class: 'order__empty' }, '下のカードを正しい順にタップ'));
      pool.replaceChildren(...poolOrder.filter((i) => !placed.includes(i)).map((i) =>
        h('button', {
          type: 'button', class: 'order__item', disabled: locked,
          onclick: () => { placed.push(i); refresh(); },
        }, q.items[i])));
      ctx.onChange(placed.length === q.items.length);
    };
    refresh();

    return {
      el: h('div', { class: 'order' }, slots, pool),
      getAnswer: () => [...placed],
      reveal() {
        locked = true;
        refresh();
        [...slots.querySelectorAll('.order__item')].forEach((b, pos) =>
          b.classList.add(placed[pos] === pos ? 'is-correct' : 'is-wrong'));
      },
    };
  },
};
