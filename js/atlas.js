// Atlas: home articles + mobile tabbar
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  function escapeHome(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatHomeDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    try {
      return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return String(iso).slice(0, 10);
    }
  }

  async function loadHomeArticles() {
    const box = $('#home-articles');
    if (!box) return;
    try {
      const res = await fetch('/api/articles?type=all&limit=6', { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error('status');
      const data = await res.json();
      const list = (data && data.articles) || [];
      if (!list.length) {
        box.innerHTML = '<p class="home-empty">Пока нет материалов. <a href="/write/">Написать</a></p>';
        return;
      }
      box.innerHTML = list
        .map((a) => {
          const kind = a.type === 'guide' ? 'Гайд' : 'Статья';
          const desc = escapeHome(a.description || '');
          const meta = [formatHomeDate(a.created_at), a.author].filter(Boolean).join(' · ');
          return `<a class="postcard" href="${escapeHome(a.url)}">
            <span class="postcard__type">${kind}</span>
            <span class="postcard__title">${escapeHome(a.title)}</span>
            ${desc ? `<span class="postcard__desc">${desc}</span>` : ''}
            ${meta ? `<span class="postcard__meta">${escapeHome(meta)}</span>` : ''}
          </a>`;
        })
        .join('');
    } catch {
      box.innerHTML = '<p class="home-empty">Не удалось загрузить. <a href="/blog/">Блог</a> · <a href="/guides/">Гайды</a></p>';
    }
  }

  function wireTabbar() {
    const more = $('#tabbar-more');
    const burger = $('#burger');
    if (more) {
      more.addEventListener('click', () => {
        if (document.body.classList.contains('nav-open')) {
          document.body.classList.remove('nav-open');
          if (burger) burger.setAttribute('aria-expanded', 'false');
        } else {
          document.body.classList.add('nav-open');
          if (burger) burger.setAttribute('aria-expanded', 'true');
        }
      });
    }

    const path = location.pathname.replace(/\/+$/, '') || '/';
    let tab = 'home';
    if (path.startsWith('/search')) tab = 'search';
    else if (path.startsWith('/blog') || path.startsWith('/guides')) tab = 'blog';
    else if (path.startsWith('/favorites')) tab = 'favorites';
    $$('.tabbar__item[data-tab]').forEach((a) => {
      a.classList.toggle('is-active', a.getAttribute('data-tab') === tab);
    });

    try {
      const s = JSON.parse(localStorage.getItem('megathread.v1') || '{}');
      const n = Array.isArray(s.favorites) ? s.favorites.length : 0;
      const badge = $('#tabbar-fav-badge');
      if (badge) {
        badge.textContent = String(n);
        badge.hidden = n === 0;
      }
    } catch (_) {}
  }

  if (document.title.includes('MegaThread')) {
    document.title = document.title.replace(/MegaThread/g, 'Atlas');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      loadHomeArticles();
      wireTabbar();
    });
  } else {
    loadHomeArticles();
    wireTabbar();
  }
})();
