// XP・レベル・連続学習日数・バッジ・称号の計算（純粋なロジック）
import { prevDateStr } from './dates.js';

export const XP = { base: 10, perDifficulty: 2, practice: 1, lessonBonus: 10, perfectBonus: 5 };

/**
 * 1問あたりのXP。
 * fresh（新規 or 復習期限が来た問題）の正解だけ満額。期限前の繰り返しは1XPに抑え、
 * 同じ問題の連打でXPを稼げないようにする。
 */
export function xpForAnswer({ correct, fresh, difficulty = 1 }) {
  if (!correct) return 0;
  if (!fresh) return XP.practice;
  const d = Math.min(3, Math.max(1, difficulty | 0));
  return XP.base + (d - 1) * XP.perDifficulty;
}

/** レッスン完了ボーナス。満額XPの対象問題が1問もないレッスンには付かない。 */
export function lessonBonus({ freshCount, total, correct }) {
  if (!freshCount) return 0;
  return XP.lessonBonus + (total > 0 && correct === total ? XP.perfectBonus : 0);
}

/** レベル L から L+1 に必要なXP */
export function xpToNext(level) {
  return 100 + 50 * (level - 1);
}

export function levelInfo(xp) {
  let level = 1;
  let into = Math.max(0, Math.floor(xp || 0));
  while (into >= xpToNext(level)) {
    into -= xpToNext(level);
    level += 1;
  }
  return { level, into, need: xpToNext(level) };
}

/** 今日学習したときの連続日数 */
export function nextStreak(profile, today) {
  if (profile.lastStudyDate === today) return Math.max(1, profile.streak || 0);
  if (profile.lastStudyDate === prevDateStr(today)) return (profile.streak || 0) + 1;
  return 1;
}

/** 表示用の連続日数（昨日も今日も学習していなければ途切れて0） */
export function currentStreak(profile, today) {
  const last = profile.lastStudyDate;
  if (last === today || last === prevDateStr(today)) return profile.streak || 0;
  return 0;
}

export function titleFor(titles, level) {
  let best = null;
  for (const t of titles || []) if (t.level <= level && (!best || t.level > best.level)) best = t;
  return best ? best.title : '';
}

/** 条件 {metric, gte} を満たした未獲得バッジを返す */
export function newBadges(defs, metrics, owned) {
  return (defs || []).filter((b) =>
    !owned[b.id] && b.condition && (metrics[b.condition.metric] ?? 0) >= b.condition.gte);
}
