// 図の見本ページ。地図の全地形（記号つき）と、年表・流れ図・関係図の例を表示する。
// 開き方: 開発用サーバーを起動して /dev/figures.html を開く（?view=chubu で地方だけ、?names=1 で地名も表示）
import { h } from '../js/util/dom.js';
import { renderMaterial } from '../js/util/figures.js';

const params = new URLSearchParams(location.search);
const get = (p) => fetch(`../content/${p}`).then((r) => r.json());
const mapPath = params.get('map') === 'world' ? 'maps/world.json' : 'maps/japan.json'; // ?map=world で世界地図
const map = await get(mapPath);
const features = (await get(map.features)).features;
const env = { assetUrl: (p) => `../content/${p}`, getMap: () => ({ map, features }) };
const root = document.getElementById('demo');
const add = (title, m, wide) => {
  const r = renderMaterial(m, env);
  if (params.get('names')) r.reveal();
  root.append(h('section', { class: wide ? 'wide' : '' }, h('h2', null, title), r.el,
    h('button', { type: 'button', class: 'btn', onclick: () => r.reveal() }, '答え合わせの表示にする')));
};

const kinds = { 地形: ['range', 'river', 'plain'], 海流と都市: ['warm', 'cold', 'city'], 産業と交通など: ['area', 'band', 'line', 'route', 'point'] };
const only = params.get('view');
for (const [title, ks] of Object.entries(kinds)) {
  const show = Object.entries(features).filter(([, f]) => ks.includes(f.kind)).map(([id]) => ({ f: id, name: true }));
  add(`${title}（${only || 'all'}）`, { kind: 'map', map: mapPath, view: only || 'all', show }, true);
}
if (!only && mapPath !== 'maps/japan.json') {
  for (const v of Object.keys(map.views).filter((k) => k !== 'all')) add(`表示範囲: ${v}`, { kind: 'map', map: mapPath, view: v });
} else if (!only) {
  for (const v of Object.keys(map.views).filter((k) => k !== 'all')) add(`表示範囲: ${v}`, { kind: 'map', map: 'maps/japan.json', view: v });
  add('色分けと凡例', { kind: 'map', map: 'maps/japan.json', shade: { 'region:kanto': 'a', 'region:kinki': 'b', 'JP-01': 'c', 'JP-47': 'hi' }, legend: [{ k: 'a', text: '関東' }, { k: 'b', text: '近畿' }] });
  add('記号つき', { kind: 'map', map: 'maps/japan.json', view: 'chubu', show: [{ f: 'hida', label: 'A' }, { f: 'kiso-sanmyaku', label: 'B' }, { f: 'akaishi', label: 'C' }, { f: 'noubi-heiya', label: 'D' }, { f: 'nagoya', label: 'E' }] });
  add('年表', { kind: 'timeline', events: [{ year: '江戸時代', text: '', era: true }, { year: '1853', text: 'ペリーが浦賀に来航' }, { year: '1854', text: '日米和親条約', blank: 'A' }, { year: '1858', text: '日米修好通商条約' }, { year: '1867', text: '大政奉還' }], caption: '年表の例' });
  add('流れ図', { kind: 'flow', steps: ['物価が上がる', { text: '生活が苦しくなる', blank: 'A' }, { text: '一揆・打ちこわしが増える', note: '注記も書ける' }] });
  add('関係図（3者）', { kind: 'relation', nodes: [{ id: 'uk', text: 'イギリス' }, { id: 'in', text: 'インド' }, { id: 'cn', text: '清' }], arrows: [{ from: 'uk', to: 'in', text: '綿織物' }, { from: 'in', to: 'cn', text: 'アヘン', blank: 'A' }, { from: 'cn', to: 'uk', text: '茶・絹' }] });
  add('関係図（2者）', { kind: 'relation', nodes: [{ id: 'a', text: '将軍' }, { id: 'b', text: '大名' }], arrows: [{ from: 'a', to: 'b', text: '領地を認める' }, { from: 'b', to: 'a', text: '参勤交代', blank: 'A' }] });
}
