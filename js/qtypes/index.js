// 問題形式の登録簿。
// 新しい形式を追加するときは、同じ形のモジュールを作ってここに1行足すだけでよい。
//   { type, label, instant, validate(q), grade(q, answer), answerText(q), render(q, ctx), details?(q), summary?(q) }
import { choice, imageChoice } from './choice.js';
import { truefalse } from './truefalse.js';
import { match } from './match.js';
import { order } from './order.js';
import { fill } from './fill.js';
import { mapTap } from './maptap.js';

const registry = new Map();
export function registerType(def) {
  registry.set(def.type, def);
}
[choice, truefalse, match, order, imageChoice, fill, mapTap].forEach(registerType);

export function getType(type) {
  return registry.get(type) || null;
}
/** 一覧に出す問題文。形式が summary を持っていればそれを使う */
export function questionSummary(q) {
  const def = getType(q.type);
  return (def && def.summary && def.summary(q)) || q.prompt;
}
export function typeNames() {
  return [...registry.keys()];
}

const MATERIAL_KINDS = ['image', 'text', 'map', 'timeline', 'flow', 'relation'];
/** 資料（material）の書式チェック。地図の中身（都道府県IDなど）は tools/content-check.mjs が調べる */
export function validateMaterial(m) {
  const errs = [];
  if (!MATERIAL_KINDS.includes(m.kind)) return [`material.kind は ${MATERIAL_KINDS.join(' / ')} のどれかです`];
  if (m.kind === 'text' && !m.text) errs.push('material.text がありません');
  if (m.kind === 'map' && !m.map) errs.push('material.map（地図ファイル）がありません');
  if (m.kind === 'timeline' && !(Array.isArray(m.events) && m.events.length >= 2 && m.events.every((e) => e && e.text))) errs.push('timeline の events は text つきで2つ以上必要です');
  if (m.kind === 'flow' && !(Array.isArray(m.steps) && m.steps.length >= 2 && m.steps.every((x) => (typeof x === 'string' ? x : x && x.text)))) errs.push('flow の steps は2つ以上必要です');
  if (m.kind === 'relation') {
    const ids = new Set((m.nodes || []).map((n) => n.id));
    if (ids.size < 2 || ids.size > 3 || (m.nodes || []).some((n) => !n.text)) errs.push('relation の nodes は2〜3個で、id と text が必要です');
    if (!(Array.isArray(m.arrows) && m.arrows.length) || m.arrows.some((a) => !ids.has(a.from) || !ids.has(a.to) || !a.text)) errs.push('relation の arrows は from / to / text が必要です');
  }
  return errs;
}

/** 全形式共通のチェック＋形式ごとのチェック。問題データの検証ツールと自動テストで使う。 */
export function validateQuestion(q, themeIds) {
  const errs = [];
  if (!q.id || !/^[A-Za-z0-9_-]+$/.test(q.id)) errs.push('id は半角英数字・ハイフンで指定します');
  if (!q.prompt) errs.push('prompt（問題文）がありません');
  if (!q.explanation) errs.push('explanation（解説）がありません');
  if (![1, 2, 3].includes(q.difficulty)) errs.push('difficulty は 1〜3 で指定します');
  if (themeIds && !themeIds.has(q.theme)) errs.push(`theme「${q.theme}」が単元に定義されていません`);
  if (q.material) errs.push(...validateMaterial(q.material));
  if (q.material && q.material.kind === 'image' && !q.material.alt) errs.push('material の画像には alt（説明文）が必要です');
  const def = getType(q.type);
  if (!def) errs.push(`未対応の問題形式: ${q.type}`);
  else errs.push(...def.validate(q));
  return errs;
}
