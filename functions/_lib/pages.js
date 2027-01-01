// Серверный рендер публичных страниц: списки статей/гайдов, статья, гайд,
// гостевая книга и страница «Написать». Используется в Functions и сборке.

import { renderMarkdown, readingMinutes } from './markdown.js';
import { pageShell, escHtml, formatDateRu, SITE, notFoundPage } from './layout.js';

export const TYPE_META = {
  article: {
    type: 'article',
    base: '/blog/',
    label: 'Статья',
    listTitle: 'Статьи',
    listLead:
      'Разборы трекеров, раздач, зеркал и обходов блокировок. Статью может написать любой — без регистрации.',
    writeLabel: 'Написать статью',
    writeCta: 'Предложить свою статью',
  },
  guide: {
    type: 'guide',
    base: '/guides/',
    label: 'Гайд',
    listTitle: 'Гайды',
    listLead:
      'Пошаговые инструкции: как скачивать раздачи, обходить блокировки, проверять зеркала и не попасть на фейки.',
    writeLabel: 'Написать гайд',
    writeCta: 'Предложить свой гайд',
  },
};

export function typeMeta(type) {
  return TYPE_META[type] || TYPE_META.article;
}

/** Первая картинка материала: для og:image и превью в соцсетях. */
function firstImage(md) {
  const m = String(md || '').match(/!\[[^\]]*\]\(([^)\s]+)/);
  if (!m) return '';
  const u = m[1].trim();
  if (/^https?:\/\//i.test(u)) return u;
  if (/^\/(?!\/)/.test(u)) return SITE.url + u;
  return '';
}

function parseTags(tags) {
  return String(tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 8);
}

function tagsHtml(tags) {
  const list = parseTags(tags);
  if (!list.length) return '';
  return `<ul class="tags">${list.map((t) => `<li class="tag">#${escHtml(t)}</li>`).join('')}</ul>`;
}

/** Карточка статьи для списков. */
export function articleCardHtml(row) {
  const meta = typeMeta(row.type);
  const url = `${meta.base}${row.slug}/`;
  return `<article class="post-card" data-type="${escHtml(row.type)}">
    <p class="post-card__meta">
      <span class="badge">${escHtml(meta.label)}</span>
      <time datetime="${new Date(row.created_at).toISOString()}">${escHtml(formatDateRu(row.created_at))}</time>
      <span>· ${escHtml(row.author)}</span>
      <span>· ${readingMinutes(row.body_md)} мин</span>
    </p>
    <h2 class="post-card__title"><a href="${url}">${escHtml(row.title)}</a></h2>
    ${row.description ? `<p class="post-card__desc">${escHtml(row.description)}</p>` : ''}
    <p class="post-card__more"><a class="post-card__link" href="${url}">Читать ${row.type === 'guide' ? 'гайд' : 'статью'} →</a></p>
  </article>`;
}

/** Страница списка: /blog/ или /guides/. */
export function renderListingPage({ type, rows, page = 1, total = 0, q = '' }) {
  const meta = typeMeta(type);
  const pages = Math.max(1, Math.ceil(total / 20));
  const cards = rows.length
    ? rows.map(articleCardHtml).join('\n')
    : `<div class="empty-state empty-state--sm"><p>Пока пусто. ${q ? 'По запросу ничего не нашлось — попробуйте другие слова.' : `Станьте первым: ${meta.writeCta.toLowerCase()}.`}</p></div>`;

  const qs = (p) => {
    const sp = new URLSearchParams();
    if (q) sp.set('q', q);
    if (p > 1) sp.set('page', String(p));
    const s = sp.toString();
    return meta.base + (s ? `?${s}` : '');
  };

  const pager =
    pages > 1
      ? `<nav class="pager" aria-label="Страницы">
      ${page > 1 ? `<a class="btn btn--quiet btn--sm" href="${escHtml(qs(page - 1))}">← Новее</a>` : '<span></span>'}
      <span class="pager__info">Стр. ${page} из ${pages}</span>
      ${page < pages ? `<a class="btn btn--quiet btn--sm" href="${escHtml(qs(page + 1))}">Старее →</a>` : '<span></span>'}
    </nav>`
      : '';

  const body = `<header class="page-head">
    <nav class="crumbs" aria-label="Хлебные крошки"><a href="/">Главная</a> <span aria-hidden="true">/</span> <span>${escHtml(meta.listTitle)}</span></nav>
    <h1 class="page-head__title">${escHtml(meta.listTitle)}</h1>
    <p class="page-head__lead">${escHtml(meta.listLead)}</p>
    <div class="page-head__actions">
      <a class="btn btn--primary" href="/write/?type=${type}">${escHtml(meta.writeLabel)}</a>
      <span class="page-head__count">${total} ${plural(total, ['материал', 'материала', 'материалов'])}</span>
    </div>
    <form class="search-form" method="get" action="${meta.base}" role="search">
      <label class="visually-hidden" for="q">Поиск по разделу</label>
      <input class="input" id="q" name="q" type="search" value="${escHtml(q)}" placeholder="Поиск по ${meta.listTitle.toLowerCase()}…" autocomplete="off">
      <button class="btn btn--quiet" type="submit">Найти</button>
    </form>
  </header>
  <div class="post-list">
${cards}
  </div>
  ${pager}`;

  return pageShell({
    title: `${meta.listTitle} — MegaThread`,
    description: meta.listLead,
    canonicalPath: meta.base + (page > 1 ? `?page=${page}` : ''),
    body,
    active: meta.base,
  });
}

