/* Генерирует scripts/curated.mjs из scripts/curated-diff.json.
   Ручные правки доступности живут здесь, чтобы build:catalog их не затирал.

   Запуск: node scripts/gen-curated.mjs  */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const diffs = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'curated-diff.json'), 'utf8'));

const rows = diffs
  .filter((d) => d.changed.ru)
  .map((d) => `  ${JSON.stringify(d.url)}: '${d.changed.ru.to}',`);

const out = `/* Ручные правки доступности. Не перезаписываются сборкой.
   Формат: 'url': 'ok' | 'limited' | 'blocked' | 'mirror'.
   Правь вручную или через scripts/gen-curated.mjs. */

export const STATUS_OVERRIDES = {
${rows.join('\n')}
};
`;

fs.writeFileSync(path.join(ROOT, 'scripts', 'curated.mjs'), out, 'utf8');
console.log('scripts/curated.mjs: записей —', rows.length);
