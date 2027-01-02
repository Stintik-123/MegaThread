// SSR-страница статьи: /blog/<slug>/
import { renderArticlePage, notFoundPage } from '../_lib/pages.js';

export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url);
  if (!url.pathname.endsWith('/')) {
    return Response.redirect(url.origin + url.pathname + '/' + url.search, 301);
  }
  const slug = decodeURIComponent(String(params.slug || '')).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(slug)) {
    return new Response(notFoundPage(), { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
  try {
    const row = await env.DB.prepare(
      "SELECT * FROM articles WHERE slug = ? AND status = 'published'"
    )
      .bind(slug)
      .first();
    if (!row) {
      return new Response(notFoundPage(), { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    // Старые разборы и гайды переехали из /blog/ в /guides/ — сохраняем ссылки.
    if (row.type === 'guide') {
      return Response.redirect(url.origin + '/guides/' + slug + '/' + (url.search || ''), 301);
    }
    return new Response(renderArticlePage(row), {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'public, max-age=60, stale-while-revalidate=300',
      },
    });
  } catch (e) {
    return new Response(notFoundPage(), { status: 500, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
}
