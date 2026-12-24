// レッスン画面と結果画面
import { h } from '../util/dom.js';
import { getType, questionSummary } from '../qtypes/index.js';
import { levelInfo, titleFor } from '../engine/gamify.js';
import { progressBar, statTile } from './common.js';
import { renderMaterial, mapView } from '../util/figures.js';
import { playSound, vibrate, confetti, countUp } from '../util/fx.js';

const PRAISE = ['正解！', 'その調子！', 'ナイス！', 'さすが！', 'お見事！', 'いいね！'];
const CHEER = ['おしい！', 'ドンマイ！', '次は取れる！', 'ここで覚えよう！'];
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];


export function lessonView(ctx) {
  const L = ctx.lesson;
  if (!L) { ctx.go('home'); return h('div'); }
  const fill = h('span', { class: 'pbar__fill' });
  const counter = h('span', { class: 'lesson__count' });
  const body = h('div', { class: 'lesson__body' });
  const footer = h('div', { class: 'lesson__footer' });
  const quit = () => {
    if (confirm('レッスンを中断しますか？\n（ここまでの回答は記録されます）')) { ctx.lesson = null; ctx.go('home'); }
  };
  const root = h('div', { class: 'lesson' },
    h('header', { class: 'lesson__head' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'レッスンを中断', onclick: quit }, '✕'),
      h('div', { class: 'pbar pbar--lesson' }, fill), counter),
    body, footer);
  show();
  return root;

  function show() {
    const q = L.queue[L.index];
    const def = getType(q.type);
    const isRetry = L.index >= L.total;
    fill.style.setProperty('--p', `${(L.index / L.queue.length) * 100}%`);
    body.classList.remove('is-shake');
    body.classList.remove('is-enter');
    void body.offsetWidth;
    body.classList.add('is-enter');
    counter.textContent = `${L.index + 1} / ${L.queue.length}`;
    let submitted = false;
    const checkBtn = h('button', { type: 'button', class: 'btn btn--primary btn--block', disabled: true, onclick: submit }, 'こたえる');
    const ui = def.render(q, {
      h, rng: Math.random, assetUrl: ctx.content.assetUrl,
      mapView: (m, opts) => mapView(m, ctx.content, opts),
      onChange: (ready) => { if (!submitted) checkBtn.disabled = !ready; },
      submit,
    });
    const mat = def.ownsMaterial ? null : renderMaterial(q.material, ctx.content);
    body.replaceChildren(...[
      h('div', { class: 'lesson__tags' },
        h('span', { class: 'pill pill--type' }, def.label),
        h('span', { class: 'stars', 'aria-label': `難易度 ${q.difficulty}` }, '★'.repeat(q.difficulty) + '☆'.repeat(3 - q.difficulty)),
        isRetry && h('span', { class: 'pill pill--review' }, 'もう一度チャレンジ')),
      h('h1', { class: 'lesson__prompt' }, q.prompt),
      mat && mat.el,
      ui.el,
    ].filter(Boolean));
    body.scrollTop = 0;
    footer.className = 'lesson__footer';
    footer.replaceChildren(def.instant ? h('p', { class: 'hint' }, '答えをタップしよう') : checkBtn);

    async function submit() {
      if (submitted) return;
      submitted = true;
      checkBtn.disabled = true;
      const { correct } = def.grade(q, ui.getAnswer());
      ui.reveal();
      if (mat) mat.reveal();
      L.combo = correct ? (L.combo || 0) + 1 : 0;
      L.maxCombo = Math.max(L.maxCombo || 0, L.combo);
      playSound(correct ? (L.combo >= 3 ? 'combo' : 'correct') : 'wrong');
      if (!correct) vibrate(60);
      body.classList.remove('is-shake');
      if (!correct) { void body.offsetWidth; body.classList.add('is-shake'); }
      const { xp, fresh } = await ctx.store.recordAnswer(q, correct);
      L.answerXp += xp;
      if (!isRetry) {
        L.results.push({ q, correct, xp });
        if (fresh) L.freshCount += 1;
        if (!correct) L.queue.push(q); // 間違えた問題はレッスンの最後にもう一度
      }
      feedback(q, def, correct, xp);
    }
  }

  function feedback(q, def, correct, xp) {
    const last = L.index + 1 >= L.queue.length;
    const details = def.details ? def.details(q).filter((d) => !d.correct) : [];
    const nextBtn = h('button', { type: 'button', class: 'btn btn--block ' + (correct ? 'btn--good' : 'btn--bad'), onclick: next },
      last ? '結果を見る' : '次へ');
    footer.className = 'lesson__footer feedback ' + (correct ? 'is-correct' : 'is-wrong');
    footer.replaceChildren(
      h('div', { class: 'feedback__scroll' },
        h('div', { class: 'feedback__head' },
          h('strong', null, correct ? `⭕ ${pickOne(PRAISE)}` : `❌ ${pickOne(CHEER)}`),
          correct && L.combo >= 2 && h('span', { class: 'combo-chip pop' }, `🔥 ${L.combo}問連続`),
          xp > 0 && h('span', { class: 'xp-pop' }, `+${xp} XP`)),
        !correct && h('p', { class: 'feedback__answer' }, h('b', null, '正解：'), def.answerText(q)),
        h('p', { class: 'feedback__exp' }, q.explanation),
        details.length > 0 && h('ul', { class: 'feedback__why' }, details.map((d) =>
          h('li', null, h('b', null, `${d.label}：`), d.text)))),
      nextBtn);
    fill.style.setProperty('--p', `${((L.index + 1) / L.queue.length) * 100}%`);
    if (correct && L.combo >= 3 && L.combo % 2 === 1) confetti(L.combo >= 5 ? 36 : 18);
    nextBtn.focus({ preventScroll: true });
  }

  async function next() {
    L.index += 1;
    if (L.index < L.queue.length) return show();
    footer.replaceChildren(h('p', { class: 'hint' }, '集計中…'));
    const unitIds = [...new Set(L.queue.map((q) => q.unitId))];
    const unitQuestionIds = new Map();
    for (const id of unitIds) unitQuestionIds.set(id, (await ctx.content.loadPack(id)).map((q) => q.id));
    const out = await ctx.store.finishLesson({
      ...L.meta, total: L.total, correct: L.results.filter((r) => r.correct).length,
      freshCount: L.freshCount, answerXp: L.answerXp,
    }, unitQuestionIds, ctx.content.game.badges);
    ctx.result = { meta: L.meta, results: L.results, total: L.total, freshCount: L.freshCount, maxCombo: L.maxCombo || 0, out, fresh: true };
    ctx.lesson = null;
    ctx.go('result');
  }
}

