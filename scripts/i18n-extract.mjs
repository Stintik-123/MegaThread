// Сбор строк интерфейса для словарей i18n (этап извлечения).
// Используется scripts/i18n-build.mjs; можно запускать отдельно для отладки.

import { readFile } from 'node:fs/promises';
import path from 'node:path';

const INTERP = '\u0002';
const CYR = /[А-Яа-яЁё]/;

export function normText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function looksHuman(s) {
  if (!CYR.test(s)) return false;
  // Отсекаем CSS-классы, идентификаторы и прочий код без пробелов/пунктуации.
  const t = s.trim();
  if (!t || t.length < 2) return false;
  if (/^[a-z0-9_-]+$/i.test(t)) return false;
  if (t.length > 600) return false;
  if (/=>|\bfunction\b|document\.|querySelector|addEventListener|\.join\(/.test(t)) return false;
  return true;
}

/** Разбирает HTML-фрагмент: текст узлов + переводимые атрибуты. */
export function extractHtml(html, add) {
  let s = String(html || '');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<script\b[\s\S]*?<\/script>/gi, ' ');
  s = s.replace(/<style\b[\s\S]*?<\/style>/gi, ' ');

  // Атрибуты.
  const attrRe = /\b(placeholder|aria-label|title|alt|label)="([^"]*)"/g;
  let m;
  while ((m = attrRe.exec(s))) {
    const val = normText(decodeEntities(m[2]));
    if (looksHuman(val)) add(val, false);
  }

  // Текст между тегами.
  const parts = s.split(/<\/?[a-zA-Z][^>]*>/g);
  for (const part of parts) {
    const seg = decodeEntities(part);
    if (!CYR.test(seg)) continue;
    if (seg.includes(INTERP)) {
      for (const chunk of seg.split(INTERP)) {
        const val = normText(chunk);
        if (looksHuman(val)) add(val, true);
      }
    } else {
      const val = normText(seg);
      if (looksHuman(val)) add(val, false);
    }
  }
}

