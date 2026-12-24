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
