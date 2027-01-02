// Клиентская локализация интерфейса Atlas.
// Русский — исходный язык разметки; для остальных языков подгружается
// /i18n/<lang>.json (переводы строк интерфейса, шаблонов и коротких фраз).
// Статьи, гайды и комментарии не переводятся — они остаются на языке автора.

import { LANGS, RTL_LANGS } from './langs.js';

const STORAGE_KEY = 'megathread.lang';
const SUPPORTED = new Set(LANGS.map((l) => l.code));
const RTL = new Set(RTL_LANGS);
const CYR = /[А-Яа-яЁё]/;
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];

const SKIP_ATTR_SELECTOR = [
  'script', 'style', 'noscript', 'code', 'pre',
  '.brand__name', '.prose', '.article__title', '.article__lead', '.article__author',
  '.post-card__title', '.post-card__desc', '.comment__author', '.comment__body',
  '.editor__preview', '[data-no-i18n]',
].join(',');
const SKIP_SELECTOR = ['textarea', SKIP_ATTR_SELECTOR].join(',');

let activeLang = 'ru';
let dict = null;
const dictCache = new Map();
let switchToken = 0;

const ORIG_TEXT = new WeakMap();
const LAST_TEXT = new WeakMap();
const ORIG_ATTR = new WeakMap(); // el -> { attr: original }
const LAST_ATTR = new WeakMap(); // el -> { attr: applied }

let titleSource = '';
let lastTitle = null;

function normalizeCode(raw) {
  if (!raw) return '';
  let c = String(raw).toLowerCase().replace('_', '-');
  if (c === 'nb' || c === 'nn') c = 'no';
  c = c.split('-')[0];
  return SUPPORTED.has(c) ? c : '';
}

function detectInitial() {
  const url = new URL(location.href);
  const q = normalizeCode(url.searchParams.get('lang'));
  if (q) {
    try { localStorage.setItem(STORAGE_KEY, q); } catch {}
    return q;
  }
  try {
    const saved = normalizeCode(localStorage.getItem(STORAGE_KEY));
    if (saved) return saved;
  } catch {}
  const list = (navigator.languages && navigator.languages.length)
    ? navigator.languages
    : [navigator.language || ''];
  for (const l of list) {
    const c = normalizeCode(l);
    if (c) return c;
  }
  return 'en';
}

function applyHtmlLang(code) {
  document.documentElement.lang = code;
  document.documentElement.dir = RTL.has(code) ? 'rtl' : 'ltr';
}

async function loadDict(code) {
  if (code === 'ru') return null;
  if (dictCache.has(code)) return dictCache.get(code);
  let res;
  try {
    res = await fetch(`/i18n/${code}.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
  } catch {
    return undefined;
  }
  let data;
  try {
    data = await res.json();
  } catch {
    return undefined;
  }
  const compiled = {
    map: data.map || {},
    phrases: Object.entries(data.phrases || {}).sort((a, b) => b[0].length - a[0].length),
    patterns: (data.patterns || []).map((p) => {
      try {
        return { re: new RegExp(p.re), t: p.t };
      } catch {
        return null;
      }
    }).filter(Boolean),
  };
  dictCache.set(code, compiled);
  return compiled;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function translateCore(core) {
  if (!dict || !core) return null;
  const flat = core.replace(/\s+/g, ' ').trim();
  const exact = dict.map[core] || dict.map[flat];
  if (exact) return exact;

  for (const p of dict.patterns) {
    const m = p.re.exec(core) || (flat !== core ? p.re.exec(flat) : null);
    if (!m) continue;
    return p.t.replace(/\{(\d+)\}/g, (_, i) => m[Number(i) + 1] ?? '');
  }

  let out = core;
  for (const [src, tr] of dict.phrases) {
    if (!out.includes(src)) continue;
    if (/^[\p{L}\p{N}]+$/u.test(src)) {
      const re = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRe(src)}(?![\\p{L}\\p{N}_])`, 'gu');
      out = out.replace(re, tr);
    } else {
      out = out.split(src).join(tr);
    }
  }
  return out !== core ? out : null;
}

function splitWs(raw) {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw);
  return { lead: m[1], core: m[2], trail: m[3] };
}

function translatePlain(raw) {
  const { lead, core, trail } = splitWs(raw);
  if (!CYR.test(core)) return null;
  const tr = translateCore(core);
  return tr == null ? null : lead + tr + trail;
}

function isSkipped(el) {
  return !!(el && el.closest && el.closest(SKIP_SELECTOR));
}

function isSkippedAttr(el) {
  return !!(el && el.closest && el.closest(SKIP_ATTR_SELECTOR));
}

