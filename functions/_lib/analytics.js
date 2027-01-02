// Общие помощники анонимной статистики: день по Самаре (UTC+4) и безопасный путь.
const DAY_MS = 24 * 60 * 60 * 1000;
const UTC_OFFSET_MS = 4 * 60 * 60 * 1000;

export function dayString(offsetDays = 0) {
  return new Date(Date.now() + UTC_OFFSET_MS + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

export function cleanAnalyticsPath(raw) {
  let p = String(raw ?? '')
    .replace(/[\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 300)
    .split('?')[0]
    .split('#')[0];
  if (!p.startsWith('/')) p = '/' + p.replace(/^\/+/, '');
  p = p.replace(/\/index\.html$/i, '/').replace(/\/{2,}/g, '/');
  if (!p.startsWith('/') || p.startsWith('/api/') || p.startsWith('/media/')) return '/';
  return p.slice(0, 160) || '/';
}
