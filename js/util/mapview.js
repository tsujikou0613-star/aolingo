// 地図の描画部品。content/maps/*.json（白地図）と *-features.json（山脈・川・海流など）から SVG を組み立てる。
// 色や線の太さは css/style.css の .map__* で決める（CSPのため style 属性は使わない）。
const NS = 'http://www.w3.org/2000/svg';

function s(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) el.setAttribute(k, String(v));
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

/** 経度・緯度 → 地図上の座標（沖縄は挿入図の中に置く） */
export function projector(map) {
  const { proj, inset } = map;
  if (proj.type === 'miller') {
    // 世界地図（ミラー図法）。左はしより西の経度は、地図の右側に回す
    const rad = Math.PI / 180;
    return ([lon, lat]) => {
      const la = Math.max(proj.latMin, Math.min(proj.lat1, lat));
      const y = (1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * la * rad))) / rad;
      return [((lon < proj.lon0 ? lon + 360 : lon) - proj.lon0) * proj.kx, (proj.yTop - y) * proj.ky];
    };
  }
  return ([lon, lat]) => (inset && lat < inset.latMax
    ? [inset.box[0] + (lon - inset.lon0) * inset.kx, inset.box[1] + (inset.lat1 - lat) * inset.ky]
    : [(lon - proj.lon0) * proj.kx, (proj.lat1 - lat) * proj.ky]);
}

const r1 = (n) => Math.round(n * 10) / 10;

