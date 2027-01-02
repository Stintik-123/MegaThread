// POST /api/visit — анонимный подсчёт просмотра страницы.
// IP не сохраняется: в базу попадает только дневной хеш (IP + соль + день UTC+4).
import { json, fail, getIp } from '../_lib/http.js';
import { dayString, cleanAnalyticsPath } from '../_lib/analytics.js';

function isBot(ua) {
  return /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|telegrambot|whatsapp|discordbot|headless|preview|monitor|uptime|curl|wget/i.test(String(ua || ''));
}

async function visitorHash(request, env, day) {
  const data = new TextEncoder().encode(`${day}|${env.IP_SALT || 'megathread-v1'}|${getIp(request)}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return fail(500, 'База статистики недоступна.');
  const ua = request.headers.get('user-agent') || '';
  if (!ua || isBot(ua)) return json({ ok: true, skipped: true }, 202);

  let data = {};
  try {
    data = await request.json();
  } catch {
    return fail(400, 'Некорректный запрос.');
  }

  const path = cleanAnalyticsPath(data?.path);
  if (path === '/stats/' || path === '/stats') return json({ ok: true, skipped: true }, 202);

  const day = dayString(0);
  const hash = await visitorHash(request, env, day);
  try {
    // Повторные заходы того же посетителя в тот же день увеличивают просмотры,
    // но ограничены, чтобы случайный цикл не раздувал счётчик.
    await env.DB.prepare(
      `INSERT INTO analytics_views (day, visitor_hash, path, views)
       VALUES (?, ?, ?, 1)
       ON CONFLICT(day, visitor_hash, path) DO UPDATE SET views = CASE WHEN views < 100 THEN views + 1 ELSE views END`
    )
      .bind(day, hash, path)
      .run();
    return json({ ok: true }, 202);
  } catch (e) {
    return fail(500, 'Не удалось учесть посещение.');
  }
}

export async function onRequestGet() {
  return fail(405, 'Метод не поддерживается.');
}
