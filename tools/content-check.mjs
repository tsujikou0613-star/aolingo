// 学習コンテンツ（content/ 以下）の整合性チェック。検証ツールと自動テストの両方から使う。
import { readFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { buildIndex } from '../js/engine/catalog.js';
import { validateQuestion, getType } from '../js/qtypes/index.js';

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const exists = (file) => access(file).then(() => true, () => false);

const mapCache = new Map();
async function loadMapData(dir, path) {
  if (!mapCache.has(path)) {
    const file = join(dir, path);
    if (!(await exists(file))) { mapCache.set(path, null); return null; }
    const map = await readJson(file);
    const features = map.features && (await exists(join(dir, map.features))) ? (await readJson(join(dir, map.features))).features : {};
    mapCache.set(path, { map, features });
  }
  return mapCache.get(path);
}

/** 地図資料が、実在する都道府県ID・地形ID・表示範囲を指しているか */
async function checkMap(q, dir) {
  const m = q.material;
  const data = await loadMapData(dir, m.map);
  if (!data) return [`地図ファイルがありません (${m.map})`];
  const errs = [];
  const shapeIds = new Set(data.map.shapes.map((s) => s.id));
  const regionIds = new Set(data.map.regions.map((r) => r.id));
  if (m.view && !data.map.views[m.view]) errs.push(`地図の表示範囲「${m.view}」がありません`);
  for (const item of m.show || []) if (!data.features[item.f]) errs.push(`地図の地形ID「${item.f}」がありません`);
  for (const [k, v] of Object.entries(m.shade || {})) {
    if (!(shapeIds.has(k) || (k.startsWith('region:') && regionIds.has(k.slice(7))))) errs.push(`shade の対象「${k}」がありません`);
    if (!['a', 'b', 'c', 'd', 'hi'].includes(v)) errs.push(`shade の色「${v}」は a / b / c / d / hi のどれかです`);
  }
  if (q.type === 'map-tap' && q.pick === 'shape' && !shapeIds.has(q.answer)) errs.push(`answer の都道府県・国のID「${q.answer}」がありません`);
  return errs;
}

/** opts.only: この単元だけ調べる（カリキュラムに未登録の問題ファイルも、あるものとして調べる） */
export async function checkContent(root, opts = {}) {
  const dir = join(root, 'content');
  const errors = [];
  const stats = { units: 0, playableUnits: 0, questions: 0, byType: {}, byTheme: {} };

  const catalog = await readJson(join(dir, 'catalog.json'));
  const curricula = await Promise.all((catalog.curricula || []).map((p) => readJson(join(dir, p))));
  const index = buildIndex(catalog, curricula);
  errors.push(...index.errors);
  if (catalog.featuredUnitId && !index.units.get(catalog.featuredUnitId)?.unit.pack) errors.push('featuredUnitId が問題のある単元を指していません');
  stats.units = index.units.size;

  const game = catalog.gamification ? await readJson(join(dir, catalog.gamification)) : { badges: [], titles: [] };
  const badgeIds = new Set();
  const METRICS = ['xp', 'level', 'streak', 'bestStreak', 'lessons', 'perfectLessons', 'totalAnswered', 'totalCorrect', 'masteredCount', 'unitsCleared'];
  for (const b of game.badges || []) {
    if (badgeIds.has(b.id)) errors.push(`バッジIDが重複: ${b.id}`);
    badgeIds.add(b.id);
    if (!b.condition || !METRICS.includes(b.condition.metric) || !(b.condition.gte > 0)) errors.push(`バッジの条件が不正: ${b.id}`);
  }
  if (!(game.titles || []).some((t) => t.level === 1)) errors.push('レベル1の称号がありません');

  for (const [unitId, { unit: u0 }] of index.units) {
    if (opts.only && !opts.only.includes(unitId)) continue;
    const unit = opts.only && !u0.pack ? { ...u0, pack: `questions/${unitId}.json` } : u0;
    if (!unit.pack) continue;
    stats.playableUnits += 1;
    const packFile = join(dir, unit.pack);
    if (!(await exists(packFile))) { errors.push(`${unitId}: 問題ファイルがありません (${unit.pack})`); continue; }
    const pack = await readJson(packFile);
    if (pack.unitId !== unitId) errors.push(`${unit.pack}: unitId が単元と一致しません`);
    const themeIds = new Set((unit.themes || []).map((t) => t.id));
    const ids = new Set();
    const prompts = new Set();
    for (const q of pack.questions || []) {
      const where = `${unitId}/${q.id}`;
      for (const e of validateQuestion(q, themeIds)) errors.push(`${where}: ${e}`);
      if (ids.has(q.id)) errors.push(`${where}: 問題IDが重複`);
      ids.add(q.id);
      const pk = `${q.prompt}|${q.text || ''}|${q.material ? JSON.stringify(q.material) : ''}`;   // 図が違えば別の問題
      if (prompts.has(pk)) errors.push(`${where}: 問題文が他の問題と重複`);
      prompts.add(pk);
      // 画像ファイルの存在確認
      const images = [q.material?.kind === 'image' && q.material.src, ...(q.choices || []).map((c) => c && c.image)].filter(Boolean);
      if (q.material?.kind === 'map') errors.push(...(await checkMap(q, dir)).map((e) => `${where}: ${e}`));
      for (const img of images) if (!(await exists(join(dir, img)))) errors.push(`${where}: 画像がありません (${img})`);
      // 正解の一意性：選択問題で、正解と同じ表記の選択肢が他にないこと（validateで重複検出済み）。
      // 穴埋めの語群に、別の空欄の正解以外で正解扱いになる語が紛れていないこと。
      if (q.type === 'fill' && q.bank && getType('fill')) {
        const accepted = new Set((q.blanks || []).flatMap((b) => b.answers || []));
        const distractors = q.bank.filter((w) => !(q.blanks || []).some((b) => b.answers[0] === w));
        for (const w of distractors) if (accepted.has(w)) errors.push(`${where}: 語群の「${w}」が正解扱いになっています`);
      }
      stats.questions += 1;
      stats.byType[q.type] = (stats.byType[q.type] || 0) + 1;
      stats.byTheme[`${unitId}/${q.theme}`] = (stats.byTheme[`${unitId}/${q.theme}`] || 0) + 1;
    }
  }
  return { errors, stats };
}