export function resultView(ctx) {
  const R = ctx.result;
  if (!R) { ctx.go('home'); return h('div'); }
  const { out, results, total } = R;
  const correct = results.filter((r) => r.correct).length;
  const pct = total ? Math.round((correct / total) * 100) : 0;
  const lv = levelInfo(ctx.store.state.profile.xp);
  const { index, game } = ctx.content;
  const headline = pct === 100 ? ['🎉', 'パーフェクト！'] : pct >= 80 ? ['✨', 'すばらしい！'] : pct >= 50 ? ['👍', 'いい調子！'] : ['💪', 'ナイスチャレンジ！'];
  const wrong = results.filter((r) => !r.correct);
  const xpValue = h('strong', { class: 'tile__value' }, `+${out.totalXp}`);
  if (R.fresh) {            // 結果画面を最初に開いたときだけ演出する
    R.fresh = false;
    playSound('finish');
    countUp(xpValue, out.totalXp, { prefix: '+' });
    if (pct >= 80 || out.levelAfter > out.levelBefore || out.clearedUnits.length) confetti(pct === 100 ? 60 : 30);
  }

  return h('div', { class: 'page result' },
    h('header', { class: 'result__head' },
      h('div', { class: 'result__emoji pop', 'aria-hidden': 'true' }, headline[0]),
      h('h1', null, headline[1]),
      h('p', { class: 'muted' }, 'レッスン完了')),

    h('section', { class: 'tiles' },
      statTile('🎯', `${correct}/${total}`, `正解（${pct}%）`),
      h('div', { class: 'tile' }, h('span', { class: 'tile__icon', 'aria-hidden': 'true' }, '⚡'), xpValue, h('span', { class: 'tile__label' }, '獲得XP')),
      R.maxCombo >= 2 ? statTile('🔥', R.maxCombo, '最大れんぞく正解') : statTile('📅', out.streak, '日連続')),

    out.bonus > 0 && h('p', { class: 'note' }, `クリアボーナス +${out.bonus} XP${out.perfect ? '（全問正解ボーナスつき）' : ''}`),
    R.freshCount < total && h('p', { class: 'note note--muted' }, '学習済みの問題は、復習の時期が来るまで獲得XPが少なくなります。'),

    out.levelAfter > out.levelBefore && h('section', { class: 'card banner banner--level pop' },
      h('b', null, `レベルアップ！ Lv.${out.levelBefore} → Lv.${out.levelAfter}`),
      h('span', null, titleFor(game.titles, out.levelAfter))),

    out.clearedUnits.map((id) => h('section', { class: 'card banner banner--clear pop' },
      h('b', null, '🏆 単元クリア！'), h('span', null, index.units.get(id)?.unit.title || ''))),

    out.newBadges.length > 0 && h('section', { class: 'card' },
      h('h2', null, '新しいバッジ'),
      h('ul', { class: 'badges' }, out.newBadges.map((b) =>
        h('li', { class: 'badge is-earned pop' }, h('span', { class: 'badge__icon' }, b.icon), h('b', null, b.title), h('small', null, b.desc))))),

    h('section', { class: 'card' },
      h('div', { class: 'card__head' }, h('h2', null, `Lv.${lv.level}`), h('small', { class: 'muted' }, `${lv.into} / ${lv.need} XP`)),
      progressBar((lv.into / lv.need) * 100)),

    wrong.length > 0 && h('section', { class: 'card' },
      h('h2', null, 'まちがえた問題'),
      h('p', { class: 'muted' }, '少し時間をおいて、もう一度出題されます。'),
      h('ul', { class: 'qlist qlist--answers' }, wrong.map(({ q }) =>
        h('li', null, questionSummary(q), h('span', { class: 'qlist__answer' }, `正解：${getType(q.type).answerText(q)}`))))),

    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn btn--primary btn--block', onclick: () => ctx.startLesson(R.meta) }, 'もう1レッスン'),
      h('a', { class: 'btn btn--block', href: '#/home' }, 'ホームへ')));
}
