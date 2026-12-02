/* Проверяет доступность доменов каталога и обновляет статусы в scripts/curated.mjs.

   Ключевая деталь: локальный DNS у российских провайдеров блокирует пиратские
   домены, поэтому «не резолвится» ≠ «домен мёртв». Мы резолвим через
   DNS-over-HTTPS (dns.google) и идём на сайт по IP с правильным Host/SNI.

   Итоговые статусы:
     ok      — сайт отвечает
     blocked — отвечает 403/451 или требует проверку браузера (Cloudflare и т.п.)
     mirror  — домен не отвечает с нашей сети, но резолвится: нужен обход/зеркало
     dead    — домен не резолвится вообще: ресурс выбывает из каталога

   Запуск:
     node scripts/check-links.mjs            # отчёт
     node scripts/check-links.mjs --apply    # обновить scripts/curated.mjs
   */
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import dns from 'node:dns/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APPLY = process.argv.includes('--apply');
const CONC = 10;
const TIMEOUT = 12000;

const { RESOURCES } = await import(
  pathToFileURL(path.join(ROOT, 'js', 'data.js')).href + `?t=${Date.now()}`
);

const hostOf = (u) => {
  try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
};

/* Резолв через DoH: обходим локальные блокировки провайдера.
   Различаем NXDOMAIN (домен мёртв) и «жив, но без A-записи» (NXDOMAIN не путаем). */
async function resolveDoh(host) {
  const res = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=A`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  const j = await res.json();
  if (j.Status === 3) throw new Error('NXDOMAIN');
  if (j.Status !== 0) throw new Error('dns:' + j.Status);
  const a = (j.Answer || []).find((x) => x.type === 1);
  if (!a) {
    // A-записи нет: проверяем AAAA и CNAME — домен может быть IPv6-only.
    const alt = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=AAAA`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    }).then((r) => r.json()).catch(() => ({}));
    const any = (alt.Answer || []).find((x) => x.type === 28 || x.type === 5);
    if (any) throw new Error('NO_A_RECORD');
    throw new Error('no A record');
  }
  return a.data;
}

/* GET по конкретному IP: Host и SNI остаются доменными. */
function getViaIp(host, ip, timeout) {
  return new Promise((resolve) => {
    const req = https.request(
      {
        host: ip,
        servername: host,
        port: 443,
        method: 'GET',
        path: '/',
        timeout,
        headers: {
          Host: host,
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
        },
        rejectUnauthorized: false,
      },
      (res) => {
        let body = '';
        res.on('data', (c) => {
          if (body.length < 2500) body += c;
        });
        res.on('end', () => resolve({ status: res.statusCode, body, location: res.headers.location || null }));
      }
    );
    req.on('timeout', () => { req.destroy(); resolve({ status: 'timeout' }); });
    req.on('error', (e) => resolve({ status: 'error', error: e.code || e.message }));
    req.end();
  });
}

