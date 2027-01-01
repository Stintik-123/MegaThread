// SSR-список статей: /blog/
import { renderListingPage } from '../_lib/pages.js';
import { pageShell } from '../_lib/layout.js';

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const limit = 20;
  const offset = (page - 1) * limit;
  try {
    const where = ["type = 'article'", "status = 'published'"];
    const binds = [];
    if (q) {
      where.push('search_text LIKE ?');
      const like = `%${q.toLowerCase().replace(/[%_]/g, ' ')}%`;
      binds.push(like);
    }
    const clause = where.join(' AND ');
    const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS n FROM articles WHERE ${clause}`)
      .bind(...binds)
      .first();
    const { results } = await env.DB.prepare(
      `SELECT slug, type, title, description, author, tags, body_md, created_at, updated_at
         FROM articles WHERE ${clause} ORDER BY created_at DESC LIMIT ? OFFSET ?`
    )
      .bind(...binds, limit, offset)
      .all();
    const total = totalRow?.n || 0;
    return new Response(renderListingPage({ type: 'article', rows: results || [], page, total, q }), {
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' },
    });
  } catch (e) {
    return new Response(
      pageShell({
        title: 'Статьи — MegaThread',
        description: 'Статьи MegaThread временно недоступны.',
        canonicalPath: '/blog/',
        noindex: true,
        active: '/blog/',
        body: '<div class="empty-state"><h1>Статьи временно недоступны</h1><p>База данных не отвечает. Загляните чуть позже.</p><p><a class="btn btn--primary" href="/">В каталог</a></p></div>',
      }),
      { status: 500, headers: { 'content-type': 'text/html; charset=utf-8' } }
    );
  }
}
