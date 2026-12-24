import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY_MS, MINUTE_MS, localDateStr, prevDateStr } from '../js/engine/dates.js';
import { newRecord, applyAnswer, statusOf, isDue, isFresh, summarize, STATUS, MASTERED_BOX } from '../js/engine/srs.js';
import { xpForAnswer, lessonBonus, levelInfo, xpToNext, nextStreak, currentStreak, titleFor, newBadges } from '../js/engine/gamify.js';
import { buildSession, shuffle, spread, varietyKey } from '../js/engine/session.js';

const T0 = new Date(2026, 0, 10, 12, 0, 0).getTime();
const rec0 = () => newRecord('u/q1', 'u', 't');

test('日付: ローカル日付と前日（月またぎ・年またぎ）', () => {
  assert.equal(localDateStr(new Date(2026, 2, 1, 0, 5).getTime()), '2026-03-01');
  assert.equal(prevDateStr('2026-03-01'), '2026-02-28');
  assert.equal(prevDateStr('2026-01-01'), '2025-12-31');
});

test('習熟度: 未学習 → 正解で学習中になり、翌日が復習期限', () => {
  assert.equal(statusOf(undefined, T0), STATUS.NEW);
  assert.equal(statusOf(rec0(), T0), STATUS.NEW);
  const r = applyAnswer(rec0(), true, T0);
  assert.equal(r.box, 1);
  assert.equal(r.dueAt, T0 + DAY_MS);
  assert.equal(statusOf(r, T0), STATUS.LEARNING);
  assert.equal(statusOf(r, T0 + DAY_MS), STATUS.REVIEW);
});

test('習熟度: 不正解は10分後に再出題・要復習になる', () => {
  const r = applyAnswer(rec0(), false, T0);
  assert.equal(r.wrong, 1);
  assert.equal(r.dueAt, T0 + 10 * MINUTE_MS);
  assert.equal(statusOf(r, T0), STATUS.LEARNING);
  assert.equal(statusOf(r, T0 + 10 * MINUTE_MS), STATUS.REVIEW);
  assert.equal(isDue(r, T0 + 9 * MINUTE_MS), false);
  assert.equal(isDue(r, T0 + 10 * MINUTE_MS), true);
});

test('習熟度: 正解が続くと復習間隔が延び、定着になる', () => {
  let r = rec0();
  let now = T0;
  const gaps = [];
  for (let i = 0; i < 5; i++) {
    r = applyAnswer(r, true, now);
    gaps.push((r.dueAt - now) / DAY_MS);
    now = r.dueAt;
  }
  assert.deepEqual(gaps, [1, 3, 7, 14, 30]);
  assert.ok(r.box >= MASTERED_BOX);
  assert.equal(statusOf(r, now - 1), STATUS.MASTERED);
});

test('習熟度: 期限前の正解（連打）は箱も期限も動かさない', () => {
  const a = applyAnswer(rec0(), true, T0);
  const b = applyAnswer(a, true, T0 + 1000);
  assert.equal(b.box, a.box);
  assert.equal(b.dueAt, a.dueAt);
  assert.equal(b.seen, 2);
  assert.equal(isFresh(a, T0 + 1000), false);
});

test('習熟度: 間違えた直後の再挑戦で正解しても、10分後には要復習として再出題される', () => {
  const wrong = applyAnswer(rec0(), false, T0);
  const retry = applyAnswer(wrong, true, T0 + 30000);
  assert.equal(retry.dueAt, wrong.dueAt);
  assert.equal(statusOf(retry, T0 + 10 * MINUTE_MS), STATUS.REVIEW);
  const later = applyAnswer(retry, true, T0 + 11 * MINUTE_MS);
  assert.equal(statusOf(later, T0 + 12 * MINUTE_MS), STATUS.LEARNING);
});

test('習熟度: 定着済みの問題を間違えると箱が戻る／履歴は20件まで', () => {
  let r = rec0();
  let now = T0;
  for (let i = 0; i < 5; i++) { r = applyAnswer(r, true, now); now = r.dueAt; }
  const w = applyAnswer(r, false, now);
  assert.equal(w.box, r.box - 2);
  let h = rec0();
  for (let i = 0; i < 30; i++) h = applyAnswer(h, i % 2 === 0, T0 + i);
  assert.equal(h.history.length, 20);
});

test('習熟度: 元の記録を書き換えない', () => {
  const a = rec0();
  applyAnswer(a, true, T0);
  assert.equal(a.seen, 0);
  assert.equal(a.history.length, 0);
});

