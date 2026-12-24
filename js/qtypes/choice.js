// 四択問題 / 資料・画像選択問題（選択肢を1つ選ぶ形式）
import { shuffle } from '../engine/session.js';

function make({ type, label, needsMaterial }) {
  return {
    type,
    label,
    instant: true, // タップした時点で回答が確定する

    validate(q) {
      const errs = [];
      if (!Array.isArray(q.choices) || q.choices.length < 2) return ['choices は2つ以上必要です'];
      const seen = new Set();
      q.choices.forEach((c, i) => {
        if (!c || (!c.text && !c.image)) errs.push(`choices[${i}] に text か image が必要です`);
        if (c && c.image && !c.alt && !c.text) errs.push(`choices[${i}] の画像に alt が必要です`);
        const key = c && (c.text || c.image);
        if (seen.has(key)) errs.push(`選択肢が重複: ${key}`);
        seen.add(key);
      });
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length) errs.push('answer は choices の番号（0始まり）で指定します');
      if (needsMaterial && !q.material && !q.choices.some((c) => c && c.image)) errs.push('資料(material)か画像つき選択肢が必要です');
      return errs;
    },

    grade(q, answer) {
      return { correct: answer === q.answer };
    },

    answerText(q) {
      const c = q.choices[q.answer];
      return c.text || c.alt;
    },

    /** 選択肢ごとの「なぜ違うのか」 */
    details(q) {
      return q.choices
        .map((c, i) => (c.why ? { label: c.text || c.alt, text: c.why, correct: i === q.answer } : null))
        .filter(Boolean);
    },

    render(q, ctx) {
      const { h } = ctx;
      let selected = null;
      const order = q.fixedOrder ? q.choices.map((_, i) => i) : shuffle(q.choices.map((_, i) => i), ctx.rng);
      const buttons = new Map();
      const el = h('div', { class: 'choices' + (q.choices.some((c) => c.image) ? ' choices--image' : '') },
        order.map((i) => {
          const c = q.choices[i];
          const b = h('button', {
            type: 'button', class: 'choice',
            onclick: () => { selected = i; b.classList.add('is-selected'); ctx.submit(); },
          },
            c.image && h('img', { src: ctx.assetUrl(c.image), alt: c.alt || c.text || '', class: 'choice__img' }),
            c.text && h('span', { class: 'choice__text' }, c.text));
          buttons.set(i, b);
          return b;
        }));
      return {
        el,
        getAnswer: () => selected,
        reveal() {
          for (const [i, b] of buttons) {
            b.disabled = true;
            if (i === q.answer) b.classList.add('is-correct');
            else if (i === selected) b.classList.add('is-wrong');
          }
        },
      };
    },
  };
}

export const choice = make({ type: 'choice', label: '四択', needsMaterial: false });
export const imageChoice = make({ type: 'image-choice', label: '資料', needsMaterial: true });
