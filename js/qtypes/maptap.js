// 地図タップ問題。material（kind: 'map'）の地図で、都道府県（pick: 'shape'）か記号（pick: 'mark'）をタップして答える。
//   answer: 'JP-11'（都道府県ID）または 'A'（記号）。answerText は正解の読み上げ用の文。
export const mapTap = {
  type: 'map-tap',
  label: '地図',
  instant: false,
  ownsMaterial: true, // 資料の地図は、この形式が自分で描く

  validate(q) {
    const errs = [];
    if (!q.material || q.material.kind !== 'map') return ['material（kind: "map"）が必要です'];
    if (!['shape', 'mark'].includes(q.pick)) errs.push('pick は shape か mark で指定します');
    if (typeof q.answer !== 'string' || !q.answer) errs.push('answer は都道府県ID（JP-11 など）か記号で指定します');
    if (!q.answerText) errs.push('answerText（正解を言葉で表した文）が必要です');
    if (q.pick === 'mark') {
      const labels = (q.material.show || []).map((x) => x.label).filter(Boolean);
      if (labels.length < 2) errs.push('記号つきの地点が2つ以上必要です');
      if (!labels.includes(q.answer)) errs.push('answer の記号が地図にありません');
      if (new Set(labels).size !== labels.length) errs.push('記号が重複しています');
    }
    return errs;
  },

  grade(q, answer) {
    return { correct: answer === q.answer };
  },

  answerText(q) {
    return q.answerText;
  },

  render(q, ctx) {
    let selected = null;
    const view = ctx.mapView(q.material, {
      pick: q.pick,
      onPick: (id) => { selected = id; view.select(id); ctx.onChange(true); },
    });
    const el = ctx.h('figure', { class: 'material material--map material--maptap' }, view.el,
      ctx.h('figcaption', null, q.pick === 'mark' ? '記号をタップして選ぼう' : '地図をタップして選ぼう'));
    return {
      el,
      getAnswer: () => selected,
      reveal() {
        view.lock();
        view.select(null);
        view.mark(q.answer, 'is-correct');
        if (selected && selected !== q.answer) view.mark(selected, 'is-wrong');
        view.revealNames(q.pick === 'shape' ? [...new Set([q.answer, selected].filter(Boolean))] : []);
      },
    };
  },
};