test('習熟度の内訳', () => {
  const qs = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const progress = new Map([['a', applyAnswer(newRecord('a', 'u'), true, T0)], ['b', applyAnswer(newRecord('b', 'u'), false, T0)]]);
  assert.deepEqual(summarize(qs, progress, T0 + 11 * MINUTE_MS), { total: 3, new: 1, learning: 1, mastered: 0, review: 1, cleared: 1 });
});

test('XP: 新規/期限到来の正解だけ満額、連打は1XP、不正解は0', () => {
  assert.equal(xpForAnswer({ correct: true, fresh: true, difficulty: 1 }), 10);
  assert.equal(xpForAnswer({ correct: true, fresh: true, difficulty: 3 }), 14);
  assert.equal(xpForAnswer({ correct: true, fresh: false, difficulty: 3 }), 1);
  assert.equal(xpForAnswer({ correct: false, fresh: true, difficulty: 3 }), 0);
});

test('XP: 同じ問題を100回連打しても、満額は最初の1回だけ', () => {
  let r = rec0();
  let total = 0;
  for (let i = 0; i < 100; i++) {
    const now = T0 + i * 1000;
    total += xpForAnswer({ correct: true, fresh: isFresh(r, now), difficulty: 1 });
    r = applyAnswer(r, true, now);
  }
  assert.equal(total, 10 + 99);
});

test('XP: レッスンボーナスは新規/復習問題を含むときだけ', () => {
  assert.equal(lessonBonus({ freshCount: 0, total: 5, correct: 5 }), 0);
  assert.equal(lessonBonus({ freshCount: 2, total: 5, correct: 4 }), 10);
  assert.equal(lessonBonus({ freshCount: 5, total: 5, correct: 5 }), 15);
});

test('レベル: 必要XPが少しずつ増える', () => {
  assert.deepEqual(levelInfo(0), { level: 1, into: 0, need: 100 });
  assert.deepEqual(levelInfo(99), { level: 1, into: 99, need: 100 });
  assert.deepEqual(levelInfo(100), { level: 2, into: 0, need: 150 });
  assert.deepEqual(levelInfo(250), { level: 3, into: 0, need: 200 });
  assert.equal(xpToNext(4), 250);
  assert.equal(levelInfo(-5).level, 1);
});

test('連続学習日数', () => {
  assert.equal(nextStreak({ streak: 0, lastStudyDate: null }, '2026-01-10'), 1);
  assert.equal(nextStreak({ streak: 3, lastStudyDate: '2026-01-09' }, '2026-01-10'), 4);
  assert.equal(nextStreak({ streak: 3, lastStudyDate: '2026-01-10' }, '2026-01-10'), 3);
  assert.equal(nextStreak({ streak: 9, lastStudyDate: '2026-01-07' }, '2026-01-10'), 1);
  assert.equal(currentStreak({ streak: 5, lastStudyDate: '2026-01-09' }, '2026-01-10'), 5);
  assert.equal(currentStreak({ streak: 5, lastStudyDate: '2026-01-08' }, '2026-01-10'), 0);
});

test('称号とバッジ', () => {
  const titles = [{ level: 1, title: 'A' }, { level: 5, title: 'B' }];
  assert.equal(titleFor(titles, 1), 'A');
  assert.equal(titleFor(titles, 4), 'A');
  assert.equal(titleFor(titles, 9), 'B');
  const defs = [{ id: 'x', condition: { metric: 'lessons', gte: 1 } }, { id: 'y', condition: { metric: 'lessons', gte: 10 } }];
  assert.deepEqual(newBadges(defs, { lessons: 1 }, {}).map((b) => b.id), ['x']);
  assert.deepEqual(newBadges(defs, { lessons: 10 }, { x: 1 }).map((b) => b.id), ['y']);
});

test('出題: 要復習 → 未学習 → 学習中 の順に優先し、重複なし', () => {
  const qs = Array.from({ length: 12 }, (_, i) => ({ id: `q${i}` }));
  const progress = new Map();
  progress.set('q0', applyAnswer(newRecord('q0', 'u'), false, T0));          // 要復習
  progress.set('q1', applyAnswer(newRecord('q1', 'u'), false, T0));          // 要復習
  for (let i = 2; i < 8; i++) progress.set(`q${i}`, applyAnswer(newRecord(`q${i}`, 'u'), true, T0)); // 学習中
  const s = buildSession({ questions: qs, progress, now: T0 + 11 * MINUTE_MS, size: 5 });
  const ids = s.map((q) => q.id);
  assert.equal(ids.length, 5);
  assert.equal(new Set(ids).size, 5);
  assert.ok(ids.includes('q0') && ids.includes('q1'));
  assert.equal(ids.filter((id) => ['q8', 'q9', 'q10', 'q11'].includes(id)).length, 3); // 残りは未学習から
});

