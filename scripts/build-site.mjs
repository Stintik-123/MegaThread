// Сборка сайта для Cloudflare Pages: dist/ = статика SPA + статические
// контентные страницы + служебные файлы (_redirects, _headers, _routes.json,
// robots.txt, 404.html). Статьи и списки блога/гайдов рендерятся Functions из D1.

import { cp, mkdir, writeFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE, notFoundPage } from '../functions/_lib/layout.js';
import { renderWritePage } from '../functions/_lib/pages.js';
import { renderStartPage } from '../functions/_lib/start.js';
import { renderStatsPage } from '../functions/_lib/stats.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

async function main() {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  // 1. Ассеты SPA
  for (const file of ['index.html', 'noscript.html', 'manifest.json', 'sw.js', 'favicon.ico']) {
    if (existsSync(path.join(root, file))) await cp(path.join(root, file), path.join(dist, file));
  }
  for (const dir of ['css', 'js', 'icons', 'previews', 'i18n']) {
    if (existsSync(path.join(root, dir))) {
      await cp(path.join(root, dir), path.join(dist, dir), { recursive: true });
    }
  }

  // 2. Статические страницы редактора и базы для новичков (гостевой книги больше нет)
  await mkdir(path.join(dist, 'write'), { recursive: true });
  await writeFile(path.join(dist, 'write', 'index.html'), renderWritePage(), 'utf8');
  await mkdir(path.join(dist, 'start'), { recursive: true });
  await writeFile(path.join(dist, 'start', 'index.html'), renderStartPage(), 'utf8');
  await mkdir(path.join(dist, 'stats'), { recursive: true });
  await writeFile(path.join(dist, 'stats', 'index.html'), renderStatsPage(), 'utf8');

  // 3. 404
  await writeFile(path.join(dist, '404.html'), notFoundPage(), 'utf8');

  // 4. SPA-маршруты: отдаём /index.html с кодом 200 (каталог, подборки, метки,
  //    избранное, поиск, о проекте, правила, карточка ресурса). Без catch-all,
  //    чтобы неизвестные адреса честно отдавали 404.
  const bases = ['/catalog', '/collections', '/tags', '/favorites', '/search', '/about', '/rules', '/changelog'];
  const redirects = [];
  for (const base of bases) {
    // /catalog → /catalog/ → SPA-оболочка; любые вложенные пути тоже в SPA
    redirects.push(`${base} ${base}/ 301`);
    redirects.push(`${base}/ / 200`);
    redirects.push(`${base}/* / 200`);
  }
  redirects.push('/resource/* / 200');
  redirects.push('/blog /blog/ 301');
  redirects.push('/guides /guides/ 301');
  // старые ссылки на гостевую книгу ведут на главную
  redirects.push('/guestbook / 301');
  redirects.push('/guestbook/ / 301');
  redirects.push('/write /write/ 301');
  redirects.push('/start /start/ 301');
  redirects.push('/stats /stats/ 301');
  redirects.push('/rss /rss.xml 301');
  redirects.push('/sitemap /sitemap.xml 301');
  redirects.push('/index.html / 301');
  await writeFile(path.join(dist, '_redirects'), redirects.join('\n') + '\n', 'utf8');

  // 5. Заголовки: безопасность и кэш
  const headers = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
  Permissions-Policy: geolocation=(), microphone=(), camera=()
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; media-src 'self' https: blob:; frame-src https://www.youtube-nocookie.com https://www.youtube.com https://player.vimeo.com; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'

/css/*
  Cache-Control: public, max-age=0, must-revalidate
/js/*
  Cache-Control: public, max-age=0, must-revalidate
/icons/*
  Cache-Control: public, max-age=3600
/favicon.ico
  Cache-Control: public, max-age=0, must-revalidate
/previews/*
  Cache-Control: public, max-age=86400
/i18n/*
  Cache-Control: public, max-age=0, must-revalidate
/sw.js
  Cache-Control: no-cache
  Service-Worker-Allowed: /
/manifest.json
  Cache-Control: public, max-age=3600
/404.html
  Cache-Control: public, max-age=60
`;
  await writeFile(path.join(dist, '_headers'), headers, 'utf8');

  // 6. _routes.json: Functions вызываются только для API, блога, гайдов, RSS и sitemap —
  //    остальная статика не тратит лимит вызовов Functions.
  const routes = {
    version: 1,
    include: ['/api/*', '/media/*', '/blog', '/blog/*', '/guides', '/guides/*', '/rss.xml', '/sitemap.xml'],
    exclude: [],
  };
  await writeFile(path.join(dist, '_routes.json'), JSON.stringify(routes, null, 2) + '\n', 'utf8');

  // 7. robots.txt
  const robots = `User-agent: *
Allow: /
Disallow: /api/
Disallow: /404.html

Sitemap: ${SITE.url}/sitemap.xml
`;
  await writeFile(path.join(dist, 'robots.txt'), robots, 'utf8');

  // 8. Контроль: все ли обязательные файлы на месте
  const required = ['index.html', '404.html', 'write/index.html', 'start/index.html', 'stats/index.html', '_redirects', '_headers', '_routes.json', 'robots.txt', 'js/comments.js', 'js/write.js', 'js/i18n.js', 'js/langs.js', 'js/catalog-text.js', 'css/pages.css', 'js/start.js', 'i18n/en.json', 'favicon.ico'];
  for (const f of required) {
    const s = await stat(path.join(dist, f)).catch(() => null);
    if (!s) throw new Error(`build-site: не найден ${f}`);
  }
  console.log(`build-site: готово → ${dist}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
