// ホーム画面
import { h } from '../util/dom.js';
import { localDateStr } from '../engine/dates.js';
import { levelInfo, currentStreak, titleFor } from '../engine/gamify.js';
import { statTile, progressBar } from './common.js';
import { questionSummary } from '../qtypes/index.js';
import { examCard } from './exam.js';
import { examUnitIds, startCandidates, pickStartUnit } from '../engine/exam.js';
import { summarize } from '../engine/srs.js';

export async function homeView(ctx) {
  const { state } = ctx.store;
  const { index, game } = ctx.content;
  const now = Date.now();
  const today = localDateStr(now);
  const lv = levelInfo(state.profile.xp);
  const daily = state.daily.get(today) || { xp: 0, answered: 0, correct: 0, lessons: 0 };
  const goal = state.settings.dailyGoalXp;
  const pct = Math.min(100, Math.round((daily.xp / goal) * 100));
  const streak = currentStreak(state.profile, today);

  // 最近学習した単元（新しい順・重複なし）
  const recent = [];
  for (let i = state.sessions.length - 1; i >= 0 && recent.length < 3; i--) {
    const id = state.sessions[i].unitId;
    if (id && index.units.has(id) && !recent.includes(id)) recent.push(id);
  }
  // 「学習スタート」で始める単元：えらんだ学年・学期の中から、まだ終わっていない単元
  const { gradeId, termId } = state.settings;
  const candidates = startCandidates(index, gradeId, termId);
  const stats = new Map();
  for (const id of new Set([recent[0], ...candidates].filter(Boolean))) {
    stats.set(id, summarize(await ctx.content.loadPack(id), state.progress, now));
  }
  const startUnitId = pickStartUnit({ recentId: recent[0] || null, candidates, stats }) || ctx.content.defaultUnitId();
  const startUnit = startUnitId && index.units.get(startUnitId).unit;
  const myGrade = index.grades.find((g) => g.id === gradeId);
  const myTerm = index.terms.find((t) => t.id === termId);

  // おすすめの復習
  const due = ctx.store.reviewRecords(now).filter((r) => ctx.content.hasPack(r.unitId));
  await ctx.content.loadPacks(due.map((r) => r.unitId));
  const dueQuestions = due.map((r) => ctx.content.question(r.qid)).filter(Boolean);

  const hasExam = examUnitIds(index, state.settings.exam).length > 0;
  const exam = await examCard(ctx);

  return h('div', { class: 'page' },
    h('header', { class: 'hero' },
      h('div', { class: 'hero__top' },
        h('div', null,
          h('p', { class: 'hero__app' }, 'Aolingo',
            myGrade && h('a', { class: 'hero__me', href: '#/welcome' }, [myGrade.short || myGrade.title, myTerm?.title].filter(Boolean).join('・'), ' ✎')),
          h('p', { class: 'hero__title' }, `Lv.${lv.level} ${titleFor(game.titles, lv.level)}`)),
        h('div', { class: 'streak' + (streak > 0 ? ' is-on' : '') },
          h('span', { 'aria-hidden': 'true' }, '🔥'), h('b', null, String(streak)), h('small', null, '日連続'))),
      h('div', { class: 'hero__level' },
        progressBar((lv.into / lv.need) * 100, 'pbar--light'),
        h('small', null, `次のレベルまで あと ${lv.need - lv.into} XP`))),

    h('section', { class: 'card today' },
      h('div', { class: 'ring', vars: { '--p': pct }, role: 'img', 'aria-label': `今日の目標 ${pct}%` },
        h('div', { class: 'ring__in' }, h('b', null, String(daily.xp)), h('small', null, `/ ${goal} XP`))),
      h('div', { class: 'today__text' },
        h('h2', null, '今日の学習'),
        h('p', null, pct >= 100 ? '目標達成！おつかれさま 🎉' : daily.answered ? 'いい調子！目標まであと少し' : 'まずは1レッスンやってみよう'),
        h('p', { class: 'muted' }, `${daily.lessons}レッスン ・ ${daily.answered}問中 ${daily.correct}問正解`))),

    h('section', { class: 'tiles' },
      statTile('⚡', state.profile.xp, '累積XP'),
      statTile('⭐', lv.level, 'レベル'),
      statTile('🔥', streak, '連続日数')),

    exam,

    startUnit
      ? h('button', {
        type: 'button', class: 'btn btn--xl btn--block' + (hasExam ? '' : ' btn--primary'),
        onclick: () => ctx.startLesson({ mode: 'unit', unitId: startUnitId }),
      }, h('span', null, hasExam ? '前回の単元をつづける' : '学習スタート'), h('small', null, `${startUnit.title}（${state.settings.lessonSize}問）`))
      : h('a', { class: 'btn btn--primary btn--xl btn--block', href: '#/map' }, '学習マップへ'),

    h('section', { class: 'card' },
      h('div', { class: 'card__head' },
        h('h2', null, 'おすすめの復習'),
        dueQuestions.length > 0 && h('span', { class: 'pill pill--review' }, `${dueQuestions.length}問`)),
      dueQuestions.length
        ? [
          h('ul', { class: 'qlist' }, dueQuestions.slice(0, 3).map((q) =>
            h('li', null, h('span', { class: 'qlist__unit' }, index.units.get(q.unitId).unit.title), questionSummary(q)))),
          h('button', { type: 'button', class: 'btn btn--accent btn--block', onclick: () => ctx.startLesson({ mode: 'review' }) }, '復習する'),
        ]
        : h('p', { class: 'muted' }, state.progress.size ? '今は復習する問題はありません。新しい単元に進もう！' : '学習を始めると、ここに復習問題が出てきます。')),

    h('section', { class: 'card' },
      h('div', { class: 'card__head' }, h('h2', null, '最近学習した単元'), h('a', { href: '#/map', class: 'link' }, 'マップを見る')),
      recent.length
        ? h('ul', { class: 'rows' }, recent.map((id) =>
          h('li', null, h('a', { class: 'row', href: `#/unit/${encodeURIComponent(id)}` },
            h('span', { class: 'row__icon' }, index.units.get(id).field.icon || '📖'),
            h('span', { class: 'row__main' }, h('b', null, index.units.get(id).unit.title), h('small', null, ctx.content.breadcrumb(id))),
            h('span', { class: 'row__chev', 'aria-hidden': 'true' }, '›')))))
        : h('p', { class: 'muted' }, 'まだ学習した単元はありません。')),

    !state.persistent && h('p', { class: 'warn' }, '⚠️ このブラウザでは学習データを保存できません（プライベートモードなど）。閉じると記録が消えます。'));
}
