// Динамический sitemap: статические разделы + все опубликованные статьи и гайды.
import { SITE } from './_lib/layout.js';

const STATIC_PATHS = [
  ['/', 'weekly', '1.0'],
  ['/start/', 'monthly', '0.9'],
  ['/catalog/', 'weekly', '0.9'],
  ['/collections/', 'weekly', '0.8'],
  ['/tags/', 'weekly', '0.6'],
  ['/search/', 'monthly', '0.5'],
  ['/blog/', 'daily', '0.9'],
  ['/guides/', 'daily', '0.9'],
  ['/write/', 'monthly', '0.5'],
  ['/changelog/', 'monthly', '0.4'],
  ['/about/', 'monthly', '0.4'],
  ['/rules/', 'monthly', '0.3'],
];

export async function onRequestGet({ env }) {
  let articles = [];
  try {
    const res = await env.DB.prepare(
      "SELECT slug, type, updated_at, created_at FROM articles WHERE status = 'published' ORDER BY created_at DESC LIMIT 2000"
    ).all();
    articles = res.results || [];
  } catch (e) {
    articles = [];
  }

  const today = new Date().toISOString().slice(0, 10);
  const urls = [];
  for (const [path, freq, prio] of STATIC_PATHS) {
    urls.push(`  <url><loc>${SITE.url}${path}</loc><lastmod>${today}</lastmod><changefreq>${freq}</changefreq><priority>${prio}</priority></url>`);
  }
  for (const a of articles) {
    const path = `${a.type === 'guide' ? '/guides/' : '/blog/'}${a.slug}/`;
    const mod = new Date(a.updated_at || a.created_at).toISOString().slice(0, 10);
    urls.push(`  <url><loc>${SITE.url}${path}</loc><lastmod>${mod}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>`);
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>`;

  return new Response(xml, {
    headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=300' },
  });
}
