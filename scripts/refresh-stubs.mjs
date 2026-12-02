/* Перерисовывает устаревшие заглушки превью (серый фон с подписью домена).
   Старые версии были почти белыми и не давали понять, что это заглушка.

   Запуск: node scripts/refresh-stubs.mjs  */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'previews');

const VIEWPORT = { width: 1280, height: 800 };
const JPEG_QUALITY = 45;

function placeholderHtml(domain) {
  const safe = domain.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>
  html,body{margin:0;height:100%;}
  body{background:#e9e9ec;display:flex;flex-direction:column;align-items:center;justify-content:center;
       font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;}
  .d{font-size:52px;font-weight:700;color:#55555c;letter-spacing:-.5px;max-width:90%;text-align:center;word-break:break-word;}
  .s{margin-top:14px;font-size:18px;color:#8b8b93;}
  </style></head><body><div class="d">${safe}</div><div class="s">превью недоступно</div></body></html>`;
}

const files = (await fs.readdir(OUT)).filter((f) => f.endsWith('.jpg'));
const stubs = [];
for (const f of files) {
  const st = await fs.stat(path.join(OUT, f));
  if (st.size < 5000) stubs.push(f);
}
console.log('заглушек найдено:', stubs.length);
if (!stubs.length) process.exit(0);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
const page = await ctx.newPage();

let done = 0;
for (const f of stubs) {
  const domain = f.replace(/\.jpg$/, '').replace(/-/g, '.');
  await page.setViewportSize(VIEWPORT);
  await page.setContent(placeholderHtml(domain), { waitUntil: 'load' });
  await page.screenshot({ path: path.join(OUT, f), type: 'jpeg', quality: JPEG_QUALITY, scale: 'device' });
  done++;
  if (done % 50 === 0) console.log('  перерисовано:', done);
}
console.log('готово:', done);

await browser.close();
