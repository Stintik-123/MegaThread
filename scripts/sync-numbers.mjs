/* Обновляет подборки на старте, числа в OG и README под новый каталог. */
import fs from 'node:fs';
import { RESOURCES, CATEGORIES } from '../js/data.js';

const names = RESOURCES.map((r) => r.name);
const pick = (want) => names.find((n) => n.toLowerCase() === want.toLowerCase()) || names.find((n) => n.toLowerCase().includes(want.toLowerCase()));

const WANTS = ['RuTracker', 'rutor.info', 'LibGen', 'Nyaa', 'FitGirl Repacks', 'AmneziaVPN', "Anna's Archive", 'qBittorrent', 'uBlock Origin', 'TorrentGalaxy', 'Wotaku', 'Z-Library'];
const picks = WANTS.map(pick).filter(Boolean);

const tagCount = new Set(RESOURCES.flatMap((r) => r.tags)).size;
const okCount = RESOURCES.filter((r) => (r.ru || 'ok') === 'ok').length;

/* Число проверок берём из scripts/test-count.json — его пишет сам тест-раннер. */
let testCount = 0;
try {
  testCount = JSON.parse(fs.readFileSync('scripts/test-count.json', 'utf8')).count || 0;
} catch { /* тесты ещё не запускали — оставим как есть */ }

/* Правильное склонение: 21 метка, 22 метки, 25 меток. */
function plural(n, one, few, many) {
  const n10 = n % 10, n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}
const tagWord = plural(tagCount, 'метка', 'метки', 'меток');

console.log('ресурсов', RESOURCES.length, '| разделов', CATEGORIES.length, '| меток', tagCount, '| открываются', okCount);
console.log('подборки на старте:', picks.join(', '));

// --- app.js: подборки на старте ---
let app = fs.readFileSync('js/app.js', 'utf8');
app = app.replace(
  /const START_PICKS = \[[\s\S]*?\];/,
  `const START_PICKS = [\n  ${picks.map((n) => `'${n.replace(/'/g, "\\'")}'`).join(', ')},\n];`
);
fs.writeFileSync('js/app.js', app, 'utf8');

// --- OG-обложка ---
let og = fs.readFileSync('scripts/make-og.mjs', 'utf8');
og = og.replace(/<b>\d+<\/b><span>ресурсов<\/span>/, `<b>${RESOURCES.length}</b><span>ресурсов</span>`);
og = og.replace(/<b>\d+<\/b><span>разделов<\/span>/, `<b>${CATEGORIES.length}</b><span>разделов</span>`);
og = og.replace(/<b>\d+<\/b><span>открываются сразу<\/span>/, `<b>${okCount}</b><span>открываются сразу</span>`);
og = og.replace(/<b>\d+<\/b><span>меток<\/span>/, `<b>${tagCount}</b><span>меток</span>`);
fs.writeFileSync('scripts/make-og.mjs', og, 'utf8');

// --- README ---
let readme = fs.readFileSync('README.md', 'utf8');
readme = readme.replace(/\*\*\d+ ресурс(?:ов|а)? в \d+ категориях\.\*\*/, `**${RESOURCES.length} ресурсов в ${CATEGORIES.length} разделах.**`);
readme = readme.replace(/\*\*\d+ ресурс(?:ов|а)? в \d+ разделах\.\*\*/, `**${RESOURCES.length} ресурсов в ${CATEGORIES.length} разделах.**`);
readme = readme.replace(/\*\*\d+ ссылок? в \d+ пиратских разделах\.\*\*/, `**${RESOURCES.length} ресурсов в ${CATEGORIES.length} разделах.**`);
readme = readme.replace(/13 категорий, \d+ ресурсов/, `${CATEGORIES.length} разделов, ${RESOURCES.length} ссылок`);
readme = readme.replace(/\d+ мет(?:ок|ки|ка|к) и \d+ платформ/g, `${tagCount} ${tagWord} и 5 платформ`);
readme = readme.replace(/13 карточек/, `${CATEGORIES.length} карточек`);
// счётчики в описании структуры репозитория
readme = readme.replace(/# каталог: \d+ категорий, \d+ ресурсов/, `# каталог: ${CATEGORIES.length} категорий, ${RESOURCES.length} ресурсов`);
readme = readme.replace(/\d+ проверок в headless Chromium/, `${testCount} проверок в headless Chromium`);
readme = readme.replace(/npm test\s+# \d+ проверок/, `npm test             # ${testCount} проверок`);
fs.writeFileSync('README.md', readme, 'utf8');

console.log('обновлено: app.js, make-og.mjs, README.md');
