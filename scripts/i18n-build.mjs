// Сборка словарей интерфейса i18n: извлекает русские строки UI и переводит
// их через публичный endpoint Google Translate, складывает в i18n/<lang>.json.
// Запуск: node scripts/i18n-build.mjs [--langs=en,es] [--force]
// Кэш переводов: /tmp/i18n-cache.json (можно удалить для полной пересборки).

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collectStrings, UI_FILES, normText } from './i18n-extract.mjs';
import { LANGS, googleCode } from '../js/langs.js';
import { cleanDesc, usefulNote } from '../js/catalog-text.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'i18n');
const CACHE_PATH = '/tmp/i18n-cache.json';
const INTERP = '\u0002';

// Фразы, которые собираются на клиенте из нескольких кусков — переводим целиком.
const EXTRA = [
  'Пока пусто. По запросу ничего не нашлось — попробуйте другие слова.',
  'Пока пусто. Станьте первым: предложить свою статью.',
  'Пока пусто. Станьте первым: предложить свой гайд.',
  '← Все новости',
  '← Все статьи',
  '← Все гайды',
  'Поиск по новостям…',
  'Поиск по статьям…',
  'Поиск по гайдам…',
  'Читать новость →',
  'Читать статью →',
  'Читать гайд →',
  'Новости — Atlas',
  'Статьи — Atlas',
  'Гайды — Atlas',
  'Написать новость или гайд — Atlas',
  'Написать статью или гайд — Atlas',
  'Список изменений — Atlas',
  'Статистика — Atlas',
  'Страница не найдена — Atlas',
  'Atlas — пиратский сборник трекеров, раздач и зеркал',
  'Язык интерфейса',
  'Закрыть',
];

// Числовые сочетания с падежами: для каждого образца строим свой шаблон.
const UNIT_SAMPLES = [
  '1 ресурс', '2 ресурса', '5 ресурсов',
  '1 материал', '2 материала', '5 материалов',
  '1 минута чтения', '2 минуты чтения', '5 минут чтения',
  '1 минуту назад', '2 минуты назад', '5 минут назад',
  '1 час назад', '2 часа назад', '5 часов назад',
  '1 день назад', '2 дня назад', '5 дней назад',
];

const args = process.argv.slice(2);
const argVal = (name) => {
  const hit = args.find((a) => a.startsWith(name + '='));
  return hit ? hit.slice(name.length + 1) : '';
};
const ONLY = argVal('--langs').split(',').map((s) => s.trim()).filter(Boolean);
const FORCE = args.includes('--force');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadCache() {
  try {
    return JSON.parse(await readFile(CACHE_PATH, 'utf8'));
  } catch {
    return {};
  }
}

async function saveCache(cache) {
  await writeFile(CACHE_PATH, JSON.stringify(cache));
}

function placeholders(s) {
  return [...String(s).matchAll(/\{(\d+)\}/g)].map((m) => m[1]).sort().join(',');
}

function cleanTr(s) {
  return String(s || '')
    .replace(/\r/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/\{\s*(\d+)\s*\}/g, '{$1}')
    .trim();
}

async function requestBatch(texts, tl) {
  // GET + client=at: POST и client=gtx с этого адреса уводят на капчу Google.
  const params = new URLSearchParams({
    client: 'at',
    sl: 'ru',
    tl,
    dt: 't',
    q: texts.join('\n'),
  });
  const endpoint = 'https://translate.googleapis.com/translate_a/single?' + params.toString();
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(endpoint, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36',
        },
        signal: AbortSignal.timeout(12000),
      });
      if (res.status === 429) {
        await sleep(3500 * attempt);
        continue;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const full = (data?.[0] || []).map((x) => x?.[0] || '').join('');
      const lines = full.split('\n');
      if (lines.length !== texts.length) throw new Error(`line count ${lines.length} != ${texts.length}`);
      await sleep(400);
      return lines.map((l) => cleanTr(l));
    } catch (e) {
      if (attempt === 5) throw e;
      await sleep(1500 * attempt);
    }
  }
  return [];
}

