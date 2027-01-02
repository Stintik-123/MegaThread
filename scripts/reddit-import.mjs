// Импорт постов r/Ru_Piracy в content/articles/*.md.
// Источник — снимок content/reddit/ru_piracy.json (посты, полученные из ленты сабреддита).
// Reddit не отдаёт JSON серверам GitHub Actions и Cloudflare (403), поэтому снимок
// обновляется вручную из браузера и коммитится в репозиторий.
//
// Запуск: node scripts/reddit-import.mjs

import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { slugify } from '../functions/_lib/markdown.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'content', 'reddit', 'ru_piracy.json');
const outDir = path.join(root, 'content', 'articles');

// Курируемые метаданные: короткий slug, описание для поисковиков и теги.
const META = {
  '1xg7l5c': {
    slug: 'polnyy-gayd-na-piratstvo-dlya-novichkov',
    type: 'guide',
    description: 'С чего начать пиратство: как работают торренты, сиды и личеры, где скачивать игры и фильмы безопасно и что делать, если антивирус ругается на файл.',
    tags: 'гайд, новичкам, торренты, безопасность, пиратство, r/Ru_Piracy',
  },
  '1x9blzu': {
    slug: 'gayd-po-ustanovke-hydralauncher',
    type: 'guide',
    description: 'Пошаговая установка HydraLauncher: где скачать официальное приложение, как добавить источники репаков и найти любую игру.',
    tags: 'гайд, hydralauncher, игры, репаки, лаунчеры, r/Ru_Piracy',
  },
  '1yphcf1': {
    slug: 'annaarchive-prekrashchenie',
    type: 'article',
    description: 'AnnaArchive закрылся: почему проект остановился, сколько данных потеряно и как энтузиасты ещё могут спасти архив с помощью торрентов.',
    tags: 'новости, annaarchive, книги, архивы, торренты, r/Ru_Piracy',
  },
  '1y0a4vs': {
    slug: 'status-dzheylbreyka-ps5',
    type: 'article',
    description: 'Статус джейлбрейка PS5 по прошивкам: что взломано публично, какие эксплойты работают и какие версии пока закрыты.',
    tags: 'новости, ps5, джейлбрейк, консоли, прошивки, r/Ru_Piracy',
  },
  '1y4ix15': {
    slug: 'overdrive-ps5-obnovlenie',
    type: 'article',
    description: 'OverDrive v1.1.2 для PS5: трейлеры игр, отзывы пользователей и Steam, кастомные темы и обновлённый главный экран — что нового в лаунчере.',
    tags: 'новости, ps5, overdrive, лаунчеры, homebrew, r/Ru_Piracy',
  },
  '1ywraph': {
    slug: 'skachivanie-s-mangalib-libs',
    type: 'article',
    description: 'Расширение LibSaver для скачивания тайтлов с MangaLIB, HentaiLIB, SlashLIB, RanobeLIB и AnimeLIB: как устроено и где взять исходники.',
    tags: 'медиа, манга, аниме, расширения, libsaver, r/Ru_Piracy',
  },
  '1y9f9n2': {
    slug: 'gde-iskat-knigi',
    type: 'article',
    description: 'Где искать книги и научную литературу, когда Флибуста не обновляется, а поиск по файлам закрыт: опыт сообщества и советы из комментариев.',
    tags: 'медиа, книги, наука, поиск, r/Ru_Piracy',
  },
  '1yb4aqe': {
    slug: 'google-unlocked-firefox',
    type: 'article',
    description: 'Google Unlocked вышел официальным расширением Firefox: что оно делает, где скачать и почему его не будет в магазине Chrome.',
    tags: 'новости, расширения, firefox, google-unlocked, поиск, r/Ru_Piracy',
  },
  '1yt9f81': {
    slug: 'dzheylbreyk-ps5-14-42-elnino',
    type: 'article',
    description: 'ElNino Autoloader: джейлбрейк PS5 на прошивках 14.00–14.42, запуск прямо с главного экрана консоли и без постоянного подключения к ПК.',
    tags: 'новости, ps5, джейлбрейк, elnino, прошивки, r/Ru_Piracy',
  },
  '1xnmny8': {
    slug: 'helldivers-2-vzlom-torrenty',
    type: 'article',
    description: 'Helldivers 2 вышла на торрентах с офлайн-режимом и кооперативом: как устроен взлом и как играть с друзьями через HellForge и Goldberg.',
    tags: 'новости, игры, helldivers 2, торренты, кооператив, r/Ru_Piracy',
  },
  '1y8c2ok': {
    slug: 'switch-2-vzlom-svodka',
    type: 'article',
    description: 'Короткая сводка по взлому Switch 2: nx2-relink, nx2-flow, LayeredFS в kaiHEN и почему праздник пока только для прошивки 23.0.1.',
    tags: 'новости, nintendo switch 2, взлом, консоли, kaihen, r/Ru_Piracy',
  },
  '1yse4r6': {
    slug: 'vzlyom-proshivki-ps5-14-23',
    type: 'article',
    description: 'Хакеры взломали прошивки PS5 14.22 и 14.23: как работает ElNino, когда адаптируют Kstuff и чего ждать владельцам 14.42.',
    tags: 'новости, ps5, джейлбрейк, elnino, прошивки, r/Ru_Piracy',
  },
  '1yxw93y': {
    slug: 'free-launcher-android-porty',
    type: 'article',
    description: 'Free Launcher — APK, который сам скачивает, распаковывает и обновляет порты Героев 3, NFS, Morrowind, Diablo, Baldur\'s Gate и XCOM 2 на Android.',
    tags: 'новости, android, игры, порты, free-launcher, r/Ru_Piracy',
  },
};

