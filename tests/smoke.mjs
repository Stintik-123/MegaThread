/* Автотесты Atlas: поднимает сервер, открывает сайт в headless Chromium
   и проверяет поведение. Запуск: node tests/smoke.mjs */
import { chromium } from 'playwright';
import fs from 'node:fs';
import { onRequest as oldStatsRoute } from '../functions/stats/[[path]].js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listen } from '../scripts/serve.mjs';
import { RESOURCES, CATEGORIES } from '../js/data.js';
import { cleanDesc, usefulNote } from '../js/catalog-text.js';
import { LANGS } from '../js/langs.js';
import { onRequestGet as commentsGet } from '../functions/api/comments.js';
import { renderListingPage, renderArticlePage, renderWritePage } from '../functions/_lib/pages.js';
import { renderStartPage } from '../functions/_lib/start.js';
import { usefulTags } from '../js/catalog.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* Ожидания берём из самого каталога — тесты не расходятся с данными. */
const TOTAL = RESOURCES.length;
const CAT_COUNT = CATEGORIES.length;
const FIRST_CAT = CATEGORIES[0];
const TAGS = new Set(RESOURCES.flatMap((r) => r.tags || []));
const USEFUL = usefulTags();

const results = [];
let failures = 0;

function check(name, condition, detail = '') {
  const ok = Boolean(condition);
  if (!ok) failures++;
  results.push({ name, ok, detail });
  const mark = ok ? '  ok  ' : ' FAIL ';
  console.log(`[${mark}] ${name}${detail && !ok ? ' — ' + detail : ''}`);
}

const { server, port } = await listen(0);
const BASE = `http://127.0.0.1:${port}`;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ru-RU' });
const page = await context.newPage();

const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push('pageerror: ' + err.message));

