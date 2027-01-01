// API комментариев: гостевая книга, статьи и гайды.
// GET    /api/comments?page=guestbook
// POST   /api/comments { page, author, body }
// DELETE /api/comments?id=...  (заголовок x-admin-key) — для модерации

import { json, fail, hashIp, isAdmin, isTooFast, cleanText } from '../_lib/http.js';

const PAGE_RE = /^(guestbook|(blog|guides)\/[a-z0-9][a-z0-9-]{0,90})$/;

function normalizePage(raw) {
  const page = String(raw || 'guestbook').trim().replace(/\/+$/, '');
  return PAGE_RE.test(page) ? page : null;
}

async function pageExists(env, page) {
  if (page === 'guestbook') return true;
  const [kind, slug] = page.split('/');
  const type = kind === 'guides' ? 'guide' : 'article';
  const row = await env.DB.prepare(
    "SELECT 1 AS ok FROM articles WHERE slug = ? AND type = ? AND status = 'published'"
  )
    .bind(slug, type)
    .first();
  return Boolean(row);
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const page = normalizePage(url.searchParams.get('page'));
  if (!page) return fail(400, 'Неверный раздел для комментариев.');

  try {
    const { results } = await env.DB.prepare(
      "SELECT id, page, author, body, created_at FROM comments WHERE page = ? AND status = 'published' ORDER BY created_at DESC LIMIT 200"
    )
      .bind(page)
      .all();
    return json({ ok: true, page, comments: results || [] });
  } catch (e) {
    return fail(500, 'Не удалось загрузить комментарии.');
  }
}

export async function onRequestPost({ request, env }) {
  let data;
  try {
    data = await request.json();
  } catch {
    return fail(400, 'Некорректный запрос.');
  }

  // Ловушка для ботов: поле website должно оставаться пустым.
  if (cleanText(data.website, 200)) {
    return json({ ok: true, comment: { id: 0, author: 'Аноним', body: '', created_at: Date.now() } }, 201);
  }
  if (isTooFast(data.ts)) return fail(429, 'Слишком быстро. Отправьте ещё раз через пару секунд.');

  const page = normalizePage(data.page);
  if (!page) return fail(400, 'Неверный раздел для комментариев.');

  const author = cleanText(data.author, 40) || 'Аноним';
  const body = cleanText(data.body, 3000);

  if (author.length < 2) return fail(400, 'Имя слишком короткое — минимум 2 символа.');
  if (body.length < 2) return fail(400, 'Комментарий слишком короткий.');
  if (body.length > 3000) return fail(400, 'Комментарий длиннее 3000 символов.');

  try {
    if (!(await pageExists(env, page))) return fail(404, 'Материал не найден — возможно, он удалён.');

    const ipHash = await hashIp(request, env);
    const now = Date.now();

    const recent = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM comments WHERE ip_hash = ? AND created_at > ?'
    )
      .bind(ipHash, now - 10 * 60 * 1000)
      .first();
    if (recent && recent.n >= 5) {
      return fail(429, 'Слишком много комментариев подряд. Подождите 10 минут.');
    }
    const daily = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM comments WHERE ip_hash = ? AND created_at > ?'
    )
      .bind(ipHash, now - 24 * 60 * 60 * 1000)
      .first();
    if (daily && daily.n >= 40) {
      return fail(429, 'Дневной лимит комментариев исчерпан. Попробуйте завтра.');
    }

    const res = await env.DB.prepare(
      'INSERT INTO comments (page, author, body, created_at, status, ip_hash) VALUES (?, ?, ?, ?, ?, ?)'
    )
      .bind(page, author, body, now, 'published', ipHash)
      .run();

    return json(
      {
        ok: true,
        comment: {
          id: res.meta?.last_row_id || 0,
          page,
          author,
          body,
          created_at: now,
        },
      },
      201
    );
  } catch (e) {
    return fail(500, 'Не удалось сохранить комментарий. Попробуйте позже.');
  }
}

export async function onRequestDelete({ request, env }) {
  if (!isAdmin(request, env)) return fail(403, 'Нужен админ-ключ.');

  const url = new URL(request.url);
  const id = Number(url.searchParams.get('id'));
  const page = url.searchParams.get('page');

  try {
    if (Number.isInteger(id) && id > 0) {
      await env.DB.prepare('DELETE FROM comments WHERE id = ?').bind(id).run();
      return json({ ok: true, deleted: { id } });
    }
    if (page && normalizePage(page)) {
      const res = await env.DB.prepare('DELETE FROM comments WHERE page = ?').bind(normalizePage(page)).run();
      return json({ ok: true, deleted: { page, count: res.meta?.changes || 0 } });
    }
    return fail(400, 'Укажите id или page.');
  } catch (e) {
    return fail(500, 'Не удалось удалить комментарии.');
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
      'access-control-allow-headers': 'content-type, x-admin-key',
    },
  });
}
