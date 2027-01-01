// Утилиты для API: JSON-ответы, IP, хеширование, проверка админ-ключа.

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  });
}

export function fail(status, message) {
  return json({ ok: false, error: message }, status);
}

export function getIp(request) {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '0.0.0.0'
  );
}

export async function hashIp(request, env) {
  const data = new TextEncoder().encode(`${getIp(request)}|${env.IP_SALT || 'megathread-v1'}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

export function isAdmin(request, env) {
  const key = request.headers.get('x-admin-key') || '';
  return Boolean(env.ADMIN_KEY) && key.length > 0 && key === env.ADMIN_KEY;
}

/** Простая проверка «слишком быстро» по метке времени формы. */
export function isTooFast(ts, minMs = 1500) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return false;
  const delta = Date.now() - n;
  return delta >= 0 && delta < minMs;
}

export function cleanText(value, max) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .trim()
    .slice(0, max);
}