function processTextNode(node) {
  if (!node || node.nodeType !== 3) return;
  const parent = node.parentElement;
  if (!parent || isSkipped(parent)) return;
  const raw = node.nodeValue;
  if (!raw || !raw.trim()) return;

  let original = ORIG_TEXT.get(node);
  const last = LAST_TEXT.get(node);
  if (original !== undefined && raw !== last) {
    // Текст изменил сам сайт (динамический рендер) — берём новое значение.
    if (!CYR.test(raw)) {
      ORIG_TEXT.delete(node);
      LAST_TEXT.delete(node);
      return;
    }
    original = raw;
    ORIG_TEXT.set(node, original);
  }
  if (original === undefined) {
    if (!dict || !CYR.test(raw)) return;
    original = raw;
    ORIG_TEXT.set(node, original);
  }

  let next = raw;
  if (dict) {
    const translated = translatePlain(original);
    if (translated != null) next = translated;
    else next = original;
  } else {
    next = original;
  }
  LAST_TEXT.set(node, next);
  if (next !== raw) node.nodeValue = next;
}

function processAttr(el, attr) {
  if (!el || el.nodeType !== 1 || !el.hasAttribute(attr)) return;
  if (isSkippedAttr(el)) return;
  const raw = el.getAttribute(attr);
  if (!raw || !raw.trim()) return;

  let origMap = ORIG_ATTR.get(el);
  if (!origMap) { origMap = {}; ORIG_ATTR.set(el, origMap); }
  let lastMap = LAST_ATTR.get(el);
  if (!lastMap) { lastMap = {}; LAST_ATTR.set(el, lastMap); }

  let original = origMap[attr];
  if (original !== undefined && raw !== lastMap[attr]) {
    if (!CYR.test(raw)) {
      delete origMap[attr];
      delete lastMap[attr];
      return;
    }
    original = raw;
    origMap[attr] = original;
  }
  if (original === undefined) {
    if (!dict || !CYR.test(raw)) return;
    original = raw;
    origMap[attr] = original;
  }

  let next = original;
  if (dict) {
    const translated = translatePlain(original);
    if (translated != null) next = translated;
  }
  lastMap[attr] = next;
  if (next !== raw) el.setAttribute(attr, next);
}

function walkTree(root, texts, attrs) {
  if (!root) return;
  if (root.nodeType === 3) {
    texts.add(root);
    return;
  }
  if (root.nodeType !== 1) return;
  if (!isSkippedAttr(root)) {
    for (const a of ATTRS) {
      if (root.hasAttribute(a)) attrs.push([root, a]);
    }
  }
  if (isSkipped(root)) return;
  for (const child of root.childNodes) walkTree(child, texts, attrs);
}

function processQueued(texts, attrs) {
  for (const node of texts) processTextNode(node);
  for (const [el, attr] of attrs) processAttr(el, attr);
}

function walkAll() {
  if (!document.body) return;
  const texts = new Set();
  const attrs = [];
  for (const child of document.body.childNodes) walkTree(child, texts, attrs);
  processQueued(texts, attrs);
}

function translateTitleString(src) {
  if (!dict) return src;
  const exact = dict.map[src];
  if (exact) return exact;
  const suffix = ' — Atlas';
  if (src.endsWith(suffix)) {
    const head = src.slice(0, -suffix.length);
    const tr = dict.map[head];
    if (tr) return tr + suffix;
  }
  return src;
}

function applyTitle() {
  const next = translateTitleString(titleSource);
  lastTitle = next;
  if (document.title !== next) document.title = next;
}

function handleTitleChange() {
  if (document.title === lastTitle) return;
  titleSource = document.title;
  applyTitle();
}

let observer = null;

function setupObserver() {
  if (observer || !document.body) return;
  observer = new MutationObserver((muts) => {
    if (!dict) return;
    const texts = new Set();
    const attrs = [];
    for (const m of muts) {
      if (m.type === 'childList') {
        for (const n of m.addedNodes) walkTree(n, texts, attrs);
      } else if (m.type === 'characterData') {
        texts.add(m.target);
      } else if (m.type === 'attributes' && m.attributeName && ATTRS.includes(m.attributeName)) {
        attrs.push([m.target, m.attributeName]);
      }
    }
    if (texts.size || attrs.length) processQueued(texts, attrs);
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS,
  });

  const headObs = new MutationObserver(() => handleTitleChange());
  if (document.head) headObs.observe(document.head, { childList: true, subtree: true, characterData: true });
}