async function probe(url) {
  const host = hostOf(url);
  const started = Date.now();

  // 1. Резолвим через DoH.
  let ip = null;
  let dohError = null;
  try {
    ip = await resolveDoh(host);
  } catch (err) {
    dohError = String(err?.message || err);
  }

  if (!ip) {
    // NXDOMAIN — домен удалён из DNS: ресурс выбывает.
    if (dohError === 'NXDOMAIN') {
      return { status: 'dead', detail: 'NXDOMAIN', ms: Date.now() - started };
    }
    // Жив, но без IPv4 (AAAA/CNAME): считаем зеркалом, не мёртвым.
    if (dohError === 'NO_A_RECORD') {
      return { status: 'mirror', detail: 'нет A-записи', ms: Date.now() - started };
    }
    // Иначе пробуем локальный DNS для точности.
    try {
      await dns.resolve4(host);
    } catch {
      return { status: 'dead', detail: dohError || 'no A record', ms: Date.now() - started };
    }
    return { status: 'mirror', detail: 'DoH не ответил', ms: Date.now() - started };
  }

  // 2. Идём на сайт по IP.
  const res = await getViaIp(host, ip, TIMEOUT);
  const ms = Date.now() - started;

  if (res.status === 'timeout') return { status: 'mirror', detail: 'timeout', ms };
  if (res.status === 'error') return { status: 'mirror', detail: res.error, ms };

  const code = res.status;
  const low = (res.body || '').toLowerCase();
  const challenged =
    /access denied|just a moment|checking your browser|enable javascript and cookies|ddos protection|attention required|запрещено|заблокирован/i.test(low);
  if (code === 403 || code === 451 || challenged) {
    return { status: 'blocked', detail: 'HTTP ' + code, ms };
  }
  if (code >= 500) return { status: 'mirror', detail: 'HTTP ' + code, ms };
  if (code >= 400) return { status: 'ok', detail: 'HTTP ' + code, ms };
  return { status: 'ok', detail: 'HTTP ' + code, ms };
}

/* Один домен проверяем один раз: у зеркал общий статус. */
const byHost = new Map();
for (const r of RESOURCES) {
  const h = hostOf(r.url);
  if (!h) continue;
  if (!byHost.has(h)) byHost.set(h, []);
  byHost.get(h).push(r);
}

const hosts = [...byHost.keys()];
console.log(`доменов к проверке: ${hosts.length}`);

const results = new Map();
let cursor = 0;
const worker = async () => {
  for (;;) {
    const i = cursor++;
    if (i >= hosts.length) return;
    const h = hosts[i];
    const r = await probe('https://' + h + '/');
    results.set(h, r);
    console.log(
      `${r.status.padEnd(8)} ${String(r.detail || '').padEnd(16)} ${String(r.ms + 'ms').padEnd(8)} ${h}`
    );
  }
};
await Promise.all(Array.from({ length: CONC }, worker));

const byStatus = {};
for (const r of results.values()) byStatus[r.status] = (byStatus[r.status] || 0) + 1;
console.log('\nитого:', JSON.stringify(byStatus));

const dead = [...results.entries()].filter(([, r]) => r.status === 'dead').map(([h]) => h);
if (dead.length) {
  console.log('\nне резолвятся (кандидаты на удаление):');
  dead.forEach((h) => console.log('  ', h));
}

/* Обновляем curated.mjs: у каждого ресурса статус от его домена. */
const STATUS_MAP = { ok: 'ok', blocked: 'blocked', mirror: 'mirror', dead: 'mirror' };
const lines = [];
for (const r of RESOURCES) {
  const h = hostOf(r.url);
  const res = results.get(h);
  if (!res) continue;
  const status = STATUS_MAP[res.status] || 'ok';
  if (status === r.ru) continue;
  lines.push(`  ${JSON.stringify(r.url)}: '${status}',`);
}

fs.writeFileSync(
  path.join(ROOT, 'scripts', 'link-check-report.json'),
  JSON.stringify(
    { generated: new Date().toISOString(), summary: byStatus, changes: lines.length, dead },
    null,
    2
  ) + '\n',
  'utf8'
);

if (APPLY && lines.length) {
  const curatedPath = path.join(ROOT, 'scripts', 'curated.mjs');
  const cur = fs.readFileSync(curatedPath, 'utf8');
  const marker = 'export const STATUS_OVERRIDES = {';
  const start = cur.indexOf(marker);
  const end = cur.indexOf('};', start);
  const head = cur.slice(0, start + marker.length + 1);
  const tail = cur.slice(end);
  const merged = [...lines].sort().join('\n');
  fs.writeFileSync(curatedPath, head + '\n' + merged + '\n' + tail, 'utf8');
  console.log(`обновлено записей в curated.mjs: ${lines.length}`);
} else {
  console.log('изменений к применению:', lines.length, APPLY ? '' : '(используй --apply)');
}
