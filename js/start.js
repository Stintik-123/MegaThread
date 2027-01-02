// Кнопка «Скопировать ссылку» на странице /start/.
(function () {
  var btn = document.getElementById('copy-start-link');
  var status = document.getElementById('copy-start-status');
  if (!btn) return;

  function show(text, ok) {
    if (!status) return;
    status.textContent = text;
    status.classList.toggle('is-ok', Boolean(ok));
    window.setTimeout(function () {
      if (status.textContent === text) status.textContent = '';
    }, 2600);
  }

  btn.addEventListener('click', function () {
    var url = btn.getAttribute('data-url') || (location.origin + '/start/');
    var done = function () { show('Ссылка скопирована', true); };
    var fail = function () { show('Скопируйте адрес из строки браузера', false); };

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(url).then(done).catch(fail);
      return;
    }
    try {
      var input = document.createElement('textarea');
      input.value = url;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(input);
      if (ok) done(); else fail();
    } catch (e) {
      fail();
    }
  });
})();
