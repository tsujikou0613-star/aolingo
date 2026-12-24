// 複数の画面で使う部品
import { h } from '../util/dom.js';
import { STATUS_LABEL } from '../engine/srs.js';

export const APP_VERSION = '0.3.0';

export function pageHeader(title, sub) {
  return h('header', { class: 'page-head' }, h('h1', null, title), sub && h('p', { class: 'muted' }, sub));
}

export function statTile(icon, value, label) {
  return h('div', { class: 'tile' },
    h('span', { class: 'tile__icon', 'aria-hidden': 'true' }, icon),
    h('strong', { class: 'tile__value' }, String(value)),
    h('span', { class: 'tile__label' }, label));
}

/** 習熟度の内訳バー（定着・学習中・要復習・未学習） */
export function masteryBar(s) {
  const seg = (key) => s[key] > 0 && h('span', {
    class: `mbar__seg mbar__seg--${key}`, vars: { '--w': s[key] },
    title: `${STATUS_LABEL[key]} ${s[key]}問`,
  });
  return h('div', { class: 'mbar', role: 'img', 'aria-label': masteryText(s) },
    seg('mastered'), seg('learning'), seg('review'), seg('new'));
}

export function masteryText(s) {
  return `定着${s.mastered}・学習中${s.learning}・要復習${s.review}・未学習${s.new}`;
}

export function masteryLegend(s) {
  return h('ul', { class: 'legend' }, ['mastered', 'learning', 'review', 'new'].map((k) =>
    h('li', null, h('i', { class: `dot dot--${k}` }), `${STATUS_LABEL[k]} `, h('b', null, String(s[k])))));
}

export function progressBar(pct, cls = '') {
  return h('div', { class: `pbar ${cls}` }, h('span', { class: 'pbar__fill', vars: { '--p': `${Math.max(0, Math.min(100, pct))}%` } }));
}

/** 2〜3択の切り替えボタン */
export function segmented(options, current, onPick) {
  return h('div', { class: 'seg', role: 'group' }, options.map(([value, label]) =>
    h('button', {
      type: 'button', class: 'seg__btn' + (value === current ? ' is-on' : ''),
      'aria-pressed': String(value === current), onclick: () => onPick(value),
    }, label)));
}

export function emptyNote(icon, text) {
  return h('div', { class: 'empty' }, h('div', { class: 'empty__icon' }, icon), h('p', null, text));
}