test('出題: 問題数が足りないときは全部、復習モードは要復習だけ', () => {
  const qs = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(buildSession({ questions: qs, progress: new Map(), now: T0, size: 10 }).length, 3);
  const progress = new Map([['a', applyAnswer(newRecord('a', 'u'), false, T0)]]);
  assert.deepEqual(buildSession({ questions: qs, progress, now: T0 + 11 * MINUTE_MS, size: 10, onlyReview: true }).map((q) => q.id), ['a']);
  assert.equal(buildSession({ questions: qs, progress: new Map(), now: T0, size: 10, onlyReview: true }).length, 0);
});

test('シャッフルは要素を失わない', () => {
  const a = [1, 2, 3, 4, 5, 6];
  assert.deepEqual(shuffle(a).sort(), a);
  assert.deepEqual(a, [1, 2, 3, 4, 5, 6]);
});

test('出題: 同じ形式に偏らず、同じ種類が続かないように並ぶ', () => {
  const qs = [
    ...Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, type: 'choice' })),
    ...Array.from({ length: 3 }, (_, i) => ({ id: `m${i}`, type: 'map-tap', material: { kind: 'map' } })),
    ...Array.from({ length: 3 }, (_, i) => ({ id: `o${i}`, type: 'order' })),
  ];
  for (let n = 0; n < 20; n++) {
    const s = buildSession({ questions: qs, progress: new Map(), now: 0, size: 5 });
    assert.equal(s.length, 5);
    assert.ok(s.filter((q) => q.type === 'choice').length <= 2, '四択は4割まで');
  }
  // 選べる問題が1種類しかなければ、その種類で埋める
  assert.equal(buildSession({ questions: qs.slice(0, 20), progress: new Map(), now: 0, size: 5 }).length, 5);
  const keys = spread([{ type: 'a' }, { type: 'a' }, { type: 'b' }, { type: 'a' }, { type: 'b' }]).map(varietyKey);
  assert.deepEqual(keys, ['a', 'b', 'a', 'b', 'a']);
});

// ---------- テスト範囲 ----------
import { daysBetween, examUnitIds, unitIdsForTerm, unitInTerm, nextExamUnit } from '../js/engine/exam.js';
import { buildIndex as buildIndexForExam } from '../js/engine/catalog.js';
import { normalizeSettings as normSettings } from '../js/engine/savefile.js';

const examIndex = () => buildIndexForExam(
  { grades: [{ id: 'g1' }, { id: 'g2' }], subjects: [{ id: 's' }], terms: [{ id: 'a', title: '前期' }, { id: 'b', title: '後期' }] },
  [{ entries: [
    { gradeId: 'g1', subjectId: 's', fields: [{ id: 'f', units: [
      { id: 'u1', terms: ['a'], pack: 'questions/u1.json' },
      { id: 'u2', terms: ['a', 'b'], pack: 'questions/u2.json' },
      { id: 'u3', terms: ['b'] },
      { id: 'u4', pack: 'questions/u4.json' },
    ] }] },
    { gradeId: 'g2', subjectId: 's', fields: [{ id: 'f', units: [{ id: 'u5', terms: ['a'], pack: 'questions/u5.json' }] }] },
  ] }]);

test('テスト範囲: 日数の計算', () => {
  assert.equal(daysBetween('2026-12-24', '2027-01-05'), 12);
  assert.equal(daysBetween('2026-12-24', '2026-12-24'), 0);
  assert.equal(daysBetween('2026-12-24', '2026-12-20'), -4);
  assert.equal(daysBetween('2026-12-24', null), null);
});

