/* Одноразовая чистка текстов каталога js/data.js.
   Что исправляет:
   1. Приклеенные к desc хвосты-квалификаторы («…: с автопереходом, фильмы») —
      дублируют раздел и метки, которые и так видны рядом с описанием.
   2. Шаблонные desc из двух предложений, где второе — чистая вода
      («…Торренты и magnet-раздачи в одном месте.»). Оставляем первое предложение;
      бесполезные первые («Пиратский ресурс из подборки мегатреда») заменяем
      на нейтральную формулировку раздела.
   3. Редакторский текст из scripts/core-resources.mjs (CORE) перекрывает
      автосборку по совпадению URL — как в build-piracy-catalog.mjs после фикса.
   4. note, дублирующие desc почти дословно или повторяющиеся по каталогу
      как шаблон, удаляются. Остаются примечания с реальной информацией.
   Факты не выдумываются: всё берётся из полей ресурса и CORE-списка.

   Запуск: node scripts/clean-catalog-text.mjs [--dry] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CORE } from './core-resources.mjs';
import { RESOURCE_FIXES } from './curated.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'js', 'data.js');
const DRY = process.argv.includes('--dry');

/* ---------- словари ---------- */

// Ключевые слова своего раздела: хвост-дубликат раздела не несёт информации.
const CAT_WORDS = {
  torrents: ['торрент', 'трекер', 'раздач', 'магнет', 'magnet', 'индекс'],
  streaming: ['фильм', 'сериал', 'кино', 'онлайн', 'смотреть', 'стриминг', 'подписк'],
  anime: ['аниме', 'манга', 'комикс', 'озвучк', 'субтитр', 'додзинси'],
  games: ['игр', 'репак', 'ром', 'rom', 'эмулятор', 'взлом', 'кряк', 'прошив'],
  books: ['книг', 'аудиокниг', 'стать', 'журнал', 'библиотек', 'литератур', 'комикс'],
  music: ['музык', 'альбом', 'трек', 'аудио', 'рип', 'лосслесс', 'lossless'],
  bypass: ['vpn', 'впн', 'обход', 'блокиров', 'прокси', 'proxy', 'аноним', 'dpi', 'приват'],
  tools: ['утилит', 'клиент', 'загрузчик', 'инструмент', 'плеер', 'архиватор', 'программ', 'приложен'],
  downloads: ['файлообменник', 'файлообмен', 'прямые ссылки', 'загрузк', 'обмен файл'],
};

// Шаблонные уточнения fmhy-fetch (QUALIFIERS): сами по себе ничего не говорят.
const QUALIFIER_WORDS = [
  'автопереход', 'hd-качеств', 'вшитыми субтитр', 'видеотека', 'прямые ссылки',
  'расширение браузера', 'новеллы', 'usenet', 'scene-раздач', 'вшитым субтитр',
];

// Голые существительные-типы контента в хвосте: раздел и метки это уже показывают.
const BARE_NOUNS = new Set([
  'фильмы', 'сериалы', 'игры', 'книги', 'музыка', 'аниме', 'манга', 'комиксы',
  'торренты', 'ромы', 'статьи', 'журналы', 'альбомы', 'приложение', 'приложения',
]);

// Филлерные предложения из reddit-fetch (SECTION_TAIL): второй шаблонный хвост.
const FILLER_SENTENCES = [
  'торренты и magnet раздачи в одном месте',
  'фильмы и сериалы смотрите без подписки и регистрации',
  'аниме с озвучкой субтитрами и манга в открытом доступе',
  'игры репаки и прошивки скачиваются напрямую из архива',
  'книги и аудиокниги доступны для скачивания без регистрации',
  'музыкальные альбомы и треки в свободном доступе',
  'помогает обходить блокировки и оставаться анонимным',
  'файлы загружаются напрямую без ожидания и рекламы',
  'ресурс из пиратской подборки доступен по прямой ссылке',
];
// Нормализованные варианты — сравнение идёт в том же виде, что и desc.
const FILLER_NORM = FILLER_SENTENCES.map(norm);

// Совсем бесполезные первые предложения шаблона — меняем на описание раздела.
const FILLER_FIRST = [/из подборки мегатреда/i, /^пиратский ресурс/i, /^ресурс из пиратской подборки/i];

const CAT_NEUTRAL = {
  torrents: 'Торрент-трекер и индекс раздач',
  streaming: 'Онлайн-просмотр фильмов и сериалов',
  anime: 'Аниме онлайн и в раздачах',
  games: 'Игры, репаки и ROM для скачивания',
  books: 'Библиотека книг и аудиокниг',
  music: 'Раздачи и рипы музыки',
  bypass: 'Инструмент обхода блокировок',
  tools: 'Инструмент для загрузки и работы с файлами',
  downloads: 'Файлообменник для больших файлов',
};