try {
  /* ---------- 1. главная страница ---------- */
  const res = await page.goto(BASE + '/index.html', { waitUntil: 'networkidle' });
  check('страница отдаёт 200', res.status() === 200, String(res.status()));
  check('заголовок содержит Atlas', (await page.title()).includes('Atlas'));

  /* ---------- 2. счётчики ---------- */
  const heroMeta = (await page.textContent('#hero-meta')).trim();
  check(`в шапке главной ${TOTAL} ссылок`, heroMeta.includes(`${TOTAL} ссылок`), heroMeta);
  check(`в шапке главной ${CAT_COUNT} разделов`, heroMeta.includes(`${CAT_COUNT} разделов`), heroMeta);

  /* ---------- 3. плитка разделов ---------- */
  const cards = await page.$$('.catgrid .catcard');
  check(`${CAT_COUNT} карточек разделов отрисовано`, cards.length === CAT_COUNT, String(cards.length));
  const hasBypassCat = CATEGORIES.some((c) => c.id === 'bypass' || /vpn|обход блокировок/i.test(`${c.title} ${c.desc}`));
  check('раздела VPN и обхода блокировок нет', !hasBypassCat);
  const forbiddenTags = ['VPN', 'обход', 'конфиги', 'DPI'];
  const vpnResources = RESOURCES.filter((r) => {
    const text = `${r.name} ${r.desc} ${r.note || ''}`;
    return (r.tags || []).some((tag) => forbiddenTags.includes(tag)) ||
      /\bvpn\b|впн|обход(?:а|ом)? блокиров|инструмент обхода|\bbypassed\b|прокси-сервер|веб-прокси/i.test(text);
  });
  check('в каталоге не осталось VPN и прокси-ресурсов', vpnResources.length === 0, vpnResources.map((r) => r.name).join(', '));

  /* ---------- 4. сайдбар ---------- */
  const sideLinks = await page.$$eval('#sidebar-cats .sidenav__link', (n) => n.length);
  check(`в сайдбаре ${CAT_COUNT} разделов`, sideLinks === CAT_COUNT, String(sideLinks));
  const sideCounts = await page.$$eval('#sidebar-cats .sidenav__count', (n) => n.length);
  check('у разделов в сайдбаре есть счётчики', sideCounts === CAT_COUNT, String(sideCounts));
  const navLinks = await page.$$eval('.nav .nav__link', (n) => n.map((x) => x.getAttribute('href')));
  check('в шапке есть раздел «Новости» (/blog/)', navLinks.includes('/blog/'), navLinks.join(' '));
  const homeHeroText = (await page.textContent('.hero__sentence')) || '';
  check('на главной нет фразы «без рекламы и аккаунтов»', !/без рекламы|без аккаунтов/i.test(homeHeroText) && !/без рекламы|без аккаунтов/i.test(await page.content()), homeHeroText);
  check('в шапке нет «Избранного»', !navLinks.some((h) => /favorites/.test(h || '')), navLinks.join(' '));
  const sideFav = await page.$$eval('#sidebar .sidenav__link[href="/favorites/"]', (n) => n.length);
  check('«Избранное» переехало в боковое меню', sideFav === 1, String(sideFav));

  /* ---------- 4b. главная в духе FMHY ---------- */
  const heroAvatar = await page.$$eval('.hero--home .hero__avatar img', (n) => n.length);
  check('на главной есть аватар проекта', heroAvatar === 1, String(heroAvatar));
  const heroPills = await page.$$eval('.hero--home .hero__cta .btn--pill', (n) => n.length);
  check('на главной есть кнопки-пилюли разделов', heroPills >= 3, String(heroPills));
  const homeSectionsEarly = await page.$$eval('#view-home .section__head h2', (n) => n.map((x) => x.textContent.trim()));
  check('на главной нет дублирующих блоков', !homeSectionsEarly.some((t) => /Открывается напрямую|Подборки|С чего начать/i.test(t)), homeSectionsEarly.join(' | '));

  /* ---------- 5. весь каталог ---------- */
  await page.goto(BASE + '/index.html#/catalog', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-catalog.is-active', { timeout: 3000 });
  const total = await page.$$eval('#all-list .row', (n) => n.length);
  check('каталог выдаётся порциями по 48', total === 48, String(total));
  check('кнопка «показать ещё» видна', await page.isVisible('#more-btn'));
  await page.click('#more-btn');
  const total2 = await page.$$eval('#all-list .row', (n) => n.length);
  check('после «показать ещё» стало 96', total2 === 96, String(total2));

  /* ---------- 6. обычный поиск в шапке и на главной ---------- */
  await page.goto(BASE + '/index.html', { waitUntil: 'networkidle' });
  check('в шапке на ПК есть обычное поле поиска', await page.isVisible('#header-search-form'));
  check('всплывающей палитры поиска больше нет', (await page.$('#palette')) === null);
  await page.keyboard.press('Control+k');
  const focusedHeader = await page.evaluate(() => document.activeElement.id);
  check('Ctrl+K фокусирует поле поиска в шапке', focusedHeader === 'header-q', focusedHeader);
  await page.fill('#header-q', 'впн');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#view-search.is-active', { timeout: 3000 });
  await page.waitForSelector('#search-list .empty', { timeout: 3000 });
  const vpnHits = await page.$$eval('#search-list .row', (nodes) => nodes.length);
  check('поиск «впн» больше ничего не находит', vpnHits === 0, String(vpnHits));

  await page.goto(BASE + '/index.html', { waitUntil: 'networkidle' });
  await page.fill('#header-q', 'торренты');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#view-search.is-active', { timeout: 3000 });
  await page.waitForSelector('#search-list .row', { timeout: 3000 });
  const hits = await page.$$eval('#search-list .row__name', (nodes) => nodes.map((n) => n.textContent.trim()));
  check('поиск «торренты» что-то находит', hits.length > 0, hits.join(', '));
  check('запрос сохранился в адресе страницы поиска', (await page.evaluate(() => location.search)).includes('q='));

  await page.goto(BASE + '/index.html', { waitUntil: 'networkidle' });
  await page.keyboard.press('/');
  const focusedSlash = await page.evaluate(() => document.activeElement.id);
  check('«/» фокусирует поле поиска в шапке', focusedSlash === 'header-q', focusedSlash);
  const heroFormVisible = await page.isVisible('#hero-search-form');
  check('на главной есть обычная форма поиска', heroFormVisible);

  /* ---------- 9. избранное сохраняется между перезагрузками ---------- */
  await page.goto(BASE + '/index.html#/catalog', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-catalog.is-active', { timeout: 3000 });
  const firstFav = await page.$('#all-list .row .ico[aria-pressed]');
  await firstFav.click();
  await page.waitForTimeout(250);
  const badge = await page.textContent('#fav-badge');
  check('счётчик избранного вырос до 1', badge.trim() === '1', badge);
  await page.reload({ waitUntil: 'networkidle' });
  const badgeAfter = await page.textContent('#fav-badge');
  check('избранное пережило перезагрузку', badgeAfter.trim() === '1', badgeAfter);

  /* ---------- 10. страница избранного ---------- */
  await page.goto(BASE + '/index.html#/favorites', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-favorites.is-active', { timeout: 3000 });
  const favRows = await page.$$eval('#fav-list .row', (n) => n.length);
  check('в избранном одна запись', favRows === 1, String(favRows));

  /* ---------- 11. раздел: докс-список с группами ---------- */
  await page.click('.brand');
  await page.waitForSelector('#view-home.is-active', { timeout: 3000 });
  await page.click(`.catgrid .catcard[href="/catalog/${FIRST_CAT.id}/"]`);
  await page.waitForSelector('#view-category.is-active', { timeout: 3000 });
  const catTitle = await page.textContent('#cat-title');
  check(`открылся раздел «${FIRST_CAT.title}»`, catTitle.trim() === FIRST_CAT.title, catTitle);
  const groups = await page.$$eval('#cat-list .docgroup', (n) => n.length);
  check('раздел разбит на группы', groups >= 2, String(groups));
  const aiItems = await page.$$eval('#cat-list .docitem', (n) => n.length);
  const aiCount = await page.textContent('#cat-count');
  check('все ресурсы раздела попали в список', aiItems === Number(aiCount.trim()), `${aiItems} vs ${aiCount}`);
  const docNames = await page.$$eval('#cat-list .docitem__name', (n) => n.length);
  check('у каждой позиции есть название-ссылка', docNames === aiItems, `${docNames} vs ${aiItems}`);

  /* ---------- 12. deep-link ---------- */
  await page.goto(BASE + '/index.html#/cat/torrents', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-category.is-active', { timeout: 3000 });
  const tTitle = await page.textContent('#cat-title');
  const torrentsCat = CATEGORIES.find((c) => c.id === 'torrents');
  check('deep-link открыл раздел Торренты', tTitle.trim() === (torrentsCat ? torrentsCat.title : 'Торренты'), tTitle);
  const torrentGroups = await page.$$eval('#cat-list .docgroup__title', (n) => n.map((x) => x.textContent.trim()));
  check('в разделе торрентов есть группы', torrentGroups.length >= 2, torrentGroups.join(' | '));

  /* ---------- 13. сортировка ---------- */
  await page.goto(BASE + '/index.html#/catalog', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-catalog.is-active', { timeout: 3000 });
  await page.selectOption('#sort-select', 'name');
  const names = await page.$$eval('#all-list .row__name', (n) => n.map((x) => x.textContent.trim()));
  const bestNames = new Set(RESOURCES.filter((r) => r.best).map((r) => r.name));
  const sorted = [...names].sort(
    (a, b) => Number(bestNames.has(b)) - Number(bestNames.has(a)) || a.localeCompare(b, 'ru')
  );
  check('сортировка по названию работает, лучшие закреплены сверху', JSON.stringify(names) === JSON.stringify(sorted));
  await page.reload({ waitUntil: 'networkidle' });
  const sortAfter = await page.inputValue('#sort-select');
  check('сортировка запомнилась', sortAfter === 'name', sortAfter);

  /* ---------- 14. фильтры пишутся в URL ---------- */
  await page.click('#all-tags .chip');
  await page.waitForTimeout(250);
  const url = page.url();
  check('фильтр записан в URL', url.includes('tags='), url);

  /* ---------- 15. фильтр по метке сужает список ---------- */
  await page.goto(BASE + '/index.html#/catalog', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-catalog.is-active', { timeout: 3000 });
  await page.click('#all-tags .chip--more');
  await page.waitForTimeout(250);
  const vpnChip = await page.$('#all-tags .chip:has-text("VPN")');
  check('в фильтрах каталога нет метки VPN', !vpnChip);
  await page.click('#all-tags .chip:has-text("аниме")');
  await page.waitForTimeout(300);
  const animeCount = await page.$$eval('#all-list .row', (n) => n.length);
  const animeTotal = RESOURCES.filter((r) => (r.tags || []).includes('аниме')).length;
  check(
    'фильтр «аниме» сузил выдачу',
    animeCount > 0 && animeCount === Math.min(animeTotal, 48),
    `${animeCount} при ${animeTotal}`
  );
  const animeRows = await page.$$eval('#all-list .row', (rows) =>
    rows.map((r) => [...r.querySelectorAll('.row__tags .tag')].map((t) => t.textContent.trim()))
  );
  check(
    'в выдаче только аниме-ресурсы',
    animeRows.length > 0 && animeRows.every((tags) => tags.some((t) => t.toLowerCase().includes('аниме'))),
    JSON.stringify(animeRows)
  );

  /* ---------- 16. платформенный фильтр убран, пустые панели скрыты ---------- */
  await page.goto(BASE + '/index.html#/catalog', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-catalog.is-active', { timeout: 3000 });
  const osChips = await page.$$eval('#all-os .chip', (n) => n.length);
  const osHidden = await page.evaluate(() => {
    const el = document.querySelector('#all-os');
    return !el || el.hidden || getComputedStyle(el).display === 'none';
  });
  check('платформенного фильтра нет в интерфейсе', osChips === 0 && osHidden, `${osChips} / ${osHidden}`);

  await page.goto(BASE + '/index.html#/cat/torrents', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-category.is-active', { timeout: 3000 });
  const catToolbarHidden = await page.evaluate(() => {
    const bar = document.querySelector('#view-category .toolbar');
    const tagWrap = document.querySelector('#view-category .tags');
    return { toolbar: !bar || bar.hidden || getComputedStyle(bar).display === 'none', tags: !tagWrap || tagWrap.hidden || tagWrap.children.length === 0 };
  });
  check('в разделе с бесполезными метками панель фильтров скрыта', catToolbarHidden.toolbar && catToolbarHidden.tags, JSON.stringify(catToolbarHidden));
  check('тега «русский» нет в данных каталога', !TAGS.has('русский'), [...TAGS].filter((t) => /рус/i.test(t)).join(', '));

  /* ---------- 17. панель меток свёрнута и раскрывается ---------- */
  await page.goto(BASE + '/index.html#/catalog', { waitUntil: 'networkidle' });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('#view-catalog.is-active', { timeout: 3000 });
  const collapsedChips = await page.$$eval('#all-tags .chip:not(.chip--more)', (n) => n.length);
  check('метки свёрнуты в превью', collapsedChips === 10, String(collapsedChips));
  await page.click('#all-tags .chip--more');
  await page.waitForTimeout(250);
  const expandedChips = await page.$$eval('#all-tags .chip:not(.chip--more)', (n) => n.length);
  const chipIds = await page.$$eval('#all-tags .chip:not(.chip--more)', (n) => n.map((x) => x.getAttribute('data-value')));
  const usefulIds = USEFUL.map((t) => t.id);
  check('метки раскрываются полностью и без бесполезных', expandedChips === USEFUL.length && expandedChips === 16 && usefulIds.every((t) => chipIds.includes(t)) && !chipIds.includes('русский'), `${expandedChips} vs ${USEFUL.length}: ${chipIds.join(', ')}`);

  /* ---------- 18. горячие клавиши ---------- */
  await page.goto(BASE + '/index.html', { waitUntil: 'networkidle' });
  await page.keyboard.press('?');
  await page.waitForSelector('#help-dialog[open]', { timeout: 3000 });
  check('«?» открывает подсказку', await page.isVisible('#help-dialog[open]'));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check('Escape закрывает подсказку', !(await page.isVisible('#help-dialog[open]')));

  /* ---------- 19. тема сохраняется ---------- */
  await page.click('#theme-toggle');
  await page.waitForTimeout(250);
  const theme = await page.getAttribute('html', 'data-theme');
  check('тема переключилась', theme === 'dark' || theme === 'light', String(theme));
  await page.reload({ waitUntil: 'networkidle' });
  const themeAfter = await page.getAttribute('html', 'data-theme');
  check('тема пережила перезагрузку', themeAfter === theme, String(themeAfter));

  /* ---------- 20. недавние ---------- */
  await page.goto(BASE + '/index.html#/catalog', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-catalog.is-active', { timeout: 3000 });
  await page.click('#all-list .row__name');
  await page.waitForSelector('#res-dialog[open]', { timeout: 3000 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  await page.goto(BASE + '/index.html', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-home.is-active', { timeout: 3000 });
  check('блок недавних появился', await page.isVisible('#recent-block'));
  await page.evaluate(() => localStorage.removeItem('atlas:recent'));

  /* ---------- 21. бесполезных статусов доступности больше нет ---------- */
  await page.goto(BASE + '/index.html#/catalog', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-catalog.is-active', { timeout: 3000 });
  const ruBadges = await page.$eval('#all-list', (n) => n.querySelectorAll('.ru, [class*="ru--"]').length);
  check('у строк каталога нет метки доступности', ruBadges === 0, String(ruBadges));
  const rowText = await page.$$eval('#all-list .row', (rows) => rows.slice(0, 12).map((r) => r.textContent));
  check(
    'в строках не осталось «заблокировано / нужно зеркало»',
    rowText.every((t) => !/Заблокирован|Нужно зеркало|Открывается/i.test(t)),
    rowText.find((t) => /Заблокирован|Нужно зеркало|Открывается/i.test(t)) || ''
  );
  await page.goto(BASE + '/index.html#/about', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-about.is-active', { timeout: 3000 });
  const aboutLegend = await page.$eval('#view-about', (n) => /Открывается напрямую|Нужно зеркало|Заблокировано/i.test(n.textContent));
  check('на странице «О проекте» нет легенды статусов', !aboutLegend);

  /* ---------- 22. подборки ---------- */
  await page.click('.nav .nav__link[href="/collections/"]');
  await page.waitForSelector('#view-collections.is-active', { timeout: 3000 });
  const colCards = await page.$$eval('#view-collections .colcard', (n) => n.length);
  check('подборок не меньше семи', colCards >= 7, String(colCards));
  const colTitles = await page.$$eval('#view-collections .colcard__title', (n) => n.map((x) => x.textContent.trim()));
  check('среди подборок нет обхода блокировок', !colTitles.some((t) => /обход блокировок/i.test(t)), colTitles.join(' | '));
  const colItems = await page.$$eval('#view-collections .colcard__list li', (n) => n.length);
  check('в подборках есть ресурсы', colItems > 0, String(colItems));
  const colPinned = await page.$$eval('#view-collections .colcard', (cards) =>
    cards.map((c) => ({
      flags: [...c.querySelectorAll('.colcard__list li')].map((li) => !!li.querySelector('.best-badge')),
    }))
  );
  check(
    'в подборках ресурсы со звёздочкой идут первыми',
    colPinned.length === colCards &&
      colPinned.every((c) => {
        const lastBest = c.flags.lastIndexOf(true);
        const firstPlain = c.flags.indexOf(false);
        return lastBest !== -1 && (firstPlain === -1 || lastBest < firstPlain);
      }),
    JSON.stringify(colPinned.map((c) => c.flags.map(Number).join(''))).slice(0, 240)
  );

  /* ---------- 23. облако меток ---------- */
  await page.goto(BASE + '/index.html#/tags', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-tags.is-active', { timeout: 3000 });
  const cloudItems = await page.$$eval('.tagcloud__item', (n) => n.length);
  check('облако меток отрисовано без бесполезных меток', cloudItems === USEFUL.length && cloudItems === 16, `${cloudItems} vs ${USEFUL.length}`);
  await page.click('.tagcloud__item');
  await page.waitForSelector('#view-search.is-active', { timeout: 3000 });
  const tagResults = await page.$$eval('#search-list .row', (n) => n.length);
  check('переход по метке даёт выборку', tagResults > 0, String(tagResults));

  /* ---------- 24. текстовые страницы ---------- */
  await page.goto(BASE + '/index.html#/about', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-about.is-active', { timeout: 3000 });
  const aboutText = await page.textContent('#view-about');
  check('страница «О проекте» рассказывает про Atlas', /Atlas/.test(aboutText));
  await page.goto(BASE + '/index.html#/rules', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-rules.is-active', { timeout: 3000 });
  const rulesText = await page.textContent('#view-rules');
  check('страница правил не пустая', rulesText.length > 500, String(rulesText.length));

  /* ---------- 25. карточка ресурса со скриншотом ---------- */
  await page.goto(BASE + '/index.html#/catalog', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-catalog.is-active', { timeout: 3000 });
  await page.click('#all-list .row__name');
  await page.waitForSelector('#res-dialog[open]', { timeout: 3000 });
  const cardName = await page.textContent('#res-dialog-title');
  check('в карточке есть название ресурса', Boolean(cardName && cardName.trim()), String(cardName));
  const shotSrc = await page.getAttribute('#res-dialog-body [data-shot]', 'src');
  check('в карточке есть скриншот сайта', Boolean(shotSrc && shotSrc.includes('previews/')), String(shotSrc));
  const cardMeta = await page.textContent('#res-dialog-body .modal__meta');
  check(
    'в карточке есть метки и платформа, но нет статусов доступности',
    /Windows|Android|iOS|macOS|Linux|любая/i.test(cardMeta) && !/Открывается|оговорк|зеркал|Заблокирован/i.test(cardMeta),
    cardMeta.slice(0, 80)
  );
  const cardUrl = await page.getAttribute('#res-dialog-body .modal__actions a', 'href');
  check('в карточке есть ссылка на сайт', Boolean(cardUrl && cardUrl.startsWith('http')), String(cardUrl));

  // закрытие кнопкой
  await page.click('#res-dialog-body [data-close-res]');
  await page.waitForTimeout(250);
  check('карточка закрывается кнопкой', !(await page.isVisible('#res-dialog[open]')));

  // закрытие кликом по фону
  await page.click('#all-list .row__name');
  await page.waitForSelector('#res-dialog[open]', { timeout: 3000 });
  await page.mouse.click(8, 8);
  await page.waitForTimeout(250);
  check('карточка закрывается кликом по фону', !(await page.isVisible('#res-dialog[open]')));

  // закрытие по Esc
  await page.click('#all-list .row__name');
  await page.waitForSelector('#res-dialog[open]', { timeout: 3000 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check('карточка закрывается по Esc', !(await page.isVisible('#res-dialog[open]')));

  /* ---------- 26. статическая версия ---------- */
  const noJsContext = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    javaScriptEnabled: false,
  });
  const noJs = await noJsContext.newPage();
  await noJs.goto(BASE + '/noscript.html', { waitUntil: 'domcontentloaded' });
  const noJsItems = await noJs.$$eval('li', (n) => n.length);
  check(`без JS видно все ${TOTAL} ресурсов`, noJsItems === TOTAL, String(noJsItems));
  const noJsCats = await noJs.$$eval('section', (n) => n.length);
  check(`без JS видно ${CAT_COUNT} категорий`, noJsCats === CAT_COUNT, String(noJsCats));
  const noJsMeta = await noJs.$$eval('li small', (n) =>
    n.filter((x) => x.textContent.trim().length > 0 && !/открывается|оговорк|зеркал|заблокирован/i.test(x.textContent)).length
  );
  check('без JS у каждой ссылки есть метки и платформы', noJsMeta === TOTAL, `${noJsMeta} из ${TOTAL}`);
  await noJsContext.close();

  /* ---------- 27. манифест и иконки ---------- */
  const manifest = await page.evaluate(async (base) => {
    const r = await fetch(base + '/manifest.json');
    return r.json();
  }, BASE);
  check('манифест читается', manifest.name.includes('Atlas'), manifest.name);
  check('в манифесте есть иконки', manifest.icons.length >= 2, String(manifest.icons.length));
  for (const ic of manifest.icons) {
    const ok = await page.evaluate(async (p) => (await fetch(p)).ok, BASE + ic.src);
    check('иконка ' + ic.src + ' доступна', ok);
  }

  /* ---------- 28. нет битых внутренних ссылок ---------- */
  const broken = await page.evaluate(async () => {
    const urls = [...document.querySelectorAll('a[href]')]
      .map((a) => a.getAttribute('href'))
      .filter((h) => h && !h.startsWith('http') && !h.startsWith('#') && /\.[a-z0-9]+(?:[?#]|$)/i.test(h));
    const out = [];
    for (const u of urls) {
      const r = await fetch(u);
      if (!r.ok) out.push(u);
    }
    return out;
  });
  check('внутренние ссылки не битые', broken.length === 0, broken.join(', '));

  /* ---------- 29. консоль чистая ---------- */
  const realErrors = consoleErrors.filter((e) => !/favicon|manifest|sw\.js/i.test(e));
  check('консоль без ошибок', realErrors.length === 0, realErrors.join(' | '));

  /* ---------- 29b. страница поиска ---------- */
  await page.goto(BASE + '/index.html#/search', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-search.is-active', { timeout: 3000 });
  const emptySearch = await page.$$eval('#search-list .row', (n) => n.length);
  check('поиск без запроса не вываливает весь каталог', emptySearch === 0, String(emptySearch));
  await page.fill('#search-q', 'vpn');
  await page.press('#search-q', 'Enter');
  await page.waitForTimeout(300);
  const vpnSearchRows = await page.$$eval('#search-list .row', (n) => n.length);
  check('поиск VPN на странице поиска ничего не находит', vpnSearchRows === 0, String(vpnSearchRows));
  await page.fill('#search-q', 'торренты');
  await page.press('#search-q', 'Enter');
  await page.waitForTimeout(300);
  const searchRows = await page.$$eval('#search-list .row', (n) => n.length);
  check('форма поиска на /search/ ищет по каталогу', searchRows > 0, String(searchRows));
  check('запрос попал в адрес', page.url().includes('q=' + encodeURIComponent('торренты')), page.url());

  /* ---------- 29c. лучшие ресурсы, медиа в новостях, никнейм и список изменений ---------- */
  const bestResources = RESOURCES.filter((r) => r.best);
  const bestPerCat = CATEGORIES.map((c) => RESOURCES.filter((r) => r.cat === c.id && r.best).length);
  check(
    'в каждой категории отмечены лучшие ресурсы',
    bestResources.length === 23 && bestPerCat.every((n) => n === 3 || n === 2),
    `${bestResources.length}: ${bestPerCat.join(',')}`
  );
  await page.goto(BASE + '/index.html#/cat/torrents', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-category.is-active', { timeout: 3000 });
  const bestBadges = await page.$$eval('#cat-list .best-badge', (n) => n.map((x) => x.getAttribute('title')));
  const bestStar = await page.evaluate(() => {
    const b = document.querySelector('#cat-list .best-badge');
    const svg = b?.querySelector('svg');
    const cs = b ? getComputedStyle(b) : null;
    return { exists: Boolean(b), svg: Boolean(svg), text: (b?.textContent || '').trim(), bg: cs?.backgroundColor || '', border: cs?.borderStyle || '' };
  });
  check('значок лучшего — простая жёлтая звезда без плашки', bestStar.exists && bestStar.svg && bestStar.text === '' && (bestStar.bg === 'rgba(0, 0, 0, 0)' || bestStar.bg === 'transparent') && bestStar.border === 'none', JSON.stringify(bestStar));
  check(
    'в строке раздела звёздочка с подписью «Лучший в категории»',
    bestBadges.length === 3 && bestBadges.every((t) => t === 'Лучший в категории'),
    JSON.stringify(bestBadges)
  );
  const bestGroup = await page.evaluate(() => {
    const g = document.querySelector('#cat-list .docgroup');
    return {
      cls: g?.classList.contains('docgroup--best'),
      title: g?.querySelector('.docgroup__title')?.textContent.replace(/\s+/g, ' ').trim() || '',
      items: g?.querySelectorAll('.docitem').length || 0,
      allBest: [...(g?.querySelectorAll('.docitem') || [])].every((i) => !!i.querySelector('.best-badge')),
      pin: !!g?.querySelector('.docgroup__pin'),
      bg: g ? getComputedStyle(g).backgroundColor : '',
      border: g ? getComputedStyle(g).borderTopStyle : '',
    };
  });
  check(
    'в разделе лучшие закреплены первым блоком сверху',
    bestGroup.cls && /Лучшие/.test(bestGroup.title) && bestGroup.items === 3 && bestGroup.allBest && bestGroup.pin && (bestGroup.bg === 'rgba(0, 0, 0, 0)' || bestGroup.bg === 'transparent') && bestGroup.border === 'none',
    JSON.stringify(bestGroup)
  );

  await page.goto(BASE + '/index.html#/catalog', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-catalog.is-active', { timeout: 3000 });
  const catalogRows = await page.$$eval('#all-list .row', (rows) =>
    rows.map((r) => !!r.querySelector('.best-badge'))
  );
  check(
    'в каталоге все лучшие ресурсы закреплены наверху',
    catalogRows.length >= 24 && catalogRows.slice(0, 23).every(Boolean) && !catalogRows[23],
    catalogRows.slice(0, 27).map(Number).join('')
  );

  await page.goto(BASE + '/index.html#/search?q=' + encodeURIComponent('книги'), { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-search.is-active', { timeout: 3000 });
  await page.waitForFunction(() => document.querySelectorAll('#search-list .row').length > 0, { timeout: 5000 });
  const searchPinned = await page.$$eval('#search-list .row', (rows) =>
    rows.map((r) => !!r.querySelector('.best-badge'))
  );
  const firstPlainIdx = searchPinned.indexOf(false);
  check(
    'в поиске лучшие тоже идут первыми',
    searchPinned.includes(true) &&
      (firstPlainIdx === -1 || searchPinned.lastIndexOf(true) < firstPlainIdx),
    searchPinned.map(Number).join('')
  );

  const sampleRow = {
    slug: 'test-media',
    type: 'article',
    title: 'Тестовая статья',
    description: 'Описание',
    author: 'ТихийЕнот42',
    tags: 'r/Ru_Piracy',
    body_md: '![кадр](https://i.redd.it/test.jpg)\n\nhttps://youtu.be/dQw4w9WgXcQ\n\nhttps://example.com/clip.mp4',
    created_at: Date.UTC(2027, 0, 2),
    updated_at: Date.UTC(2027, 0, 2),
  };
  const listingHtml = renderListingPage({ type: 'article', rows: [sampleRow], page: 1, total: 1, q: '' });
  check(
    'в карточке статьи показываются фото и видео',
    /post-card__media/.test(listingHtml) && /<img[^>]+i\.redd\.it\/test\.jpg/.test(listingHtml) &&
      /post-card__play/.test(listingHtml) && /<video[^>]+example\.com\/clip\.mp4/.test(listingHtml),
    listingHtml.slice(0, 260)
  );
  check(
    'в карточке новости нет пометки о переносе из Reddit',
    !/post-card__origin/.test(listingHtml) && !/добавлено в день публикации на Reddit/.test(listingHtml)
  );
  const listingCard = /<a class="post-card__cover"[\s\S]*?<\/a>/.exec(listingHtml)?.[0] || listingHtml;
  check('в списке новостей фото выводится целиком, без обрезки', /post-card__media-item/.test(listingHtml) && /<img/.test(listingHtml));
  const articleHtml = renderArticlePage(sampleRow);
  check(
    'на странице новости нет пометки о переносе из Reddit',
    !/article__origin/.test(articleHtml) && !/добавлен в день публикации на Reddit/.test(articleHtml)
  );
  check(
    'в карточках и на странице новости нет метки «Новость»',
    !/<span class="badge">Новость<\/span>/.test(listingHtml + articleHtml)
  );

  const writeHtml = renderWritePage();
  check(
    'в редакторе поле автора с плейсхолдером «Ваш никнейм» без имени Роман',
    writeHtml.includes('placeholder="Ваш никнейм"') && !writeHtml.includes('Роман'),
    ''
  );
  const writeSource = fs.readFileSync(path.join(ROOT, 'js', 'write.js'), 'utf8');
  check(
    'редактор сам подставляет случайный никнейм автора',
    /function randomNickname\(\)/.test(writeSource) && /els\.author\.value = randomNickname\(\)/.test(writeSource)
  );

  await page.goto(BASE + '/index.html#/changelog', { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-changelog.is-active', { timeout: 3000 });
  const changelogState = await page.evaluate(() => ({
    title: document.title,
    months: [...document.querySelectorAll('#changelog-list .changelog-month')].map((m) => m.querySelector('.changelog-month__title')?.textContent.trim()),
    days: [...document.querySelectorAll('#changelog-list .changelog-day__date')].map((d) => d.textContent.trim()),
    items: document.querySelectorAll('#changelog-list .changelog-day__list li').length,
    hasSidebar: Boolean(document.querySelector('#sidebar .sidenav__link[href="/changelog/"]')),
  }));
  check(
    '«Список изменений» открывается и содержит раздел «Январь 2027» с двумя днями',
    /Список изменений/.test(changelogState.title) && changelogState.months.length === 1 &&
      changelogState.months[0] === 'Январь 2027' && changelogState.days.length === 2 &&
      changelogState.days[0] === '2 января 2027' && changelogState.days[1] === '1 января 2027' &&
      changelogState.items >= 20 && changelogState.hasSidebar,
    JSON.stringify(changelogState)
  );

  /* ---------- 29c2. статья только новость, полные фото ---------- */
  const pagesCss = fs.readFileSync(path.join(ROOT, 'css', 'pages.css'), 'utf8');
  check(
    'фото в списке новостей не обрезаются (contain и без жёсткого aspect-ratio)',
    /\.post-card__media-item img\s*\{[^}]*object-fit:\s*contain/.test(pagesCss) && !/\.post-card__media-item\s*\{[^}]*aspect-ratio/.test(pagesCss),
    (/\.post-card__media-item\s*\{[^}]*\}/.exec(pagesCss) || [''])[0].slice(0, 200)
  );
  const seedSql = fs.readFileSync(path.join(ROOT, 'seed.sql'), 'utf8');
  const articleFiles = fs.readdirSync(path.join(ROOT, 'content', 'articles')).filter((f) => f.endsWith('.md'));
  const articleMds = articleFiles.map((f) => fs.readFileSync(path.join(ROOT, 'content', 'articles', f), 'utf8'));
  check(
    'в «Новостях» остались только 26 собственных постов автора, без гайдов и «Так и живём»',
    articleFiles.length === 26 && !articleFiles.includes('tak-i-zhivem.md') &&
      articleMds.every((md) => /^type: article$/m.test(md) && /^author:.*Stintik_Official/m.test(md)) &&
      !articleMds.some((md) => /^type: guide$/m.test(md)),
    String(articleFiles.length)
  );
  check(
    'приписки о переносе из Reddit убраны из материалов, seed.sql и рендера',
    !/Материал перенесён|добавлен в день публикации|article__origin|post-card__origin/i.test(articleMds.join('\n') + seedSql + listingHtml + articleHtml),
    ''
  );
  check(
    'seed.sql содержит 26 новостей, без «Так и живём», и обновляет тип при синхронизации',
    (seedSql.match(/INSERT INTO articles/g) || []).length === 26 && !/'tak-i-zhivem'/.test(seedSql) && /type = excluded\.type/.test(seedSql),
    String((seedSql.match(/INSERT INTO articles/g) || []).length)
  );
  check(
    'в меню и на главной нет ссылок на удалённый раздел «Гайды»',
    !/href="\/guides\/"/.test(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')) && !/href="\/guides\/"/.test(fs.readFileSync(path.join(ROOT, 'functions', '_lib', 'layout.js'), 'utf8'))
  );

  /* ---------- 29d. раздел «С чего начать» ---------- */
  const startHtml = renderStartPage();
  const homeHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const startSections = ['basics', 'torrents', 'rutracker', 'how-to', 'where', 'content', 'safety', 'troubleshooting', 'glossary', 'faq'];
  check(
    'страница «С чего начать» — полный гайд с разделами, RuTracker, словарём и FAQ',
    /<h1[^>]*>С чего начать<\/h1>/.test(startHtml) &&
      startSections.every((id) => startHtml.includes(`id="${id}"`)) &&
      startHtml.includes('Что такое RuTracker') &&
      startHtml.includes('Как скачать раздачу: пошагово') &&
      startHtml.includes('Словарь терминов') &&
      startHtml.includes('FAQPage') &&
      startHtml.includes('id="copy-start-link"'),
    ''
  );
  check(
    'на странице «С чего начать» есть все 8 категорий и ссылки на лучшие ресурсы',
    CATEGORIES.every((c) => startHtml.includes(`/catalog/${c.id}/`)) &&
      (startHtml.match(/class="start-cat__best"/g) || []).length === CATEGORIES.length &&
      /href="\/start\/"/.test(startHtml)
  );
  check(
    'ссылка «С чего начать» есть в hero, боковом меню и подвале главной',
    (homeHtml.match(/href="\/start\/"/g) || []).length >= 3
  );

  /* ---------- 30. мобильная вёрстка ---------- */
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(BASE + '/index.html', { waitUntil: 'networkidle' });
  check('на мобильном видна кнопка меню', await mobile.isVisible('#burger'));
  const overflow = await mobile.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  check('нет горизонтального скролла на мобильном', overflow <= 1, String(overflow));
  await mobile.click('#burger');
  await mobile.waitForTimeout(350);
  check('сайдбар открывается по кнопке меню', await mobile.evaluate(() => document.body.classList.contains('nav-open')));
  await mobile.close();

  /* ---------- 31. мобильный Atlas: 360px, нижние вкладки, язык ---------- */
  const mobileCtx = await browser.newContext({
    viewport: { width: 360, height: 780 },
    locale: 'ru-RU',
    isMobile: true,
    hasTouch: true,
  });
  const m = await mobileCtx.newPage();
  const mobileErrors = [];
  m.on('console', (msg) => { if (msg.type() === 'error') mobileErrors.push(msg.text()); });
  m.on('pageerror', (err) => mobileErrors.push('pageerror: ' + err.message));
  await m.goto(BASE + '/index.html', { waitUntil: 'networkidle' });

  const mOverflow = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('на 360px нет горизонтального скролла', mOverflow <= 1, String(mOverflow));
  const headerActions = await m.evaluate(() =>
    ['lang-toggle', 'theme-toggle'].map((id) => {
      const node = document.getElementById(id);
      if (!node) return { id, ok: false };
      const r = node.getBoundingClientRect();
      const cs = getComputedStyle(node);
      return { id, ok: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.left >= 0 && r.right <= innerWidth + 0.5 };
    })
  );
  check('на телефоне в шапке видны язык и тема', headerActions.every((a) => a.ok), JSON.stringify(headerActions));
  const mobileHeaderSearch = await m.evaluate(() => {
    const form = document.querySelector('#header-search-form');
    const r = form.getBoundingClientRect();
    return getComputedStyle(form).display === 'none' || r.width === 0;
  });
  check('на телефоне кнопки/поля поиска в верхней части нет', mobileHeaderSearch);
  check('на телефоне поиск есть на главной', await m.isVisible('#hero-search-form'));
  const burgerAlign = await m.evaluate(() => {
    const burger = document.querySelector('#burger');
    const spans = [...burger.querySelectorAll('span')].map((s) => s.getBoundingClientRect());
    const br = burger.getBoundingClientRect();
    const mark = document.querySelector('.brand__mark').getBoundingClientRect();
    return {
      burgerCenter: (br.top + br.bottom) / 2,
      linesCenter: (Math.min(...spans.map((r) => r.top)) + Math.max(...spans.map((r) => r.bottom))) / 2,
      markCenter: (mark.top + mark.bottom) / 2,
      justify: getComputedStyle(burger).justifyContent,
    };
  });
  check(
    'кнопка меню выровнена по центру с аватаркой',
    burgerAlign.justify === 'center' &&
      Math.abs(burgerAlign.linesCenter - burgerAlign.markCenter) <= 0.6 &&
      Math.abs(burgerAlign.burgerCenter - burgerAlign.markCenter) <= 0.6,
    JSON.stringify(burgerAlign)
  );

  const initialAnims = await m.evaluate(() => document.querySelector('#view-home').getAnimations().length);
  check('при первой загрузке экран не дёргается анимацией', initialAnims === 0, String(initialAnims));

  await m.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo(0, 600);
    document.documentElement.style.scrollBehavior = '';
  });
  await m.click('.tabbar__item[href="/catalog/"]');
  await m.waitForSelector('#view-catalog.is-active', { timeout: 3000 });
  const switchInfo = await m.evaluate(async () => {
    const node = document.querySelector('#view-catalog');
    const anim = node.getAnimations()[0] || null;
    const info = anim
      ? {
          duration: anim.effect.getTiming().duration,
          keyframes: anim.effect.getKeyframes().map((k) => ({ opacity: k.opacity, transform: k.transform })),
        }
      : null;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {
      anim: info,
      scrollY: window.scrollY,
      activeTabs: [...document.querySelectorAll('.tabbar__item.is-active')].map((a) => a.getAttribute('href')),
    };
  });
  check(
    'переключение вкладки показывает новый экран лёгкой анимацией',
    Boolean(switchInfo.anim) && switchInfo.anim.duration <= 250 &&
      switchInfo.anim.keyframes.some((k) => String(k.transform || '').includes('translate3d')) &&
      switchInfo.anim.keyframes.every((k) => !k.filter && k.opacity !== undefined),
    JSON.stringify(switchInfo.anim)
  );
  check('переключение вкладки не оставляет старую прокрутку', switchInfo.scrollY === 0, String(switchInfo.scrollY));
  check('активная нижняя вкладка переключается сразу', switchInfo.activeTabs.length === 1 && switchInfo.activeTabs[0] === '/catalog/', switchInfo.activeTabs.join(','));

  const nowRows = await m.$$eval('#all-list .row', (n) => n.length);
  check('каталог по-прежнему показывает первые 48 строк', nowRows === 48, String(nowRows));

  await m.evaluate(() => {
    window.__catalogListChanges = 0;
    const list = document.querySelector('#all-list');
    new MutationObserver((muts) => {
      for (const mut of muts) window.__catalogListChanges += mut.addedNodes.length + mut.removedNodes.length;
    }).observe(list, { childList: true });
  });
  await m.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo(0, 700);
    document.documentElement.style.scrollBehavior = '';
  });
  await m.click('.tabbar__item[href="/"]');
  await m.waitForSelector('#view-home.is-active', { timeout: 3000 });
  const homeSwitch = await m.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { scrollY: window.scrollY, anims: document.querySelector('#view-home').getAnimations().length };
  });
  check('возврат на главную тоже плавный и с начала страницы', homeSwitch.scrollY === 0 && homeSwitch.anims >= 1, JSON.stringify(homeSwitch));

  await m.click('.tabbar__item[href="/catalog/"]');
  await m.waitForSelector('#view-catalog.is-active', { timeout: 3000 });
  await m.waitForTimeout(60);
  const catalogReturn = await m.evaluate(() => ({ changes: window.__catalogListChanges, rows: document.querySelectorAll('#all-list .row').length, scrollY: window.scrollY }));
  check('повторный вход в каталог не перерисовывает список', catalogReturn.changes === 0 && catalogReturn.rows === 48, JSON.stringify(catalogReturn));
  check('повторный вход в каталог открывается с начала', catalogReturn.scrollY === 0, String(catalogReturn.scrollY));

  await m.emulateMedia({ reducedMotion: 'reduce' });
  await m.click('.tabbar__item[href="/"]');
  await m.waitForSelector('#view-home.is-active', { timeout: 3000 });
  await m.click('.tabbar__item[href="/catalog/"]');
  await m.waitForSelector('#view-catalog.is-active', { timeout: 3000 });
  const reducedAnims = await m.evaluate(() => document.querySelector('#view-catalog').getAnimations().length);
  check('при prefers-reduced-motion переключение без анимации', reducedAnims === 0, String(reducedAnims));
  await m.emulateMedia({ reducedMotion: 'no-preference' });

  await m.click('#lang-toggle');
  await m.waitForSelector('#lang-modal:not([hidden])', { timeout: 3000 });
  const mobileLang = await m.evaluate(() => {
    const modal = document.querySelector('#lang-modal');
    const card = modal.querySelector('.lang-modal__card').getBoundingClientRect();
    const title = modal.querySelector('.lang-modal__title');
    const sub = modal.querySelector('.lang-modal__sub');
    const tr = title.getBoundingClientRect();
    const sr = sub.getBoundingClientRect();
    const grid = modal.querySelector('.lang-grid').getBoundingClientRect();
    return {
      popover: modal.classList.contains('lang-modal--popover'),
      ariaModal: modal.getAttribute('aria-modal'),
      bodyLock: document.body.classList.contains('lang-modal-open'),
      subText: sub.textContent.trim(),
      subNext: title.nextElementSibling === sub,
      gap: Math.round(sr.top - tr.bottom),
      gridBelow: grid.top >= sr.bottom,
      cardInside: card.left >= 0 && card.right <= innerWidth + 0.5 && card.top >= 0 && card.bottom <= innerHeight + 0.5,
      oldFoot: modal.querySelectorAll('.lang-modal__foot').length,
      noteCount: modal.querySelectorAll('.lang-modal__note').length,
      hasDescription: /сохранится|выберите язык|статьи и комментарии/i.test(modal.textContent),
    };
  });
  check('на телефоне подпись Interface language стоит сразу под заголовком', mobileLang.subNext && mobileLang.subText === 'Interface language' && mobileLang.gap >= 0 && mobileLang.gap <= 12 && mobileLang.gridBelow, JSON.stringify(mobileLang));
  check('на телефоне язык открывается модальным окном с блокировкой фона', !mobileLang.popover && mobileLang.ariaModal === 'true' && mobileLang.bodyLock && mobileLang.cardInside, JSON.stringify(mobileLang));
  check('описание и старая нижняя подпись языка убраны', mobileLang.oldFoot === 0 && mobileLang.noteCount === 0 && !mobileLang.hasDescription, JSON.stringify(mobileLang));
  await m.click('#lang-modal .lang-modal__close');
  await m.waitForTimeout(60);
  const mobileClosed = await m.evaluate(() => ({ hidden: document.querySelector('#lang-modal').hidden, lock: document.body.classList.contains('lang-modal-open') }));
  check('мобильное окно языка закрывается и снимает блокировку', mobileClosed.hidden && !mobileClosed.lock, JSON.stringify(mobileClosed));

  const mobileRealErrors = mobileErrors.filter((e) => !/favicon|manifest|sw\.js/i.test(e));
  check('на мобильном консоль без ошибок', mobileRealErrors.length === 0, mobileRealErrors.join(' | '));
  await mobileCtx.close();

  /* ---------- 32. язык на ПК: компактное окно у кнопки ---------- */
  await page.goto(BASE + '/index.html', { waitUntil: 'networkidle' });
  await page.click('#lang-toggle');
  await page.waitForSelector('#lang-modal:not([hidden])', { timeout: 3000 });
  const desktopLang = await page.evaluate(() => {
    const modal = document.querySelector('#lang-modal');
    const card = modal.querySelector('.lang-modal__card').getBoundingClientRect();
    const title = modal.querySelector('.lang-modal__title');
    const sub = modal.querySelector('.lang-modal__sub');
    const tr = title.getBoundingClientRect();
    const sr = sub.getBoundingClientRect();
    const backdrop = getComputedStyle(modal.querySelector('.lang-modal__backdrop')).backgroundColor;
    return {
      popover: modal.classList.contains('lang-modal--popover'),
      ariaModal: modal.getAttribute('aria-modal'),
      bodyLock: document.body.classList.contains('lang-modal-open'),
      card: { x: Math.round(card.x), y: Math.round(card.y), w: Math.round(card.width), h: Math.round(card.height), bottom: Math.round(card.bottom), right: Math.round(card.right) },
      gap: Math.round(sr.top - tr.bottom),
      subText: sub.textContent.trim(),
      backdrop,
      noteCount: modal.querySelectorAll('.lang-modal__note').length,
      hasDescription: /сохранится|выберите язык|статьи и комментарии/i.test(modal.textContent),
      vw: innerWidth,
      vh: innerHeight,
    };
  });
  check('на ПК язык открывается компактным окном, а не большим модалом', desktopLang.popover && desktopLang.ariaModal === 'false' && !desktopLang.bodyLock && desktopLang.card.w <= 360 && desktopLang.card.h <= 400, JSON.stringify(desktopLang));
  check('компактное окно языка прижато к правому краю шапки', desktopLang.card.x > desktopLang.vw * 0.55 && desktopLang.card.y < 130 && desktopLang.card.right <= desktopLang.vw && desktopLang.card.bottom < desktopLang.vh * 0.62, JSON.stringify(desktopLang.card));
  check('на ПК окно языка без затемнения экрана и без описания', (desktopLang.backdrop === 'rgba(0, 0, 0, 0)' || desktopLang.backdrop === 'transparent') && desktopLang.noteCount === 0 && !desktopLang.hasDescription, JSON.stringify({ backdrop: desktopLang.backdrop, noteCount: desktopLang.noteCount, desc: desktopLang.hasDescription }));
  check('на ПК подпись Interface language тоже под заголовком', desktopLang.subText === 'Interface language' && desktopLang.gap >= 0 && desktopLang.gap <= 12, String(desktopLang.gap));
  await page.mouse.click(80, 500);
  await page.waitForTimeout(60);
  check('компактное окно языка закрывается кликом снаружи', await page.evaluate(() => document.querySelector('#lang-modal').hidden));
  await page.click('#lang-toggle');
  await page.waitForSelector('#lang-modal:not([hidden])', { timeout: 3000 });
  await page.click('#lang-modal .lang-opt[data-lang-pick="ru"]');
  await page.waitForTimeout(120);
  check('выбор языка закрывает компактное окно', await page.evaluate(() => document.querySelector('#lang-modal').hidden));

  /* ---------- 32b. публичной страницы статистики больше нет ---------- */
  const oldStatsRes = oldStatsRoute({ request: new Request('https://atlas-ru.pages.dev/stats/') });
  check(
    'старый адрес статистики перенаправляет на главную',
    oldStatsRes.status === 301 && oldStatsRes.headers.get('location') === 'https://atlas-ru.pages.dev/',
    oldStatsRes.status + ' ' + oldStatsRes.headers.get('location')
  );

  /* ---------- 33. гостевой книги больше нет ---------- */
  const filesWithoutGuestbook = ['index.html', 'functions/_lib/layout.js', 'functions/_lib/pages.js', 'js/comments.js', 'functions/api/comments.js', 'functions/sitemap.xml.js'];
  const guestbookLeft = filesWithoutGuestbook.filter((file) => /guestbook|гостев/i.test(fs.readFileSync(path.join(ROOT, file), 'utf8')));
  check('гостевая книга убрана из разметки, страниц и API', guestbookLeft.length === 0, guestbookLeft.join(', '));
  const buildSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'build-site.mjs'), 'utf8');
  check('сборка больше не создаёт гостевую книгу', !/renderGuestbookPage|guestbook\/index\.html/.test(buildSrc));
  const gbRedirectsOk = /['"]\/guestbook \/ 301['"]/.test(buildSrc) && /['"]\/guestbook\/ \/ 301['"]/.test(buildSrc);
  check('старые адреса гостевой книги перенаправляются на главную', gbRedirectsOk, gbRedirectsOk ? '' : 'нет редиректов /guestbook и /guestbook/');
  const gbApi = await commentsGet({ request: new Request('http://localhost/api/comments?page=guestbook'), env: {} });
  check('API комментариев отклоняет page=guestbook', gbApi.status === 400, String(gbApi.status));

  /* ---------- 34. переводы: словари и мобильная английская версия ---------- */
  const CYR_RU = /[А-Яа-яЁё]/;
  const i18nCodes = LANGS.filter((l) => l.code !== 'ru').map((l) => l.code);
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const heroSrc = (/<p class="hero__sentence">([\s\S]*?)<\/p>/.exec(indexHtml)?.[1] || '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const requiredI18n = [...new Set([
    heroSrc,
    ...CATEGORIES.flatMap((c) => [c.title, c.desc]),
    ...RESOURCES.flatMap((r) => [cleanDesc(r.desc, r.cat, r.tags || []), usefulNote(r)]).filter(Boolean),
  ])];
  const i18nMalformed = [];
  const i18nMissing = [];
  const i18nCyrLeft = [];
  for (const code of i18nCodes) {
    let data;
    try {
      data = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', `${code}.json`), 'utf8'));
    } catch (err) {
      i18nMalformed.push(`${code}: ${err.message}`);
      continue;
    }
    if (data.lang !== code) i18nMalformed.push(`${code}: lang=${data.lang}`);
    if (Object.keys(data.map || {}).length < 600) i18nMalformed.push(`${code}: map=${Object.keys(data.map || {}).length}`);
    if ((data.patterns || []).length !== 28) i18nMalformed.push(`${code}: patterns=${(data.patterns || []).length}`);
    for (const src of requiredI18n) {
      const val = data.map?.[src] || data.phrases?.[src] || (code === 'uk' ? src : '');
      if (!val) i18nMissing.push(`${code}: ${src.slice(0, 35)}`);
      else if (code !== 'uk' && CYR_RU.test(val)) i18nCyrLeft.push(`${code}: ${val.slice(0, 35)}`);
    }
    if (code !== 'uk') {
      for (const val of Object.values(data.map || {})) {
        if (CYR_RU.test(val)) i18nCyrLeft.push(`${code}: ${String(val).slice(0, 35)}`);
      }
    }
  }
  check(
    'словари всех 28 языков содержат переводы hero и всего каталога',
    i18nCodes.length === 28 && i18nMalformed.length === 0 && i18nMissing.length === 0,
    [...i18nMalformed, ...i18nMissing].slice(0, 6).join(' | ')
  );
  check('в переводах нет русских остатков', i18nCyrLeft.length === 0, i18nCyrLeft.slice(0, 6).join(' | '));

  const i18nCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
  const enPage = await i18nCtx.newPage();
  const i18nErrors = [];
  enPage.on('console', (msg) => { if (msg.type() === 'error') i18nErrors.push(msg.text()); });
  enPage.on('pageerror', (err) => i18nErrors.push('pageerror: ' + err.message));

  await enPage.goto(BASE + '/index.html?lang=en#/catalog', { waitUntil: 'networkidle' });
  await enPage.waitForFunction(
    () => {
      const d = document.querySelector('#all-list .row__desc');
      return Boolean(d && !/[А-Яа-яЁё]/.test(d.textContent));
    },
    { timeout: 5000 }
  );
  const enHome = await enPage.evaluate(() => ({
    hero: document.querySelector('.hero__sentence')?.textContent.trim() || '',
    meta: document.querySelector('#hero-meta')?.textContent.trim() || '',
    catTitle: document.querySelector('.catcard__title')?.textContent.trim() || '',
    catDesc: document.querySelector('.catcard__desc')?.textContent.trim() || '',
    rowDescs: [...document.querySelectorAll('#all-list .row__desc')].slice(0, 12).map((n) => n.textContent.trim()),
    rowCats: [...document.querySelectorAll('#all-list .row__cat')].slice(0, 12).map((n) => n.textContent.trim()),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
  check(
    'на английском переведены описание под hero и счётчики',
    /Pirate collection/.test(enHome.hero) && !CYR_RU.test(enHome.hero) && /links/.test(enHome.meta) && !CYR_RU.test(enHome.meta),
    JSON.stringify({ hero: enHome.hero.slice(0, 60), meta: enHome.meta })
  );
  check(
    'на английском переведены карточки разделов и описания каталога',
    enHome.catTitle && enHome.catDesc && !CYR_RU.test(enHome.catTitle + enHome.catDesc) &&
      enHome.rowDescs.length >= 12 && enHome.rowDescs.every((d) => d && !CYR_RU.test(d)) &&
      enHome.rowCats.every((c) => c && !CYR_RU.test(c)),
    JSON.stringify({ catTitle: enHome.catTitle, firstDesc: enHome.rowDescs[0] })
  );
  check('английская версия на телефоне без горизонтального скролла', enHome.overflow <= 1, String(enHome.overflow));

  await enPage.goto(BASE + '/index.html?lang=en#/cat/torrents', { waitUntil: 'networkidle' });
  await enPage.waitForSelector('#view-category.is-active', { timeout: 3000 });
  await enPage.waitForFunction(
    () => {
      const title = document.querySelector('#cat-title');
      return Boolean(title && !/[А-Яа-яЁё]/.test(title.textContent) && document.querySelector('#cat-list .docitem__desc'));
    },
    { timeout: 5000 }
  );
  const enCategory = await enPage.evaluate(() => ({
    title: document.querySelector('#cat-title')?.textContent.trim() || '',
    desc: document.querySelector('#cat-desc')?.textContent.trim() || '',
    groupTitle: document.querySelector('#cat-list .docgroup__title')?.textContent.trim() || '',
    groupDesc: document.querySelector('#cat-list .docgroup__desc')?.textContent.trim() || '',
    itemDescs: [...document.querySelectorAll('#cat-list .docitem__desc')].slice(0, 12).map((n) => n.textContent.trim()),
  }));
  check(
    'на английском переведены страница раздела, группы и описания ресурсов',
    enCategory.title && enCategory.desc && enCategory.groupTitle && enCategory.groupDesc &&
      !CYR_RU.test([enCategory.title, enCategory.desc, enCategory.groupTitle, enCategory.groupDesc].join(' ')) &&
      enCategory.itemDescs.length >= 12 && enCategory.itemDescs.every((d) => d && !CYR_RU.test(d)),
    JSON.stringify(enCategory).slice(0, 220)
  );

  await enPage.goto(BASE + '/index.html?lang=en#/search?q=books', { waitUntil: 'networkidle' });
  await enPage.waitForSelector('#view-search.is-active', { timeout: 3000 });
  await enPage.waitForFunction(() => document.querySelectorAll('#search-list .row').length > 0, { timeout: 5000 });
  const enSearch = await enPage.evaluate(() => ({
    title: document.querySelector('#search-title')?.textContent.trim() || '',
    rows: document.querySelectorAll('#search-list .row').length,
    descs: [...document.querySelectorAll('#search-list .row__desc')].slice(0, 6).map((n) => n.textContent.trim()),
  }));
  check(
    'английский поиск находит ресурсы по переведённым описаниям',
    enSearch.rows > 0 && /^Results: books$/.test(enSearch.title) &&
      enSearch.descs.length > 0 && enSearch.descs.every((d) => d && !CYR_RU.test(d)),
    JSON.stringify({ title: enSearch.title, rows: enSearch.rows, first: enSearch.descs[0] })
  );

  await enPage.goto(BASE + '/index.html?lang=en#/catalog', { waitUntil: 'networkidle' });
  await enPage.waitForFunction(
    () => {
      const d = document.querySelector('#all-list .row__desc');
      return Boolean(d && !/[А-Яа-яЁё]/.test(d.textContent));
    },
    { timeout: 5000 }
  );
  const beforeSwitch = await enPage.evaluate(() => ({
    desc: document.querySelector('#all-list .row__desc')?.textContent.trim() || '',
    meta: document.querySelector('#hero-meta')?.textContent.trim() || '',
  }));
  await enPage.click('#lang-toggle');
  await enPage.waitForSelector('#lang-modal:not([hidden])', { timeout: 3000 });
  await enPage.click('#lang-modal [data-lang-pick="de"]');
  await enPage.waitForFunction(
    (oldDesc) => {
      const row = document.querySelector('#all-list .row__desc');
      const hero = document.querySelector('.hero__sentence');
      return document.documentElement.lang === 'de' && row && row.textContent.trim() !== oldDesc &&
        !/[А-Яа-яЁё]/.test(row.textContent) && hero && /Piratensammlung/.test(hero.textContent);
    },
    beforeSwitch.desc,
    { timeout: 5000 }
  );
  const deState = await enPage.evaluate(() => ({
    lang: document.documentElement.lang,
    hero: document.querySelector('.hero__sentence')?.textContent.trim() || '',
    meta: document.querySelector('#hero-meta')?.textContent.trim() || '',
    desc: document.querySelector('#all-list .row__desc')?.textContent.trim() || '',
    catDesc: document.querySelector('.catcard__desc')?.textContent.trim() || '',
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
  check(
    'переключение языка обновляет hero, счётчики и описания каталога без перезагрузки',
    deState.lang === 'de' && /Piratensammlung/.test(deState.hero) && !CYR_RU.test(deState.hero) &&
      deState.meta !== beforeSwitch.meta && !CYR_RU.test(deState.meta) &&
      deState.desc !== beforeSwitch.desc && !CYR_RU.test(deState.desc) && !CYR_RU.test(deState.catDesc) &&
      deState.overflow <= 1,
    JSON.stringify(deState).slice(0, 260)
  );
  const i18nRealErrors = i18nErrors.filter((e) => !/favicon|manifest|sw\.js/i.test(e));
  check('на английской версии консоль без ошибок', i18nRealErrors.length === 0, i18nRealErrors.join(' | '));
  await i18nCtx.close();

} catch (err) {
  failures++;
  console.log('[ FAIL ] непойманная ошибка — ' + err.message);
  console.log(err.stack);
} finally {
  await browser.close();
  server.close();
}

const passed = results.filter((r) => r.ok).length;
console.log('\n' + '='.repeat(52));
console.log(`Пройдено: ${passed} из ${results.length}. Провалено: ${failures}`);
console.log('='.repeat(52));

/* Счётчик проверок публикуем наружу: README и sync-numbers.mjs берут
   число отсюда, чтобы оно не расходилось с реальностью. */
try {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  fs.writeFileSync(
    path.join(ROOT, 'scripts', 'test-count.json'),
    JSON.stringify({ count: results.length }, null, 2) + '\n',
    'utf8'
  );
} catch (err) {
  console.log('не удалось сохранить счётчик тестов: ' + err.message);
}

process.exit(failures > 0 ? 1 : 0);