/** Чистит reddit-разметку под наш markdown-рендерер. */
function cleanRedditMd(raw) {
  let s = String(raw || '').replace(/\r\n?/g, '\n');

  // Спойлеры >!текст!< → обычный текст.
  s = s.replace(/>!([\s\S]+?)!</g, '$1');
  // Экранированные подчёркивания в именах файлов → код в бэктиках.
  s = s.replace(/[A-Za-z0-9А-Яа-яЁё.-]+(?:\\_[A-Za-z0-9А-Яа-яЁё.-]+)+/g, (m) => '`' + m.replace(/\\_/g, '_') + '`');
  // Остальные reddit-экранирования.
  s = s.replace(/\\([\\`*{}[\]()#+\-.!>~|])/g, '$1');
  s = s.replace(/\\-/g, '-');
  s = s.replace(/^-:\s*/gm, '- ');

  s = s.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\u00a0/g, ' ');

  // Строки целиком из жирного текста → подзаголовки.
  s = s.split('\n').map((line) => {
    const m = line.match(/^\s*\*\*([^*]{3,90})\*\*\s*$/);
    if (!m) return line;
    const text = m[1].trim();
    if (/[.!?…:]$/.test(text) || /^[-—•]/.test(text)) return line;
    return '### ' + text;
  }).join('\n');

  return s
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function shortTitle(title, max = 64) {
  const t = String(title || '').replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return t.slice(0, max).replace(/\s+\S*$/, '').trimEnd() + '…';
}

function mediaBlock(post) {
  const lines = [];
  const altBase = shortTitle(post.title);
  if (post.video) {
    lines.push(post.video);
  } else if (Array.isArray(post.gallery) && post.gallery.length) {
    post.gallery.forEach((url, i) => {
      lines.push(`![${altBase} — изображение ${i + 1}](${url})`);
    });
  } else {
    const img = post.preview && /^https:\/\//.test(post.preview)
      ? post.preview
      : post.url && /^https:\/\/i\.redd\.it\//.test(post.url)
        ? post.url
        : '';
    if (img) lines.push(`![${altBase}](${img})`);
  }
  return lines.join('\n\n');
}

function firstSentence(text, max = 200) {
  const plain = text.replace(/[*_`>#[\]]/g, '').replace(/\s+/g, ' ').trim();
  const m = plain.match(/^(.{40,180}?[.!?…])(\s|$)/);
  const s = (m ? m[1] : plain.slice(0, max)).trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

function autoTags(post, body) {
  const hay = `${post.title || ''} ${body || ''}`.toLowerCase();
  const tags = ['новости', 'r/Ru_Piracy'];
  const rules = [
    [/ps[45]|playstation|пс[45]|прошивк|джейлбрейк|консол|switch|nintendo|xbox/, 'консоли'],
    [/android|apk|лаунчер/, 'android'],
    [/торрент|трекер|rutracker|раздач/, 'торренты'],
    [/игр|репак|steam|лаунчер/, 'игры'],
    [/книг|libgen|z-library|флибуст|литератур/, 'книги'],
    [/аниме|манг|ранобэ/, 'аниме'],
    [/фильм|сериал|кино|онлайн/, 'кино'],
    [/музык|flac|альбом|трек/, 'музыка'],
    [/расширен|firefox|chrome|браузер|плагин/, 'расширения'],
    [/взлом|хак|эксплойт/, 'взлом'],
  ];
  for (const [re, tag] of rules) {
    if (re.test(hay) && !tags.includes(tag)) tags.push(tag);
  }
  return tags.slice(0, 7).join(', ');
}

/** Читает уже существующие статьи и запоминает slug по reddit_id. */
async function existingRedditSlugs() {
  const map = new Map();
  for (const file of existing) {
    try {
      const raw = await readFile(path.join(outDir, `${file}.md`), 'utf8');
      const m = raw.match(/^reddit_id:\s*(\S+)\s*$/m);
      if (m) map.set(m[1], file);
    } catch {}
  }
  return map;
}

const posts = JSON.parse(await readFile(src, 'utf8'));
const existing = new Set((await readdir(outDir)).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')));
const knownReddit = await existingRedditSlugs();
const usedSlugs = new Set(existing);
for (const meta of Object.values(META)) if (meta.slug) usedSlugs.delete(meta.slug);
const metaSlugs = new Set(Object.values(META).map((m) => m.slug).filter(Boolean));
let written = 0;

for (const post of posts) {
  const meta = META[post.id];
  let baseSlug = meta?.slug || knownReddit.get(post.id) || slugify(post.title) || `reddit-${post.id}`;
  baseSlug = baseSlug.slice(0, 72).replace(/-+$/g, '') || `reddit-${post.id}`;
  let slug = baseSlug;
  if (!meta) {
    if (usedSlugs.has(slug) && knownReddit.get(post.id) !== slug) slug = `${baseSlug.slice(0, 60)}-${post.id}`;
    usedSlugs.add(slug);
  }
  const bodyMd = cleanRedditMd(post.selftext);
  const media = mediaBlock(post);
  const source = `https://www.reddit.com${post.permalink || `/r/Ru_Piracy/comments/${post.id}/`}`;
  const crosspost = post.url && post.url.startsWith('/r/') ? ` Оригинал: [${post.url.split('/')[2] || 'пост'}](https://www.reddit.com${post.url}).` : '';
  const footer = `*Материал перенесён из сообщества [r/Ru_Piracy](${source}) и добавлен в день публикации на Reddit: [оригинальный пост](${source}). Автор — u/${post.author}.${crosspost}*`;

  const description = meta?.description || firstSentence(bodyMd) || `${shortTitle(post.title, 120)} — новость из r/Ru_Piracy.`;
  const tags = meta?.tags || autoTags(post, bodyMd);
  const type = meta?.type || 'article';
  const parts = [media, bodyMd, '---', footer].filter(Boolean);
  const body = parts.join('\n\n');
  const date = new Date(post.created * 1000).toISOString().slice(0, 10);
  const cleanTitle = String(post.title || '').replace(/\s+/g, ' ').trim();

  const md = `---\ntitle: ${cleanTitle}\ndescription: ${description}\ntags: ${tags}\ntype: ${type}\nauthor: u/${post.author} · r/Ru_Piracy\ndate: ${date}\nreddit_id: ${post.id}\nreddit_url: ${source}\n---\n\n${body}\n`;
  const file = path.join(outDir, `${slug}.md`);
  await writeFile(file, md, 'utf8');
  written++;
  console.log(`reddit-import: ${slug}.md ← ${post.id} (${body.length} символов)`);
}

console.log(`reddit-import: готово, ${written} статей в content/articles/`);
