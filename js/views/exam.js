// テスト範囲を決める画面と、ホームに出す「テスト範囲」カード
import { h } from '../util/dom.js';
import { localDateStr } from '../engine/dates.js';
import { summarize } from '../engine/srs.js';
import { daysBetween, examUnitIds, unitIdsForTerm, nextExamUnit } from '../engine/exam.js';
import { pageHeader, progressBar, emptyNote } from './common.js';

/** テストまでの日数の表示 */
function daysLabel(exam, today) {
  const d = exam.date ? daysBetween(today, exam.date) : null;
  if (d == null) return null;
  if (d > 0) return { text: `あと${d}日`, over: false };
  if (d === 0) return { text: '今日がテスト！', over: false };
  return { text: 'テスト終了', over: true };
}

/** ホームに出すカード */
export async function examCard(ctx) {
  const { state } = ctx.store;
  const { index } = ctx.content;
  const exam = state.settings.exam;
  const ids = examUnitIds(index, exam);
  if (!ids.length) {
    return h('section', { class: 'card exam exam--empty' },
      h('div', { class: 'exam__icon', 'aria-hidden': 'true' }, '🎯'),
      h('div', { class: 'exam__text' },
        h('h2', null, 'テスト範囲を決めよう'),
        h('p', { class: 'muted' }, '次のテストに出る単元を選んでおくと、ここからすぐに勉強を始められます。')),
      h('a', { class: 'btn btn--primary btn--block', href: '#/exam' }, 'テスト範囲を決める'));
  }

  const now = Date.now();
  const stats = await Promise.all(ids.map(async (unitId) => {
    const s = summarize(await ctx.content.loadPack(unitId), state.progress, now);
    return { unitId, ...s };
  }));
  const total = stats.reduce((n, s) => n + s.total, 0);
  const cleared = stats.reduce((n, s) => n + s.cleared, 0);
  const review = stats.reduce((n, s) => n + s.review, 0);
  const pct = total ? Math.round((cleared / total) * 100) : 0;
  const days = daysLabel(exam, localDateStr(now));
  const nextId = nextExamUnit(stats);
  const size = Math.min(state.settings.lessonSize, total);

  return h('section', { class: 'card exam' },
    h('div', { class: 'card__head' },
      h('h2', null, '🎯 ', exam.title || 'テスト範囲'),
      days && h('span', { class: 'pill ' + (days.over ? '' : 'pill--exam') }, days.text)),
    h('div', { class: 'exam__progress' },
      progressBar(pct, 'pbar--exam'),
      h('b', null, `${pct}%`)),
    h('p', { class: 'muted exam__meta' }, `${ids.length}単元 ・ ${cleared} / ${total}問クリア`, review > 0 && ` ・ 要復習 ${review}問`),
    days?.over && h('p', { class: 'muted' }, 'テストおつかれさま！次のテストの範囲に変えましょう。'),
    h('button', {
      type: 'button', class: 'btn btn--primary btn--xl btn--block',
      onclick: () => ctx.startLesson({ mode: 'exam' }),
    }, h('span', null, 'テスト勉強スタート'), h('small', null, `テスト範囲から${size}問（苦手と未学習を優先）`)),
    nextId && h('a', { class: 'row exam__next', href: `#/unit/${encodeURIComponent(nextId)}` },
      h('span', { class: 'row__icon' }, index.units.get(nextId).field.icon || '📖'),
      h('span', { class: 'row__main' }, h('small', null, '次はこの単元がおすすめ'), h('b', null, index.units.get(nextId).unit.title)),
      h('span', { class: 'row__chev', 'aria-hidden': 'true' }, '›')),
    !nextId && total > 0 && h('p', { class: 'exam__done' }, '🎉 範囲の問題をすべて1回は正解しました。復習で仕上げよう！'),
    h('details', { class: 'exam__units' },
      h('summary', null, `範囲の単元を見る（${ids.length}）`),
      h('ul', { class: 'exam__list' }, stats.map((s) => {
        const u = index.units.get(s.unitId);
        return h('li', null, h('a', { href: `#/unit/${encodeURIComponent(s.unitId)}` },
          h('span', { class: 'exam__uname' }, state.profile.clearedUnits[s.unitId] && '🏆 ', u.unit.title),
          progressBar(s.total ? (s.cleared / s.total) * 100 : 0),
          h('small', null, `${s.cleared}/${s.total}`)));
      }))),
    h('div', { class: 'exam__links' },
      h('a', { class: 'link', href: '#/map' }, 'マップで見る'),
      h('a', { class: 'link', href: '#/exam' }, '範囲を変える')));
}