function decodeEntities(s) {
  return String(s)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Достаёт строковые литералы из JS-модуля: обычные, шаблонные и с разметкой.
 * Комментарии и регулярки пропускаются.
 */
export function extractFromJs(source, add) {
  const src = String(source || '');
  const n = src.length;
  let i = 0;
  let prevSignificant = '';

  function isRegexStart() {
    return !prevSignificant || '(,=:[!&|?{};+-*%<>~^'.includes(prevSignificant);
  }

  function readQuoted(quote) {
    let out = '';
    i++;
    while (i < n) {
      const c = src[i];
      if (c === '\\') {
        const nx = src[i + 1];
        if (nx === undefined) break;
        // В шаблонных/обычных строках переносим \n \t и экранированные кавычки как есть.
        out += nx === 'n' ? '\n' : nx === 't' ? '\t' : nx === 'r' ? '\r' : nx;
        i += 2;
        continue;
      }
      if (c === quote) {
        i++;
        break;
      }
      out += c;
      i++;
    }
    return out;
  }

  function readTemplate() {
    let out = '';
    i++; // `
    while (i < n) {
      const c = src[i];
      if (c === '\\') {
        const nx = src[i + 1];
        out += nx === 'n' ? '\n' : nx === 't' ? '\t' : nx === 'r' ? '\r' : nx === undefined ? '' : nx;
        i += 2;
        continue;
      }
      if (c === '`') {
        i++;
        break;
      }
      if (c === '$' && src[i + 1] === '{') {
        out += INTERP;
        i += 2;
        let depth = 1;
        while (i < n && depth > 0) {
          const ch = src[i];
          if (ch === "'" || ch === '"') {
            const inner = readQuoted(ch);
            handleLiteral(inner, false, add);
            continue;
          }
          if (ch === '`') {
            const inner = readTemplate();
            handleLiteral(inner, true, add);
            continue;
          }
          if (ch === '/' && src[i + 1] === '/') {
            while (i < n && src[i] !== '\n') i++;
            continue;
          }
          if (ch === '/' && src[i + 1] === '*') {
            i += 2;
            while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
            i += 2;
            continue;
          }
          if (ch === '/') {
            // Внутри ${...} может встретиться регулярное выражение: /"/g, /\s+/ и т.п.
            let k = i - 1;
            while (k >= 0 && /\s/.test(src[k])) k--;
            const prev = k >= 0 ? src[k] : '';
            if (!prev || '(,=:[!&|?{};+-*%<>~^'.includes(prev)) {
              i++;
              let inClass = false;
              while (i < n) {
                const rc = src[i];
                if (rc === '\\') { i += 2; continue; }
                if (rc === '[') inClass = true;
                else if (rc === ']') inClass = false;
                else if (rc === '/' && !inClass) { i++; break; }
                else if (rc === '\n') break;
                i++;
              }
              continue;
            }
          }
          if (ch === '{') depth++;
          else if (ch === '}') depth--;
          i++;
        }
        continue;
      }
      out += c;
      i++;
    }
    return out;
  }

  while (i < n) {
    const c = src[i];
    const nx = src[i + 1];
    if (c === '/' && nx === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && nx === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (c === "'" || c === '"') {
      const lit = readQuoted(c);
      handleLiteral(lit, false, add);
      prevSignificant = ')';
      continue;
    }
    if (c === '`') {
      const lit = readTemplate();
      handleLiteral(lit, true, add);
      prevSignificant = ')';
      continue;
    }
    if (c === '/' && isRegexStart()) {
      // Регулярное выражение — пропускаем до незакрытого /.
      i++;
      let inClass = false;
      while (i < n) {
        const ch = src[i];
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === '[') inClass = true;
        else if (ch === ']') inClass = false;
        else if (ch === '/' && !inClass) {
          i++;
          break;
        } else if (ch === '\n') break;
        i++;
      }
      prevSignificant = ')';
      continue;
    }
    if (!/\s/.test(c)) prevSignificant = c;
    i++;
  }
}

function handleLiteral(lit, isTemplate, add) {
  if (!CYR.test(lit)) return;
  const hasInterp = lit.includes(INTERP);
  if (lit.includes('<') && /<\/?[a-zA-Z]/.test(lit)) {
    extractHtml(lit, add);
    return;
  }
  const val = normText(lit);
  if (!looksHuman(val)) return;
  // Строки без разметки и интерполяций — точные подписи.
  add(val, hasInterp);
}

/** Полный набор строк из перечисленных файлов. */
export async function collectStrings(root, files, extra = []) {
  const map = new Map(); // src -> { sub: boolean }
  const add = (src, sub) => {
    if (!src || !looksHuman(src)) return;
    const cur = map.get(src);
    if (!cur) map.set(src, { sub: Boolean(sub) });
    else if (!sub) cur.sub = false;
  };
  for (const file of files) {
    const full = path.join(root, file);
    let text;
    try {
      text = await readFile(full, 'utf8');
    } catch {
      continue;
    }
    if (file.endsWith('.html')) extractHtml(text, add);
    else extractFromJs(text, add);
  }
  for (const s of extra) {
    const val = normText(s);
    if (looksHuman(val)) add(val, false);
  }
  return map;
}

export const UI_FILES = [
  'index.html',
  'js/app.js',
  'js/stats.js',
  'js/render.js',
  'js/labels.js',
  'js/comments.js',
  'js/write.js',
  'js/catalog.js',
  'js/collections.js',
  'js/groups.js',
  'js/search.js',
  'js/router.js',
  'js/store.js',
  'functions/_lib/layout.js',
  'functions/_lib/stats.js',
  'functions/_lib/pages.js',
  'functions/_lib/http.js',
  'functions/api/articles.js',
  'functions/api/comments.js',
  'functions/api/media.js',
  'functions/api/markdown.js',
  'functions/media/[file].js',
];
