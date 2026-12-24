// カリキュラムデータ（学年・科目・分野・単元・テーマ）の索引づくりと検証（純粋なロジック）
// 科目名や学年名はここには一切書かない。すべて content/ 以下のJSONから読み込む。

const SAFE_PATH = /^[A-Za-z0-9_\-/]+\.(json|svg|png|jpg|webp)$/;
export function isSafeContentPath(p) {
  return typeof p === 'string' && SAFE_PATH.test(p) && !p.includes('//') && !p.startsWith('/');
}

/**
 * @param catalog  content/catalog.json
 * @param curricula catalog.curricula に並んだファイルの中身（配列）
 */
export function buildIndex(catalog, curricula) {
  const errors = [];
  const grades = catalog.grades || [];
  const subjects = new Map((catalog.subjects || []).map((s) => [s.id, s]));
  const gradeIds = new Set(grades.map((g) => g.id));
  const terms = catalog.terms || [];
  const termIds = new Set(terms.map((t) => t.id));
  const entries = [];
  const units = new Map();

  for (const cur of curricula) {
    for (const e of cur.entries || []) {
      if (!gradeIds.has(e.gradeId)) errors.push(`未定義の学年: ${e.gradeId}`);
      if (!subjects.has(e.subjectId)) errors.push(`未定義の科目: ${e.subjectId}`);
      entries.push(e);
      for (const field of e.fields || []) {
        for (const unit of field.units || []) {
          if (units.has(unit.id)) errors.push(`単元IDが重複: ${unit.id}`);
          if (unit.pack && !isSafeContentPath(unit.pack)) errors.push(`問題ファイルのパスが不正: ${unit.pack}`);
          for (const t of unit.terms || []) if (!termIds.has(t)) errors.push(`未定義の学期: ${unit.id}/${t}`);
          const themeIds = new Set();
          for (const t of unit.themes || []) {
            if (themeIds.has(t.id)) errors.push(`テーマIDが重複: ${unit.id}/${t.id}`);
            themeIds.add(t.id);
          }
          units.set(unit.id, { unit, field, gradeId: e.gradeId, subjectId: e.subjectId });
        }
      }
    }
  }
  return {
    labels: catalog.levelLabels || {},
    featuredUnitId: catalog.featuredUnitId || null,
    grades, subjects, terms, entries, units, errors,
    entriesFor: (gradeId) => entries.filter((e) => e.gradeId === gradeId),
    entry: (gradeId, subjectId) => entries.find((e) => e.gradeId === gradeId && e.subjectId === subjectId),
    /** 学年（と科目）の整備状況：単元の数と、そのうち問題がある単元の数 */
    coverage: (gradeId, subjectId = null) => {
      const list = [...units.values()].filter((i) => i.gradeId === gradeId && (!subjectId || i.subjectId === subjectId));
      return { total: list.length, ready: list.filter((i) => i.unit.pack).length };
    },
  };
}

/** 問題ファイルを読み込み用に整える（IDを「単元ID/問題ID」にして全体で一意にする） */
export function normalizePack(pack, unitId) {
  return (pack.questions || []).map((q) => ({ ...q, id: `${unitId}/${q.id}`, unitId, themeId: q.theme ?? null }));
}
