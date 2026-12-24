import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { getType, typeNames, validateQuestion } from '../js/qtypes/index.js';
import { normalizeText } from '../js/qtypes/fill.js';
import { buildIndex, normalizePack, isSafeContentPath } from '../js/engine/catalog.js';
import { buildSave, parseSave, defaultProfile, defaultSettings, SAVE_SCHEMA_VERSION } from '../js/engine/savefile.js';
import { applyAnswer, newRecord } from '../js/engine/srs.js';
import { checkContent } from '../tools/content-check.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const base = { id: 'q1', theme: 't', difficulty: 1, prompt: 'P', explanation: 'E' };

test('問題形式: 指示書の6形式と地図タップ形式が登録されている', () => {
  assert.deepEqual(typeNames().sort(), ['choice', 'fill', 'image-choice', 'map-tap', 'match', 'order', 'truefalse']);
});

test('四択・資料選択の採点と検証', () => {
  const q = { ...base, type: 'choice', choices: [{ text: 'a' }, { text: 'b', why: 'x' }], answer: 0 };
  const t = getType('choice');
  assert.equal(t.grade(q, 0).correct, true);
  assert.equal(t.grade(q, 1).correct, false);
  assert.equal(t.grade(q, null).correct, false);
  assert.equal(t.answerText(q), 'a');
  assert.deepEqual(validateQuestion(q, new Set(['t'])), []);
  assert.ok(validateQuestion({ ...q, answer: 5 }).length > 0);
  assert.ok(validateQuestion({ ...q, choices: [{ text: 'a' }, { text: 'a' }] }).length > 0);
  assert.ok(validateQuestion({ ...q, type: 'image-choice' }).length > 0, '資料なしの資料問題はエラー');
  assert.deepEqual(validateQuestion({ ...q, type: 'image-choice', material: { kind: 'text', text: 'x' } }), []);
});

test('正誤問題の採点', () => {
  const t = getType('truefalse');
  assert.equal(t.grade({ answer: false }, false).correct, true);
  assert.equal(t.grade({ answer: false }, true).correct, false);
  assert.equal(t.grade({ answer: true }, null).correct, false);
  assert.ok(t.validate({ answer: 'yes' }).length > 0);
});

test('組み合わせ問題の採点', () => {
  const q = { pairs: [['a', '1'], ['b', '2'], ['c', '3']] };
  const t = getType('match');
  assert.equal(t.grade(q, [0, 1, 2]).correct, true);
  assert.equal(t.grade(q, [1, 0, 2]).correct, false);
  assert.equal(t.grade(q, [0, 1, null]).correct, false);
  assert.ok(t.validate({ pairs: [['a', '1'], ['a', '2']] }).length > 0);
});

test('並べ替え問題の採点', () => {
  const q = { items: ['x', 'y', 'z'] };
  const t = getType('order');
  assert.equal(t.grade(q, [0, 1, 2]).correct, true);
  assert.equal(t.grade(q, [0, 2, 1]).correct, false);
  assert.equal(t.grade(q, [0, 1]).correct, false);
});

test('穴埋め問題: 表記ゆれ（全角半角・空白・別解）を許容し、空欄は不正解', () => {
  const q = { text: 'A{{1}}B{{2}}', blanks: [{ answers: ['御家人', 'ごけにん'] }, { answers: ['ABC'] }] };
  const t = getType('fill');
  assert.equal(t.grade(q, ['御家人', 'abc']).correct, true);
  assert.equal(t.grade(q, [' ごけにん ', 'ＡＢＣ']).correct, true);
  assert.equal(t.grade(q, ['御家人', '']).correct, false);
  assert.equal(t.grade(q, ['家人', 'ABC']).correct, false);
  assert.equal(t.answerText(q), 'A【御家人】B【ABC】');
  assert.equal(normalizeText(' Ａ b　c '), 'abc');
  assert.deepEqual(t.validate(q), []);
  assert.ok(t.validate({ text: 'A{{2}}', blanks: [{ answers: ['x'] }] }).length > 0);
  assert.ok(t.validate({ text: 'A{{1}}', blanks: [{ answers: ['x'] }], bank: ['y', 'z'] }).length > 0);
});

