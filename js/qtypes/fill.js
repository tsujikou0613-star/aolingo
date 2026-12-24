// 穴埋め問題。text の {{1}} {{2}} … が空欄。
// bank（語群）があればタップで選ぶ形式、なければ文字入力。
import { shuffle } from '../engine/session.js';

const BLANK = /\{\{(\d+)\}\}/g;

export function normalizeText(s) {
  return String(s ?? '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
}

function parts(text) {
  // ['文', 1, '文', 2, '文'] の形に分解
  const out = [];
  let last = 0;
  for (const m of text.matchAll(BLANK)) {
    out.push(text.slice(last, m.index), Number(m[1]));
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}

export const fill = {
  type: 'fill',
  label: '穴埋め',
  instant: false,

  validate(q) {
    if (typeof q.text !== 'string') return ['text が必要です'];
    if (!Array.isArray(q.blanks) || !q.blanks.length) return ['blanks が必要です'];
    const errs = [];
    const nums = parts(q.text).filter((p) => typeof p === 'number');
    if (nums.length !== q.blanks.length || nums.some((n, i) => n !== i + 1)) errs.push('text の {{番号}} は 1 から順に、blanks と同じ数だけ書きます');
    q.blanks.forEach((b, i) => {
      if (!b || !Array.isArray(b.answers) || !b.answers.length) errs.push(`blanks[${i}].answers が必要です`);
      else if (q.bank && !q.bank.includes(b.answers[0])) errs.push(`bank に正解「${b.answers[0]}」がありません`);
    });
    if (q.bank && new Set(q.bank).size !== q.bank.length) errs.push('bank が重複しています');
    return errs;
  },

  /** answer = 空欄ごとの文字列の配列 */
  grade(q, answer) {
    const correct = Array.isArray(answer) && q.blanks.every((b, i) =>
      b.answers.some((a) => normalizeText(a) === normalizeText(answer[i])) && normalizeText(answer[i]) !== '');
    return { correct };
  },

  /** 一覧表示用の短い問題文（空欄つきの文そのもの） */
  summary(q) {
    return parts(q.text).map((p) => (typeof p === 'number' ? '（　　）' : p)).join('');
  },

  answerText(q) {
    return parts(q.text).map((p) => (typeof p === 'number' ? `【${q.blanks[p - 1].answers[0]}】` : p)).join('');
  },

  render(q, ctx) {
    const { h } = ctx;
    const n = q.blanks.length;
    const values = new Array(n).fill('');
    let locked = false;
    const slotEls = [];
    const ready = () => ctx.onChange(values.every((v) => normalizeText(v) !== ''));
    let bankEl = null;

    const sentence = h('p', { class: 'fill__text' }, parts(q.text).map((p) => {
      if (typeof p !== 'number') return p;
      const i = p - 1;
      if (q.bank) {
        slotEls[i] = h('button', {
          type: 'button', class: 'fill__slot',
          onclick: () => { if (!locked && values[i]) { values[i] = ''; refresh(); } },
        });
      } else {
        slotEls[i] = h('input', {
          type: 'text', class: 'fill__input', autocomplete: 'off', autocapitalize: 'off', spellcheck: false,
          'aria-label': `空欄${p}`, enterkeyhint: 'done',
          oninput: (e) => { values[i] = e.target.value; ready(); },
          onkeydown: (e) => {
            if (e.key === 'Enter' && !e.isComposing && values.every((v) => normalizeText(v) !== '')) ctx.submit();
          },
        });
      }
      return slotEls[i];
    }));

    const refresh = () => {
      if (!q.bank) return ready();
      slotEls.forEach((s, i) => {
        s.textContent = values[i] || `（${i + 1}）`;
        s.classList.toggle('is-filled', !!values[i]);
      });
      for (const b of bankEl.children) b.disabled = locked || values.includes(b.textContent);
      ready();
    };

    if (q.bank) {
      bankEl = h('div', { class: 'fill__bank' }, shuffle(q.bank, ctx.rng).map((word) =>
        h('button', {
          type: 'button', class: 'chip-btn',
          onclick: () => {
            const i = values.indexOf('');
            if (locked || i < 0) return;
            values[i] = word;
            refresh();
          },
        }, word)));
    }
    refresh();

    return {
      el: h('div', { class: 'fill' }, sentence, bankEl),
      getAnswer: () => [...values],
      reveal() {
        locked = true;
        slotEls.forEach((s, i) => {
          s.disabled = true;
          const ok = q.blanks[i].answers.some((a) => normalizeText(a) === normalizeText(values[i]));
          s.classList.add(ok ? 'is-correct' : 'is-wrong');
        });
        if (bankEl) for (const b of bankEl.children) b.disabled = true;
      },
    };
  },
};
