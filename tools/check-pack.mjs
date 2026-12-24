// 問題ファイルを1つ（または数個）だけ検証する。カリキュラムへの登録前でも使える。
// 使い方: node tools/check-pack.mjs jhs-geo-p1c1 jhs-geo-p1c2
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { checkContent } from './content-check.mjs';

const only = process.argv.slice(2);
if (!only.length) { console.error('単元IDを指定してください'); process.exit(1); }
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const { errors, stats } = await checkContent(root, { only });
console.log(`問題: ${stats.questions}問`, stats.byType);
console.log('テーマ別:', stats.byTheme);
if (errors.length) {
  console.error(`\n✕ ${errors.length}件の問題が見つかりました`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log('\n✓ 問題は見つかりませんでした');
