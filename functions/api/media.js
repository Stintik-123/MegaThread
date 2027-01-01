// Загрузка картинок для статей и гайдов.
// POST /api/media { dataUrl: "data:image/png;base64,..." } → { ok, url: "/media/<id>.<ext>" }
// Файлы хранятся в D1 (base64) и раздаются функцией /media/<id>.<ext> с вечным кэшем.
// Ограничения: только jpeg/png/webp/gif до 600 КБ, не больше 30 загрузок в час и 120 в сутки с IP.

import { json, fail, hashIp } from '../_lib/http.js';

const MAX_BYTES = 600 * 1024;
const TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function bytesToHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function onRequestPost({ request, env }) {
  let data;
  try {
    data = await request.json();
  } catch {
    return fail(400, 'Некорректный запрос.');
  }

  const m = String(data?.dataUrl || '').match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) return fail(400, 'Поддерживаются только картинки JPEG, PNG, WebP и GIF.');
  const mime = m[1];
  const ext = TYPES[mime];
  const b64 = m[2].replace(/\s+/g, '');

  let bin;
  try {
    bin = atob(b64);
  } catch {
    return fail(400, 'Файл повреждён.');
  }
  const size = bin.length;
  if (!size) return fail(400, 'Пустой файл.');
  if (size > MAX_BYTES) {
    return fail(413, `Картинка больше 600 КБ (${Math.round(size / 1024)} КБ). Сожмите её и попробуйте снова.`);
  }

  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i++) bytes[i] = bin.charCodeAt(i);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const id = bytesToHex(new Uint8Array(digest)).slice(0, 20);
  const url = `/media/${id}.${ext}`;

  try {
    const exists = await env.DB.prepare('SELECT 1 AS ok FROM media WHERE id = ?').bind(id).first();
    if (exists) return json({ ok: true, url, size });

    const ipHash = await hashIp(request, env);
    const now = Date.now();
    const hour = await env.DB.prepare('SELECT COUNT(*) AS n FROM media WHERE ip_hash = ? AND created_at > ?')
      .bind(ipHash, now - 60 * 60 * 1000)
      .first();
    if (hour && hour.n >= 30) {
      return fail(429, 'Слишком много загрузок за час. Попробуйте позже.');
    }
    const day = await env.DB.prepare('SELECT COUNT(*) AS n FROM media WHERE ip_hash = ? AND created_at > ?')
      .bind(ipHash, now - 24 * 60 * 60 * 1000)
      .first();
    if (day && day.n >= 120) {
      return fail(429, 'Дневной лимит загрузок картинок исчерпан. Возвращайтесь завтра.');
    }

    await env.DB.prepare(
      'INSERT OR IGNORE INTO media (id, mime, ext, size, data, created_at, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
      .bind(id, mime, ext, size, b64, now, ipHash)
      .run();
    return json({ ok: true, url, size }, 201);
  } catch (e) {
    return fail(500, 'Не удалось сохранить картинку. Попробуйте позже.');
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
    },
  });
}
