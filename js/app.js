// アプリの起動・画面の切り替え（ハッシュルーター）
import { h } from './util/dom.js';
import * as store from './store.js';
import * as content from './content.js';
import { buildSession } from './engine/session.js';
import { homeView } from './views/home.js';
import { mapView, unitView } from './views/map.js';
import { lessonView, resultView } from './views/lesson.js';
import { reviewView, recordsView } from './views/review.js';
import { settingsView } from './views/settings.js';
import { examView } from './views/exam.js';
import { welcomeView } from './views/welcome.js';
import { examUnitIds } from './engine/exam.js';
import { configureFx } from './util/fx.js';

const ROUTES = {
  home: homeView, map: mapView, unit: unitView, lesson: lessonView, result: resultView,
  review: reviewView, records: recordsView, settings: settingsView, exam: examView, welcome: welcomeView,
};
const NAV = [
  ['home', 'ホーム', '🏠'], ['map', 'マップ', '🗺️'], ['review', '復習', '🔁'],
  ['records', 'きろく', '🏅'], ['settings', '設定', '⚙️'],
];
const NAV_OWNER = { unit: 'map', exam: 'home' };
const FIRST_RUN = 'welcome';             // 初回（学年・学期をまだえらんでいない）に出す画面       // どのタブを光らせるか
const FULLSCREEN = new Set(['lesson', 'result', 'welcome']); // 下部ナビを隠す画面

const viewEl = document.getElementById('view');
const navEl = document.getElementById('nav');
const toastEl = document.getElementById('toast');
let renderSeq = 0;
let toastTimer = null;

const ctx = {
  store, content, lesson: null, result: null,
  go(name, ...args) {
    const hash = '#/' + [name, ...args.map(encodeURIComponent)].join('/');
    if (location.hash === hash) render(); else location.hash = hash;
  },
  refresh: () => render(true),
  toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 2600);
  },
  /** meta: { mode: 'unit', unitId, themeId? } / { mode: 'review' } / { mode: 'exam' }（テスト範囲の単元をまぜて出題） */
  async startLesson(meta) {
    const now = Date.now();
    const size = store.state.settings.lessonSize;
    let pool;
    if (meta.mode === 'review') {
      pool = await content.loadPacks(store.reviewRecords(now).map((r) => r.unitId));
    } else if (meta.mode === 'exam') {
      pool = await content.loadPacks(examUnitIds(content.index, store.state.settings.exam));
    } else {
      pool = await content.loadPack(meta.unitId);
      if (meta.themeId) pool = pool.filter((q) => q.themeId === meta.themeId);
    }
    const queue = buildSession({ questions: pool, progress: store.state.progress, now, size, onlyReview: meta.mode === 'review' });
    if (!queue.length) {
      ctx.toast(meta.mode === 'review' ? '今は復習する問題がありません' : 'この単元の問題は準備中です');
      if (meta.mode === 'review') ctx.go('review');
      return;
    }
    ctx.result = null;
    ctx.lesson = {
      meta: { mode: meta.mode, unitId: meta.unitId ?? null, themeId: meta.themeId ?? null },
      queue, total: queue.length, index: 0, results: [], answerXp: 0, freshCount: 0,
    };
    ctx.go('lesson');
  },
};

function parseHash() {
  const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return ROUTES[name] ? { name, args } : { name: 'home', args: [] };
}

function renderNav(active) {
  navEl.hidden = FULLSCREEN.has(active);
  document.body.classList.toggle('is-fullscreen', FULLSCREEN.has(active));
  const on = NAV_OWNER[active] || active;
  navEl.replaceChildren(...NAV.map(([name, label, icon]) =>
    h('a', { href: `#/${name}`, class: 'nav__item' + (name === on ? ' is-on' : ''), 'aria-current': name === on ? 'page' : null },
      h('span', { class: 'nav__icon', 'aria-hidden': 'true' }, icon), h('span', null, label))));
}

async function render(keepScroll = false) {
  const seq = ++renderSeq;
  configureFx(store.state.settings);
  let { name, args } = parseHash();
  if (!store.state.settings.onboarded && content.index?.grades.length) { name = FIRST_RUN; args = []; }
  const scrollY = window.scrollY;
  renderNav(name);
  try {
    const el = await ROUTES[name](ctx, ...args);
    if (seq !== renderSeq) return; // 描画中に別の画面へ移動した
    viewEl.replaceChildren(el);
    window.scrollTo(0, keepScroll === true ? scrollY : 0);
  } catch (err) {
    console.error(err);
    if (seq !== renderSeq) return;
    viewEl.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'card' },
      h('h2', null, '表示できませんでした'), h('p', { class: 'muted' }, String(err.message || err)),
      h('a', { class: 'btn btn--block', href: '#/home' }, 'ホームへ戻る'))));
  }
}

async function boot() {
  try {
    await Promise.all([store.init(), content.init()]);
  } catch (err) {
    console.error(err);
    viewEl.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'card' },
      h('h2', null, '起動できませんでした'),
      h('p', { class: 'muted' }, '通信状態を確認して、ページを読み込み直してください。'),
      h('p', { class: 'muted' }, String(err.message || err)))));
    return;
  }
  window.addEventListener('hashchange', () => render());
  await render();

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service Workerの登録に失敗', err));
    // Service Worker がこのページを担当し始めてから先読みする（取得したファイルがキャッシュに入る）
    const sw = navigator.serviceWorker;
    if (sw.controller) content.prefetchAll();
    else sw.addEventListener('controllerchange', () => content.prefetchAll(), { once: true });
  }
}

boot();
