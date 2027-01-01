// Чистые функции разметки. Никаких обращений к DOM-состоянию.

import { icon } from './icons.js';
import { TAG_LABELS, OS_LABELS, RU_LABELS } from './labels.js';
import { CAT_BY_ID } from './data.js';
import { escapeHtml, highlight, hostOf } from './search.js';

export function tagLabel(tag) {
  return TAG_LABELS[tag] || tag;
}

export function osLabel(os) {
  return OS_LABELS[os] || os;
}

/** Метка доступности. */
export function ruLabel(ru) {
  return RU_LABELS[ru] || RU_LABELS.ok;
}

/**
 * Возвращает note, только если оно реально добавляет что-то к описанию.
 * Данные чистятся скриптом scripts/clean-catalog-text.mjs, это страховка рендера:
 * не показываем примечание, повторяющее desc дословно или почти дословно.
 */
function usefulNote(r) {
  if (!r.note) return '';
  const words = (s) =>
    new Set(
      String(s)
        .toLowerCase()
        .replace(/ё/g, 'е')
        .match(/[a-zа-я0-9]+/g)
        ?.filter((w) => w.length > 2) || []
    );
  const d = words(r.desc);
  const n = words(r.note);
  let inter = 0;
  for (const w of n) if (d.has(w)) inter++;
  const similar = d.size > 0 && n.size > 0 && inter / Math.min(d.size, n.size) >= 0.75;
  const dn = String(r.desc).toLowerCase();
  const nn = String(r.note).toLowerCase().trim();
  if (similar || nn === dn || nn.startsWith(dn) || dn.startsWith(nn)) return '';
  return r.note;
}

/**
 * Чистит отображение описания: срезает приклеенные хвосты-квалификаторы
 * («…: с автопереходом, фильмы») и шаблонный филлер второго предложения.
 * Полная чистка данных — scripts/clean-catalog-text.mjs; это страховка рендера.
 */
const DESC_CAT_WORDS = {
  torrents: ['торрент', 'трекер', 'раздач', 'магнет', 'magnet', 'индекс'],
  streaming: ['фильм', 'сериал', 'кино', 'онлайн', 'смотреть', 'стриминг', 'подписк'],
  anime: ['аниме', 'манга', 'комикс', 'озвучк', 'субтитр', 'додзинси'],
  games: ['игр', 'репак', 'ром', 'rom', 'эмулятор', 'взлом', 'кряк', 'прошив'],
  books: ['книг', 'аудиокниг', 'стать', 'журнал', 'библиотек', 'литератур', 'комикс'],
  music: ['музык', 'альбом', 'трек', 'аудио', 'рип', 'лосслесс', 'lossless'],
  bypass: ['vpn', 'впн', 'обход', 'блокиров', 'прокси', 'proxy', 'аноним', 'dpi', 'приват'],
  tools: ['утилит', 'клиент', 'загрузчик', 'инструмент', 'плеер', 'архиватор', 'программ', 'приложен'],
  downloads: ['файлообменник', 'файлообмен', 'прямые ссылки', 'загрузк', 'обмен файл'],
};
const DESC_BARE = new Set(['фильмы', 'сериалы', 'игры', 'книги', 'музыка', 'аниме', 'манга', 'комиксы', 'торренты', 'ромы', 'статьи', 'журналы', 'альбомы', 'приложение', 'приложения']);
const DESC_QUAL = ['автопереход', 'hd-качеств', 'вшитыми субтитр', 'видеотека', 'прямые ссылки', 'расширение браузера', 'новеллы', 'usenet', 'scene-раздач'];

