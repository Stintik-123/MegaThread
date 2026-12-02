/* Сравнивает закоммиченный js/data.js с результатом пересборки и выводит
   расхождения по полям ru/note/name/desc/cat — чтобы вынести ручные правки
   в отдельный файл curated.mjs и не терять их при build:catalog.

   Запуск: node scripts/diff-curated.mjs            */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function load(src) {
  const mod = new Function(`${src.replace(/export const /g, 'globalThis.')}\nreturn { RESOURCES: globalThis.RESOURCES };`);
  return mod().RESOURCES;
}

const committed = load(
  execFileSync('git', ['show', 'HEAD:js/data.js'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
);
const rebuilt = load(fs.readFileSync(path.join(ROOT, 'js', 'data.js'), 'utf8'));

const key = (r) => r.url.replace(/^www\./, '').replace(/\/+$/, '').toLowerCase();
const rebuiltByKey = new Map(rebuilt.map((r) => [key(r), r]));

const diffs = [];
let onlyCommitted = 0;
for (const c of committed) {
  const b = rebuiltByKey.get(key(c));
  if (!b) { onlyCommitted++; continue; }
  const changed = {};
  for (const f of ['ru', 'note', 'name', 'desc', 'cat']) {
    const cv = c[f] ?? '';
    const bv = b[f] ?? '';
    if (cv !== bv) changed[f] = { from: bv, to: cv };
  }
  if (Object.keys(changed).length) diffs.push({ url: c.url, name: c.name, changed });
}

const byField = {};
for (const d of diffs) for (const f of Object.keys(d.changed)) byField[f] = (byField[f] || 0) + 1;

console.log('в data.js:', committed.length, '| после пересборки:', rebuilt.length);
console.log('только в закоммиченном:', onlyCommitted);
console.log('расхождений по ресурсам:', diffs.length);
console.log('по полям:', JSON.stringify(byField));

fs.writeFileSync(
  path.join(ROOT, 'scripts', 'curated-diff.json'),
  JSON.stringify(diffs, null, 2) + '\n',
  'utf8'
);
console.log('-> scripts/curated-diff.json');