function plural(n, forms) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

function articleJsonLd(row, url) {
  const iso = new Date(row.created_at).toISOString();
  const data = {
    '@context': 'https://schema.org',
    '@type': row.type === 'guide' ? 'HowTo' : 'Article',
    headline: row.title,
    description: row.description || row.title,
    datePublished: iso,
    dateModified: new Date(row.updated_at || row.created_at).toISOString(),
    inLanguage: 'ru',
    author: { '@type': 'Person', name: row.author },
    publisher: { '@type': 'Organization', name: 'MegaThread', url: SITE.url },
    mainEntityOfPage: url,
    image: SITE.url + SITE.ogImage,
  };
  if (row.type === 'guide') {
    data.step = [{ '@type': 'HowToStep', text: row.description || row.title }];
  }
  // Безопасное встраивание JSON в <script>
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

/** Страница статьи или гайда. */
export function renderArticlePage(row) {
  const meta = typeMeta(row.type);
  const url = `${SITE.url}${meta.base}${row.slug}/`;
  const pageKey = `${row.type === 'guide' ? 'guides' : 'blog'}/${row.slug}`;
  const iso = new Date(row.created_at).toISOString();
  const minutes = readingMinutes(row.body_md);
  const description = row.description || row.title;

  const body = `<nav class="crumbs" aria-label="Хлебные крошки">
    <a href="/">Главная</a> <span aria-hidden="true">/</span>
    <a href="${meta.base}">${escHtml(meta.listTitle)}</a> <span aria-hidden="true">/</span>
    <span>${escHtml(row.title)}</span>
  </nav>

  <article class="article" data-type="${escHtml(row.type)}">
    <header class="article__head">
      <span class="badge">${escHtml(meta.label)}</span>
      <h1 class="article__title">${escHtml(row.title)}</h1>
      ${row.description ? `<p class="article__lead">${escHtml(row.description)}</p>` : ''}
      <p class="article__meta">
        <span class="article__author">${escHtml(row.author)}</span>
        <span>·</span>
        <time datetime="${iso}">${escHtml(formatDateRu(row.created_at))}</time>
        <span>·</span>
        <span>${minutes} ${plural(minutes, ['минута', 'минуты', 'минут'])} чтения</span>
      </p>
      ${tagsHtml(row.tags)}
    </header>
    <div class="prose">
${renderMarkdown(row.body_md)}
    </div>
    <footer class="article__foot">
      <a class="btn btn--quiet" href="${meta.base}">← Все ${meta.listTitle.toLowerCase()}</a>
      <a class="btn btn--primary" href="/write/?type=${row.type}">${escHtml(meta.writeLabel)}</a>
    </footer>
  </article>

  <section class="comments" data-comments="${escHtml(pageKey)}" id="comments" aria-label="Комментарии">
    <h2 class="comments__title">Комментарии</h2>
    <div class="comments__root" data-comments-root>
      <p class="comments__loading">Загружаем комментарии…</p>
    </div>
  </section>

  <script type="application/ld+json">${articleJsonLd(row, url)}</script>`;

  return pageShell({
    title: `${row.title} — ${meta.listTitle} MegaThread`,
    description,
    canonicalPath: `${meta.base}${row.slug}/`,
    ogType: 'article',
    ogImage: firstImage(row.body_md),
    active: meta.base,
    body,
    scripts: ['/js/comments.js'],
    extraHead: `<meta property="article:published_time" content="${iso}">
<meta property="article:author" content="${escHtml(row.author)}">`,
  });
}

/** Страница «Написать статью / гайд» — открытая публикация без ключа. */
export function renderWritePage(initialType = 'article') {
  const t = TYPE_META[initialType] ? initialType : 'article';
  const body = `<header class="page-head page-head--compact">
    <nav class="crumbs" aria-label="Хлебные крошки"><a href="/">Главная</a> <span aria-hidden="true">/</span> <span>Написать</span></nav>
    <h1 class="page-head__title">Написать статью или гайд</h1>
    <p class="page-head__lead">Публикация открытая: регистрация и админ-ключ не нужны. Материал сразу появится в блоге и попадёт в поисковики. Пишите по-русски, оформляйте заголовки и списки — редактор понимает Markdown.</p>
  </header>

  <div class="notice">
    <b>Коротко о правилах:</b> без спама, рекламы и ссылок на вирусы; не публикуйте чужие персональные данные. Материалы с нарушениями скрываются модератором.
  </div>

  <form class="editor" id="article-form" novalidate>
    <div class="editor__row">
      <label class="field field--grow">
        <span class="field__label">Раздел</span>
        <select class="input" name="type" id="article-type">
          <option value="article"${t === 'article' ? ' selected' : ''}>Статья в блог (/blog/)</option>
          <option value="guide"${t === 'guide' ? ' selected' : ''}>Гайд (/guides/)</option>
        </select>
      </label>
      <label class="field field--grow">
        <span class="field__label">Автор (ник)</span>
        <input class="input" name="author" type="text" maxlength="40" placeholder="Например: Роман" required>
      </label>
    </div>

    <label class="field">
      <span class="field__label">Заголовок</span>
      <input class="input" name="title" type="text" maxlength="140" minlength="4" placeholder="О чём материал? Одно предложение" required>
    </label>

    <label class="field">
      <span class="field__label">Краткое описание <small>(необязательно, покажется в списке и в поисковой выдаче)</small></span>
      <input class="input" name="description" type="text" maxlength="300" placeholder="1–2 предложения: зачем читать">
    </label>

    <label class="field">
      <span class="field__label">Теги <small>(необязательно, через запятую)</small></span>
      <input class="input" name="tags" type="text" maxlength="120" placeholder="трекеры, зеркала, обход блокировок">
    </label>

    <label class="field">
      <span class="field__label">Текст материала <small>(Markdown: <code>## Заголовок</code>, <code>- список</code>, <code>**жирный**</code>, <code>[ссылка](https://…)</code>, <code>![подпись](https://…)</code>)</small></span>
      <div class="editor__tools" role="toolbar" aria-label="Вставить медиа">
        <label class="btn btn--quiet btn--sm editor__upload">
          Загрузить фото
          <input type="file" id="article-image-file" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
        </label>
        <button class="btn btn--quiet btn--sm" type="button" id="article-image-url">Фото по ссылке</button>
        <button class="btn btn--quiet btn--sm" type="button" id="article-video-url">Видео YouTube / Vimeo</button>
        <span class="editor__tools-hint">Фото до 600 КБ или ссылкой; ссылка на YouTube, Vimeo или видеофайл отдельной строкой станет плеером.</span>
      </div>
      <textarea class="input textarea editor__body" name="body" id="article-body" rows="18" minlength="80" maxlength="60000" placeholder="## С чего начать&#10;&#10;Расскажите по шагам…" required></textarea>
    </label>

    <label class="field field--hp" aria-hidden="true">
      Website
      <input name="website" type="text" tabindex="-1" autocomplete="off">
    </label>

    <div class="editor__actions">
      <button class="btn btn--primary" type="submit" id="article-submit">Опубликовать</button>
      <button class="btn btn--quiet" type="button" id="article-preview-btn">Предпросмотр</button>
      <span class="editor__status" id="article-status" role="status" aria-live="polite"></span>
    </div>
    <div class="editor__preview prose" id="article-preview" hidden></div>
  </form>`;

  return pageShell({
    title: 'Написать статью или гайд — MegaThread',
    description: 'Напишите статью или гайд для MegaThread без регистрации: публикация открытая, материалы индексируются поисковиками.',
    canonicalPath: '/write/',
    active: '/write/',
    body,
    scripts: ['/js/write.js'],
  });
}

/** Гостевая книга. */
export function renderGuestbookPage() {
  const body = `<header class="page-head page-head--compact">
    <nav class="crumbs" aria-label="Хлебные крошки"><a href="/">Главная</a> <span aria-hidden="true">/</span> <span>Гостевая</span></nav>
    <h1 class="page-head__title">Гостевая книга</h1>
    <p class="page-head__lead">Оставьте отзыв, предложите трекер или задайте вопрос. Без регистрации: имя и текст, всё как есть.</p>
  </header>
  <section class="comments" data-comments="guestbook" aria-label="Гостевая книга">
    <div class="comments__root" data-comments-root>
      <p class="comments__loading">Загружаем записи…</p>
    </div>
  </section>`;

  return pageShell({
    title: 'Гостевая книга — MegaThread',
    description: 'Отзывы, вопросы и предложения по каталогу MegaThread. Пишите без регистрации.',
    canonicalPath: '/guestbook/',
    active: '/guestbook/',
    body,
    scripts: ['/js/comments.js'],
  });
}

export { notFoundPage };
