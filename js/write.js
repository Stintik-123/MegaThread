// Редактор статьи/гайда: открытая публикация без ключа, черновик в localStorage,
// предпросмотр Markdown и отправка в /api/articles.

const formLoadedAt = Date.now();
const DRAFT_KEY = 'megathread.write-draft.v1';

const form = document.getElementById('article-form');
if (form) {
  const els = {
    type: form.querySelector('[name="type"]'),
    author: form.querySelector('[name="author"]'),
    title: form.querySelector('[name="title"]'),
    description: form.querySelector('[name="description"]'),
    tags: form.querySelector('[name="tags"]'),
    body: form.querySelector('[name="body"]'),
    website: form.querySelector('[name="website"]'),
    status: document.getElementById('article-status'),
    submit: document.getElementById('article-submit'),
    previewBtn: document.getElementById('article-preview-btn'),
    preview: document.getElementById('article-preview'),
  };

  function setStatus(text, kind = '') {
    els.status.textContent = text;
    els.status.className = `editor__status${kind ? ` is-${kind}` : ''}`;
  }

  // --- Черновик ---------------------------------------------------------
  let saveTimer = 0;
  function saveDraft() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        const draft = {
          type: els.type.value,
          author: els.author.value,
          title: els.title.value,
          description: els.description.value,
          tags: els.tags.value,
          body: els.body.value,
          savedAt: Date.now(),
        };
        const hasContent = draft.title.trim() || draft.body.trim();
        if (hasContent) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
        else localStorage.removeItem(DRAFT_KEY);
      } catch (e) {}
    }, 400);
  }

  function restoreDraft() {
    let draft;
    try {
      draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    } catch (e) {
      draft = null;
    }
    if (!draft || (!draft.title && !draft.body)) return;
    // Не затираем раздел, выбранный через ?type=
    const urlType = new URLSearchParams(location.search).get('type');
    if (!urlType && draft.type) els.type.value = draft.type;
    if (!els.author.value) els.author.value = draft.author || '';
    if (!els.title.value) els.title.value = draft.title || '';
    if (!els.description.value) els.description.value = draft.description || '';
    if (!els.tags.value) els.tags.value = draft.tags || '';
    if (!els.body.value) els.body.value = draft.body || '';
    setStatus(`Восстановлен черновик${draft.savedAt ? ` от ${new Date(draft.savedAt).toLocaleString('ru-RU')}` : ''}.`);
  }

  // Раздел из query-строки: /write/?type=guide
  const urlType = new URLSearchParams(location.search).get('type');
  if (urlType === 'guide' || urlType === 'article') els.type.value = urlType;

  restoreDraft();
  ['input', 'change'].forEach((ev) => form.addEventListener(ev, saveDraft));

  // --- Предпросмотр -----------------------------------------------------
  els.previewBtn.addEventListener('click', async () => {
    const md = els.body.value.trim();
    if (!md) {
      setStatus('Сначала напишите текст.', 'error');
      return;
    }
    els.previewBtn.disabled = true;
    try {
      const res = await fetch('/api/markdown', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ md }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Не удалось построить предпросмотр.');
      els.preview.innerHTML = data.html;
      els.preview.hidden = false;
      setStatus('Предпросмотр обновлён — он под формой.', 'ok');
      els.preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      setStatus(e.message || 'Ошибка сети.', 'error');
    } finally {
      els.previewBtn.disabled = false;
    }
  });

  // --- Публикация -------------------------------------------------------
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    setStatus('');

    const payload = {
      type: els.type.value,
      author: els.author.value.trim() || 'Аноним',
      title: els.title.value.trim().replace(/\s+/g, ' '),
      description: els.description.value.trim(),
      tags: els.tags.value.trim(),
      body: els.body.value.trim(),
      website: els.website.value,
      ts: formLoadedAt,
    };

    if (payload.title.length < 4) return setStatus('Заголовок слишком короткий — минимум 4 символа.', 'error');
    if (payload.author.length < 2) return setStatus('Укажите имя автора — минимум 2 символа.', 'error');
    if (payload.description && payload.description.length < 10) return setStatus('Описание слишком короткое — либо уберите его, либо напишите пару предложений.', 'error');
    if (payload.body.length < 80) return setStatus(`Текст слишком короткий (${payload.body.length} из 80 символов минимум). Расскажите чуть подробнее.`, 'error');

    els.submit.disabled = true;
    setStatus('Публикуем…');
    try {
      const res = await fetch('/api/articles', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'Не удалось опубликовать материал.');
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch (e) {}
      setStatus('Опубликовано! Переходим к материалу…', 'ok');
      location.href = data.url || '/blog/';
    } catch (e) {
      setStatus(e.message || 'Ошибка сети. Попробуйте ещё раз.', 'error');
      els.submit.disabled = false;
    }
  });
}
