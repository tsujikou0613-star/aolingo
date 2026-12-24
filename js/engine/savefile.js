// セーブデータの形・既定値・検証・バージョン移行（純粋なロジック）
export const APP_ID = 'aolingo';
export const SAVE_SCHEMA_VERSION = 1;

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const int = (v, d = 0) => Math.max(0, Math.floor(num(v, d)));
const str = (v, d = null) => (typeof v === 'string' && v.length <= 200 ? v : d);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function numberMap(src) {
  const out = {};
  if (isObj(src)) {
    for (const [k, v] of Object.entries(src)) {
      if (!UNSAFE_KEYS.has(k) && k.length <= 200 && Number.isFinite(v)) out[k] = v;
    }
  }
  return out;
}

export function defaultProfile(now = Date.now()) {
  return {
    xp: 0, streak: 0, bestStreak: 0, lastStudyDate: null,
    lessons: 0, perfectLessons: 0, totalAnswered: 0, totalCorrect: 0,
    badges: {}, clearedUnits: {}, createdAt: now,
  };
}

export function defaultSettings() {
  return { lessonSize: 5, dailyGoalXp: 50, lastGradeId: null, lastSubjectId: null, lastTermId: null, sound: true, effects: true, exam: null,
    gradeId: null, termId: null, onboarded: false };
}

export function normalizeProfile(p) {
  p = isObj(p) ? p : {};
  return {
    xp: int(p.xp), streak: int(p.streak), bestStreak: int(p.bestStreak),
    lastStudyDate: /^\d{4}-\d{2}-\d{2}$/.test(p.lastStudyDate || '') ? p.lastStudyDate : null,
    lessons: int(p.lessons), perfectLessons: int(p.perfectLessons),
    totalAnswered: int(p.totalAnswered), totalCorrect: int(p.totalCorrect),
    badges: numberMap(p.badges), clearedUnits: numberMap(p.clearedUnits),
    createdAt: num(p.createdAt, Date.now()),
  };
}

export function normalizeSettings(s) {
  s = isObj(s) ? s : {};
  return {
    lessonSize: s.lessonSize === 10 ? 10 : 5,
    dailyGoalXp: [30, 50, 100].includes(s.dailyGoalXp) ? s.dailyGoalXp : 50,
    lastGradeId: str(s.lastGradeId), lastSubjectId: str(s.lastSubjectId), lastTermId: str(s.lastTermId),
    sound: s.sound !== false, effects: s.effects !== false,
    exam: normalizeExam(s.exam),
    // 利用者の学年と、いまの学期（「はじめに」でえらぶ）。onboarded は「はじめに」を済ませたか
    gradeId: str(s.gradeId), termId: str(s.termId), onboarded: s.onboarded === true,
  };
}

/** テスト範囲（名前・テストの日・対象の単元）。単元が1つもなければ「未設定」(null) */
export function normalizeExam(e) {
  if (!isObj(e)) return null;
  const unitIds = [...new Set((Array.isArray(e.unitIds) ? e.unitIds : []).filter((id) => str(id)))].slice(0, 500);
  if (!unitIds.length) return null;
  return {
    title: (str(e.title, '') || '').trim().slice(0, 30),
    date: /^\d{4}-\d{2}-\d{2}$/.test(e.date || '') ? e.date : null,
    unitIds,
  };
}

export function normalizeRecord(r) {
  if (!isObj(r) || !str(r.qid) || !str(r.unitId)) return null;
  return {
    qid: r.qid, unitId: r.unitId, themeId: str(r.themeId),
    box: Math.min(6, int(r.box)), seen: int(r.seen), correct: int(r.correct), wrong: int(r.wrong),
    lastCorrect: typeof r.lastCorrect === 'boolean' ? r.lastCorrect : null,
    lastAt: Number.isFinite(r.lastAt) ? r.lastAt : null,
    dueAt: Number.isFinite(r.dueAt) ? r.dueAt : null,
    history: (Array.isArray(r.history) ? r.history : []).slice(-20)
      .filter((x) => isObj(x) && Number.isFinite(x.t)).map((x) => ({ t: x.t, ok: !!x.ok })),
  };
}

function normalizeDaily(d) {
  if (!isObj(d) || !/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) return null;
  return { date: d.date, xp: int(d.xp), answered: int(d.answered), correct: int(d.correct), lessons: int(d.lessons) };
}

function normalizeSession(s) {
  if (!isObj(s) || !Number.isFinite(s.at)) return null;
  return {
    at: s.at, mode: ['review', 'exam'].includes(s.mode) ? s.mode : 'unit',
    unitId: str(s.unitId), themeId: str(s.themeId),
    total: int(s.total), correct: int(s.correct), xp: int(s.xp),
  };
}

/** 旧バージョン → 次バージョンへの変換。スキーマを変えたらここに追加する。 */
const MIGRATIONS = {
  // 例: 1: (data) => ({ ...data, newField: [] }),
};

export function buildSave({ profile, settings, progress, daily, sessions }, now = Date.now()) {
  return {
    app: APP_ID,
    schemaVersion: SAVE_SCHEMA_VERSION,
    exportedAt: new Date(now).toISOString(),
    data: { profile, settings, progress, daily, sessions },
  };
}

/** 読み込んだJSONを検証・移行し、安全な形に整えて返す。不正なら日本語メッセージ付きで例外。 */
export function parseSave(obj) {
  if (!isObj(obj) || obj.app !== APP_ID) throw new Error('Aolingoのセーブデータではありません。');
  const v = obj.schemaVersion;
  if (!Number.isInteger(v) || v < 1) throw new Error('セーブデータのバージョンが読み取れません。');
  if (v > SAVE_SCHEMA_VERSION) throw new Error('このセーブデータは新しいバージョンのアプリで作られています。アプリを更新してください。');
  let data = obj.data;
  if (!isObj(data)) throw new Error('セーブデータの中身が壊れています。');
  for (let i = v; i < SAVE_SCHEMA_VERSION; i++) data = MIGRATIONS[i](data);
  const list = (a, fn) => (Array.isArray(a) ? a : []).slice(0, 200000).map(fn).filter(Boolean);
  return {
    profile: normalizeProfile(data.profile),
    settings: normalizeSettings(data.settings),
    progress: list(data.progress, normalizeRecord),
    daily: list(data.daily, normalizeDaily),
    sessions: list(data.sessions, normalizeSession),
  };
}
