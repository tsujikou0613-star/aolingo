// 問題に添える資料（material）の描画。種類はデータで指定する。
//   image    … 画像            { src, alt }
//   text     … 文章資料        { text }
//   map      … 地図            { map, view, show, shade, legend }
//   timeline … 年表            { events: [{ year, text, blank }] }
//   flow     … 流れ図          { steps: [{ text, blank }] }
//   relation … 関係図          { nodes: [{ id, text }], arrows: [{ from, to, text, blank }] }
// blank に記号（A など）を書くと、答え合わせまで「？」で隠す。
import { h } from './dom.js';
import { renderMap } from './mapview.js';

export const MATERIAL_KINDS = ['image', 'text', 'map', 'timeline', 'flow', 'relation'];
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) el.setAttribute(k, String(v));
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
};

/** 隠してある語句。reveal() で中身を見せる */
function blankSpan(label, text, reveals) {
  const el = h('span', { class: 'blank-chip' }, h('b', null, label), h('span', { class: 'blank-chip__q' }, '？'));
  reveals.push(() => { el.classList.add('is-open'); el.lastChild.textContent = text; });
  return el;
}

function timeline(m, reveals) {
  return h('ol', { class: 'tl' }, m.events.map((e) =>
    h('li', { class: 'tl__item' + (e.blank ? ' tl__item--blank' : '') + (e.era ? ' tl__item--era' : '') },
      h('span', { class: 'tl__year' }, e.year || ''),
      h('span', { class: 'tl__text' }, e.blank ? blankSpan(e.blank, e.text, reveals) : e.text))));
}

function flow(m, reveals) {
  return h('ol', { class: 'flow' }, m.steps.map((st) => {
    const step = typeof st === 'string' ? { text: st } : st;
    return h('li', { class: 'flow__step' + (step.blank ? ' flow__step--blank' : '') },
      step.blank ? blankSpan(step.blank, step.text, reveals) : step.text,
      step.note && h('small', null, step.note));
  }));
}

function relation(m, reveals) {
  const three = m.nodes.length >= 3;
  const W = 360, H = three ? 250 : 130, BW = 112, BH = 42;
  const pos = three ? [[W / 2, 30], [64, 214], [W - 64, 214]] : [[64, 65], [W - 64, 65]];
  const at = new Map(m.nodes.slice(0, 3).map((n, i) => [n.id, pos[i]]));
  const svg = s('svg', { class: 'rel', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': m.alt || '関係図' },
    s('defs', null, s('marker', { id: 'rel-arrow', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' },
      s('path', { d: 'M0,0L10,5L0,10z', class: 'rel__head' }))));
  const both = (a) => m.arrows.some((b) => b.from === a.to && b.to === a.from);
  // 箱の外周までの距離（中心から方向 d へ）
  const edge = (dx, dy) => Math.min((BW / 2 + 5) / Math.abs(dx || 1e-9), (BH / 2 + 5) / Math.abs(dy || 1e-9));
  for (const a of m.arrows) {
    const p = at.get(a.from), q = at.get(a.to);
    if (!p || !q) continue;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const dx = (q[0] - p[0]) / len, dy = (q[1] - p[1]) / len;
    const off = both(a) ? 11 : 0;                      // 往復の矢印は左右にずらす
    const nx = -dy * off, ny = dx * off;
    const t = edge(dx, dy);
    const x1 = p[0] + dx * t + nx, y1 = p[1] + dy * t + ny, x2 = q[0] - dx * t + nx, y2 = q[1] - dy * t + ny;
    svg.append(s('line', { x1, y1, x2, y2, class: 'rel__line', 'marker-end': 'url(#rel-arrow)' }));
    // 文字は矢印の外側（3者なら三角形の外、2者なら上）に置く。往復の矢印は、ずらした側に置く
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    let side = 1;
    if (!off) {
      const cx = W / 2, cy = three ? 153 : 1000;
      const far = (sg) => Math.hypot(mx - dy * sg * 13 - cx, my + dx * sg * 13 - cy);
      side = far(1) >= far(-1) ? 1 : -1;
    }
    const ox = -dy * side, oy = dx * side;
    // 2者の図では、長い文字が箱にかからないよう、箱の上か下まで離す
    const lx = mx + ox * 13, ly = three ? my + oy * 13 + 4 : (oy < 0 ? 36 : 104);
    const anchor = ox > 0.3 ? 'start' : ox < -0.3 ? 'end' : 'middle';
    const label = s('text', { x: lx, y: ly, class: 'rel__label' + (a.blank ? ' rel__label--blank' : ''), 'text-anchor': anchor }, a.blank ? `（${a.blank}）` : a.text);
    if (a.blank) reveals.push(() => { label.textContent = `${a.blank}：${a.text}`; label.classList.add('is-open'); });
    svg.append(label);
  }
  for (const n of m.nodes.slice(0, 3)) {
    const [x, y] = at.get(n.id);
    svg.append(s('rect', { x: x - BW / 2, y: y - BH / 2, width: BW, height: BH, rx: 10, class: 'rel__box' }),
      s('text', { x, y: y + 5, class: 'rel__node', 'text-anchor': 'middle' }, n.text));
  }
  return svg;
}

/**
 * 資料を描く。戻り値 { el, reveal() }。reveal() は答え合わせのときに呼ぶ（隠した語句や地名を表示）。
 * env: { assetUrl, getMap }
 */
export function renderMaterial(m, env) {
  if (!m) return null;
  const reveals = [];
  let body;
  let cls = `material material--${m.kind}`;
  if (m.kind === 'image') body = h('img', { src: env.assetUrl(m.src), alt: m.alt || '' });
  else if (m.kind === 'map') {
    const view = mapView(m, env);
    body = view.el;
    reveals.push(() => view.revealNames());
  } else if (m.kind === 'timeline') body = timeline(m, reveals);
  else if (m.kind === 'flow') body = flow(m, reveals);
  else if (m.kind === 'relation') body = relation(m, reveals);
  else { body = h('blockquote', null, m.text); cls = 'material material--text'; }
  return {
    el: h('figure', { class: cls }, body, m.caption && h('figcaption', null, m.caption)),
    reveal: () => reveals.forEach((fn) => fn()),
  };
}

/** 地図資料を描く（地図タップ形式からも使う） */
export function mapView(m, env, opts) {
  const data = env.getMap(m.map);
  if (!data) return { el: h('p', { class: 'muted' }, '地図を読み込めませんでした'), select() {}, mark() {}, lock() {}, revealNames() {}, shapeName: () => '' };
  return renderMap(data.map, data.features, m, opts);
}