test('テスト範囲: 学期の名前をプログラムに書かずに、データから単元を選べる', () => {
  const idx = examIndex();
  assert.deepEqual(idx.errors, []);
  assert.deepEqual(unitIdsForTerm(idx, 'g1', 'a'), ['u1', 'u2']);
  assert.deepEqual(unitIdsForTerm(idx, 'g1', 'b'), ['u2'], '問題のない単元は入らない');
  assert.deepEqual(unitIdsForTerm(idx, 'g2', 'a'), ['u5']);
  assert.equal(unitInTerm({ terms: ['a'] }, null), true);
  assert.equal(unitInTerm({}, 'a'), false);
  const bad = buildIndexForExam({ grades: [{ id: 'g1' }], subjects: [{ id: 's' }], terms: [] },
    [{ entries: [{ gradeId: 'g1', subjectId: 's', fields: [{ units: [{ id: 'x', terms: ['zz'] }] }] }] }]);
  assert.ok(bad.errors.some((e) => e.includes('未定義の学期')));
});

test('テスト範囲: 実在しない単元・問題のない単元は除かれ、並びはカリキュラム順', () => {
  const idx = examIndex();
  assert.deepEqual(examUnitIds(idx, { unitIds: ['u5', 'gone', 'u3', 'u1'] }), ['u1', 'u5']);
  assert.deepEqual(examUnitIds(idx, null), []);
});

test('テスト範囲: 次のおすすめは、いちばん進んでいない単元', () => {
  assert.equal(nextExamUnit([{ unitId: 'a', total: 10, cleared: 10 }, { unitId: 'b', total: 10, cleared: 4 }, { unitId: 'c', total: 10, cleared: 0 }, { unitId: 'd', total: 10, cleared: 0 }]), 'c');
  assert.equal(nextExamUnit([{ unitId: 'a', total: 10, cleared: 10 }]), null);
});

test('テスト範囲: 設定の保存形式（不正な値は捨てる）', () => {
  assert.equal(normSettings({}).exam, null);
  assert.equal(normSettings({ exam: { title: 'x', unitIds: [] } }).exam, null);
  const s = normSettings({ exam: { title: '  学年末テスト ', date: '2027/02/20', unitIds: ['u1', 'u1', 5, 'u2'] }, lastTermId: 'term3' });
  assert.deepEqual(s.exam, { title: '学年末テスト', date: null, unitIds: ['u1', 'u2'] });
  assert.equal(s.lastTermId, 'term3');
  assert.equal(normSettings({ exam: { date: '2027-02-20', unitIds: ['u1'] } }).exam.date, '2027-02-20');
});

// ---------- 学年・学期と「学習スタート」 ----------
import { termForMonth, startCandidates, pickStartUnit } from '../js/engine/exam.js';

test('学習スタート: 月から学期を決める（学期の区切りはデータで決まる）', () => {
  const terms = [{ id: 'a', months: [4, 5] }, { id: 'b', months: [1] }, { id: 'c' }];
  assert.equal(termForMonth(terms, 5), 'a');
  assert.equal(termForMonth(terms, 1), 'b');
  assert.equal(termForMonth(terms, 9), null);
});

test('学習スタート: 候補はえらんだ学年・学期の単元。なければその学年の全単元', () => {
  const idx = examIndex();
  assert.deepEqual(startCandidates(idx, 'g1', 'a'), ['u1', 'u2']);
  assert.deepEqual(startCandidates(idx, 'g2', 'b'), ['u5'], 'その学期に単元がなければ学年全体');
  assert.deepEqual(startCandidates(idx, null, 'a'), []);
});

test('学習スタート: 途中の単元を続け、終わったら次のまだの単元へ', () => {
  const stats = new Map([['u1', { total: 10, cleared: 10 }], ['u2', { total: 10, cleared: 3 }], ['u9', { total: 5, cleared: 1 }]]);
  const candidates = ['u1', 'u2'];
  assert.equal(pickStartUnit({ recentId: null, candidates, stats }), 'u2', '初めての人は、まだの最初の単元');
  assert.equal(pickStartUnit({ recentId: 'u9', candidates, stats }), 'u9', '途中の単元があれば続ける');
  assert.equal(pickStartUnit({ recentId: 'u1', candidates, stats }), 'u2', '最近の単元が終わっていれば次へ');
  stats.get('u2').cleared = 10;
  assert.equal(pickStartUnit({ recentId: 'u1', candidates, stats }), 'u1');
  assert.equal(pickStartUnit({ recentId: null, candidates: [], stats }), null);
});

test('学年・学期の設定: 既定は未設定で、初回の案内がまだの状態', () => {
  const d = normSettings({});
  assert.equal(d.gradeId, null);
  assert.equal(d.onboarded, false);
  const s = normSettings({ gradeId: 'jhs2', termId: 'term3', onboarded: true });
  assert.deepEqual([s.gradeId, s.termId, s.onboarded], ['jhs2', 'term3', true]);
});