async function translateOne(text, tl) {
  try {
    const [out] = await requestBatch([text], tl);
    return out || '';
  } catch {
    return '';
  }
}

async function translateBatch(texts, tl) {
  let res;
  try {
    res = await requestBatch(texts, tl);
  } catch {
    if (texts.length === 1) return [''];
    const mid = Math.ceil(texts.length / 2);
    const left = await translateBatch(texts.slice(0, mid), tl);
    const right = await translateBatch(texts.slice(mid), tl);
    return [...left, ...right];
  }
  const out = res.slice();
  // Проверяем сохранность плейсхолдеров; битые строки переводим по одной.
  for (let i = 0; i < texts.length; i++) {
    const want = placeholders(texts[i]);
    if (want === placeholders(out[i])) continue;
    const single = await translateOne(texts[i], tl);
    if (placeholders(single) === want) out[i] = single;
    else out[i] = '';
  }
  return out;
}

async function mapLimit(items, limit, fn) {
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const i = idx++;
      await fn(items[i], i);
    }
  });
  await Promise.all(workers);
}

function makeBatches(items) {
  const batches = [];
  let cur = [];
  let chars = 0;
  const flush = () => {
    if (cur.length) batches.push({ items: cur, texts: cur.map((x) => x.text) });
    cur = [];
    chars = 0;
  };
  for (const it of items) {
    const len = it.text.length + 1;
    if (cur.length && (cur.length >= 25 || chars + len > 900)) flush();
    cur.push(it);
    chars += len;
  }
  flush();
  return batches;
}

async function translateList(entries, tl, cache) {
  // entries: [{ key, text, isPattern?, optional? }]
  const langCache = cache[tl] || (cache[tl] = {});
  const missing = [];
  for (const e of entries) {
    if (langCache[e.text] !== undefined) continue;
    missing.push(e);
  }
  if (missing.length) {
    const batches = makeBatches(missing);
    let done = 0;
    await mapLimit(batches, 2, async (batch) => {
      const res = await translateBatch(batch.texts, tl);
      res.forEach((tr, i) => {
        if (tr) langCache[batch.items[i].text] = tr;
      });
      done += batch.texts.length;
      if (done % 100 < batch.texts.length) {
        process.stderr.write(`  ${tl}: ${done}/${missing.length}\n`);
      }
    });
  }
  return entries.map((e) => ({ ...e, tr: langCache[e.text] || '' }));
}

