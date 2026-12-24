// はじめに（学年と、いまの学期を選ぶ）。初回に出るほか、設定からいつでも開ける
import { h } from '../util/dom.js';
import { termForMonth, unitIdsForTerm } from '../engine/exam.js';

export function welcomeView(ctx) {
  const { index } = ctx.content;
  const { settings } = ctx.store.state;
  const first = !settings.onboarded;
  const playable = (gradeId) => [...index.units.values()].some((i) => i.gradeId === gradeId && i.unit.pack);

  let gradeId = index.grades.some((g) => g.id === settings.gradeId && playable(g.id)) ? settings.gradeId : null;
  let termId = index.terms.some((t) => t.id === settings.termId)
    ? settings.termId : termForMonth(index.terms, new Date().getMonth() + 1);

  const note = h('p', { class: 'welcome__note muted' });
  const startBtn = h('button', { type: 'button', class: 'btn btn--primary btn--xl btn--block' }, first ? 'はじめる' : 'これで決定');
  const gradeBtns = index.grades.map((g) => h('button', {
    type: 'button', class: 'pick', disabled: !playable(g.id),
  }, h('b', null, g.title),
    !playable(g.id) ? h('small', null, '準備中')
      : index.coverage(g.id).ready < index.coverage(g.id).total && h('small', null, '一部のみ')));
  const termBtns = index.terms.map((t) => h('button', { type: 'button', class: 'pick' }, h('b', null, t.title)));

  const update = () => {
    gradeBtns.forEach((b, i) => {
      const on = index.grades[i].id === gradeId;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    termBtns.forEach((b, i) => {
      const on = index.terms[i].id === termId;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    startBtn.disabled = !gradeId;
    const n = gradeId && termId ? unitIdsForTerm(index, gradeId, termId).length : 0;
    note.textContent = !gradeId ? '学年をえらんでください。'
      : n > 0 ? `この学期の単元が ${n} こあります。ここから始めましょう！`
        : 'この学期の問題は準備中です。同じ学年のほかの単元から始めます。';
  };
  gradeBtns.forEach((b, i) => b.addEventListener('click', () => { gradeId = index.grades[i].id; update(); }));
  termBtns.forEach((b, i) => b.addEventListener('click', () => { termId = index.terms[i].id; update(); }));

  const finish = async (patch) => {
    await ctx.store.updateSettings({ ...patch, onboarded: true });
    ctx.go('home');
  };
  startBtn.addEventListener('click', () => finish({
    gradeId, termId,
    // 学習マップも、えらんだ学年・学期から開く
    lastGradeId: gradeId, lastTermId: unitIdsForTerm(index, gradeId, termId).length ? termId : null,
  }));

  update();
  return h('div', { class: 'page welcome' },
    h('header', { class: 'welcome__head' },
      h('img', { class: 'boot__logo', src: 'icons/icon.svg', alt: '' }),
      h('h1', null, first ? 'Aolingo へようこそ！' : '学年と学期'),
      h('p', { class: 'muted' }, first
        ? 'あなたに合った単元から始められるように、2つだけ教えてください。'
        : '「学習スタート」で始まる単元は、ここでえらんだ学年と学期から決まります。')),
    h('section', { class: 'card' },
      h('h2', null, `① ${index.labels.grade || '学年'}は？`),
      h('div', { class: 'picks' }, gradeBtns)),
    index.terms.length > 0 && h('section', { class: 'card' },
      h('h2', null, `② いまは何${index.labels.term || '学期'}？`),
      h('div', { class: 'picks' }, termBtns),
      h('p', { class: 'muted welcome__hint' }, '学期が変わったら、設定からいつでも変えられます。')),
    note,
    startBtn,
    first
      ? h('button', { type: 'button', class: 'btn btn--block welcome__skip', onclick: () => finish({}) }, 'あとで決める')
      : h('a', { class: 'btn btn--block', href: '#/settings' }, 'もどる'));
}
