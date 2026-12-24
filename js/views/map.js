// 学習マップ（学年 → 科目 → 分野 → 単元）と単元画面（単元 → テーマ）
import { h } from '../util/dom.js';
import { summarize } from '../engine/srs.js';
import { examUnitIds, unitInTerm } from '../engine/exam.js';
import { pageHeader, masteryBar, masteryLegend, progressBar, segmented, emptyNote } from './common.js';

export async function mapView(ctx) {
  const { index } = ctx.content;
  const { state } = ctx.store;
  const now = Date.now();
  if (!index.grades.length) return h('div', { class: 'page' }, emptyNote('📭', '学習コンテンツがまだ登録されていません。'));

  // 前回見ていた学年・科目を復元。初回は問題が入っている単元のある学年を開く
  const firstPlayable = index.units.get(ctx.content.defaultUnitId());
  const gradeId = index.grades.some((g) => g.id === state.settings.lastGradeId)
    ? state.settings.lastGradeId : (firstPlayable?.gradeId || index.grades[0].id);
  const entries = index.entriesFor(gradeId);
  const subjectId = entries.some((e) => e.subjectId === state.settings.lastSubjectId)
    ? state.settings.lastSubjectId : entries[0]?.subjectId;
  const entry = index.entry(gradeId, subjectId);
  const pick = async (patch) => { await ctx.store.updateSettings(patch); ctx.refresh(); };

  // 絞り込み：すべて / テスト範囲 / 学期（学期の一覧は catalog.json の terms）
  const EXAM = '@exam';
  const examIds = new Set(examUnitIds(index, state.settings.exam));
  const last = state.settings.lastTermId;
  const filter = (last === EXAM && examIds.size) || index.terms.some((t) => t.id === last) ? last : null;
  const matches = (unit) => (filter === EXAM ? examIds.has(unit.id) : unitInTerm(unit, filter));
  const filterTabs = [[null, 'すべて'], examIds.size > 0 && [EXAM, '🎯 テスト範囲'], ...index.terms.map((t) => [t.id, t.title])].filter(Boolean);

  const unitCards = async (field) => Promise.all((field.units || []).filter(matches).map(async (unit) => {
    if (!unit.pack) {
      return h('div', { class: 'unit unit--soon' },
        h('div', { class: 'unit__main' }, h('b', null, unit.title), unit.summary && h('small', null, unit.summary)),
        h('span', { class: 'unit__side' }, unit.term && h('span', { class: 'pill pill--term' }, unit.term), h('span', { class: 'pill' }, '準備中')));
    }
    const s = summarize(await ctx.content.loadPack(unit.id), state.progress, now);
    const cleared = !!state.profile.clearedUnits[unit.id];
    return h('a', { class: 'unit' + (cleared ? ' is-cleared' : ''), href: `#/unit/${encodeURIComponent(unit.id)}` },
      h('div', { class: 'unit__main' },
        h('b', null, cleared && '🏆 ', unit.title, unit.term && h('span', { class: 'pill pill--term' }, unit.term)),
        unit.summary && h('small', null, unit.summary),
        progressBar(s.total ? (s.cleared / s.total) * 100 : 0),
        h('small', { class: 'unit__meta' }, `${s.cleared} / ${s.total}問クリア`, s.review > 0 && ` ・ 要復習 ${s.review}問`)),
      h('span', { class: 'row__chev', 'aria-hidden': 'true' }, '›'));
  }));

  let fieldSections = entry
    ? (await Promise.all((entry.fields || []).map(async (field) => {
      const cards = await unitCards(field);
      return cards.length > 0 && h('section', { class: 'field' },
        h('h2', { class: 'field__title' }, h('span', { 'aria-hidden': 'true' }, field.icon || '📖'), field.title),
        h('div', { class: 'units' }, cards));
    }))).filter(Boolean)
    : [emptyNote('📭', 'この学年の問題は準備中です。')];
  if (entry && !fieldSections.length) {
    fieldSections = [emptyNote('🔍', filter === EXAM ? 'この学年・科目には、テスト範囲の単元がありません。' : 'この条件に合う単元はありません。')];
  }

  return h('div', { class: 'page' },
    pageHeader('学習マップ', '好きな単元から自由に始められます。学期やテスト範囲でしぼりこめます'),
    h('div', { class: 'tabs', role: 'group', 'aria-label': index.labels.grade || '学年' }, index.grades.map((g) =>
      h('button', {
        type: 'button', class: 'tab' + (g.id === gradeId ? ' is-on' : '') + (index.coverage(g.id).ready ? '' : ' tab--soon'),
        onclick: () => pick({ lastGradeId: g.id }),
      }, g.title, !index.coverage(g.id).ready && h('small', null, '準備中')))),
    entries.length > 0 && h('div', { class: 'tabs tabs--sub', role: 'group', 'aria-label': index.labels.subject || '科目' }, entries.map((e) => {
      const s = index.subjects.get(e.subjectId) || { title: e.subjectId };
      return h('button', {
        type: 'button', class: 'tab tab--subject' + (e.subjectId === subjectId ? ' is-on' : ''),
        vars: s.color ? { '--subject': s.color } : null,
        onclick: () => pick({ lastGradeId: gradeId, lastSubjectId: e.subjectId }),
      }, s.icon && `${s.icon} `, s.title);
    })),
    filterTabs.length > 1 && h('div', { class: 'tabs tabs--filter', role: 'group', 'aria-label': index.labels.term || '絞り込み' }, filterTabs.map(([id, label]) =>
      h('button', {
        type: 'button', class: 'chip' + (id === filter ? ' is-on' : ''), 'aria-pressed': String(id === filter),
        onclick: () => pick({ lastTermId: id }),
      }, label))),
    (() => {
      // 問題がまだない（または一部だけの）学年・科目は、未完成であることをはっきり示す
      const c = index.coverage(gradeId, subjectId);
      if (!c.total || c.ready === c.total) return null;
      return h('p', { class: 'soon-note' }, h('span', { 'aria-hidden': 'true' }, '🛠️'),
        c.ready === 0
          ? 'この学年の問題は準備中です。単元の一覧だけ先に見られます。'
          : `この学年は、${c.total}単元のうち${c.ready}単元に問題があります。のこりは準備中です。`);
    })(),
    fieldSections,
    examIds.size === 0 && h('a', { class: 'link map__examlink', href: '#/exam' }, '🎯 テスト範囲を決めると、ここで絞り込めます'));
}