/* ---------- утилиты ---------- */

function norm(s) {
  return (
    String(s || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[-–—]/g, ' ')
      .replace(/[^a-zа-я0-9\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

const normUrl = (u) => String(u || '').replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '').toLowerCase();

function tokenIsRedundant(token, cat, tags) {
  let t = token.toLowerCase().trim();
  t = t.replace(/^с\s+/u, '').replace(/[.\s]+$/, '');
  if (!t) return true;
  if (BARE_NOUNS.has(t)) return true; // голый тип контента — дублирует раздел
  for (const tag of tags) {
    const tg = String(tag).toLowerCase();
    if (t === tg || t.startsWith(tg) || tg.startsWith(t)) return true;
  }
  for (const w of QUALIFIER_WORDS) if (t.includes(w) || w.includes(t)) return true;
  return (CAT_WORDS[cat] || []).some((w) => t.includes(w) || w.includes(t));
}

/** Срезает хвост «…: с автопереходом, фильмы», оставляя осмысленные токены. */
function stripSuffix(desc, cat, tags) {
  const i = desc.lastIndexOf(': ');
  if (i < 15) return { desc, changed: false };
  const suffix = desc.slice(i + 2).replace(/[.\s]+$/, '');
  if (!suffix || /[.!?]/.test(suffix)) return { desc, changed: false }; // после двоеточия — фразы, не список
  const tokens = suffix.split(',').map((t) => t.trim()).filter(Boolean);
  if (!tokens.length) return { desc, changed: false };
  const kept = tokens.filter((t) => !tokenIsRedundant(t, cat, tags));
  if (kept.length === tokens.length) return { desc, changed: false };
  if (!kept.length) return { desc: desc.slice(0, i).replace(/[\s,;—–:-]+$/, '').trim(), changed: true };
  return { desc: desc.slice(0, i).trim() + ': ' + kept.join(', '), changed: true };
}

/** Токенное перекрытие desc и note (Jaccard по словам). */
function overlap(a, b) {
  const A = new Set(norm(a).split(' ').filter((w) => w.length > 2));
  const B = new Set(norm(b).split(' ').filter((w) => w.length > 2));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / Math.min(A.size, B.size);
}

function noteIsJunk(note, desc, cat, noteFreq) {
  const d = norm(desc);
  const n = norm(note);
  if (!n) return true;
  if (n === d || n.startsWith(d) || d.startsWith(n)) return true;
  if (overlap(desc, note) >= 0.75) return true;
  if ((noteFreq.get(n) || 0) >= 3) return true; // шаблон, повторяющийся по каталогу
  if (n.endsWith(':')) return true; // обрезанный хвост
  if (FILLER_NORM.some((f) => n.includes(f))) return true;
  // приклеенный хвост после двоеточия без русских слов («…: - / 2 /», «…: - Exílio404.»)
  const ci = note.lastIndexOf(': ');
  if (ci > 10) {
    const t = note.slice(ci + 2).replace(/[.!?\s]+$/, '');
    if (t && !/[а-яё]/i.test(t)) return true;
  }
  // мусор вида «…: - 1337x.to.»
  if (/\s[-–—]\s*[a-z0-9.-]+\.(to|com|net|org|info|me|io|ru|cc|xyz|si|is|st|lol|biz)\b/i.test(note)) return true;
  return false;
}

/* ---------- чтение data.js ---------- */

let src = fs.readFileSync(DATA, 'utf8');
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
  if (ch === '{') {
    if (depth === 0) cur = '{'; else cur += ch;
    depth++;
    continue;
  }
  if (ch === '}') {
    depth--;
    cur += ch;
    if (depth === 0) { objects.push(cur); cur = ''; }
    continue;
  }
  if (depth > 0) cur += ch;
}

const resources = objects.map((raw) => JSON.parse(raw));

/* ---------- шаг 1: хвосты-квалификаторы ---------- */

let suffixCut = 0;
for (const r of resources) {
  const res = stripSuffix(r.desc, r.cat, r.tags || []);
  if (res.changed && res.desc.length >= 12) {
    r.desc = res.desc;
    suffixCut++;
  }
}

/* ---------- шаг 2: шаблонные desc из двух предложений ---------- */

const freq = new Map();
for (const r of resources) {
  const k = norm(r.desc);
  freq.set(k, (freq.get(k) || 0) + 1);
}

let boilerCut = 0;
let fillerReplaced = 0;
for (const r of resources) {
  const k = norm(r.desc);
  if ((freq.get(k) || 0) < 5) continue; // уникальные описания не трогаем
  if (FILLER_FIRST.some((re) => re.test(r.desc))) {
    r.desc = CAT_NEUTRAL[r.cat] || r.desc;
    fillerReplaced++;
    continue;
  }
  const dot = r.desc.search(/(?<=[а-яёa-z0-9)])\.\s+[А-ЯЁA-Z«]/u);
  let first = dot > 12 ? r.desc.slice(0, dot + 1) : r.desc;
  if (FILLER_FIRST.some((re) => re.test(first))) {
    first = CAT_NEUTRAL[r.cat] || first;
    fillerReplaced++;
  }  if (first !== r.desc) {
    r.desc = first.trim();
    boilerCut++;
  }
}

/* ---------- шаг 2b: филлерные вторые предложения в любых desc ---------- */

let fillerCut = 0;
for (const r of resources) {
  // целиком шаблонный desc с мусорным хвостом («…из подборки мегатреда: - / 2 /»)
  if (FILLER_FIRST.some((re) => re.test(r.desc))) {
    r.desc = CAT_NEUTRAL[r.cat] || r.desc;
    fillerCut++;
    continue;
  }
  const k = norm(r.desc);
  const hit = FILLER_NORM.find((f) => k.includes(f));
  if (!hit) continue;
  // филлер всегда стоит вторым предложением — срезаем его вместе с точкой
  const pattern = hit
    .split(' ')
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^a-zA-ZА-Яа-яЁё0-9]+');
  const re = new RegExp('\\s*' + pattern + '[.\\s]*$', 'i');
  const next = r.desc.replace(re, '').replace(/[\s,;—–:-]+$/, '');
  if (next.length >= 12 && next !== r.desc) {
    r.desc = next.replace(/[.\s]+$/, '') + '.';
    fillerCut++;
  }
}

