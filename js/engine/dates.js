// 日付ユーティリティ（端末のローカル時刻で「1日」を判定する）
export const MINUTE_MS = 60 * 1000;
export const DAY_MS = 24 * 60 * MINUTE_MS;

const pad = (n) => String(n).padStart(2, '0');

/** タイムスタンプ → 'YYYY-MM-DD'（ローカル日付） */
export function localDateStr(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 'YYYY-MM-DD' の前日 */
export function prevDateStr(s) {
  const [y, m, d] = s.split('-').map(Number);
  return localDateStr(new Date(y, m - 1, d - 1).getTime());
}