test('共通チェック: 未対応の形式・解説なし・テーマ不一致を検出', () => {
  assert.ok(validateQuestion({ ...base, type: 'unknown' }).some((e) => e.includes('未対応')));
  assert.ok(validateQuestion({ ...base, type: 'truefalse', answer: true, explanation: '' }).length > 0);
  assert.ok(validateQuestion({ ...base, type: 'truefalse', answer: true }, new Set(['other'])).length > 0);
});

test('カリキュラム索引: 科目・学年を足すだけで拡張できる', () => {
  const catalog = {
    grades: [{ id: 'g1', title: '小6' }, { id: 'g2', title: '高1' }],
    subjects: [{ id: 'math', title: '数学' }, { id: 'eng', title: '英語' }],
  };
  const cur = (gradeId, subjectId, unitId) => ({ entries: [{ gradeId, subjectId, fields: [{ id: 'f', title: 'F', units: [{ id: unitId, title: 'U', pack: 'questions/x.json', themes: [{ id: 't', title: 'T' }] }] }] }] });
  const idx = buildIndex(catalog, [cur('g1', 'math', 'u1'), cur('g2', 'eng', 'u2')]);
  assert.deepEqual(idx.errors, []);
  assert.equal(idx.units.size, 2);
  assert.equal(idx.units.get('u2').subjectId, 'eng');
  assert.equal(idx.entriesFor('g1').length, 1);
  assert.ok(buildIndex(catalog, [cur('g1', 'math', 'u1'), cur('g1', 'math', 'u1')]).errors.length > 0, '単元ID重複');
  assert.ok(buildIndex(catalog, [cur('zz', 'math', 'u1')]).errors.length > 0, '未定義の学年');
  assert.deepEqual(normalizePack({ questions: [{ id: 'q1', theme: 't' }] }, 'u1')[0], { id: 'u1/q1', theme: 't', unitId: 'u1', themeId: 't' });
});

test('コンテンツのパスは安全なものだけ許可', () => {
  assert.equal(isSafeContentPath('questions/a-b_1.json'), true);
  assert.equal(isSafeContentPath('../secret.json'), false);
  assert.equal(isSafeContentPath('https://example.com/a.json'), false);
  assert.equal(isSafeContentPath('/abs.json'), false);
  assert.equal(isSafeContentPath('a.js'), false);
});

test('セーブデータ: 書き出し → 読み込みで内容が一致する', () => {
  const profile = { ...defaultProfile(1), xp: 345, streak: 4, bestStreak: 6, lastStudyDate: '2026-01-10', lessons: 9, badges: { a: 5 }, clearedUnits: { u: 7 } };
  const rec = applyAnswer(newRecord('u/q1', 'u', 't'), true, 1000);
  const data = {
    profile, settings: { ...defaultSettings(), lessonSize: 10 }, progress: [rec],
    daily: [{ date: '2026-01-10', xp: 30, answered: 5, correct: 3, lessons: 1 }],
    sessions: [{ at: 1000, mode: 'unit', unitId: 'u', themeId: null, total: 5, correct: 3, xp: 30 }],
  };
  const save = JSON.parse(JSON.stringify(buildSave(data, 0)));
  assert.equal(save.schemaVersion, SAVE_SCHEMA_VERSION);
  assert.equal(save.app, 'aolingo');
  assert.deepEqual(parseSave(save), data);
});

test('セーブデータ: 不正なファイルを拒否し、壊れた値は安全な値に直す', () => {
  assert.throws(() => parseSave(null));
  assert.throws(() => parseSave({ app: 'other', schemaVersion: 1, data: {} }));
  assert.throws(() => parseSave({ app: 'aolingo', schemaVersion: 999, data: {} }), /新しいバージョン/);
  assert.throws(() => parseSave({ app: 'aolingo', schemaVersion: 1, data: [] }));
  const out = parseSave(JSON.parse(`{"app":"aolingo","schemaVersion":1,"data":{
    "profile":{"xp":"999999","streak":-3,"badges":{"__proto__":1,"ok":2,"bad":"x"}},
    "settings":{"lessonSize":7},
    "progress":[{"qid":"a","unitId":"u","box":99,"seen":2},{"nope":1},"x"],
    "daily":[{"date":"bad"}],"sessions":"zzz"}}`));
  assert.equal(out.profile.xp, 0);
  assert.equal(out.profile.streak, 0);
  assert.deepEqual(Object.keys(out.profile.badges), ['ok']);
  assert.equal({}.polluted, undefined);
  assert.equal(out.settings.lessonSize, 5);
  assert.equal(out.progress.length, 1);
  assert.equal(out.progress[0].box, 6);
  assert.deepEqual(out.daily, []);
  assert.deepEqual(out.sessions, []);
});

