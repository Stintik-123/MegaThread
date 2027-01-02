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
    imageFile: document.getElementById('article-image-file'),
    imageUrlBtn: document.getElementById('article-image-url'),
    videoBtn: document.getElementById('article-video-url'),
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
    setStatus('Восстановлен черновик.');
  }

  // Раздел из query-строки: /write/?type=guide
  const urlType = new URLSearchParams(location.search).get('type');
  if (urlType === 'guide' || urlType === 'article') els.type.value = urlType;

  function randomNickname() {
    const adjectives = ['Ночной', 'Тихий', 'Быстрый', 'Рыжий', 'Дикий', 'Стальной', 'Туманный', 'Яркий', 'Хитрый', 'Вольный', 'Сонный', 'Дерзкий'];
    const nouns = ['Енот', 'Лис', 'Кот', 'Ворон', 'Барс', 'Дракон', 'Пират', 'Странник', 'Хакер', 'Маг', 'Тигр', 'Филин'];
    const adjective = adjectives[Math.floor(Math.random() * adjectives.length)];
    const noun = nouns[Math.floor(Math.random() * nouns.length)];
    const number = Math.floor(10 + Math.random() * 90);
    return `${adjective}${noun}${number}`;
  }

  restoreDraft();
  if (!els.author.value.trim()) els.author.value = randomNickname();
  ['input', 'change'].forEach((ev) => form.addEventListener(ev, saveDraft));

  // --- Медиа: фото с компьютера, фото по ссылке, видео ---
  function insertAtCursor(text, block = false) {
    const ta = els.body;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? start;
    const before = ta.value.slice(0, start);
    const after = ta.value.slice(end);
    let chunk = text;
    if (block) {
      const pre = before && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : '';
      const post = after && !after.startsWith('\n') ? '\n\n' : after ? '' : '\n';
      chunk = pre + text + post;
    }
    ta.value = before + chunk + after;
    const pos = before.length + chunk.length;
    ta.focus();
    ta.setSelectionRange(pos, pos);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Не удалось прочитать файл.'));
      reader.readAsDataURL(file);
    });
  }

  els.imageFile?.addEventListener('change', async () => {
    const file = els.imageFile.files && els.imageFile.files[0];
    els.imageFile.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
      setStatus('Поддерживаются только JPEG, PNG, WebP и GIF.', 'error');
      return;
    }
    if (file.size > 600 * 1024) {
      setStatus(`Картинка больше 600 КБ (${Math.round(file.size / 1024)} КБ). Сожмите её и попробуйте снова.`, 'error');
      return;
    }
    setStatus('Загружаем фото…');
    try {
      const dataUrl = await fileToDataUrl(file);
      const res = await fetch('/api/media', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dataUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'Не удалось загрузить фото.');
      const alt = (file.name || 'Фото').replace(/\.[a-z0-9]+$/i, '').replace(/[\[\]]/g, '').slice(0, 80) || 'Фото';
      insertAtCursor(`![${alt}](${data.url})`, true);
      setStatus('Фото вставлено в текст.', 'ok');
    } catch (e) {
      setStatus(e.message || 'Ошибка сети.', 'error');
    }
  });

  els.imageUrlBtn?.addEventListener('click', () => {
    const raw = window.prompt('Адрес картинки (начинается с https://):');
    if (raw === null) return;
    const u = raw.trim();
    if (!/^https?:\/\//i.test(u) || /\s/.test(u)) {
      setStatus('Нужна прямая ссылка на картинку, начинающаяся с https://', 'error');
      return;
    }
    let alt = window.prompt('Подпись к фото (необязательно):', '') ?? '';
    alt = alt.replace(/[\[\]]/g, '').trim();
    insertAtCursor(`![${alt}](${u})`, true);
    setStatus('Картинка вставлена в текст.', 'ok');
  });

  els.videoBtn?.addEventListener('click', () => {
    const raw = window.prompt('Ссылка на YouTube или Vimeo (например, https://www.youtube.com/watch?v=…):');
    if (raw === null) return;
    const u = raw.trim();
    if (!/^https?:\/\//i.test(u) || /\s/.test(u)) {
      setStatus('Нужна ссылка, начинающаяся с https://', 'error');
      return;
    }
    insertAtCursor(u, true);
    setStatus('Видео вставлено: в предпросмотре и на странице оно станет плеером.', 'ok');
  });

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
