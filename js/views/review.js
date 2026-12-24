// 復習画面と「きろく」画面
import { h } from '../util/dom.js';
import { summarize, statusOf, STATUS, STATUS_LABEL } from '../engine/srs.js';
import { levelInfo, titleFor, currentStreak } from '../engine/gamify.js';
import { localDateStr } from '../engine/dates.js';
import { questionSummary } from '../qtypes/index.js';
import { pageHeader, statTile, masteryBar, masteryLegend, progressBar, emptyNote } from './common.js';

function formatWhen(t, now) {
  const mins = Math.ceil((t - now) / 60000);
  if (mins < 60) return `約${Math.max(1, mins)}分後`;
  if (mins < 60 * 24) return `約${Math.round(mins / 60)}時間後`;
  return `約${Math.round(mins / 1440)}日後`;
}

export async function reviewView(ctx) {
  const { state } = ctx.store;
  const { index } = ctx.content;
  const now = Date.now();
  const due = ctx.store.reviewRecords(now).filter((r) => ctx.content.hasPack(r.unitId));
  const weak = ctx.store.weakRecords(10).filter((r) => ctx.content.hasPack(r.unitId));
  await ctx.content.loadPacks([...due, ...weak].map((r) => r.unitId));
  const dueQs = due.filter((r) => ctx.content.question(r.qid));

  const byUnit = new Map();
  for (const r of dueQs) byUnit.set(r.unitId, (byUnit.get(r.unitId) || 0) + 1);
  const upcoming = [...state.progress.values()].map((r) => r.dueAt).filter((t) => t && t > now).sort((a, b) => a - b)[0];

  return h('div', { class: 'page' },
    pageHeader('復習', 'まちがえた問題や、忘れかけた問題をもう一度'),
    h('section', { class: 'card' },
      dueQs.length
        ? [
          h('div', { class: 'big-count' }, h('b', null, String(dueQs.length)), h('span', null, '問が復習のタイミングです')),
          h('ul', { class: 'rows rows--plain' }, [...byUnit].map(([id, n]) =>
            h('li', { class: 'row' }, h('span', { class: 'row__main' }, h('b', null, index.units.get(id).unit.title), h('small', null, ctx.content.breadcrumb(id))),
              h('span', { class: 'pill pill--review' }, `${n}問`)))),
          h('button', { type: 'button', class: 'btn btn--accent btn--block', onclick: () => ctx.startLesson({ mode: 'review' }) },
            `復習スタート（${Math.min(dueQs.length, state.settings.lessonSize)}問）`),
        ]
        : [
          emptyNote('🎉', state.progress.size ? '今は復習する問題はありません。' : '学習を始めると、復習する問題がここに出てきます。'),
          upcoming && h('p', { class: 'muted center' }, `次の復習は ${formatWhen(upcoming, now)}`),
        ]),

    h('section', { class: 'card' },
      h('h2', null, '苦手な問題'),
      weak.length
        ? h('ul', { class: 'qlist qlist--answers' }, weak.map((r) => {
          const q = ctx.content.question(r.qid);
          if (!q) return null;
          const st = statusOf(r, now);
          return h('li', null, questionSummary(q),
            h('span', { class: 'qlist__meta' },
              h('span', { class: `pill pill--${st}` }, STATUS_LABEL[st]),
              ` ${r.seen}回中 ${r.wrong}回まちがい`));
        }))
        : h('p', { class: 'muted' }, 'まちがえた問題は、ここに問題ごとに記録されます。')));
}

export async function recordsView(ctx) {
  const { state } = ctx.store;
  const { game } = ctx.content;
  const now = Date.now();
  const p = state.profile;
  const lv = levelInfo(p.xp);
  const all = summarize(await ctx.content.loadPacks(ctx.content.playableUnitIds()), state.progress, now);
  const accuracy = p.totalAnswered ? Math.round((p.totalCorrect / p.totalAnswered) * 100) : 0;
  const nextTitle = (game.titles || []).filter((t) => t.level > lv.level).sort((a, b) => a.level - b.level)[0];
  const earnedCount = (game.badges || []).filter((b) => p.badges[b.id]).length;

  return h('div', { class: 'page' },
    pageHeader('きろく'),
    h('section', { class: 'card level-card' },
      h('div', { class: 'level-card__badge' }, h('small', null, 'Lv.'), h('b', null, String(lv.level))),
      h('div', { class: 'level-card__main' },
        h('p', { class: 'level-card__title' }, titleFor(game.titles, lv.level)),
        progressBar((lv.into / lv.need) * 100),
        h('small', { class: 'muted' }, `${lv.into} / ${lv.need} XP`, nextTitle && ` ・ Lv.${nextTitle.level}で「${nextTitle.title}」`))),

    h('section', { class: 'tiles tiles--4' },
      statTile('⚡', p.xp, '累積XP'),
      statTile('🔥', currentStreak(p, localDateStr(now)), '連続日数'),
      statTile('🏁', p.lessons, 'レッスン'),
      statTile('🎯', `${accuracy}%`, '正答率')),

    h('section', { class: 'card' },
      h('div', { class: 'card__head' }, h('h2', null, '問題の習熟度'), h('span', { class: 'pill' }, `全${all.total}問`)),
      masteryBar(all), masteryLegend(all),
      h('p', { class: 'muted' }, `最長連続 ${p.bestStreak}日 ・ クリアした単元 ${Object.keys(p.clearedUnits).length}`)),

    h('section', { class: 'card' },
      h('div', { class: 'card__head' }, h('h2', null, 'バッジ'), h('span', { class: 'pill' }, `${earnedCount} / ${(game.badges || []).length}`)),
      h('ul', { class: 'badges' }, (game.badges || []).map((b) => {
        const earned = !!p.badges[b.id];
        return h('li', { class: 'badge' + (earned ? ' is-earned' : '') },
          h('span', { class: 'badge__icon' }, earned ? b.icon : '🔒'), h('b', null, b.title), h('small', null, b.desc));
      }))));
}