/** 折れ線をなめらかな曲線にする */
function smooth(pts) {
  if (pts.length < 3) return 'M' + pts.map((p) => `${r1(p[0])},${r1(p[1])}`).join('L');
  let d = `M${r1(pts[0][0])},${r1(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    const end = i === pts.length - 2 ? pts[i + 1] : [(x + pts[i + 1][0]) / 2, (y + pts[i + 1][1]) / 2];
    d += `Q${r1(x)},${r1(y)} ${r1(end[0])},${r1(end[1])}`;
  }
  return d;
}

function midpoint(pts) {
  const i = Math.floor((pts.length - 1) / 2);
  return pts.length % 2 ? pts[i] : [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2];
}

const LINE_KINDS = new Set(['range', 'river', 'warm', 'cold', 'line', 'route', 'band']);
export const SHADE_KEYS = ['a', 'b', 'c', 'd', 'hi'];

/**
 * spec: { view, show:[{f, label, name}], shade:{'JP-11'|'region:kanto': 'a'}, legend:[{k, text}] }
 * opts: { pick: 'shape' | 'mark' | null, onPick(id) }
 */
export function renderMap(map, features, spec, opts = {}) {
  const xy = projector(map);
  const view = map.views[spec.view || 'all'] || map.views.all;
  const [vx, vy, vw, vh] = view.box;
  const u = Math.max(vw, vh * 0.8) / 100;           // 表示範囲に合わせた大きさの単位
  const showInset = map.inset && !(spec.view && spec.view !== 'all');
  const uid = `m${Math.random().toString(36).slice(2, 8)}`;

  const arrow = (id, cls) => s('marker', { id: `${uid}-${id}`, viewBox: '0 0 10 10', refX: 6, refY: 5, markerWidth: 4.2, markerHeight: 4.2, orient: 'auto' },
    s('path', { d: 'M0,0L10,5L0,10z', class: cls }));
  const svg = s('svg', { class: 'map__svg', viewBox: `${vx} ${vy} ${vw} ${vh}`, role: 'img', 'aria-label': spec.alt || `${view.title}の地図` },
    s('defs', null, arrow('warm', 'map__head--warm'), arrow('cold', 'map__head--cold')),
    s('rect', { x: -map.size[0], y: -map.size[1], width: map.size[0] * 3, height: map.size[1] * 3, class: 'map__sea' }),
    map.context && s('path', { d: map.context, class: 'map__context' }));

  // 都道府県
  const shapeEls = new Map();
  const shade = spec.shade || {};
  const gShapes = s('g', { class: 'map__shapes' });
  for (const sh of map.shapes) {
    const key = shade[sh.id] || shade[`region:${sh.region}`];
    const p = s('path', { d: sh.d, class: 'map__shape' + (key ? ` map__shape--${key}` : '') });
    if (opts.pick === 'shape') {
      p.classList.add('is-pickable');
      p.setAttribute('tabindex', '0');
      p.setAttribute('role', 'button');
      p.setAttribute('aria-label', map.shapeLabel || '都道府県');
      const pick = () => opts.onPick && opts.onPick(sh.id);
      p.addEventListener('click', pick);
      p.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    }
    shapeEls.set(sh.id, p);
    gShapes.append(p);
  }
  svg.append(gShapes);
  if (map.lakes) svg.append(s('path', { d: map.lakes, class: 'map__lake' }));
  if (showInset) {
    const [ix, iy, iw, ih] = map.inset.box;
    svg.append(s('rect', { x: ix, y: iy, width: iw, height: ih, class: 'map__inset' }));
  }

  // 山脈・川・海流・都市など
  const gFeat = s('g', { class: 'map__features' });
  const gMarks = s('g', { class: 'map__marks' });
  const gNames = s('g', { class: 'map__names' });
  const markEls = new Map();
  const names = [];
  for (const item of spec.show || []) {
    const f = features[item.f];
    if (!f) continue;
    let anchor;
    if (LINE_KINDS.has(f.kind)) {
      const lines = f.source ? (map.rivers[f.source] || []) : [f.line];
      const all = lines.map((l) => l.map(xy));
      for (const pts of all) {
        const attrs = { d: smooth(pts), class: `map__f map__f--${f.kind}` };
        if (f.kind === 'warm' || f.kind === 'cold') attrs['marker-end'] = `url(#${uid}-${f.kind})`;
        if (f.kind === 'band') attrs['stroke-width'] = r1(0.75 * map.proj.ky);
        gFeat.append(s('path', attrs));
      }
      anchor = midpoint(all.reduce((a, b) => (b.length > a.length ? b : a), all[0] || [[0, 0]]));
    } else {
      anchor = xy(f.at);
      if (f.kind === 'plain' || f.kind === 'area') {
        gFeat.append(s('circle', { cx: r1(anchor[0]), cy: r1(anchor[1]), r: r1((f.r || 0.26) * map.proj.ky), class: `map__f map__f--${f.kind}` }));
      } else {
        gFeat.append(s('circle', { cx: r1(anchor[0]), cy: r1(anchor[1]), r: r1(u * 1.1), class: `map__f map__f--${f.kind}` }));
        if (item.label) anchor = [anchor[0], anchor[1] - u * 4.6];   // 点の真上に記号を置く
      }
    }
    if (item.labelAt) anchor = xy(item.labelAt);
    const [ax, ay] = anchor.map(r1);
    if (item.label) {
      const g = s('g', { class: 'map__mark' },
        s('circle', { cx: ax, cy: ay, r: r1(u * 6.5), class: 'map__hit' }),
        s('circle', { cx: ax, cy: ay, r: r1(u * 3.6), class: 'map__badge' }),
        s('text', { x: ax, y: r1(ay + u * 1.75), 'font-size': r1(u * 4.8), class: 'map__letter' }, item.label));
      if (opts.pick === 'mark') {
        g.classList.add('is-pickable');
        g.setAttribute('tabindex', '0');
        g.setAttribute('role', 'button');
        g.setAttribute('aria-label', `地点 ${item.label}`);
        const pick = () => opts.onPick && opts.onPick(item.label);
        g.addEventListener('click', pick);
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      }
      markEls.set(item.label, g);
      gMarks.append(g);
    }
    const t = s('text', { x: ax, y: r1(ay + u * (item.label ? 7.6 : 4.2)), 'font-size': r1(u * 3.3), class: 'map__name' + (item.name ? ' is-shown' : '') }, f.name);
    names.push(t);
    gNames.append(t);
  }
  svg.append(gFeat, gMarks, gNames);

  const legend = (spec.legend || []).length > 0 && (() => {
    const ul = document.createElement('ul');
    ul.className = 'map__legend';
    for (const l of spec.legend) {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = `map__swatch map__swatch--${l.k}`;
      li.append(sw, document.createTextNode(l.text));
      ul.append(li);
    }
    return ul;
  })();

  const el = document.createElement('div');
  el.className = 'map' + (opts.pick ? ` map--pick-${opts.pick}` : '');
  el.append(svg);
  if (legend) el.append(legend);

  const targets = opts.pick === 'mark' ? markEls : shapeEls;
  return {
    el,
    /** 選択中の表示を切り替える */
    select(id) {
      for (const [k, node] of targets) node.classList.toggle('is-selected', k === id);
    },
    /** 正解・不正解の色をつける */
    mark(id, cls) {
      const node = targets.get(id);
      if (node) { node.classList.add(cls); node.parentNode.append(node); }
    },
    lock() {
      el.classList.add('is-locked');
      for (const node of targets.values()) node.removeAttribute('tabindex');
    },
    /** 答え合わせ：地名を表示する。ids を渡すと、その都道府県名も表示する */
    revealNames(ids = []) {
      for (const t of names) t.classList.add('is-shown');
      for (const id of ids) {
        const sh = map.shapes.find((x) => x.id === id);
        if (!sh) continue;
        gNames.append(s('text', { x: sh.c[0], y: r1(sh.c[1] + u * 1.4), 'font-size': r1(u * 4.2), class: 'map__name map__name--shape is-shown' }, sh.name));
      }
    },
    shapeName: (id) => map.shapes.find((x) => x.id === id)?.name || '',
  };
}
