// Серверная оболочка страницы /stats/: сама страница статическая, числа подтягивает /api/stats.
import { pageShell } from './layout.js';

export function renderStatsPage() {
  const body = `<header class="page-head">
    <nav class="crumbs" aria-label="Хлебные крошки"><a href="/">Главная</a> <span aria-hidden="true">/</span> <span>Статистика</span></nav>
    <div class="page-head__text">
      <h1 class="page-head__title">Статистика</h1>
      <p class="page-head__lead">Анонимные посещения Atlas: сколько людей заходит и какие страницы смотрят чаще всего.</p>
    </div>
  </header>

  <section class="stats-grid" id="stats-grid" aria-label="Сводка посещений">
    <article class="stats-card"><span class="stats-card__label">Сегодня · посетители</span><b class="stats-card__value" id="stat-today-visitors">—</b><span class="stats-card__sub" id="stat-today-views">— просмотров</span></article>
    <article class="stats-card"><span class="stats-card__label">За 7 дней · посетители</span><b class="stats-card__value" id="stat-week-visitors">—</b><span class="stats-card__sub" id="stat-week-views">— просмотров</span></article>
    <article class="stats-card"><span class="stats-card__label">За 30 дней · посетители</span><b class="stats-card__value" id="stat-month-visitors">—</b><span class="stats-card__sub" id="stat-month-views">— просмотров</span></article>
    <article class="stats-card"><span class="stats-card__label">За всё время · посетители</span><b class="stats-card__value" id="stat-all-visitors">—</b><span class="stats-card__sub" id="stat-all-views">— просмотров</span></article>
  </section>

  <section class="stats-panel" aria-labelledby="stats-chart-title">
    <div class="stats-panel__head">
      <h2 id="stats-chart-title">Посещения за 14 дней</h2>
      <p class="stats-panel__hint">Уникальные посетители по дням</p>
    </div>
    <div class="stats-chart" id="stats-chart" role="img" aria-label="График посещений за 14 дней"></div>
  </section>

  <section class="stats-panel" aria-labelledby="stats-pages-title">
    <div class="stats-panel__head">
      <h2 id="stats-pages-title">Популярные страницы за 30 дней</h2>
      <p class="stats-panel__hint">Просмотры и уникальные посетители</p>
    </div>
    <div class="stats-pages" id="stats-pages"><p class="stats-empty" id="stats-status">Загружаем статистику…</p></div>
  </section>

  <p class="stats-note">Считаются обезличенные просмотры страниц: без cookie, без профилей и без хранения IP-адреса. Числа обновляются в реальном времени.</p>`;

  return pageShell({
    title: 'Статистика — Atlas',
    description: 'Анонимная статистика посещений Atlas: посетители за сегодня, неделю, месяц и популярные страницы.',
    canonicalPath: '/stats/',
    active: '/stats/',
    body,
    scripts: ['/js/stats.js'],
  });
}
