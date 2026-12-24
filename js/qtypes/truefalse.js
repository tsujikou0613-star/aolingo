// 正誤問題（文が正しいか、まちがっているか）
export const truefalse = {
  type: 'truefalse',
  label: '○✕',
  instant: true,

  validate(q) {
    return typeof q.answer === 'boolean' ? [] : ['answer は true か false で指定します'];
  },

  grade(q, answer) {
    return { correct: answer === q.answer };
  },

  answerText(q) {
    return q.answer ? '○（正しい）' : '✕（まちがい）';
  },

  render(q, ctx) {
    const { h } = ctx;
    let selected = null;
    const mk = (value, mark, text) => {
      const b = h('button', {
        type: 'button', class: 'choice choice--tf',
        onclick: () => { selected = value; b.classList.add('is-selected'); ctx.submit(); },
      }, h('span', { class: 'choice__mark' }, mark), h('span', { class: 'choice__text' }, text));
      return b;
    };
    const yes = mk(true, '○', '正しい');
    const no = mk(false, '✕', 'まちがい');
    return {
      el: h('div', { class: 'choices choices--tf' }, yes, no),
      getAnswer: () => selected,
      reveal() {
        for (const [value, b] of [[true, yes], [false, no]]) {
          b.disabled = true;
          if (value === q.answer) b.classList.add('is-correct');
          else if (value === selected) b.classList.add('is-wrong');
        }
      },
    };
  },
};
