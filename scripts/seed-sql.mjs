// Генерирует seed.sql из content/articles/*.md (frontmatter + markdown).
// Применение: wrangler d1 execute megathread-db --remote --file=seed.sql

import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'content', 'articles');

function parseFrontmatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: {}, body: raw.trim() };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx > 0) meta[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
  }
  return { meta, body: raw.slice(m[0].length).trim() };
}

const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;

const files = (await readdir(dir)).filter((f) => f.endsWith('.md')).sort();
const rows = [];
for (const file of files) {
  const { meta, body } = parseFrontmatter(await readFile(path.join(dir, file), 'utf8'));
  const slug = file.replace(/\.md$/, '');
  const title = meta.title || slug;
  const type = meta.type === 'guide' ? 'guide' : 'article';
  const description = meta.description || '';
  const author = meta.author || 'Редакция Atlas';
  const tags = (meta.tags || '').split(',').map((t) => t.trim()).filter(Boolean).join(', ');
  const ts = meta.date ? Date.parse(meta.date + 'T12:00:00Z') : Date.now();
  const stamp = Number.isFinite(ts) ? ts : Date.now();
  const search = [title, description, tags, body.slice(0, 8000)].join(' ').toLowerCase();
  rows.push({ slug, type, title, description, body, author, tags, stamp, search });
}

rows.sort((a, b) => b.stamp - a.stamp);

const out = [
  '-- Сгенерировано scripts/seed-sql.mjs из content/articles/*.md',
  '-- Повторное применение безопасно: материалы с тем же slug обновляются.',
  '',
];
for (const r of rows) {
  out.push(
    `INSERT INTO articles (slug, type, title, description, body_md, author, tags, status, created_at, updated_at, ip_hash, search_text) VALUES (${q(r.slug)}, ${q(r.type)}, ${q(r.title)}, ${q(r.description)}, ${q(r.body)}, ${q(r.author)}, ${q(r.tags)}, 'published', ${r.stamp}, ${r.stamp}, '', ${q(r.search)}) ON CONFLICT(slug) DO UPDATE SET type = excluded.type, title = excluded.title, description = excluded.description, body_md = excluded.body_md, author = excluded.author, tags = excluded.tags, status = 'published', created_at = excluded.created_at, updated_at = excluded.updated_at, search_text = excluded.search_text;`
  );
}
out.push('');

await writeFile(path.join(root, 'seed.sql'), out.join('\n'), 'utf8');
console.log(`seed-sql: ${rows.length} материалов → seed.sql`);
