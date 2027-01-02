// Клиент страницы /stats/: загружает сводку из /api/stats и рисует карточки, график и топ страниц.
const $ = (id) => document.getElementById(id);
const numFmt = new Intl.NumberFormat('ru-RU');

function fmt(n) {
  return numFmt.format(Number(n) || 0);
}

function dayLabel(day) {
  const [, m, d] = String(day || '').split('-');
  return d && m ? `${d}.${m}` : String(day || '');
}

function renderTotals(totals) {
  const text = (id, v) => {
    const el = $(id);
    if (el) el.textContent = String(v);
  };
  text('stat-today-visitors', fmt(totals?.today?.visitors));
  text('stat-today-views', fmt(totals?.today?.views) + ' просмотров');
  text('stat-week-visitors', fmt(totals?.week?.visitors));
  text('stat-week-views', fmt(totals?.week?.views) + ' просмотров');
  text('stat-month-visitors', fmt(totals?.month?.visitors));
  text('stat-month-views', fmt(totals?.month?.views) + ' просмотров');
  text('stat-all-visitors', fmt(totals?.all?.visitors));
  text('stat-all-views', fmt(totals?.all?.views) + ' просмотров');
}

function renderChart(daily) {
  const chart = $('stats-chart');
  if (!chart) return;
  const rows = Array.isArray(daily) ? daily : [];
  const max = Math.max(1, ...rows.map((d) => Number(d.visitors) || 0));
  chart.innerHTML = rows
    .map((d) => {
      const v = Number(d.visitors) || 0;
      const pct = v > 0 ? Math.max(4, Math.round((v / max) * 100)) : 0;
      return `<div class="stats-bar" title="${dayLabel(d.day)}: ${fmt(v)} посетителей, ${fmt(d.views)} просмотров">
        <span class="stats-bar__value">${fmt(v)}</span>
        <span class="stats-bar__track"><span class="stats-bar__fill" style="height:${pct}%"></span></span>
        <span class="stats-bar__day">${dayLabel(d.day)}</span>
      </div>`;
    })
    .join('');
}

function renderPages(pages) {
  const box = $('stats-pages');
  if (!box) return;
  if (!pages || !pages.length) {
    box.innerHTML = '<p class="stats-empty">Пока нет данных. Загляните чуть позже.</p>';
    return;
  }
  box.innerHTML = `<div class="stats-pages__head"><span>Страница</span><span>Посетители</span><span>Просмотры</span></div>
    ${pages
      .map((p) => {
        const path = String(p.path || '/');
        const safe = path.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        return `<a class="stats-page" href="${safe}"><span class="stats-page__path">${safe}</span><span class="stats-page__num">${fmt(p.visitors)}</span><span class="stats-page__num">${fmt(p.views)}</span></a>`;
      })
      .join('')}`;
}

async function load() {
  const status = $('stats-status');
  try {
    const res = await fetch('/api/stats', { headers: { accept: 'application/json' }, cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data?.ok) throw new Error('bad payload');
    renderTotals(data.totals || {});
    renderChart(data.daily || []);
    renderPages(data.pages || []);
  } catch (e) {
    if (status) status.textContent = 'Не удалось загрузить статистику. Попробуйте обновить страницу чуть позже.';
    const box = $('stats-pages');
    if (box) box.innerHTML = '<p class="stats-empty">Не удалось загрузить статистику. Попробуйте обновить страницу чуть позже.</p>';
    const chart = $('stats-chart');
    if (chart) chart.innerHTML = '<p class="stats-empty">Нет данных.</p>';
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
else load();
