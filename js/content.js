// 学習コンテンツ（content/ 以下のJSON）の読み込み。アプリ本体は科目や学年の中身を知らない。
import { buildIndex, normalizePack, isSafeContentPath } from './engine/catalog.js';
import { getType } from './qtypes/index.js';

const BASE = 'content/';
export let index = null;                 // buildIndex() の結果
export let game = { titles: [], badges: [] };
const packs = new Map();                 // unitId → 問題の配列
const questionsById = new Map();
const maps = new Map();                  // 地図ファイルのパス → { map, features }
const loadedPaths = new Set();            // 読み込んだJSONのパス（オフライン用の先読みに使う）

async function getJson(path) {
  if (!isSafeContentPath(path)) throw new Error(`不正なパス: ${path}`);
  loadedPaths.add(path);
  const res = await fetch(BASE + path);
  if (!res.ok) throw new Error(`${path} を読み込めませんでした (${res.status})`);
  return res.json();
}

export function assetUrl(path) {
  return isSafeContentPath(path) ? BASE + path : '';
}

export async function init() {
  const catalog = await getJson('catalog.json');
  const [curricula, gamification] = await Promise.all([
    Promise.all((catalog.curricula || []).map(getJson)),
    catalog.gamification ? getJson(catalog.gamification) : { titles: [], badges: [] },
  ]);
  index = buildIndex(catalog, curricula);
  if (index.errors.length) console.warn('カリキュラムデータの問題:', index.errors);
  game = gamification;
}

export function hasPack(unitId) {
  return !!index.units.get(unitId)?.unit.pack;
}

/** 単元の問題を読み込む（2回目以降はキャッシュ）。未対応の形式の問題は除外する。 */
export async function loadPack(unitId) {
  if (packs.has(unitId)) return packs.get(unitId);
  const info = index.units.get(unitId);
  if (!info || !info.unit.pack) return [];
  const questions = normalizePack(await getJson(info.unit.pack), unitId).filter((q) => getType(q.type));
  await Promise.all([...new Set(questions.map((q) => q.material?.kind === 'map' && q.material.map).filter(Boolean))].map(loadMap));
  packs.set(unitId, questions);
  for (const q of questions) questionsById.set(q.id, q);
  return questions;
}

/** 地図データ（白地図＋地形などの位置）を読み込む */
async function loadMap(path) {
  if (maps.has(path)) return;
  try {
    const map = await getJson(path);
    const features = map.features ? (await getJson(map.features)).features : {};
    maps.set(path, { map, features });
  } catch (err) { console.warn(err); }
}
export function getMap(path) {
  return maps.get(path) || null;
}

export async function loadPacks(unitIds) {
  const lists = await Promise.all([...new Set(unitIds)].filter(hasPack).map(loadPack));
  return lists.flat();
}

/** 読み込み済みの問題を取得 */
export function question(qid) {
  return questionsById.get(qid) || null;
}

export function playableUnitIds() {
  return [...index.units.keys()].filter(hasPack);
}

/** 最初におすすめする単元（catalog.json の featuredUnitId。なければ問題のある最初の単元） */
export function defaultUnitId() {
  return hasPack(index.featuredUnitId) ? index.featuredUnitId : (playableUnitIds()[0] || null);
}

/**
 * オフラインでも使えるよう、コンテンツ一式（カリキュラム・全単元の問題・図）を読み込んでおく。
 * Service Worker が動き出してから呼ぶと、取得したファイルがそのままキャッシュされる。
 * これにより、問題ファイルを追加しても sw.js を書き換える必要がない。
 */
export async function prefetchAll() {
  try {
    const questions = await loadPacks(playableUnitIds());
    const paths = new Set(loadedPaths);
    for (const q of questions) {
      if (q.material?.kind === 'image') paths.add(q.material.src);
      for (const c of q.choices || []) if (c.image) paths.add(c.image);
    }
    await Promise.all([...paths].filter(isSafeContentPath).map((path) => fetch(BASE + path).catch(() => null)));
  } catch { /* オフライン時などは何もしない */ }
}

/** 単元の「学年 › 科目 › 分野」 */
export function breadcrumb(unitId) {
  const info = index.units.get(unitId);
  if (!info) return '';
  const g = index.grades.find((x) => x.id === info.gradeId);
  const s = index.subjects.get(info.subjectId);
  return [g?.title, s?.title, info.field.title].filter(Boolean).join(' › ');
}