/* ---------- шаг 3: CORE перекрывает автосборку ---------- */

let coreMerged = 0;
const byUrl = new Map(resources.map((r) => [normUrl(r.url), r]));
for (const c of CORE) {
  const existing = byUrl.get(normUrl(c.url));
  if (!existing) continue;
  existing.cat = c.cat;
  existing.name = c.name;
  existing.desc = c.desc;
  existing.tags = c.tags;
  if (c.note) existing.note = c.note;
  else delete existing.note;
  if (c.os) existing.os = c.os;
  coreMerged++;
}

/* ---------- шаг 3b: ручные правки из curated.mjs перекрывают автосборку ---------- */

let fixesApplied = 0;
for (const [url, fix] of Object.entries(RESOURCE_FIXES)) {
  const ex = byUrl.get(normUrl(url));
  if (!ex) continue;
  if (fix.name) ex.name = fix.name;
  if (fix.desc) ex.desc = fix.desc;
  if (fix.cat) ex.cat = fix.cat;
  if (fix.tags) ex.tags = fix.tags;
  if (fix.note) ex.note = fix.note;
  else delete ex.note;
  fixesApplied++;
}

/* ---------- шаг 4: note-дубли ---------- */

const noteFreq = new Map();
for (const r of resources) {
  if (!r.note) continue;
  const k = norm(r.note);
  if (k) noteFreq.set(k, (noteFreq.get(k) || 0) + 1);
}

let noteDropped = 0;
for (const r of resources) {
  if (!r.note) continue;
  if (noteIsJunk(r.note, r.desc, r.cat, noteFreq)) {
    delete r.note;
    noteDropped++;
  }
}

/* ---------- запись ---------- */

console.log('хвостов срезано:', suffixCut);
console.log('шаблонных desc сокращено:', boilerCut, '(пустых заменено:', fillerReplaced + ')');
console.log('филлерных предложений срезано:', fillerCut);
console.log('CORE перекрыл записей:', coreMerged);
console.log('кураторских правок применено:', fixesApplied);
console.log('note удалено:', noteDropped, '| осталось:', resources.filter((r) => r.note).length, 'из', resources.length);

const resJson = resources
  .map(
    (r) =>
      `  {\n    "cat": ${JSON.stringify(r.cat)},\n    "name": ${JSON.stringify(r.name)},\n    "desc": ${JSON.stringify(r.desc.trim())},\n    "url": ${JSON.stringify(r.url)},\n    "tags": [${r.tags.map(JSON.stringify).join(', ')}],\n    "os": [${r.os.map(JSON.stringify).join(', ')}],\n    "ru": ${JSON.stringify(r.ru)}${r.note ? ',\n    "note": ' + JSON.stringify(r.note.trim()) : ''}\n  }`
  )
  .join(',\n');

if (!DRY) {
  fs.writeFileSync(DATA, header + 'export const RESOURCES = [\n' + resJson + '\n' + tail, 'utf8');
  console.log('data.js записан');
} else {
  console.log('dry-run: data.js не изменён');
}
