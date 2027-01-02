const CACHE = 'megathread-v38';
const PREVIEW_CACHE = 'megathread-previews-v2';

// Все модули и стили, от которых зависит интерактивный каталог.
const ASSETS = [
  '/',
  '/index.html',
  '/noscript.html',
  '/css/style.css?v=32',
  '/css/tokens.css',
  '/css/base.css',
  '/css/pages.css?v=27',
  '/js/app.js',
  '/js/analytics.js',
  '/js/catalog-text.js',
  '/js/data.js',
  '/js/labels.js',
  '/js/icons.js',
  '/js/store.js',
  '/js/search.js',
  '/js/render.js',
  '/js/router.js',
  '/js/catalog.js',
  '/js/collections.js',
  '/js/groups.js',
  '/js/comments.js',
  '/js/write.js',
  '/js/i18n.js',
  '/js/changelog.js',
  '/js/start.js',
  '/js/langs.js',
  '/manifest.json',
  '/css/atlas.css?v=7',
  '/favicon.ico',
  '/icons/site-avatar.ico',
  '/icons/favicon-32x32.png',
  '/icons/favicon-16x16.png',
  '/icons/site-avatar-180.png',
  '/icons/site-avatar-192.png',
  '/icons/site-avatar-512.png',
  '/icons/site-avatar-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Не используем addAll: одна 404/сетевая ошибка валит весь precache.
      await Promise.allSettled(
        ASSETS.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'reload' });
            if (res.ok) await cache.put(url, res);
          } catch (_) {
            /* пропускаем — сеть подхватит при первом запросе */
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k !== CACHE && k !== PREVIEW_CACHE)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // API (комментарии, статьи) и админка всегда идут в сеть и не кэшируются.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin/')) return;

  // Навигация: сеть → кэш этой страницы → оболочка каталога.
  if (req.mode === 'navigate') {
    event.respondWith(
      // no-cache: всегда сверяемся с сервером (ETag), чтобы не залипал старый HTML.
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const own = await caches.match(req, { ignoreSearch: true });
          if (own) return own;
          return (await caches.match('/index.html')) || (await caches.match('/')) || Response.error();
        })
    );
    return;
  }

  // Скриншоты — отдельный кэш. Network-first: картинки переснимаются, и старый
  // кадр не должен висеть в офлайне вечно.
  if (url.pathname.startsWith('/previews/')) {
    event.respondWith(
      caches.open(PREVIEW_CACHE).then(async (cache) => {
        try {
          const res = await fetch(req);
          if (res.ok && res.type === 'basic') cache.put(req, res.clone());
          return res;
        } catch {
          const cached = await cache.match(req);
          return cached || Response.error();
        }
      })
    );
    return;
  }

  // JS и CSS — network-first, чтобы обновления не залипали в старом кэше.
  // Именно это чинит «работает только после Ctrl+Shift+R».
  const isCode =
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.json');

  if (isCode) {
    event.respondWith(
      // no-cache: ревалидация по ETag вместо слепого чтения часового HTTP-кэша,
      // иначе после обновления сайта посетители видят старые стили и скрипты.
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Остальная статика: кэш → сеть.
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
