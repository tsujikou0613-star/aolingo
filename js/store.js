// アプリの学習データ（プロフィール・設定・習熟度・履歴）の読み書き。
// 計算は engine/ の純粋関数に任せ、ここは「状態を持つ」「保存する」だけを担当する。
import { openDb } from './db.js';
import { localDateStr } from './engine/dates.js';
import { newRecord, applyAnswer, isFresh, statusOf, STATUS } from './engine/srs.js';
import { xpForAnswer, lessonBonus, levelInfo, nextStreak, newBadges } from './engine/gamify.js';
import {
  SAVE_SCHEMA_VERSION, defaultProfile, defaultSettings, normalizeProfile, normalizeSettings,
  buildSave, parseSave,
} from './engine/savefile.js';

let db = null;
export const state = {
  profile: defaultProfile(),
  settings: defaultSettings(),
  progress: new Map(), // qid → record
  daily: new Map(),    // 'YYYY-MM-DD' → {date, xp, answered, correct, lessons}
  sessions: [],        // レッスン履歴（古い順）
  persistent: true,
};

const saveMeta = (key) => db.put('meta', { key, value: state[key] });

async function load() {
  const [meta, progress, daily, sessions] = await Promise.all(
    ['meta', 'progress', 'daily', 'sessions'].map((s) => db.getAll(s)));
  const m = Object.fromEntries(meta.map((x) => [x.key, x.value]));
  state.profile = m.profile ? normalizeProfile(m.profile) : defaultProfile();
  state.settings = normalizeSettings(m.settings);
  state.progress = new Map(progress.map((r) => [r.qid, r]));
  state.daily = new Map(daily.map((d) => [d.date, d]));
  state.sessions = sessions.sort((a, b) => a.at - b.at);
}

export async function init() {
  db = await openDb();
  state.persistent = db.persistent;
  await load();
  await db.put('meta', { key: 'schemaVersion', value: SAVE_SCHEMA_VERSION });
  // ブラウザに「このデータを勝手に消さないで」と依頼する（対応ブラウザのみ・失敗しても問題なし）
  try { await navigator.storage?.persist?.(); } catch { /* 無視 */ }
}

function todayEntry(now) {
  const date = localDateStr(now);
  if (!state.daily.has(date)) state.daily.set(date, { date, xp: 0, answered: 0, correct: 0, lessons: 0 });
  return state.daily.get(date);
}

/** 1問の回答を記録する。戻り値: { xp, fresh, rec } */
export async function recordAnswer(q, correct, now = Date.now()) {
  const prev = state.progress.get(q.id) || newRecord(q.id, q.unitId, q.themeId);
  const fresh = isFresh(prev, now);
  const rec = applyAnswer(prev, correct, now);
  const xp = xpForAnswer({ correct, fresh, difficulty: q.difficulty });
  state.progress.set(q.id, rec);
  const p = state.profile;
  p.xp += xp;
  p.totalAnswered += 1;
  if (correct) p.totalCorrect += 1;
  const day = todayEntry(now);
  day.xp += xp;
  day.answered += 1;
  if (correct) day.correct += 1;
  await Promise.all([db.put('progress', rec), db.put('daily', day), saveMeta('profile')]);
  return { xp, fresh, rec };
}

export function metrics(now = Date.now()) {
  const p = state.profile;
  let masteredCount = 0;
  for (const rec of state.progress.values()) if (statusOf(rec, now) === STATUS.MASTERED) masteredCount += 1;
  return {
    xp: p.xp, level: levelInfo(p.xp).level, streak: p.streak, bestStreak: p.bestStreak,
    lessons: p.lessons, perfectLessons: p.perfectLessons,
    totalAnswered: p.totalAnswered, totalCorrect: p.totalCorrect,
    masteredCount, unitsCleared: Object.keys(p.clearedUnits).length,
  };
}

/**
 * レッスン完了処理。
 * @param summary { mode, unitId, themeId, total, correct, freshCount, answerXp }
 * @param unitQuestionIds Map(unitId → その単元の全問題ID)。単元クリア判定に使う
 * @param badgeDefs バッジ定義（コンテンツ側のデータ）
 */
export async function finishLesson(summary, unitQuestionIds, badgeDefs, now = Date.now()) {
  const p = state.profile;
  const today = localDateStr(now);
  const levelBefore = levelInfo(p.xp - summary.answerXp).level;
  const bonus = lessonBonus(summary);
  p.xp += bonus;
  p.streak = nextStreak(p, today);
  p.bestStreak = Math.max(p.bestStreak, p.streak);
  p.lastStudyDate = today;
  p.lessons += 1;
  const perfect = summary.total > 0 && summary.correct === summary.total;
  if (perfect) p.perfectLessons += 1;

  const day = todayEntry(now);
  day.xp += bonus;
  day.lessons += 1;

  // 単元クリア：その単元の全問題に1回以上正解した
  const clearedUnits = [];
  for (const [unitId, qids] of unitQuestionIds) {
    if (p.clearedUnits[unitId] || !qids.length) continue;
    if (qids.every((id) => (state.progress.get(id)?.correct || 0) > 0)) {
      p.clearedUnits[unitId] = now;
      clearedUnits.push(unitId);
    }
  }

  const earned = newBadges(badgeDefs, metrics(now), p.badges);
  for (const b of earned) p.badges[b.id] = now;

  const session = {
    at: now, mode: summary.mode, unitId: summary.unitId ?? null, themeId: summary.themeId ?? null,
    total: summary.total, correct: summary.correct, xp: summary.answerXp + bonus,
  };
  state.sessions.push(session);
  await Promise.all([db.put('sessions', session), db.put('daily', day), saveMeta('profile')]);

  return {
    bonus, perfect, clearedUnits, newBadges: earned, streak: p.streak,
    levelBefore, levelAfter: levelInfo(p.xp).level, totalXp: summary.answerXp + bonus,
  };
}

export async function updateSettings(patch) {
  state.settings = normalizeSettings({ ...state.settings, ...patch });
  await saveMeta('settings');
}

/** 復習期限が来ている（または直近で間違えた）記録 */
export function reviewRecords(now = Date.now()) {
  return [...state.progress.values()].filter((r) => statusOf(r, now) === STATUS.REVIEW);
}

/** 苦手な問題（まちがいが多い順） */
export function weakRecords(limit = 10) {
  return [...state.progress.values()]
    .filter((r) => r.wrong > 0)
    .sort((a, b) => (b.wrong / b.seen) - (a.wrong / a.seen) || b.wrong - a.wrong)
    .slice(0, limit);
}

export function exportData() {
  return buildSave({
    profile: state.profile, settings: state.settings,
    progress: [...state.progress.values()], daily: [...state.daily.values()],
    sessions: state.sessions.map(({ id, ...rest }) => rest),
  });
}

async function replaceWith(data) {
  await db.replaceAll({
    meta: [
      { key: 'profile', value: data.profile },
      { key: 'settings', value: data.settings },
      { key: 'schemaVersion', value: SAVE_SCHEMA_VERSION },
    ],
    progress: data.progress, daily: data.daily, sessions: data.sessions,
  });
  await load();
}

/** セーブデータ（JSONを解析したオブジェクト）を読み込み、現在のデータを置き換える */
export async function importData(obj) {
  await replaceWith(parseSave(obj));
}

export async function resetAll() {
  await replaceWith({ profile: defaultProfile(), settings: defaultSettings(), progress: [], daily: [], sessions: [] });
}