async function main() {
  // Категории каталога тоже видны в интерфейсе.
  const dataMod = await import(pathToFileURL(path.join(ROOT, 'js/data.js')).href);
  const extra = [...EXTRA];
  for (const c of dataMod.CATEGORIES || []) {
    if (c.title) extra.push(c.title);
    if (c.desc) extra.push(c.desc);
  }
  // Описания и примечания ресурсов каталога тоже видны в интерфейсе.
  for (const r of dataMod.RESOURCES || []) {
    const desc = cleanDesc(r.desc, r.cat, r.tags || []);
    if (desc) extra.push(desc);
    const note = usefulNote(r);
    if (note) extra.push(note);
  }

  const strings = await collectStrings(ROOT, UI_FILES, extra);
  console.log('Строк UI:', strings.size);

  const exactEntries = [];
  const phraseEntries = [];
  const patternEntries = [];
  for (const [src, info] of strings) {
    if (src.includes(INTERP)) {
      if (src === `${INTERP} ${INTERP} назад`) continue; // обрабатывается через UNIT_SAMPLES
      const parts = src.split(INTERP);
      let tpl = parts[0];
      for (let i = 1; i < parts.length; i++) tpl += `{${i - 1}}` + parts[i];
      let re = '^';
      parts.forEach((p, i) => {
        if (i) re += '(.+?)';
        re += escapeRe(p);
      });
      re += '$';
      patternEntries.push({ key: src, text: normText(tpl), isPattern: true, re });
    } else if (info.sub) {
      phraseEntries.push({ key: src, text: normText(src) });
    } else {
      exactEntries.push({ key: src, text: normText(src) });
    }
  }
  // Числовые шаблоны.
  for (const sample of UNIT_SAMPLES) {
    const m = /^(\d+)\s+(.*)$/.exec(sample);
    if (!m) continue;
    const suffix = normText(m[2]);
    patternEntries.push({
      key: sample,
      text: sample,
      isPattern: true,
      re: `^([0-9\\s\\u00a0\\u202f]+) ${escapeRe(suffix)}$`,
      unitSample: true,
    });
  }

  const phraseKeys = new Set(phraseEntries.map((p) => p.key));
  const allEntries = [...exactEntries, ...phraseEntries, ...patternEntries];
  // Уникальные тексты для перевода.
  const sourceTexts = new Map();
  for (const e of allEntries) {
    if (e.text && !sourceTexts.has(e.text)) sourceTexts.set(e.text, true);
  }
  console.log('Шаблонов:', patternEntries.length, '| фраз:', phraseEntries.length, '| уникальных текстов:', sourceTexts.size);
  const dumpPath = argVal('--dump-texts');
  if (dumpPath) {
    await writeFile(dumpPath, JSON.stringify([...sourceTexts.keys()], null, 1));
    console.log('Тексты выгружены:', dumpPath);
    return;
  }

  const cache = FORCE ? {} : await loadCache();
  await mkdir(OUT, { recursive: true });

  const targets = LANGS.filter((l) => l.code !== 'ru' && (!ONLY.length || ONLY.includes(l.code)));
  let saveChain = Promise.resolve();
  const persist = () => {
    saveChain = saveChain.then(() => saveCache(cache)).catch(() => {});
    return saveChain;
  };
  await mapLimit(targets, 1, async (lang) => {
    const tl = googleCode(lang.code);
    console.log(`\n== ${lang.code} (${lang.en}) ==`);
    const entries = [...exactEntries, ...phraseEntries, ...patternEntries];
    // Для числовых шаблонов переводим исходный образец, для остальных — ключ.
    const translated = await translateList(entries, tl, cache);
    await persist();

    const map = {};
    const phrases = {};
    const patterns = [];

    for (const e of translated) {
      const tr = normText(e.tr || '');
      if (!tr) continue;
      if (e.isPattern) {
        if (e.unitSample) {
          // "5 ресурсов" -> "{0} resources": заменяем число на плейсхолдер.
          const num = /^(\d+)/.exec(e.key)?.[1];
          let tplTr = tr;
          if (!tplTr.includes('{0}')) {
            if (num && tplTr.includes(num)) tplTr = tplTr.replace(num, '{0}');
            else if (/\p{Nd}/u.test(tplTr)) tplTr = tplTr.replace(/\p{Nd}+/u, '{0}');
          }
          if (!tplTr.includes('{0}')) continue;
          patterns.push({ re: e.re, t: tplTr });
        } else {
          const want = placeholders(e.text);
          if (want !== placeholders(tr)) continue;
          patterns.push({ re: e.re, t: tr });
        }
      } else if (phraseKeys.has(e.key)) {
        if (e.key !== tr) phrases[e.key] = tr;
      } else if (e.key !== tr) {
        map[e.key] = tr;
      }
    }

    const out = { lang: lang.code, v: 1, map, phrases, patterns };
    await writeFile(path.join(OUT, `${lang.code}.json`), JSON.stringify(out));
    console.log(`  -> i18n/${lang.code}.json: ${Object.keys(map).length} строк, ${Object.keys(phrases).length} фраз, ${patterns.length} шаблонов`);
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
