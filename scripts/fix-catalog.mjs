/* Чинит конкретные дефекты каталога:
   1. Кривые названия, вытянутые из заголовков секций FMHY («Auto-Subtitles»
      для bazarr.media, «Apps / Extensions» для go-to-library.sk,
      «Deploy Locally» для зеркала Anna's Archive).
   2. Ресурсы книг, ошибочно попавшие в раздел «Игры».
   3. Дубликаты имён внутри одной подборки (Anna's Archive в «Нужно зеркало»).

   Запуск: node scripts/fix-catalog.mjs  */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'js', 'data.js');

/* Переименования и перекатегоризация: ключ — нормализованный URL. */
const FIXES = {
  'https://www.bazarr.media/': {
    name: 'Bazarr',
    desc: 'Менеджер субтитров: ищет, скачивает и подгоняет субтитры под видео по сериалам.',
    cat: 'tools',
    tags: ['субтитры', 'инструменты'],
  },
  'https://go-to-library.sk/': {
    name: 'Go-To-Library',
    desc: 'Библиотека электронных книг, статей и журналов: комиксы, манга, книги.',
    cat: 'books',
    tags: ['книги', 'бесплатно'],
  },
  'https://software.annas-archive.gl/AnnaArchivist/annas-archive': {
    name: 'Anna’s Archive (self-hosted)',
    desc: 'Скрипты локального развёртывания Anna’s Archive для тех, кому нужен свой зеркальный инстанс.',
    cat: 'tools',
    tags: ['инструменты', 'книги'],
  },
  'https://www.bookfrom.net/': {
    name: 'BookFrom.net',
    desc: 'Библиотека электронных книг, статей и журналов: книги.',
    cat: 'books',
    tags: ['книги', 'бесплатно'],
  },
  'https://readfrom.net/': {
    name: 'ReadFrom.net',
    desc: 'Библиотека электронных книг, статей и журналов: книги.',
    cat: 'books',
    tags: ['книги', 'бесплатно'],
  },
  'https://bitport.io/': {
    desc: 'Торрент-индекс с раздачами фильмов, сериалов, игр и программ.',
  },
};

const norm = (u) => String(u).replace(/^www\./, '').replace(/\/+$/, '').toLowerCase();

let src = fs.readFileSync(DATA, 'utf8');

const before = {
  bazarr: src.includes('"name": "Auto-Subtitles"'),
  apps: src.includes('"name": "Apps / Extensions"'),
  deploy: src.includes('"name": "Deploy Locally"'),
};
console.log('до правок:', JSON.stringify(before));

// Заменяем поля по одному ресурсу: разбираем массив и правим объекты.
const start = src.indexOf('export const RESOURCES = [');
const end = src.indexOf('];', start);
const header = src.slice(0, start);
const body = src.slice(start + 'export const RESOURCES = ['.length, end);
const tail = src.slice(end);

const objects = [];
let depth = 0, cur = '', inStr = false, esc = false;
for (const ch of body) {
  if (inStr) {
    cur += ch;
    if (esc) esc = false;
    else if (ch === '\\') esc = true;
    else if (ch === '"') inStr = false;
    continue;
  }
  if (ch === '"') { inStr = true; cur += ch; continue; }
  if (ch === '{') { depth++; cur += ch; continue; }
  if (ch === '}') { depth--; cur += ch; if (depth === 0) { objects.push(cur); cur = ''; } continue; }
  if (depth === 0 && ch === ',') { cur += ch; continue; }
  cur += ch;
}

let changed = 0;
const out = objects.map((raw) => {
  const obj = JSON.parse(raw);
  const fix = FIXES[norm(obj.url)];
  if (!fix) return raw;
  const before = JSON.stringify(obj);
  for (const [k, v] of Object.entries(fix)) obj[k] = v;
  if (JSON.stringify(obj) !== before) changed++;
  return JSON.stringify(obj, null, 2).split('\n').map((l, i) => (i ? '  ' + l : l)).join('\n');
});

fs.writeFileSync(DATA, header + 'export const RESOURCES = [\n' + out.join(',\n') + '\n' + tail, 'utf8');
console.log('исправлено объектов:', changed);
