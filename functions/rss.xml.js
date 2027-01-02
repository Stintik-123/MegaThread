// RSS-лента статей и гайдов: /rss.xml
import { SITE, escHtml, formatDateRu } from './_lib/layout.js';

export async function onRequestGet({ env }) {
  let rows = [];
  try {
    const res = await env.DB.prepare(
      "SELECT slug, type, title, description, author, created_at FROM articles WHERE status = 'published' ORDER BY created_at DESC LIMIT 50"
    ).all();
    rows = res.results || [];
  } catch (e) {
    rows = [];
  }

  const items = rows
    .map((r) => {
      const link = `${SITE.url}${r.type === 'guide' ? '/guides/' : '/blog/'}${r.slug}/`;
      return `    <item>
      <title>${escHtml(r.title)}</title>
      <link>${escHtml(link)}</link>
      <guid isPermaLink="true">${escHtml(link)}</guid>
      <pubDate>${new Date(r.created_at).toUTCString()}</pubDate>
      <dc:creator>${escHtml(r.author)}</dc:creator>
      <category>${r.type === 'guide' ? 'Гайд' : 'Новость'}</category>
      <description>${escHtml(r.description || r.title)}</description>
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${escHtml(SITE.name)} — новости и гайды</title>
    <link>${SITE.url}/</link>
    <atom:link href="${SITE.url}/rss.xml" rel="self" type="application/rss+xml"/>
    <description>${escHtml(SITE.description)}</description>
    <language>ru</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: { 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'public, max-age=300' },
  });
}