export async function unitView(ctx, unitId) {
  const info = ctx.content.index.units.get(unitId);
  if (!info) return h('div', { class: 'page' }, emptyNote('🔍', '単元が見つかりません。'), h('a', { class: 'btn btn--block', href: '#/map' }, 'マップへ戻る'));
  const { unit } = info;
  const { state } = ctx.store;
  const now = Date.now();
  const questions = await ctx.content.loadPack(unitId);
  const all = summarize(questions, state.progress, now);
  const size = state.settings.lessonSize;
  const cleared = !!state.profile.clearedUnits[unitId];
  const std = unit.standards;

  return h('div', { class: 'page' },
    h('a', { class: 'back', href: '#/map' }, '‹ 学習マップ'),
    h('header', { class: 'page-head' },
      h('p', { class: 'crumb' }, ctx.content.breadcrumb(unitId), unit.term && ` ・ ${unit.term}`),
      h('h1', null, cleared && '🏆 ', unit.title),
      unit.summary && h('p', { class: 'muted' }, unit.summary)),

    !questions.length
      ? emptyNote('🛠️', 'この単元の問題は準備中です。')
      : [
        h('section', { class: 'card' },
          h('div', { class: 'card__head' }, h('h2', null, '単元の習熟度'), h('span', { class: 'pill' }, `全${all.total}問`)),
          masteryBar(all), masteryLegend(all),
          h('div', { class: 'card__row' }, h('span', null, '1回の問題数'),
            segmented([[5, '5問'], [10, '10問']], size, async (v) => { await ctx.store.updateSettings({ lessonSize: v }); ctx.refresh(); })),
          h('button', {
            type: 'button', class: 'btn btn--primary btn--block',
            onclick: () => ctx.startLesson({ mode: 'unit', unitId }),
          }, `単元まとめレッスン（${Math.min(size, all.total)}問）`)),

        h('section', null,
          h('h2', { class: 'field__title' }, ctx.content.index.labels.theme || 'テーマ'),
          h('div', { class: 'units' }, (unit.themes || []).map((t) => {
            const qs = questions.filter((q) => q.themeId === t.id);
            const s = summarize(qs, state.progress, now);
            return h('button', {
              type: 'button', class: 'unit unit--theme', disabled: !qs.length,
              onclick: () => ctx.startLesson({ mode: 'unit', unitId, themeId: t.id }),
            },
              h('div', { class: 'unit__main' },
                h('b', null, t.title),
                qs.length > 0 && masteryBar(s),
                h('small', { class: 'unit__meta' }, qs.length ? `${s.cleared} / ${s.total}問クリア` : '準備中', s.review > 0 && ` ・ 要復習 ${s.review}問`)),
              h('span', { class: 'play', 'aria-hidden': 'true' }, '▶'));
          }))),
      ],

    std && h('details', { class: 'card details' },
      h('summary', null, '学習指導要領・教科書との対応'),
      std.courseOfStudy && h('p', null, std.courseOfStudy),
      (std.textbooks || []).length
        ? h('ul', null, std.textbooks.map((t) => h('li', null, [t.publisher, t.title, t.chapter, t.pages].filter(Boolean).join(' / '))))
        : h('p', { class: 'muted' }, '教科書との対応情報は未登録です。')));
}