/** Та же нормализация, что в scripts/clean-catalog-text.mjs: дефис — это пробел. */
function descNorm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[-–—]/g, ' ')
    .replace(/[^a-zа-я0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
const DESC_FILLER = [
  'торренты и magnet раздачи в одном месте',
  'фильмы и сериалы смотрите без подписки и регистрации',
  'аниме с озвучкой субтитрами и манга в открытом доступе',
  'игры репаки и прошивки скачиваются напрямую из архива',
  'книги и аудиокниги доступны для скачивания без регистрации',
  'музыкальные альбомы и треки в свободном доступе',
  'помогает обходить блокировки и оставаться анонимным',
  'файлы загружаются напрямую без ожидания и рекламы',
  'ресурс из пиратской подборки доступен по прямой ссылке',
].map(descNorm);

function descTokenRedundant(token, cat, tags) {
  let t = token.toLowerCase().trim().replace(/^с\s+/u, '').replace(/[.\s]+$/, '');
  if (!t || DESC_BARE.has(t)) return true;
  for (const tag of tags) {
    const tg = String(tag).toLowerCase();
    if (t === tg || t.startsWith(tg) || tg.startsWith(t)) return true;
  }
  for (const w of DESC_QUAL) if (t.includes(w) || w.includes(t)) return true;
  return (DESC_CAT_WORDS[cat] || []).some((w) => t.includes(w) || w.includes(t));
}

function cleanDesc(desc, cat, tags) {
  let d = String(desc || '');
  const k = descNorm(d);
  const filler = DESC_FILLER.find((f) => k.includes(f));
  if (filler) {
    const pattern = filler
      .split(' ')
      .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('[^a-zA-ZА-Яа-яЁё0-9]+');
    const next = d.replace(new RegExp('\\s*' + pattern + '[.\\s]*$', 'i'), '').replace(/[\s,;—–:-]+$/, '');
    if (next.length >= 12 && next !== d) {
      d = next.endsWith('.') ? next : next + '.';
    }
  }
  const i = d.lastIndexOf(': ');
  if (i > 14) {
    const suffix = d.slice(i + 2).replace(/[.\s]+$/, '');
    if (suffix && !/[.!?]/.test(suffix)) {
      const tokens = suffix.split(',');
      const kept = tokens.filter((t) => !descTokenRedundant(t, cat, tags));
      if (kept.length < tokens.length) {
        d = kept.length
          ? d.slice(0, i).trim() + ': ' + kept.map((s) => s.trim()).join(', ')
          : d.slice(0, i).replace(/[\s,;—–:-]+$/, '');
      }
    }
  }
  return d;
}

export function ruBadge(ru) {
  const id = ru || 'ok';
  return `<span class="ru ru--${id}" title="Доступность">${escapeHtml(ruLabel(id))}</span>`;
}

/** Строка ресурса в общем списке. */
export function renderResource(r, { fav = false, terms = null } = {}) {
  const cat = CAT_BY_ID[r.cat];
  const name = terms ? highlight(r.name, terms) : escapeHtml(r.name);
  const descText = cleanDesc(r.desc, r.cat, r.tags);
  const desc = terms ? highlight(descText, terms) : escapeHtml(descText);
  const osText = r.os.map(osLabel).join(', ');

  return `
<article class="row" data-name="${escapeHtml(r.name)}">
  <div class="row__main">
    <button class="row__name" type="button" data-open="${escapeHtml(r.name)}">${name}</button>
    <p class="row__desc">${desc}</p>
    <div class="row__meta">
      <span class="row__cat" data-cat="${escapeHtml(r.cat)}">${escapeHtml(cat ? cat.title : '')}</span>
      <span class="row__os">${escapeHtml(osText)}</span>
      ${ruBadge(r.ru)}
    </div>
  </div>
  <div class="row__tags">
    ${r.tags.map((t) => `<span class="tag">${escapeHtml(tagLabel(t))}</span>`).join('')}
  </div>
  <div class="row__actions">
    <button class="ico" type="button" data-fav="${escapeHtml(r.name)}" aria-pressed="${fav}"
      aria-label="${fav ? 'Убрать из избранного' : 'В избранное'}" title="${fav ? 'Убрать из избранного' : 'В избранное'}">${icon('star', 15)}</button>
    <a class="ico" href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer"
      aria-label="Открыть ${escapeHtml(r.name)}" title="Открыть ${escapeHtml(r.name)}">${icon('external', 15)}</a>
  </div>
</article>`;
}

/** Строка в результатах поиска. */
export function renderHit(hit, terms) {
  const r = hit.res;
  const cat = CAT_BY_ID[r.cat];
  return `
<div class="hit" data-name="${escapeHtml(r.name)}" role="option" aria-selected="false">
  <div class="hit__text">
    <b>${highlight(r.name, terms)}</b>
    <small>${highlight(cleanDesc(r.desc, r.cat, r.tags), terms)}</small>
    <small class="hit__cat">${escapeHtml(cat ? cat.title : '')}</small>
  </div>
</div>`;
}

/** Пустое состояние. */
export function renderEmpty(title, hint) {
  return `
<div class="empty">
  <b>${escapeHtml(title)}</b>
  <span>${escapeHtml(hint)}</span>
</div>`;
}

/** Кнопка-фильтр. */
export function renderChip(id, label, count, active) {
  return `
<button class="chip${active ? ' is-active' : ''}" type="button" data-filter="tag" data-value="${escapeHtml(id)}"
  aria-pressed="${active}">${escapeHtml(label)}<span class="chip__count">${count}</span></button>`;
}

export function renderOsChip(id, label, count, active) {
  return `
<button class="chip${active ? ' is-active' : ''}" type="button" data-filter="os" data-value="${escapeHtml(id)}"
  aria-pressed="${active}">${escapeHtml(label)}<span class="chip__count">${count}</span></button>`;
}

/** Диалог с подробностями ресурса. */
export function renderResourceDialog(r, fav) {
  const cat = CAT_BY_ID[r.cat];
  const osText = r.os.map(osLabel).join(', ');
  const ru = r.ru || 'ok';
  const shot = '/previews/' + previewFile(r.url);
  const note = usefulNote(r);

  return `
<div class="modal__shot">
  <img src="${shot}" alt="Скриншот сайта ${escapeHtml(r.name)}" loading="lazy" data-shot>
  <span class="modal__shotfail" hidden>Превью недоступно</span>
</div>
<div class="modal__head">
  <div class="modal__headtext">
    <h2 class="modal__title" id="res-dialog-title">${escapeHtml(r.name)}</h2>
    <p class="modal__cat">${escapeHtml(cat ? cat.title : '')}</p>
  </div>
  <button class="icon-btn" type="button" data-close-res aria-label="Закрыть">
    ${icon('x', 15)}
  </button>
</div>
<p class="modal__desc">${escapeHtml(cleanDesc(r.desc, r.cat, r.tags))}</p>
<div class="modal__meta">
  ${ruBadge(ru)}
  ${r.tags.map((t) => `<span class="tag">${escapeHtml(tagLabel(t))}</span>`).join('')}
  <span class="tag tag--os">${escapeHtml(osText)}</span>
</div>
${note ? `<div class="modal__note modal__note--ru"><b>${escapeHtml(ruLabel(ru))}</b><span>${escapeHtml(note)}</span></div>` : ''}
<p class="modal__url">${escapeHtml(r.url)}</p>
<div class="modal__actions">
  <a class="btn btn--primary" href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">Открыть сайт</a>
  <button class="btn btn--quiet${fav ? ' is-star' : ''}" type="button" data-fav="${escapeHtml(r.name)}">
    ${fav ? 'В избранном' : 'В избранное'}
  </button>
  <button class="btn btn--quiet" type="button" data-copy-url="${escapeHtml(r.url)}">Скопировать ссылку</button>
</div>`;
}

/** Имя файла превью: домен в kebab-case. */
export function previewFile(url) {
  const host = hostOf(url).toLowerCase();
  return host.replace(/[^a-z0-9]/g, '-') + '.jpg';
}

/** Карточка подборки. */
export function renderCollection(col, items) {
  return `
<article class="colcard" data-collection="${escapeHtml(col.id)}">
  <div class="colcard__head">
    <h3>${escapeHtml(col.title)}</h3>
    <p>${escapeHtml(col.desc)}</p>
  </div>
  <ul class="colcard__list">
    ${items
      .map(
        (r) => `<li>
      <button type="button" data-open="${escapeHtml(r.name)}">${escapeHtml(r.name)}</button>
      <span class="colcard__tag tag--${r.ru || 'ok'}">${escapeHtml(ruLabel(r.ru))}</span>
    </li>`
      )
      .join('')}
  </ul>
  <button class="btn btn--quiet colcard__more" type="button" data-collection-open="${escapeHtml(col.id)}">
    Показать все
  </button>
</article>`;
}

/** Облако меток. */
export function renderTagCloud(tags) {
  const max = tags.reduce((m, t) => Math.max(m, t.n), 1);
  return tags
    .map((t) => {
      const size = 12 + Math.round((t.n / max) * 8);
      return `<button class="tagcloud__item" type="button" data-tag-page="${escapeHtml(t.id)}"
        style="font-size:${size}px">${escapeHtml(tagLabel(t.id))}<span>${t.n}</span></button>`;
    })
    .join('');
}

/** Легенда статусов доступности. */
export function renderRuLegend(entries) {
  return entries
    .map(
      (e) => `<li><span class="ru ru--${e.id}">${escapeHtml(e.label)}</span>
      <span>${escapeHtml(e.hint)}</span></li>`
    )
    .join('');
}

/** Таблица горячих клавиш. */
export function renderShortcuts(list) {
  return `
<dl class="shortcuts">
  ${list.map((s) => `<div class="shortcuts__row"><dt>${escapeHtml(s.keys)}</dt><dd>${escapeHtml(s.desc)}</dd></div>`).join('')}
</dl>`;
}

/** Полоса фактов: только измеренные числа. */
export function renderFacts(facts) {
  return facts
    .map((f) => `<div class="fact"><b>${escapeHtml(f.value)}</b><span>${escapeHtml(f.label)}</span></div>`)
    .join('');
}

/* =====================================================================
   НОВЫЙ СЛОЙ: сайдбар, плитка разделов, «докс»-списки и палитра поиска
   ===================================================================== */

/** Цвета категорий удалены: монохромная палитра задаётся токенами в css/tokens.css. */

/** Число ресурсов из карты или объекта счётчиков. */
function countOf(counts, id) {
  if (!counts) return 0;
  if (typeof counts.get === 'function') return counts.get(id) || 0;
  return counts[id] || 0;
}

/**
 * Пункты меню сайдбара.
 * @param {Array} cats — категории каталога
 * @param {Map|Object} counts — количество ресурсов по id категории
 * @param {string} activeCat — id активной категории (для класса is-active)
 */
export function renderSidebarCats(cats, counts, activeCat = null) {
  return (cats || [])
    .map(
      (cat) => `<a class="sidenav__link${cat.id === activeCat ? ' is-active' : ''}" href="/catalog/${escapeHtml(cat.id)}/" data-link>
  <span class="sidenav__icon">${icon(cat.icon, 18)}</span>
  <span class="sidenav__text">${escapeHtml(cat.title)}</span>
  <span class="sidenav__count">${countOf(counts, cat.id)}</span>
</a>`
    )
    .join('');
}

/** Карточка раздела в плитке на главной. */
export function renderCatCard(cat, count) {
  return `
<a class="catcard" href="/catalog/${escapeHtml(cat.id)}/" data-link>
  <span class="catcard__icon">${icon(cat.icon, 20)}</span>
  <span class="catcard__body"><b class="catcard__title">${escapeHtml(cat.title)}</b><span class="catcard__desc">${escapeHtml(cat.desc)}</span></span>
  <span class="catcard__count">${count}</span>
</a>`;
}

/**
 * «Докс»-список страницы раздела.
 * @param {Array} groups — [{ id, title, desc, items }]
 */
export function renderDocGroups(groups) {
  return (groups || [])
    .filter((g) => g && g.items && g.items.length)
    .map((g) => {
      const id = escapeHtml(g.id);
      const desc = g.desc ? `<p class="docgroup__desc">${escapeHtml(g.desc)}</p>` : '';
      const items = g.items.map((r) => renderDocItem(r)).join('');
      return `
<section class="docgroup" id="grp-${id}">
  <h2 class="docgroup__title">${escapeHtml(g.title)} <span class="docgroup__count">${g.items.length}</span></h2>
  ${desc}
  <ul class="docitems">
    ${items}
  </ul>
</section>`;
    })
    .join('');
}

/** Один ресурс в «докс»-списке. */
function renderDocItem(r) {
  const name = escapeHtml(r.name);
  // Метки берём только те, для которых есть человекочитаемая подпись.
  const tags = (r.tags || []).filter((t) => TAG_LABELS[t]).slice(0, 3);
  const tagHtml = tags.map((t) => `<span class="tag">${escapeHtml(tagLabel(t))}</span>`).join('');
  const note = usefulNote(r);

  return `
    <li class="docitem" data-name="${name}">
      <div class="docitem__main">
        <button class="docitem__name" type="button" data-open="${name}">${name}</button>
        <span class="docitem__desc">${escapeHtml(cleanDesc(r.desc, r.cat, r.tags || []))}</span>
      </div>
      <div class="docitem__meta">${ruBadge(r.ru)}${tagHtml}</div>
      <div class="docitem__actions">
        <button class="ico" type="button" data-fav="${name}" aria-pressed="false" aria-label="В избранное" title="В избранное">${icon('star', 15)}</button>
        <a class="ico" href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer" aria-label="Открыть ${name}" title="Открыть ${name}">${icon('external', 15)}</a>
      </div>
    </li>`;
}

/**
 * Результаты палитры поиска.
 * @param {Array} items — массив ресурсов или объектов { res }
 */
export function renderPaletteItems(items) {
  const list = items || [];
  if (!list.length) {
    return `<div class="palette__empty">Ничего не найдено. Попробуйте другой запрос.</div>`;
  }
  return list
    .map((item, i) => {
      const r = item && item.res ? item.res : item;
      if (!r) return '';
      const cat = CAT_BY_ID[r.cat];
      return `
<div class="palette__item" role="option" aria-selected="false" data-name="${escapeHtml(r.name)}" data-index="${i}">
  <span class="palette__item-icon">${icon(cat ? cat.icon : 'app', 18)}</span>
  <span class="palette__item-text"><b>${escapeHtml(r.name)}</b><small>${escapeHtml(cleanDesc(r.desc, r.cat, r.tags))}</small></span>
  <span class="palette__item-cat">${escapeHtml(cat ? cat.title : '')}</span>
</div>`;
    })
    .join('');
}
