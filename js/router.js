// Маршрутизация Atlas.
// Основной режим — настоящие пути: /catalog/, /catalog/<раздел>/, /collections/, /resource/<имя>/…
// Старые хэш-ссылки (#/cat/torrents, #/catalog и т.п.) по-прежнему понимаются — для совместимости
// с сохранёнными ссылками и закладками времён GitHub Pages.

/** Разбирает старый хэш: #/, #/catalog, #/cat/<id>, #/favorites, #/res/<имя>. */
export function parseHash(hash = location.hash) {
  const raw = String(hash || '').replace(/^#/, '');
  const [path, queryString = ''] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  const params = new URLSearchParams(queryString);

  if (!parts.length) return route('home', params);
  if (parts[0] === 'catalog') return route('catalog', params);
  if (parts[0] === 'favorites') return route('favorites', params);
  if (parts[0] === 'collections') return route('collections', params);
  if (parts[0] === 'tags') return route('tags', params);
  if (parts[0] === 'about') return route('about', params);
  if (parts[0] === 'rules') return route('rules', params);
  if (parts[0] === 'changelog') return route('changelog', params);
  if (parts[0] === 'search') return route('search', params);
  if (parts[0] === 'cat' && parts[1]) return route('category', params, { cat: decodeURIComponent(parts[1]) });
  if (parts[0] === 'res' && parts[1]) return route('resource', params, { res: decodeURIComponent(parts[1]) });
  return route('home', params);
}

/** Разбирает настоящий путь. Возвращает null, если путь не belongs SPA-оболочке (блог, гайды, редактор). */
export function parsePath(pathname = location.pathname, search = location.search) {
  const params = new URLSearchParams(search);
  const clean = pathname.replace(/\/index\.html$/, '/').replace(/\/+$/, '');
  let parts;
  try {
    parts = clean.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }

  if (!parts.length) return route('home', params);
  if (parts[0] === 'catalog') {
    if (parts.length > 1) return route('category', params, { cat: parts[1] });
    return route('catalog', params);
  }
  if (parts.length === 1) {
    if (parts[0] === 'collections') return route('collections', params);
    if (parts[0] === 'tags') return route('tags', params);
    if (parts[0] === 'favorites') return route('favorites', params);
    if (parts[0] === 'search') return route('search', params);
    if (parts[0] === 'about') return route('about', params);
    if (parts[0] === 'rules') return route('rules', params);
    if (parts[0] === 'changelog') return route('changelog', params);
  }
  if (parts[0] === 'resource' && parts[1]) return route('resource', params, { res: parts[1] });
  return null;
}

/** Текущий маршрут: старый хэш (если он есть) или настоящий путь. */
export function parseRoute() {
  const hash = location.hash || '';
  if (/^#\//.test(hash)) return parseHash(hash);
  return parsePath() || route('home', new URLSearchParams());
}

function route(name, params, extra = {}) {
  return { name, view: name, params, ...extra };
}

/** Собирает настоящий URL для маршрута. */
export function buildRoute(name, opts = {}) {
  switch (name) {
    case 'category':
      return '/catalog/' + encodeURIComponent(opts.cat) + '/';
    case 'catalog':
      return '/catalog/';
    case 'favorites':
      return '/favorites/';
    case 'collections':
      return '/collections/';
    case 'tags':
      return '/tags/';
    case 'about':
      return '/about/';
    case 'rules':
      return '/rules/';
    case 'changelog':
      return '/changelog/';
    case 'resource':
      return '/resource/' + encodeURIComponent(opts.res) + '/';
    case 'search': {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(opts.params || {})) {
        if (v) params.set(k, v);
      }
      const q = params.toString();
      return q ? '/search/?' + q : '/search/';
    }
    default: {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(opts.params || {})) {
        if (v && v.length) params.set(k, v.join(','));
      }
      const q = params.toString();
      return q ? '/?' + q : '/';
    }
  }
}

/** Историческое имя — теперь возвращает настоящий путь, а не хэш. */
export const buildHash = buildRoute;

/**
 * Переход без перезагрузки. Принимает настоящий путь («/catalog/») или старый хэш («#/catalog»).
 */
export function navigate(href, { replace = false } = {}) {
  const target = String(href || '/');
  if (target.startsWith('#')) {
    if (replace) {
      history.replaceState(null, '', target);
      window.dispatchEvent(new Event('route:change'));
    } else {
      location.hash = target;
    }
    return;
  }
  let url;
  try {
    url = new URL(target, location.origin);
  } catch {
    return;
  }
  const local = url.pathname + url.search + url.hash;
  if (replace) history.replaceState(null, '', local);
  else history.pushState(null, '', local);
  window.dispatchEvent(new Event('route:change'));
}

/** Читает текущие фильтры (tags, os) из параметров адреса. */
export function readFilters(params) {
  const tags = params.get('tags');
  const os = params.get('os');
  return {
    tags: tags ? tags.split(',').filter(Boolean) : [],
    os: os ? os.split(',').filter(Boolean) : [],
  };
}

/** Записывает фильтры в адрес текущей страницы (без записи в историю). */
export function writeFilters(filters) {
  const params = new URLSearchParams();
  if (filters.tags && filters.tags.length) params.set('tags', filters.tags.join(','));
  if (filters.os && filters.os.length) params.set('os', filters.os.join(','));
  const q = params.toString();
  history.replaceState(null, '', location.pathname + (q ? '?' + q : ''));
}
