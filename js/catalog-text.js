// Чистка описаний и примечаний каталога.
// Модуль не зависит от DOM, поэтому его же использует сборка переводов.

/**
 * Возвращает note, только если оно реально добавляет что-то к описанию.
 * Данные чистятся скриптом scripts/clean-catalog-text.mjs, это страховка рендера:
 * не показываем примечание, повторяющее desc дословно или почти дословно.
 */
export function usefulNote(r) {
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

export function cleanDesc(desc, cat, tags) {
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
      if (!/[A-Za-zА-Яа-яЁё]/.test(suffix)) {
        return d.slice(0, i).replace(/[\s,;—–:-]+$/, '');
      }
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
