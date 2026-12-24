// テスト範囲（定期テストに向けて勉強する単元のまとまり）の計算（純粋なロジック）
// 学期の名前などはここには書かない。catalog.json の terms と、単元の terms から読み取る。

/** 'YYYY-MM-DD' どうしの日数差（to - from）。読み取れなければ null */
export function daysBetween(from, to) {
  const parse = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
  };
  const a = parse(from);
  const b = parse(to);
  return a == null || b == null ? null : Math.round((b - a) / 86400000);
}

/** テスト範囲の単元のうち、今のコンテンツに実在して問題があるもの（カリキュラムの並び順） */
export function examUnitIds(index, exam) {
  if (!exam) return [];
  const wanted = new Set(exam.unitIds);
  return [...index.units.keys()].filter((id) => wanted.has(id) && index.units.get(id).unit.pack);
}

/** ある学年・学期にふくまれる、問題のある単元 */
export function unitIdsForTerm(index, gradeId, termId) {
  return [...index.units.entries()]
    .filter(([, info]) => info.gradeId === gradeId && info.unit.pack && (info.unit.terms || []).includes(termId))
    .map(([id]) => id);
}

/** 学期での絞り込み。termId が空なら全部。学期の決まっていない単元（いつでも学べるもの）は絞り込み中は出さない */
export function unitInTerm(unit, termId) {
  return !termId || (unit.terms || []).includes(termId);
}

/**
 * 次に取り組む単元：クリア済みの割合がいちばん低い単元（同じなら並び順で先のもの）。
 * @param stats [{ unitId, total, cleared }]
 */
export function nextExamUnit(stats) {
  let best = null;
  for (const s of stats) {
    if (!s.total || s.cleared >= s.total) continue;
    const rate = s.cleared / s.total;
    if (!best || rate < best.rate) best = { ...s, rate };
  }
  return best ? best.unitId : null;
}

/** その月にあたる学期（catalog.json の terms の months で決まる）。なければ null */
export function termForMonth(terms, month) {
  return (terms || []).find((t) => (t.months || []).includes(month))?.id ?? null;
}

/** 「学習スタート」の候補：えらんだ学年・学期の単元 → なければその学年の全単元（どちらも問題のあるもの） */
export function startCandidates(index, gradeId, termId) {
  if (!gradeId) return [];
  const inTerm = termId ? unitIdsForTerm(index, gradeId, termId) : [];
  if (inTerm.length) return inTerm;
  return [...index.units.entries()].filter(([, i]) => i.gradeId === gradeId && i.unit.pack).map(([id]) => id);
}

/**
 * 「学習スタート」で始める単元。
 * 1) 最近の単元がまだ途中ならそれを続ける  2) 候補のうち、まだ終わっていない最初の単元（並び順）
 * 3) 全部終わっていれば、最近の単元か候補の先頭
 * @param stats Map(unitId → { total, cleared })
 */
export function pickStartUnit({ recentId, candidates, stats }) {
  const open = (id) => { const s = stats.get(id); return !!s && s.total > 0 && s.cleared < s.total; };
  if (recentId && open(recentId)) return recentId;
  return candidates.find(open) || recentId || candidates[0] || null;
}
