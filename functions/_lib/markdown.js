// Минимальный безопасный Markdown → HTML.
// Работает и в Cloudflare Pages Functions, и в Node (сборка/превью).
// Сырой HTML из исходника экранируется: разрешена только markdown-разметка.

function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeUrl(url) {
  const u = String(url || '').trim();
  if (/^https?:\/\//i.test(u) || /^\/(?!\/)/.test(u) || /^#/.test(u)) return u;
  return null;
}

function inline(text) {
  let s = escHtml(text);

  // Код в строке — до остальных правил, чтобы * и _ внутри не трогались.
  const codes = [];
  s = s.replace(/`([^`\n]+)`/g, (_, code) => {
    codes.push(`<code>${code}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });

  // Готовый HTML складываем в плейсхолдеры, чтобы последующие правила
  // не портили атрибуты (адреса часто содержат _ и *).
  const htmls = [];
  const keep = (html) => `\u0001${htmls.push(html) - 1}\u0001`;
  const ext = 'target="_blank" rel="noopener noreferrer"';

  // Картинки ![alt](url "подпись")
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (m, alt, url, title) => {
    const u = safeUrl(url);
    if (!u) return alt;
    const t = title ? ` title="${escHtml(title)}"` : '';
    return keep(
      `<img src="${escHtml(u)}" alt="${escHtml(alt)}"${t} loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    );
  });

  // Ссылки [текст](url)
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, url) => {
    const u = safeUrl(url);
    if (!u) return label;
    const external = /^https?:\/\//i.test(u);
    return keep(`<a href="${escHtml(u)}"${external ? ` ${ext}` : ''}>${label}</a>`);
  });

  // Голые ссылки https://… превращаем в кликабельные (хвостовая пунктуация остаётся текстом).
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<>"']+)/g, (m, pre, raw) => {
    let url = raw;
    let tail = '';
    const tm = url.match(/([.,;:!?]+)$/);
    if (tm) {
      tail = tm[1];
      url = url.slice(0, -tail.length);
    }
    const u = safeUrl(url);
    if (!u) return m;
    return `${pre}${keep(`<a href="${escHtml(u)}" ${ext}>${escHtml(url)}</a>`)}${tail}`;
  });

  // Выделение
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');

  // Вернуть код и готовый HTML
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[Number(i)]);
  s = s.replace(/\u0001(\d+)\u0001/g, (_, i) => htmls[Number(i)]);
  return s;
}

/**
 * Медиа-вставки по ссылке: YouTube, Vimeo, прямые видеофайлы.
 * Возвращает готовый HTML-блок или null, если ссылка не медиа.
 */
export function mediaEmbed(url) {
  const u = String(url || '').trim();
  if (!/^https?:\/\//i.test(u)) return null;
  let m;
  if ((m = u.match(/(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/))) {
    return `<div class="prose__embed"><iframe src="https://www.youtube-nocookie.com/embed/${m[1]}" title="YouTube" loading="lazy" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  }
  if ((m = u.match(/vimeo\.com\/(?:video\/)?(\d{6,12})/))) {
    return `<div class="prose__embed"><iframe src="https://player.vimeo.com/video/${m[1]}" title="Vimeo" loading="lazy" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  }
  if (/^https?:\/\/[^\s]+\.(?:mp4|webm|ogv|mov)(?:[?#][^\s]*)?$/i.test(u)) {
    return `<div class="prose__embed prose__embed--video"><video controls preload="metadata" playsinline src="${escHtml(u)}"></video></div>`;
  }
  return null;
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
}

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

/** Превращает markdown в HTML. */
export function renderMarkdown(md) {
  const lines = String(md || '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const out = [];
  let i = 0;

  const flushParagraph = (buf) => {
    if (!buf.length) return;
    out.push(`<p>${buf.map((l) => inline(l.trim())).join('<br>')}</p>`);
    buf.length = 0;
  };

  let para = [];

  while (i < lines.length) {
    const line = lines[i];

    // Код-блок ```lang
    const fence = line.match(/^\s*```\s*([\w+-]*)\s*$/);
    if (fence) {
      flushParagraph(para);
      const lang = fence[1];
      const code = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        code.push(lines[i]);
        i++;
      }
      i++; // закрывающий fence
      const cls = lang ? ` class="language-${escHtml(lang)}"` : '';
      out.push(`<pre><code${cls}>${escHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    // Пустая строка
    if (!line.trim()) {
      flushParagraph(para);
      i++;
      continue;
    }

    // Картинка отдельной строкой → <figure> с подписью из alt/title.
    const imgLine = line.match(/^\s*!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/);
    if (imgLine) {
      const u = safeUrl(imgLine[2]);
      if (u) {
        flushParagraph(para);
        const alt = imgLine[1] || '';
        const caption = imgLine[3] || '';
        const cap = caption
          ? `<figcaption>${escHtml(caption)}</figcaption>`
          : alt
            ? `<figcaption>${escHtml(alt)}</figcaption>`
            : '';
        out.push(
          `<figure class="prose__figure"><img src="${escHtml(u)}" alt="${escHtml(alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">${cap}</figure>`
        );
        i++;
        continue;
      }
    }

    // Ссылка на YouTube / Vimeo / видеофайл отдельной строкой → встроенный плеер.
    const mediaUrlLine = line.trim();
    if (/^https?:\/\/\S+$/.test(mediaUrlLine)) {
      const embed = mediaEmbed(mediaUrlLine);
      if (embed) {
        flushParagraph(para);
        out.push(embed);
        i++;
        continue;
      }
    }

    // Заголовок
    const h = line.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/);
    if (h) {
      flushParagraph(para);
      const level = h[1].length;
      out.push(`<h${level}>${inline(h[2])}</h${level}>`);
      i++;
      continue;
    }

    // Горизонтальная линия
    if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(line)) {
      flushParagraph(para);
      out.push('<hr>');
      i++;
      continue;
    }

    // Цитата
    if (/^\s*>\s?/.test(line)) {
      flushParagraph(para);
      const quote = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      out.push(`<blockquote><p>${quote.map((l) => inline(l)).join('<br>')}</p></blockquote>`);
      continue;
    }

    // Таблица: строка с | и следующая строка-разделитель
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      flushParagraph(para);
      const head = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      const th = head.map((c) => `<th>${inline(c)}</th>`).join('');
      const tr = rows
        .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`)
        .join('');
      out.push(`<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`);
      continue;
    }

    // Списки (плоские, с поддержкой вложенности отступом)
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      flushParagraph(para);
      const ordered = /^\s*\d+\.\s+/.test(line);
      const startMatch = ordered ? line.match(/^\s*(\d+)\.\s+/) : null;
      const startNum = startMatch ? Number(startMatch[1]) : 1;
      const items = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        const m = lines[i].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
        const depth = Math.min(2, Math.floor(m[1].length / 2));
        items.push(
          `<li${depth ? ` class="li-depth-${depth}"` : ''}>${inline(m[3])}</li>`
        );
        i++;
        // продолжение пункта — строки с отступом без маркера
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
          items[items.length - 1] = items[items.length - 1].replace(/<\/li>$/, `<br>${inline(lines[i].trim())}</li>`);
          i++;
        }
      }
      const tag = ordered ? 'ol' : 'ul';
      const attrs = ordered ? ` class="prose__ol"${startNum > 1 ? ` start="${startNum}"` : ''}` : '';
      out.push(`<${tag}${attrs}>${items.join('')}</${tag}>`);
      continue;
    }

    para.push(line);
    i++;
  }
  flushParagraph(para);

  return out.join('\n');
}

/** Заголовок статьи/гайда для <title> и карточек. */
export function firstHeading(md) {
  const m = String(md || '').match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : '';
}

/** Грубая оценка времени чтения (слов в минуту). */
export function readingMinutes(md) {
  const words = String(md || '').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 180));
}

/** Транслитерация для slug из русского заголовка. */
export function slugify(input) {
  const map = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i',
    й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
    у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '',
    э: 'e', ю: 'yu', я: 'ya',
  };
  return String(input || '')
    .toLowerCase()
    .split('')
    .map((ch) => (ch in map ? map[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}