function updateLangUi() {
  const cur = LANGS.find((l) => l.code === activeLang) || LANGS[0];
  const codeEl = document.getElementById('lang-code');
  if (codeEl) codeEl.textContent = activeLang.toUpperCase();
  const btn = document.getElementById('lang-toggle');
  if (btn) btn.setAttribute('data-lang', activeLang);
  const grid = document.getElementById('lang-grid');
  if (grid) {
    for (const b of grid.querySelectorAll('[data-lang-pick]')) {
      const on = b.getAttribute('data-lang-pick') === activeLang;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  return cur;
}

function updateUrlLang(code) {
  const url = new URL(location.href);
  if (url.searchParams.has('lang')) {
    url.searchParams.set('lang', code);
    history.replaceState(null, '', url);
  }
}

async function applyLanguage(code, { persist = false } = {}) {
  const valid = normalizeCode(code) || 'en';
  activeLang = valid;
  if (persist) {
    try { localStorage.setItem(STORAGE_KEY, valid); } catch {}
    updateUrlLang(valid);
  }
  applyHtmlLang(valid);
  const token = ++switchToken;
  const loaded = await loadDict(valid);
  if (token !== switchToken) return;
  // Если словарь выбранного языка не загрузился — откатываемся к английскому.
  if (loaded === undefined && valid !== 'en') {
    const en = await loadDict('en');
    if (token !== switchToken) return;
    dict = en === undefined ? null : en;
  } else {
    dict = loaded === undefined ? null : loaded;
  }
  updateLangUi();
  handleTitleChange();
  if (!dict) {
    // Русский: возвращаем исходные тексты.
    titleSource = titleSource || document.title;
    applyTitle();
  }
  walkAll();
  applyTitle();
  window.dispatchEvent(new CustomEvent('megathread:langchange', { detail: { lang: activeLang } }));
}

export function getLang() {
  return activeLang;
}

export function setLang(code) {
  return applyLanguage(code, { persist: true });
}

// Публичный помощник для динамических строк (если понадобится).
export function t(source) {
  return translateCore(source) ?? source;
}

function buildModal() {
  let modal = document.getElementById('lang-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.className = 'lang-modal';
  modal.id = 'lang-modal';
  modal.hidden = true;
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'lang-modal-title');

  const opts = LANGS.map((l) => `
    <button type="button" class="lang-opt" data-lang-pick="${l.code}" title="${l.en}" aria-pressed="false">
      <span class="lang-opt__name">${l.name}</span>
      <span class="lang-opt__en">${l.en}</span>
    </button>`).join('');

  modal.innerHTML = `
    <div class="lang-modal__backdrop" data-lang-close></div>
    <div class="lang-modal__card" role="document">
      <div class="lang-modal__head">
        <div class="lang-modal__heading">
          <h2 class="lang-modal__title" id="lang-modal-title">Язык интерфейса</h2>
          <p class="lang-modal__sub" data-no-i18n>Interface language</p>
        </div>
        <button type="button" class="icon-btn lang-modal__close" data-lang-close aria-label="Закрыть" title="Закрыть">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
      </div>
      <p class="lang-modal__note">Выберите язык — он сохранится в браузере и применится сразу. Статьи и комментарии остаются на языке автора.</p>
      <div class="lang-grid" id="lang-grid" data-no-i18n>${opts}</div>
    </div>`;
  document.body.appendChild(modal);

  modal.addEventListener('click', (e) => {
    const close = e.target.closest('[data-lang-close]');
    if (close) {
      closeModal();
      return;
    }
    const pick = e.target.closest('[data-lang-pick]');
    if (pick) {
      const code = pick.getAttribute('data-lang-pick');
      closeModal();
      setLang(code);
    }
  });
  return modal;
}

const DESKTOP_MQ = window.matchMedia('(min-width: 721px)');

function syncModalMode(modal) {
  const popover = DESKTOP_MQ.matches;
  modal.classList.toggle('lang-modal--popover', popover);
  modal.setAttribute('aria-modal', popover ? 'false' : 'true');
  return popover;
}

function openModal() {
  const modal = buildModal();
  const popover = syncModalMode(modal);
  modal.hidden = false;
  updateLangUi();
  document.body.classList.toggle('lang-modal-open', !popover);
  const active = modal.querySelector('.lang-opt.is-active');
  if (active) active.focus({ preventScroll: true });
}

function closeModal() {
  const modal = document.getElementById('lang-modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  modal.classList.remove('lang-modal--popover');
  document.body.classList.remove('lang-modal-open');
  const btn = document.getElementById('lang-toggle');
  if (btn) btn.focus({ preventScroll: true });
}

function setupUi() {
  const btn = document.getElementById('lang-toggle');
  if (btn && !btn.dataset.langBound) {
    btn.dataset.langBound = '1';
    btn.addEventListener('click', openModal);
  }
  if (!window.__mtLangKeys) {
    window.__mtLangKeys = true;
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });
    const onModeChange = () => {
      const modal = document.getElementById('lang-modal');
      if (!modal || modal.hidden) return;
      const popover = syncModalMode(modal);
      document.body.classList.toggle('lang-modal-open', !popover);
    };
    if (DESKTOP_MQ.addEventListener) DESKTOP_MQ.addEventListener('change', onModeChange);
    else if (DESKTOP_MQ.addListener) DESKTOP_MQ.addListener(onModeChange);
  }
}

function init() {
  titleSource = document.title;
  const initial = detectInitial();
  applyHtmlLang(initial);
  activeLang = initial;
  updateLangUi();
  setupUi();
  setupObserver();
  applyLanguage(initial);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
