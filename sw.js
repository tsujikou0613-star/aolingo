// Service Worker：オフラインでも使えるようにファイルをキャッシュする。
// 方針は「ネットワーク優先、だめならキャッシュ」。オンラインなら常に最新版が使われる。
// アプリ本体のファイル構成を変えたら CACHE の番号を上げる。
// 問題ファイルや図はここに書かなくてよい（アプリが起動時に先読みし、自動でキャッシュされる）。
const CACHE = 'aolingo-v8';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/store.js', 'js/db.js', 'js/content.js', 'js/util/dom.js',
  'js/util/mapview.js', 'js/util/figures.js', 'js/util/fx.js', 'js/qtypes/maptap.js',
  'js/engine/dates.js', 'js/engine/srs.js', 'js/engine/gamify.js', 'js/engine/session.js',
  'js/engine/savefile.js', 'js/engine/catalog.js', 'js/engine/exam.js',
  'js/qtypes/index.js', 'js/qtypes/choice.js', 'js/qtypes/truefalse.js', 'js/qtypes/match.js',
  'js/qtypes/order.js', 'js/qtypes/fill.js',
  'js/views/common.js', 'js/views/home.js', 'js/views/map.js', 'js/views/lesson.js',
  'js/views/review.js', 'js/views/settings.js', 'js/views/exam.js', 'js/views/welcome.js',
  'content/catalog.json', 'content/gamification.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      // オフライン時：キャッシュから返す。ページ自体の読み込みだけは index.html で代用する
      .catch(() => caches.match(req, { ignoreSearch: true })
        .then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : undefined))
        .then((hit) => hit || Response.error())));
});
