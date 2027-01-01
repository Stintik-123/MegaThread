// POST /api/markdown { md } → { ok, html } — предпросмотр разметки в редакторе.
import { json, fail, cleanText } from '../_lib/http.js';
import { renderMarkdown } from '../_lib/markdown.js';

export async function onRequestPost({ request }) {
  let data;
  try {
    data = await request.json();
  } catch {
    return fail(400, 'Некорректный запрос.');
  }
  const md = cleanText(data.md, 100000);
  if (!md) return json({ ok: true, html: '' });
  return json({ ok: true, html: renderMarkdown(md) });
}
