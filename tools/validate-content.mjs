// 問題データの検証ツール。  使い方: node tools/validate-content.mjs
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { checkContent } from './content-check.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const { errors, stats } = await checkContent(root);
console.log(`単元: ${stats.units}（問題あり ${stats.playableUnits}） / 問題: ${stats.questions}問`);
console.log('形式別:', stats.byType);
console.log('テーマ別:', stats.byTheme);
if (errors.length) {
  console.error(`\n✕ ${errors.length}件の問題が見つかりました`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log('\n✓ 問題は見つかりませんでした');
