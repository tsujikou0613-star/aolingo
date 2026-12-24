// 問題ファイルを人が読みやすい形で表示する（内容の見直し用）: node tools/dump-questions.mjs 単元ID...
import { readFile } from 'node:fs/promises';
const mapData = JSON.parse(await readFile(new URL('../content/maps/japan.json', import.meta.url), 'utf8'));
const feats = JSON.parse(await readFile(new URL('../content/maps/japan-features.json', import.meta.url), 'utf8')).features;
const world = JSON.parse(await readFile(new URL('../content/maps/world.json', import.meta.url), 'utf8'));
Object.assign(feats, JSON.parse(await readFile(new URL('../content/maps/world-features.json', import.meta.url), 'utf8')).features);
const prefs = Object.fromEntries([...mapData.shapes, ...world.shapes].map((x) => [x.id, x.name]));
for (const id of process.argv.slice(2)) {
  const pack = JSON.parse(await readFile(new URL(`../content/questions/${id}.json`, import.meta.url), 'utf8'));
  console.log(`\n===== ${id} (${pack.questions.length}問)`);
  for (const q of pack.questions) {
    let body = '';
    if (q.choices) body = q.choices.map((c, i) => (i === q.answer ? '○' : '×') + (c.text || c.alt)).join(' | ');
    else if (q.type === 'truefalse') body = q.answer ? '○正しい' : '×まちがい';
    else if (q.pairs) body = q.pairs.map((p) => p.join('＝')).join(' | ');
    else if (q.items) body = q.items.join(' → ');
    else if (q.blanks) body = q.text + ' 答:' + q.blanks.map((b) => b.answers.join('/')).join(', ') + (q.bank ? ' 語群:' + q.bank.join('・') : ' (入力)');
    if (q.type === 'map-tap') body = `答: ${q.answer}（${q.answerText}）`;
    const mat = q.material ? ` 〔${describe(q.material)}〕` : '';
    console.log(`${q.id} ${q.theme} ${q.type} d${q.difficulty}: ${q.prompt}${mat}\n   ${body}\n   解説: ${q.explanation}`);
  }
}

function describe(m) {
  const b = (x) => (x.blank ? `【${x.blank}:${x.text}】` : x.text);
  if (m.kind === 'map') return `地図 ${m.view || 'all'}` + ((m.show || []).length ? ' 表示:' + m.show.map((x) => `${x.label ? x.label + '=' : ''}${feats[x.f]?.name || '??' + x.f}${x.name ? '(名前表示)' : ''}`).join(', ') : '') + (m.shade ? ' 色:' + Object.entries(m.shade).map(([k, v]) => `${prefs[k] || k}=${v}`).join(', ') : '') + (m.legend ? ' 凡例:' + m.legend.map((l) => `${l.k}=${l.text}`).join(', ') : '');
  if (m.kind === 'timeline') return '年表 ' + m.events.map((e) => `${e.year || ''} ${b(e)}`).join(' / ');
  if (m.kind === 'flow') return '流れ図 ' + m.steps.map((x) => (typeof x === 'string' ? x : b(x))).join(' → ');
  if (m.kind === 'relation') { const n = Object.fromEntries(m.nodes.map((x) => [x.id, x.text])); return '関係図 ' + m.arrows.map((a) => `${n[a.from]}→${n[a.to]}:${b(a)}`).join(' / '); }
  return `資料:${(m.text || m.src || '').replace(/\n/g, ' / ')}`;
}