test('実データ: カリキュラムと問題ファイルにエラーがない', async () => {
  const { errors, stats } = await checkContent(ROOT);
  assert.deepEqual(errors, []);
  assert.ok(stats.questions >= 30, `問題数 ${stats.questions}`);
  for (const type of typeNames()) assert.ok(stats.byType[type] > 0, `${type} 形式の問題がある`);
});

test('実データ: 中学1〜3年の社会が登録され、おすすめ単元と中2・3学期の3単元に問題がある', async () => {
  const dir = join(ROOT, 'content');
  const catalog = JSON.parse(await readFile(join(dir, 'catalog.json'), 'utf8'));
  const curricula = await Promise.all(catalog.curricula.map(async (p) => JSON.parse(await readFile(join(dir, p), 'utf8'))));
  const idx = buildIndex(catalog, curricula);
  for (const g of ['jhs1', 'jhs2', 'jhs3']) assert.ok(idx.entry(g, 'social'), g);
  assert.ok(idx.units.get(idx.featuredUnitId).unit.pack, 'おすすめ単元に問題がある');
  assert.deepEqual(idx.errors, []);
  assert.ok(idx.terms.length >= 2, '学期の一覧が catalog.json にある');
  for (const id of ['jhs-history-c5s1', 'jhs-history-c5s2', 'jhs-history-c5s3']) {
    const { unit, gradeId } = idx.units.get(id);
    assert.equal(gradeId, 'jhs2');
    assert.equal(unit.term, '3学期');
    assert.deepEqual(unit.terms, ['term3']);
    assert.ok(unit.standards.textbooks[0].pages, '教科書のページが登録されている');
    const pack = JSON.parse(await readFile(join(dir, unit.pack), 'utf8'));
    for (const t of unit.themes) assert.ok(pack.questions.filter((q) => q.theme === t.id).length >= 3, `${id} ${t.title}`);
  }
});

