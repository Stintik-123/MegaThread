// GET /api/stats — публичная сводка анонимной статистики Atlas.
import { json, fail } from '../_lib/http.js';
import { dayString } from '../_lib/analytics.js';

export async function onRequestGet({ env }) {
  if (!env.DB) return fail(500, 'База статистики недоступна.');
  const today = dayString(0);
  const weekStart = dayString(-6);
  const monthStart = dayString(-29);
  const chartStart = dayString(-13);

  try {
    const month = await env.DB.prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN day = ? THEN views ELSE 0 END), 0) AS today_views,
         COUNT(DISTINCT CASE WHEN day = ? THEN visitor_hash END) AS today_visitors,
         COALESCE(SUM(CASE WHEN day >= ? THEN views ELSE 0 END), 0) AS week_views,
         COUNT(DISTINCT CASE WHEN day >= ? THEN visitor_hash END) AS week_visitors,
         COALESCE(SUM(views), 0) AS month_views,
         COUNT(DISTINCT visitor_hash) AS month_visitors
       FROM analytics_views WHERE day >= ?`
    )
      .bind(today, today, weekStart, weekStart, monthStart)
      .first();
    const all = await env.DB.prepare(
      `SELECT COALESCE(SUM(views), 0) AS views, COUNT(DISTINCT visitor_hash) AS visitors
       FROM analytics_views`
    ).first();

    const { results: dailyRows } = await env.DB.prepare(
      `SELECT day, COUNT(DISTINCT visitor_hash) AS visitors, SUM(views) AS views
       FROM analytics_views WHERE day >= ? GROUP BY day ORDER BY day ASC`
    )
      .bind(chartStart)
      .all();
    const byDay = new Map((dailyRows || []).map((r) => [r.day, { visitors: Number(r.visitors) || 0, views: Number(r.views) || 0 }]));
    const daily = [];
    for (let i = 13; i >= 0; i--) {
      const day = dayString(-i);
      const item = byDay.get(day) || { visitors: 0, views: 0 };
      daily.push({ day, visitors: item.visitors, views: item.views });
    }

    const { results: pages } = await env.DB.prepare(
      `SELECT path, COUNT(DISTINCT visitor_hash) AS visitors, SUM(views) AS views
       FROM analytics_views WHERE day >= ?
       GROUP BY path ORDER BY views DESC, path ASC LIMIT 15`
    )
      .bind(monthStart)
      .all();

    const num = (v) => Number(v) || 0;
    return json({
      ok: true,
      day: today,
      totals: {
        today: { visitors: num(month?.today_visitors), views: num(month?.today_views) },
        week: { visitors: num(month?.week_visitors), views: num(month?.week_views) },
        month: { visitors: num(month?.month_visitors), views: num(month?.month_views) },
        all: { visitors: num(all?.visitors), views: num(all?.views) },
      },
      daily,
      pages: (pages || []).map((p) => ({
        path: p.path,
        visitors: num(p.visitors),
        views: num(p.views),
      })),
    });
  } catch (e) {
    return fail(500, 'Не удалось получить статистику.');
  }
}
