/* Выборочное применение статусов по ПОДТВЕРЖДЁННЫМ мёртвым доменам.

   Зачем не `check-links.mjs --apply`: тот перезаписывает весь блок статусов,
   включая смены ok->mirror по разовым таймаутам. Здесь применяются только
   домены, подтверждённые NXDOMAIN/NODATA тремя независимыми резолверами.

   Мёртвый домен помечается как mirror («нужен обход/зеркало»), а не удаляется:
   ресурс может вернуться, а ссылки на него в каталоге полезны как сигнал.

   Запуск: node scripts/apply-dead.mjs [--dry] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry');

const dead = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'scripts', 'dead-verify.json'), 'utf8')
).results.filter((r) => r.verdict === 'dead' || r.verdict === 'unknown');
const deadHosts = new Set(dead.map((r) => r.host));
console.log('подтверждённых доменов:', deadHosts.size);

const { RESOURCES } = await import(
  pathToFileURL(path.join(ROOT, 'js', 'data.js')).href + `?t=${Date.now()}`
);

const hostOf = (u) => {
  try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
};

const targets = RESOURCES.filter((r) => {
  const h = hostOf(r.url);
  return h && deadHosts.has(h) && r.ru !== 'mirror';
});
console.log('ресурсов к переводу в mirror:', targets.length);

const curPath = path.join(ROOT, 'scripts', 'curated.mjs');
const cur = fs.readFileSync(curPath, 'utf8');
const marker = 'export const STATUS_OVERRIDES = {';
const start = cur.indexOf(marker);
const end = cur.indexOf('};', start);
if (start < 0 || end < 0) throw new Error('не найден блок STATUS_OVERRIDES');

const head = cur.slice(0, start + marker.length + 1);
const tail = cur.slice(end);
const body = cur.slice(start + marker.length + 1, end);

// Сохраняем существующие записи, добавляем/перезаписываем новые.
const map = new Map();
for (const line of body.split('\n')) {
  const m = line.match(/^\s*("(?:[^"\\]|\\.)*"|'[^']*')\s*:\s*'(\w+)',\s*$/);
  if (m) map.set(JSON.parse(m[1].startsWith("'") ? `"${m[1].slice(1, -1)}"` : m[1]), m[2]);
}
const before = map.size;
for (const r of targets) map.set(r.url, 'mirror');
console.log('записей было:', before, '→ стало:', map.size);

if (DRY) {
  console.log('DRY: файл не изменён');
  process.exit(0);
}

const merged = [...map.entries()]
  .sort((a, b) => a[0].localeCompare(b[0]))
  .map(([u, s]) => `  ${JSON.stringify(u)}: '${s}',`)
  .join('\n');

fs.writeFileSync(curPath, head + '\n' + merged + '\n' + tail, 'utf8');
console.log('curated.mjs обновлён');
