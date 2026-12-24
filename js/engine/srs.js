// 問題ごとの習熟度と復習間隔（間隔反復）。DOMや保存に依存しない純粋なロジック。
import { DAY_MS, MINUTE_MS } from './dates.js';

/** 箱(box)ごとの復習間隔（日）。正解が続くほど箱が進み、間隔が延びる。 */
export const INTERVAL_DAYS = [0, 1, 3, 7, 14, 30, 60];
/** 間違えた問題を再出題するまでの時間（分） */
export const RETRY_MINUTES = 10;
/** この箱以上を「定着」とみなす */
export const MASTERED_BOX = 3;
const MAX_BOX = INTERVAL_DAYS.length - 1;
const HISTORY_LIMIT = 20;

export const STATUS = { NEW: 'new', LEARNING: 'learning', MASTERED: 'mastered', REVIEW: 'review' };
export const STATUS_LABEL = { new: '未学習', learning: '学習中', mastered: '定着', review: '要復習' };

export function newRecord(qid, unitId, themeId) {
  return {
    qid, unitId, themeId: themeId ?? null,
    box: 0, seen: 0, correct: 0, wrong: 0,
    lastCorrect: null, lastAt: null, dueAt: null, history: [],
  };
}

/** 復習期限が来ているか（未学習は false） */
export function isDue(rec, now) {
  return !!rec && rec.seen > 0 && rec.dueAt != null && rec.dueAt <= now;
}

/** 「新規」または「復習期限が来ている」＝XP・習熟度が正規に動く回答か */
export function isFresh(rec, now) {
  return !rec || rec.seen === 0 || isDue(rec, now);
}

export function statusOf(rec, now) {
  if (!rec || rec.seen === 0) return STATUS.NEW;
  if (isDue(rec, now)) return STATUS.REVIEW;
  // 間違えた直後（再出題の時刻が来るまで）は「学習中」。時刻が来たら「要復習」になる
  if (rec.box >= MASTERED_BOX && rec.lastCorrect !== false) return STATUS.MASTERED;
  return STATUS.LEARNING;
}

/**
 * 回答を反映した新しい記録を返す（元の記録は変更しない）。
 * - 不正解: 箱を2つ戻し、10分後に再出題
 * - 正解（新規/期限到来）: 箱を1つ進め、次の間隔を設定
 * - 正解（期限前の練習）: 回数だけ記録し、箱と期限は変えない（連打での水増し防止）
 */
export function applyAnswer(prev, correct, now) {
  const fresh = isFresh(prev, now);
  const rec = { ...prev, history: [...(prev.history || []), { t: now, ok: !!correct }].slice(-HISTORY_LIMIT) };
  rec.seen += 1;
  rec.lastAt = now;
  if (!correct) {
    rec.wrong += 1;
    rec.box = Math.max(0, rec.box - 2);
    rec.lastCorrect = false;
    rec.dueAt = now + RETRY_MINUTES * MINUTE_MS;
  } else {
    rec.correct += 1;
    if (fresh) {
      rec.box = Math.min(MAX_BOX, rec.box + 1);
      rec.lastCorrect = true;
      rec.dueAt = now + INTERVAL_DAYS[rec.box] * DAY_MS;
    }
  }
  return rec;
}

/** 問題リストの習熟度内訳 */
export function summarize(questions, progress, now) {
  const s = { total: questions.length, new: 0, learning: 0, mastered: 0, review: 0, cleared: 0 };
  for (const q of questions) {
    const rec = progress.get(q.id);
    s[statusOf(rec, now)] += 1;
    if (rec && rec.correct > 0) s.cleared += 1;
  }
  return s;
}
