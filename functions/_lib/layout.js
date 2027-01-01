// Общий каркас страниц Atlas: шапка, подвал, мета-теги, тема.
// Используется и в Cloudflare Pages Functions (SSR статей и списков),
// и в скрипте сборки статических страниц.

export const SITE = {
  name: 'Atlas',
  url: 'https://megathread-ru.pages.dev',
  title: 'Atlas — пиратский сборник трекеров, раздач и зеркал',
  description:
    'Трекеры, раздачи, зеркала и обход блокировок — с честной меткой доступности у каждой ссылки.',
  ogImage: '/icons/og-image.png',
};

export function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Дата в виде «1 января 2027». */
export function formatDateRu(ts) {
  const d = new Date(Number(ts) || Date.now());
  try {
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

const THEME_EARLY = `<script>
/* Тема применяется до первой отрисовки, чтобы не было вспышки светлого фона. */
(function () {
  document.documentElement.classList.add('js');
  try {
    var s = JSON.parse(localStorage.getItem('megathread.v1') || '{}');
    var t = s.theme;
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
    var dark = t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', dark ? '#0e0e11' : '#fafafa');
  } catch (e) {}
})();
</script>
<script>
/* Язык интерфейса определяется до первой отрисовки: ?lang=, память браузера, язык системы. */
(function () {
  var codes = 'ru,en,zh,hi,es,ar,fr,pt,id,ja,ko,de,tr,vi,it,pl,uk,nl,th,fa,he,sv,cs,ro,hu,el,da,fi,no'.split(',');
  var rtl = { ar: 1, fa: 1, he: 1 };
  function norm(v) {
    if (!v) return '';
    var c = String(v).toLowerCase().replace('_', '-').split('-')[0];
    if (c === 'nb' || c === 'nn') c = 'no';
    return codes.indexOf(c) >= 0 ? c : '';
  }
  var lang = '';
  try {
    lang = norm(new URLSearchParams(location.search).get('lang'));
    if (lang) localStorage.setItem('megathread.lang', lang);
    if (!lang) lang = norm(localStorage.getItem('megathread.lang'));
  } catch (e) {}
  if (!lang) {
    var list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (var i = 0; i < list.length && !lang; i++) lang = norm(list[i]);
  }
  if (!lang) lang = 'en';
  document.documentElement.lang = lang;
  document.documentElement.dir = rtl[lang] ? 'rtl' : 'ltr';
})();
</script>`;

const THEME_TOGGLE_SCRIPT = `<script>
(function () {
  var KEY = 'megathread.v1';
  function read() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
  function save(theme) {
    var s = read(); s.theme = theme;
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }
  var btn = document.getElementById('theme-toggle');
  if (btn) btn.addEventListener('click', function () {
    var current = read().theme;
    var systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var effective = current || (systemDark ? 'dark' : 'light');
    var next = effective === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    save(next);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? '#0e0e11' : '#fafafa');
  });
  var burger = document.getElementById('burger');
  var nav = document.getElementById('nav');
  if (burger && nav) burger.addEventListener('click', function () {
    var open = nav.classList.toggle('is-open');
    burger.setAttribute('aria-expanded', String(open));
  });
})();
</script>`;

const SUN = `<svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.6v2.2M12 19.2v2.2M4.2 12H2M22 12h-2.2M6.1 6.1 4.5 4.5M19.5 19.5l-1.6-1.6M17.9 6.1l1.6-1.6M4.5 19.5l1.6-1.6"/></svg>`;
const MOON = `<svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M20 14.2A8.2 8.2 0 0 1 9.8 4a8.4 8.4 0 1 0 10.2 10.2Z"/></svg>`;
const GLOBE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18"/></svg>`;

function navLink(href, label, active) {
  return `<a href="${href}" class="nav__link${active === href ? ' is-active' : ''}">${label}</a>`;
}

/**
 * Полная HTML-страница.
 * @param {object} o
 * @param {string} o.title — <title> и og:title
 * @param {string} o.description
 * @param {string} [o.canonicalPath] — путь от корня сайта, например /blog/slug/
 * @param {string} o.body — HTML внутри <main>
 * @param {string[]} [o.scripts] — модули, подключаемые в конце
 * @param {boolean} [o.noindex]
 * @param {string} [o.active] — активный пункт меню (href)
 * @param {string} [o.ogType]
 * @param {string} [o.extraHead]
 */
export function pageShell(o) {
  const {
    title,
    description,
    canonicalPath = '/',
    body,
    scripts = [],
    noindex = false,
    active = '',
    ogType = 'website',
    ogImage = '',
    extraHead = '',
  } = o;
  const canonical = SITE.url + canonicalPath;
  const ogImageUrl = ogImage || SITE.url + SITE.ogImage;
  // «Ещё» подсвечиваем на страницах, которых нет среди четырёх вкладок нижнего меню
  const tabHrefs = ['/', '/catalog/', '/search/', '/favorites/'];
  const moreActive = Boolean(active) && !tabHrefs.includes(active);

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>${escHtml(title)}</title>
<meta name="description" content="${escHtml(description)}">
${noindex ? '<meta name="robots" content="noindex, nofollow">' : '<meta name="robots" content="index, follow">'}
<meta name="theme-color" content="#fafafa">
<meta name="color-scheme" content="light dark">
<!-- Сайт сам умеет тёмную тему, поэтому Dark Reader не нужен: не даём ему перекрашивать страницу -->
<meta name="darkreader-lock">
<link rel="canonical" href="${escHtml(canonical)}">

<meta property="og:type" content="${escHtml(ogType)}">
<meta property="og:site_name" content="Atlas">
<meta property="og:title" content="${escHtml(title)}">
<meta property="og:description" content="${escHtml(description)}">
<meta property="og:url" content="${escHtml(canonical)}">
<meta property="og:image" content="${escHtml(ogImageUrl)}">
<meta name="twitter:card" content="summary_large_image">

<link rel="manifest" href="/manifest.json?v=2">
<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32x32.png?v=2">
<link rel="icon" type="image/png" sizes="16x16" href="/icons/favicon-16x16.png?v=2">
<link rel="icon" href="/icons/site-avatar.ico?v=2" sizes="any">
<link rel="apple-touch-icon" sizes="180x180" href="/icons/site-avatar-180.png?v=2">
<link rel="stylesheet" href="/css/style.css?v=24">
<link rel="stylesheet" href="/css/pages.css?v=24">
<link rel="stylesheet" href="/css/atlas.css?v=2">
${extraHead}
${THEME_EARLY}
</head>
<body>
<a class="skip-link" href="#main">Перейти к содержимому</a>

<header class="header">
  <div class="header__inner">
    <button class="icon-btn burger" id="burger" type="button" aria-label="Меню" aria-expanded="false" aria-controls="nav">
      <span></span><span></span><span></span>
    </button>
    <a class="brand" href="/">
      <span class="brand__mark" aria-hidden="true"><img class="photo-avatar" src="/icons/RuPiracy.png" alt="" width="128" height="128" decoding="async"></span>
      <span class="brand__name">Atlas</span>
    </a>
    <nav class="nav" id="nav" aria-label="Основная навигация">
      ${navLink('/catalog/', 'Каталог', active)}
      ${navLink('/collections/', 'Подборки', active)}
      ${navLink('/blog/', 'Статьи', active)}
      ${navLink('/guides/', 'Гайды', active)}
      ${navLink('/favorites/', 'Избранное', active)}
    </nav>
    <div class="header__actions">
      <a class="btn btn--quiet btn--sm header__write" href="/write/">Написать</a>
      <button class="icon-btn lang-btn" id="lang-toggle" type="button" aria-label="Сменить язык" title="Сменить язык">${GLOBE}<span class="lang-btn__code" id="lang-code" data-no-i18n>RU</span></button>
      <button class="icon-btn" id="theme-toggle" type="button" aria-label="Сменить тему">${SUN}${MOON}</button>
    </div>
  </div>
</header>

<main id="main" class="page">
  <div class="page__inner">
${body}
  </div>
</main>

<footer class="footer">
  <div class="container footer__inner">
    <div class="footer__brand">
      <span class="brand__mark" aria-hidden="true"><img class="photo-avatar" src="/icons/RuPiracy.png" alt="" width="128" height="128" decoding="async"></span>
      <div>
        <b>Atlas</b>
        <p>Пиратский сборник трекеров, раздач и зеркал. Без аккаунтов и рекламы.</p>
      </div>
    </div>
    <nav class="footer__links" aria-label="Ссылки">
      <a href="/catalog/">Весь каталог</a>
      <a href="/blog/">Статьи</a>
      <a href="/guides/">Гайды</a>
      <a href="/guestbook/">Гостевая</a>
      <a href="/write/">Написать статью</a>
      <a href="/about/">О проекте</a>
      <a href="/rules/">Правила</a>
      <a href="https://github.com/Stintik-123/MegaThread" target="_blank" rel="noopener noreferrer">Исходный код</a>
    </nav>
  </div>
  <p class="footer__note container">
    Каталог ссылок на пиратские ресурсы, трекеры и зеркала. Открыт для всех — его можно дополнять.
  </p>
</footer>

<nav class="tabbar" aria-label="Нижнее меню"><a class="tabbar__item${active === '/' ? ' is-active' : ''}" href="/" data-link><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg><span class="tabbar__label">Главная</span></a><a class="tabbar__item${active === '/catalog/' ? ' is-active' : ''}" href="/catalog/" data-link><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg><span class="tabbar__label">Каталог</span></a><a class="tabbar__item${active === '/search/' ? ' is-active' : ''}" href="/search/" data-link><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span class="tabbar__label">Поиск</span></a><a class="tabbar__item${active === '/favorites/' ? ' is-active' : ''}" href="/favorites/" data-link><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8-4.3-4.1 5.9-.9z"/></svg><span class="tabbar__label">Избранное</span></a><button class="tabbar__item${moreActive ? ' is-active' : ''}" id="tab-more" type="button" aria-label="Ещё разделы"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg><span class="tabbar__label">Ещё</span></button></nav><script>(function(){var m=document.getElementById("tab-more");if(m)m.addEventListener("click",function(){var b=document.getElementById("burger");if(b)b.click();});})();</script>
${THEME_TOGGLE_SCRIPT}
${(scripts.includes('/js/i18n.js') ? scripts : ['/js/i18n.js', ...scripts]).map((src) => `<script type="module" src="${escHtml(src)}"></script>`).join('\n')}
</body>
</html>
`;
}

/** Страница 404. */
export function notFoundPage() {
  return pageShell({
    title: 'Страница не найдена — Atlas',
    description: 'Такой страницы нет. Откройте каталог или поиск по сайту.',
    canonicalPath: '/404.html',
    noindex: true,
    body: `<div class="empty-state">
      <p class="empty-state__code">404</p>
      <h1>Такой страницы нет</h1>
      <p>Возможно, ссылка устарела или в адресе опечатка.</p>
      <p class="empty-state__actions">
        <a class="btn btn--primary" href="/">В каталог</a>
        <a class="btn btn--quiet" href="/blog/">Статьи</a>
      </p>
    </div>`,
  });
}