test('PWA: Service Workerがキャッシュするファイルと、マニフェストのアイコンが実在する', async () => {
  const sw = await readFile(join(ROOT, 'sw.js'), 'utf8');
  const core = [...sw.match(/const CORE = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((p) => p !== './');
  assert.ok(core.length > 20);
  assert.ok(!core.some((p) => p.startsWith('content/questions/')), '問題ファイルは先読みに任せ、ここには書かない');
  for (const p of core) await access(join(ROOT, p));
  const manifest = JSON.parse(await readFile(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  for (const icon of manifest.icons) await access(join(ROOT, icon.src));
});

test('アプリ本体のコードに、特定の科目・学年・単元が埋め込まれていない', async () => {
  const { readdir } = await import('node:fs/promises');
  const files = (await readdir(join(ROOT, 'js'), { recursive: true })).filter((f) => f.endsWith('.js'));
  for (const f of files) {
    const src = await readFile(join(ROOT, 'js', f), 'utf8');
    for (const word of ['jhs', 'kamakura', '鎌倉', '中学', '社会', '歴史', '地理', '公民']) {
      assert.ok(!src.includes(word), `${f} に「${word}」が含まれています`);
    }
  }
});

test('地図タップ形式と図つき資料の検証', () => {
  const mat = { kind: 'map', map: 'maps/japan.json', view: 'kanto' };
  const q = { ...base, type: 'map-tap', material: mat, pick: 'shape', answer: 'JP-11', answerText: '埼玉県' };
  assert.deepEqual(validateQuestion(q), []);
  assert.equal(getType('map-tap').grade(q, 'JP-11').correct, true);
  assert.equal(getType('map-tap').grade(q, 'JP-13').correct, false);
  assert.ok(validateQuestion({ ...q, material: undefined }).length > 0, '地図が必要');
  assert.ok(validateQuestion({ ...q, answerText: '' }).length > 0, 'answerText が必要');
  const marks = { ...mat, show: [{ f: 'hida', label: 'A' }, { f: 'akaishi', label: 'B' }] };
  assert.deepEqual(validateQuestion({ ...q, pick: 'mark', answer: 'B', material: marks }), []);
  assert.ok(validateQuestion({ ...q, pick: 'mark', answer: 'C', material: marks }).length > 0, '地図にない記号');

  const c = { ...base, type: 'choice', choices: [{ text: 'a' }, { text: 'b' }], answer: 0 };
  assert.deepEqual(validateQuestion({ ...c, material: { kind: 'timeline', events: [{ year: '1853', text: 'x' }, { year: '1854', text: 'y', blank: 'A' }] } }), []);
  assert.deepEqual(validateQuestion({ ...c, material: { kind: 'flow', steps: ['x', { text: 'y', blank: 'A' }] } }), []);
  assert.deepEqual(validateQuestion({ ...c, material: { kind: 'relation', nodes: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], arrows: [{ from: 'a', to: 'b', text: 't' }] } }), []);
  assert.ok(validateQuestion({ ...c, material: { kind: 'relation', nodes: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], arrows: [{ from: 'a', to: 'z', text: 't' }] } }).length > 0);
  assert.ok(validateQuestion({ ...c, material: { kind: 'timeline', events: [{ year: '1853', text: 'x' }] } }).length > 0);
  assert.ok(validateQuestion({ ...c, material: { kind: 'video' } }).length > 0);
});

test('白地図データ: 47都道府県と表示範囲がそろっている', async () => {
  const map = JSON.parse(await readFile(join(ROOT, 'content', 'maps', 'japan.json'), 'utf8'));
  const feats = JSON.parse(await readFile(join(ROOT, 'content', map.features), 'utf8')).features;
  assert.equal(map.shapes.length, 47);
  assert.deepEqual(map.shapes.map((x) => x.id), Array.from({ length: 47 }, (_, i) => `JP-${String(i + 1).padStart(2, '0')}`));
  assert.equal(map.shapes.find((x) => x.id === 'JP-11').name, '埼玉県');
  for (const r of map.regions) assert.ok(map.views[r.id], r.id);
  for (const [id, f] of Object.entries(feats)) {
    assert.ok(f.name && f.kind, id);
    assert.ok(f.at || f.line || (f.source && map.rivers[f.source]), `${id} の位置`);
  }
});

test('世界地図データ: 主要国・表示範囲・地形の位置がそろっている', async () => {
  const map = JSON.parse(await readFile(join(ROOT, 'content/maps/world.json'), 'utf8'));
  const feats = JSON.parse(await readFile(join(ROOT, 'content/maps/world-features.json'), 'utf8')).features;
  const ids = new Set(map.shapes.map((s) => s.id));
  for (const id of ['JPN', 'CHN', 'IND', 'USA', 'BRA', 'AUS', 'RUS', 'FRA', 'DEU', 'GBR', 'ZAF', 'EGY', 'ATA']) assert.ok(ids.has(id), id);
  assert.equal(ids.size, map.shapes.length, '国コードの重複なし');
  const regions = new Set(map.regions.map((r) => r.id));
  for (const s of map.shapes) assert.ok(regions.has(s.region), `${s.id} の州`);
  const [w, h] = map.size;
  for (const [k, v] of Object.entries(map.views)) {
    assert.ok(v.box[2] > 0 && v.box[3] > 0 && v.box[0] >= 0 && v.box[0] + v.box[2] <= w + 1 && v.box[1] + v.box[3] <= h + 1, `表示範囲 ${k}`);
  }
  // 線は地図の継ぎ目（左はしの経度）をまたがない
  const side = (lon) => lon < map.proj.lon0;
  for (const [id, f] of Object.entries(feats)) {
    assert.ok(f.name && f.kind, id);
    if (f.line) assert.ok(new Set(f.line.map((p) => side(p[0]))).size === 1, `${id} が地図の継ぎ目をまたいでいる`);
    else assert.ok(Array.isArray(f.at) && f.at.length === 2, id);
  }
});
