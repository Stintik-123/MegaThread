// Анонимный подсчёт просмотров Atlas: без cookie и без сбора персональных данных.
// Отправляем путь страницы один раз на маршрут; сам сервер хеширует IP на сутки.

let lastPath = '';
let timer = 0;

function canonicalPath() {
  let pathname = location.pathname.replace(/\/index\.html$/i, '/') || '/';
  let hash = location.hash || '';
  let full = pathname;
  if (/^#\//.test(hash)) {
    const h = hash.slice(1).split('?')[0] || '/';
    if (h.startsWith('/res/')) full = '/resource/' + h.slice(5);
    else if (h.startsWith('/cat/')) full = '/catalog/' + h.slice(5);
    else full = h;
  }
  full = full.split('?')[0].split('#')[0].replace(/\/{2,}/g, '/');
  if (!full.startsWith('/')) full = '/' + full;
  if (!/\.[a-z0-9]{2,5}$/i.test(full) && !full.endsWith('/')) full += '/';
  return full.slice(0, 160);
}

function send() {
  const path = canonicalPath();
  if (!path || path === lastPath) return;
  if (location.protocol === 'file:' || !navigator.onLine) return;
  lastPath = path;
  try {
    fetch('/api/visit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path }),
      keepalive: true,
      credentials: 'omit',
    }).catch(() => {});
  } catch (_) {}
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(send, 350);
}

window.addEventListener('route:change', schedule);
window.addEventListener('hashchange', schedule);
window.addEventListener('popstate', schedule);
window.addEventListener('pageshow', schedule);
if (document.readyState === 'complete') schedule();
else window.addEventListener('load', schedule);
