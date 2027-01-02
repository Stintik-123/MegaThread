// API статей и гайдов.
// Публикация ОТКРЫТАЯ: любой посетитель может опубликовать материал без ключа.
// GET    /api/articles?type=article|guide|all&limit=50&offset=0&q=
// POST   /api/articles { type, title, author, body, description?, tags? }
// DELETE /api/articles?slug=...  (заголовок x-admin-key) — модерация

import { json, fail, hashIp, isAdmin, isTooFast, cleanText } from '../_lib/http.js';
import { slugify } from '../_lib/markdown.js';

const ALLOWED_TYPES = new Set(['article', 'guide']);

function stripMarkdown(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[>*-]\s+/gm, '')
    .replace(/[*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeDescription(desc, body) {
  const d = cleanText(desc, 300);
  if (d) return d;
  const plain = stripMarkdown(body);
  if (plain.length <= 180) return plain;
  const cut = plain.slice(0, 177);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 100 ? cut.slice(0, lastSpace) : cut).trim() + '…';
}

function normalizeTags(raw) {
  const seen = new Set();
  const out = [];
  for (const part of String(raw || '').split(',')) {
    const t = cleanText(part, 30).replace(/^#+/, '').replace(/\s+/g, ' ');
    if (t.length < 2) continue;
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= 8) break;
  }
  return out.join(', ');
}

function publicRow(row) {
  return {
    slug: row.slug,
    type: row.type,
    title: row.title,
    description: row.description,
    author: row.author,
    tags: row.tags,
    created_at: row.created_at,
    updated_at: row.updated_at,
    url: `${row.type === 'guide' ? '/guides/' : '/blog/'}${row.slug}/`,
  };
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const typeParam = url.searchParams.get('type') || 'all';
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50));
  const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
  const q = cleanText(url.searchParams.get('q'), 80);

  try {
    const where = ["status = 'published'"];
    const binds = [];
    if (ALLOWED_TYPES.has(typeParam)) {
      where.push('type = ?');
      binds.push(typeParam);
    }
    if (q) {
      where.push('search_text LIKE ?');
      const like = `%${q.toLowerCase().replace(/[%_]/g, ' ')}%`;
      binds.push(like);
    }
    const { results } = await env.DB.prepare(
      `SELECT slug, type, title, description, author, tags, created_at, updated_at
         FROM articles WHERE ${where.join(' AND ')}
         ORDER BY created_at DESC LIMIT ? OFFSET ?`
    )
      .bind(...binds, limit, offset)
      .all();
    return json({ ok: true, articles: (results || []).map(publicRow) });
  } catch (e) {
    return fail(500, 'Не удалось загрузить материалы.');
  }
}

export async function onRequestPost({ request, env }) {
  let data;
  try {
    data = await request.json();
  } catch {
    return fail(400, 'Некорректный запрос.');
  }

  // Ловушка для ботов.
  if (cleanText(data.website, 200)) {
    return json({ ok: true, slug: 'queued', url: '/' }, 201);
  }
  if (isTooFast(data.ts, 1200)) {
    return fail(429, 'Слишком быстро. Проверьте текст и отправьте ещё раз.');
  }

  if (data.type === 'guide') return fail(400, 'Гайды временно отключены — опубликуйте новость.');
  const type = 'article';
  const title = cleanText(data.title, 140).replace(/\s+/g, ' ');
  const author = cleanText(data.author, 40).replace(/\s+/g, ' ') || 'Аноним';
  const body = cleanText(data.body, 60000);
  const description = makeDescription(data.description, body);
  let tags = normalizeTags(data.tags);
  if (type === 'article') {
    const list = tags ? tags.split(', ') : [];
    if (!list.some((t) => t.toLowerCase() === 'новости')) list.unshift('новости');
    tags = list.slice(0, 8).join(', ');
  }

  if (title.length < 4) return fail(400, 'Заголовок слишком короткий — минимум 4 символа.');
  if (title.length > 140) return fail(400, 'Заголовок длиннее 140 символов.');
  if (author.length < 2) return fail(400, 'Укажите имя автора — минимум 2 символа.');
  if (author.length > 40) return fail(400, 'Имя автора длиннее 40 символов.');
  if (body.length < 80) return fail(400, 'Текст слишком короткий — минимум 80 символов. Расскажите чуть подробнее.');
  if (body.length > 60000) return fail(400, 'Текст длиннее 60 000 символов — разбейте материал на части.');
  if (description.length < 10) return fail(400, 'Добавьте пару предложений описания.');

  // Защита от спама: ограничение частоты по хешу IP.
  const ipHash = await hashIp(request, env);
  const now = Date.now();

  try {
    const recent = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM articles WHERE ip_hash = ? AND created_at > ?'
    )
      .bind(ipHash, now - 10 * 60 * 1000)
      .first();
    if (recent && recent.n >= 2) {
      return fail(429, 'Вы уже опубликовали 2 материала за последние 10 минут. Немного отдохните и попробуйте снова.');
    }
    const daily = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM articles WHERE ip_hash = ? AND created_at > ?'
    )
      .bind(ipHash, now - 24 * 60 * 60 * 1000)
      .first();
    if (daily && daily.n >= 8) {
      return fail(429, 'Дневной лимит публикаций исчерпан. Возвращайтесь завтра.');
    }

    const base = slugify(title).replace(/^[-]+|[-]+$/g, '') || 'material';
    const slugBase = base.slice(0, 60);
    let slug = slugBase;
    for (let i = 2; i <= 60; i++) {
      const exists = await env.DB.prepare('SELECT 1 AS ok FROM articles WHERE slug = ?').bind(slug).first();
      if (!exists) break;
      slug = `${slugBase}-${i}`;
    }

    const searchText = [title, description, tags, body.slice(0, 8000)].join(' ').toLowerCase();

    const res = await env.DB.prepare(
      `INSERT INTO articles (slug, type, title, description, body_md, author, tags, status, created_at, updated_at, ip_hash, search_text)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?, ?)`
    )
      .bind(slug, type, title, description, body, author, tags, now, now, ipHash, searchText)
      .run();

    const baseUrl = type === 'guide' ? '/guides/' : '/blog/';
    return json(
      {
        ok: true,
        id: res.meta?.last_row_id || 0,
        slug,
        type,
        url: `${baseUrl}${slug}/`,
      },
      201
    );
  } catch (e) {
    return fail(500, 'Не удалось опубликовать материал. Попробуйте позже.');
  }
}

export async function onRequestDelete({ request, env }) {
  if (!isAdmin(request, env)) return fail(403, 'Нужен админ-ключ.');

  const url = new URL(request.url);
  const slug = cleanText(url.searchParams.get('slug'), 90).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(slug)) return fail(400, 'Укажите slug материала.');

  try {
    const row = await env.DB.prepare('SELECT type FROM articles WHERE slug = ?').bind(slug).first();
    if (!row) return fail(404, 'Материал не найден.');
    await env.DB.prepare('DELETE FROM articles WHERE slug = ?').bind(slug).run();
    await env.DB.prepare('DELETE FROM comments WHERE page IN (?, ?)')
      .bind(`blog/${slug}`, `guides/${slug}`)
      .run();
    return json({ ok: true, deleted: { slug, type: row.type } });
  } catch (e) {
    return fail(500, 'Не удалось удалить материал.');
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
