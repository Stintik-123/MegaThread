// Раздача загруженных картинок из D1: GET /media/<id>.<ext>
// Имя файла — часть SHA-256 от содержимого, поэтому кэш можно держать вечно.

const NAME_RE = /^([a-f0-9]{8,32})\.(jpg|png|webp|gif)$/;

export async function onRequestGet({ params, env }) {
  const m = String(params.file || '').match(NAME_RE);
  if (!m) return new Response('Not found', { status: 404 });

  let row;
  try {
    row = await env.DB.prepare('SELECT mime, data FROM media WHERE id = ?').bind(m[1]).first();
  } catch {
    row = null;
  }
  if (!row) return new Response('Not found', { status: 404 });

  let bin;
  try {
    bin = atob(row.data);
  } catch {
    return new Response('Not found', { status: 404 });
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

  return new Response(bytes, {
    status: 200,
    headers: {
      'content-type': row.mime,
      'content-length': String(bytes.length),
      'cache-control': 'public, max-age=31536000, immutable',
      etag: `"${m[1]}"`,
      'x-content-type-options': 'nosniff',
    },
  });
}
