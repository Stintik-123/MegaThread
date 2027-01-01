// Виджет комментариев: гостевая книга, статьи, гайды.
// Разметка: <section data-comments="guestbook|blog/<slug>|guides/<slug>">
// Внутри — контейнер [data-comments-root]. Скрипт сам рисует форму и список.

const formLoadedAt = Date.now();

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function timeAgo(ts) {
  const diff = Date.now() - Number(ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'только что';
  if (min < 60) return `${min} ${plural(min, ['минуту', 'минуты', 'минут'])} назад`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} ${plural(hours, ['час', 'часа', 'часов'])} назад`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ${plural(days, ['день', 'дня', 'дней'])} назад`;
  return new Date(Number(ts)).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

function plural(n, forms) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

function commentHtml(c) {
  const iso = new Date(Number(c.created_at)).toISOString();
  return `<article class="comment" data-id="${Number(c.id) || 0}">
    <header class="comment__head">
      <b class="comment__author">${esc(c.author)}</b>
      <time class="comment__time" datetime="${iso}" title="${esc(new Date(Number(c.created_at)).toLocaleString('ru-RU'))}">${esc(timeAgo(c.created_at))}</time>
    </header>
    <p class="comment__body">${esc(c.body)}</p>
  </article>`;
}

function formHtml(isGuestbook) {
  return `<form class="comment-form" novalidate>
    <p class="comment-form__title">${isGuestbook ? 'Оставить запись' : 'Оставить комментарий'}</p>
    <div class="comment-form__grid">
      <label class="field">
        <span class="field__label">Имя</span>
        <input class="input" name="author" type="text" maxlength="40" placeholder="Как вас подписать" autocomplete="nickname">
      </label>
      <label class="field field--hp" aria-hidden="true">Website
        <input name="website" type="text" tabindex="-1" autocomplete="off">
      </label>
    </div>
    <label class="field">
      <span class="field__label">Текст</span>
      <textarea class="input textarea" name="body" rows="3" maxlength="3000" placeholder="${isGuestbook ? 'Отзыв, вопрос или предложение…' : 'Ваш комментарий…'}" required></textarea>
    </label>
    <div class="comment-form__actions">
      <button class="btn btn--primary" type="submit">Отправить</button>
      <span class="comment-form__status" role="status" aria-live="polite"></span>
    </div>
  </form>`;
}

async function initWidget(section) {
  const page = section.getAttribute('data-comments');
  const root = section.querySelector('[data-comments-root]');
  if (!page || !root) return;

  const isGuestbook = page === 'guestbook';
  root.innerHTML = `${formHtml(isGuestbook)}<div class="comments__list" data-comments-list><p class="comments__loading">Загружаем…</p></div>`;

  const form = root.querySelector('form');
  const list = root.querySelector('[data-comments-list]');
  const status = form.querySelector('.comment-form__status');
  const submitBtn = form.querySelector('button[type="submit"]');

  function setStatus(text, kind = '') {
    status.textContent = text;
    status.className = `comment-form__status${kind ? ` is-${kind}` : ''}`;
  }

  function renderList(comments) {
    if (!comments.length) {
      list.innerHTML = `<p class="comments__empty">${isGuestbook ? 'Записей пока нет — будьте первым.' : 'Комментариев пока нет — начните обсуждение.'}</p>`;
      return;
    }
    list.innerHTML = comments.map(commentHtml).join('');
  }

  try {
    const res = await fetch(`/api/comments?page=${encodeURIComponent(page)}`, { headers: { accept: 'application/json' } });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Ошибка загрузки');
    renderList(data.comments || []);
  } catch (e) {
    list.innerHTML = `<p class="comments__empty">Не удалось загрузить комментарии. Обновите страницу чуть позже.</p>`;
  }

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    setStatus('');
    const fd = new FormData(form);
    const author = String(fd.get('author') || '').trim() || 'Аноним';
    const body = String(fd.get('body') || '').trim();
    const website = String(fd.get('website') || '');

    if (author.length < 2) return setStatus('Имя слишком короткое — минимум 2 символа.', 'error');
    if (body.length < 2) return setStatus('Напишите хоть пару слов.', 'error');

    submitBtn.disabled = true;
    setStatus('Отправляем…');
    try {
      const res = await fetch('/api/comments', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ page, author, body, website, ts: formLoadedAt }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'Не удалось отправить комментарий.');
      const c = data.comment;
      const empty = list.querySelector('.comments__empty');
      if (empty) list.innerHTML = '';
      list.insertAdjacentHTML('afterbegin', commentHtml(c));
      form.querySelector('[name="body"]').value = '';
      setStatus('Готово — комментарий опубликован.', 'ok');
    } catch (e) {
      setStatus(e.message || 'Ошибка сети. Попробуйте ещё раз.', 'error');
    } finally {
      submitBtn.disabled = false;
    }
  });
}

document.querySelectorAll('[data-comments]').forEach(initWidget);