/** テスト範囲を決める画面 */
export function examView(ctx) {
  const { index } = ctx.content;
  const { state } = ctx.store;
  const exam = state.settings.exam;
  const selected = new Set(examUnitIds(index, exam));
  const playable = [...index.units.entries()].filter(([, info]) => info.unit.pack);
  if (!playable.length) return h('div', { class: 'page' }, emptyNote('📭', '学習コンテンツがまだ登録されていません。'));

  // 最初に開く学年：範囲に入っている単元の学年 → 前回マップで見ていた学年 → 問題のある最初の学年
  const firstSelected = playable.find(([id]) => selected.has(id));
  let gradeId = firstSelected?.[1].gradeId
    || (playable.some(([, i]) => i.gradeId === state.settings.lastGradeId) ? state.settings.lastGradeId : playable[0][1].gradeId);

  const boxes = new Map(); // unitId → checkbox
  const countEl = h('b', null, '0');
  const saveBtn = h('button', { type: 'button', class: 'btn btn--primary btn--block' }, 'この範囲で決定');
  const update = () => {
    const n = [...boxes.values()].filter((b) => b.checked).length;
    countEl.textContent = String(n);
    saveBtn.disabled = n === 0;
  };
  const setMany = (ids, on) => { for (const id of ids) if (boxes.has(id)) boxes.get(id).checked = on; update(); };

  const titleInput = h('input', {
    type: 'text', class: 'field-input', maxLength: 30, value: exam?.title || '',
    placeholder: '例：学年末テスト', autocomplete: 'off', id: 'exam-title',
  });
  const dateInput = h('input', { type: 'date', class: 'field-input', value: exam?.date || '', id: 'exam-date' });

  const gradeSections = index.grades.map((g) => {
    const entries = index.entriesFor(g.id);
    const hasPlayable = playable.some(([, i]) => i.gradeId === g.id);
    const body = !hasPlayable
      ? emptyNote('🛠️', 'この学年の問題は準備中です。')
      : [
        index.terms.length > 0 && h('div', { class: 'exam-quick' },
          h('span', { class: 'exam-quick__label' }, 'まとめて選ぶ'),
          index.terms.map((t) => {
            const ids = unitIdsForTerm(index, g.id, t.id);
            return ids.length > 0 && h('button', {
              type: 'button', class: 'chip',
              onclick: () => setMany(ids, !ids.every((id) => boxes.get(id)?.checked)),
            }, t.title);
          }),
          h('button', { type: 'button', class: 'chip chip--ghost', onclick: () => setMany([...boxes.keys()], false) }, 'すべて外す')),
        entries.map((e) => (e.fields || []).map((field) => {
          const units = (field.units || []).filter((u) => u.pack);
          if (!units.length) return null;
          const subject = index.subjects.get(e.subjectId);
          return h('section', { class: 'field' },
            h('h2', { class: 'field__title' }, h('span', { 'aria-hidden': 'true' }, field.icon || '📖'),
              entries.length > 1 && subject ? `${subject.title} ` : '', field.title),
            h('div', { class: 'checks' }, units.map((u) => {
              const box = h('input', { type: 'checkbox', checked: selected.has(u.id), onchange: update });
              boxes.set(u.id, box);
              return h('label', { class: 'check' }, box,
                h('span', { class: 'check__main' }, h('b', null, u.title), u.summary && h('small', null, u.summary)),
                u.term && h('span', { class: 'pill pill--term' }, u.term));
            })));
        })),
      ];
    return h('div', { class: 'exam-grade', hidden: g.id !== gradeId }, body);
  });

  const tabs = index.grades.map((g) => h('button', {
    type: 'button', class: 'tab' + (g.id === gradeId ? ' is-on' : '') + (index.coverage(g.id).ready ? '' : ' tab--soon'),
  }, g.title, !index.coverage(g.id).ready && h('small', null, '準備中')));
  tabs.forEach((tab, i) => tab.addEventListener('click', () => {
    gradeId = index.grades[i].id;
    tabs.forEach((t, j) => t.classList.toggle('is-on', j === i));
    gradeSections.forEach((s, j) => { s.hidden = j !== i; });
  }));

  saveBtn.addEventListener('click', async () => {
    const unitIds = [...boxes.entries()].filter(([, b]) => b.checked).map(([id]) => id);
    await ctx.store.updateSettings({ exam: { title: titleInput.value, date: dateInput.value || null, unitIds } });
    ctx.toast('テスト範囲を決めました');
    ctx.go('home');
  });
  const clearBtn = exam && h('button', {
    type: 'button', class: 'btn btn--block',
    onclick: async () => {
      if (!confirm('テスト範囲の設定をやめますか？（学習の記録は消えません）')) return;
      await ctx.store.updateSettings({ exam: null });
      ctx.toast('テスト範囲の設定をやめました');
      ctx.go('home');
    },
  }, 'テスト範囲の設定をやめる');

  update();
  return h('div', { class: 'page page--exam' },
    h('a', { class: 'back', href: '#/home' }, '‹ ホーム'),
    pageHeader('テスト範囲を決める', 'テストに出る単元にチェックを入れてください。あとから何度でも変えられます。'),
    h('section', { class: 'card' },
      h('div', { class: 'card__row' }, h('label', { for: 'exam-title' }, 'テストの名前'), titleInput),
      h('div', { class: 'card__row' }, h('label', { for: 'exam-date' }, 'テストの日（なくてもOK）'), dateInput)),
    h('div', { class: 'tabs', role: 'group', 'aria-label': index.labels.grade || '学年' }, tabs),
    gradeSections,
    h('p', { class: 'muted exam-note' }, '学期の区分は教科書会社の標準的な進め方です。学校の進み方とちがうときは、配られたテスト範囲表に合わせてチェックを直してください。'),
    h('div', { class: 'exam-bar' },
      h('p', null, countEl, ' 単元を選択中'),
      saveBtn, clearBtn));
}
