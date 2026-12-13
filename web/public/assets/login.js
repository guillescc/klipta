(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var consent = $('#consent'), google = $('#google'), note = $('#note');

  function say(el, text, ok) { el.textContent = text; el.className = el.className.replace(/\bok\b/g, '').trim() + (ok ? ' ok' : ''); }
  function banner(text, ok) { note.hidden = false; note.className = 'note ' + (ok ? 'ok' : 'bad'); note.textContent = text; }
  function post(path, body) {
    return fetch('/api/auth' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); });
  }

  // mensajes que vienen en la dirección (volvemos de Google o del enlace del email)
  var q = new URLSearchParams(location.search);
  if (q.get('verified') === '1') banner('Email confirmado. Ya podés ingresar.', true);
  if (q.get('verified') === '0') banner('El enlace venció o ya se usó. Creá la cuenta de nuevo para recibir otro.', false);
  var errs = { google: 'No pudimos ingresar con Google. Probá de nuevo.', google_cancel: 'Cancelaste el ingreso con Google.', google_off: 'El ingreso con Google todavía no está disponible.', consent: 'Primero aceptá los Términos y la Política de privacidad.' };
  if (q.get('error') && errs[q.get('error')]) banner(errs[q.get('error')], false);
  if (location.search) history.replaceState(null, '', location.pathname);

  // Google solo se habilita si el servidor lo tiene configurado, y con los términos aceptados
  fetch('/api/auth/config').then(function (r) { return r.json(); }).then(function (c) {
    if (!c.google) return;
    google.hidden = false; $('#or').hidden = false;
    sync();
  }).catch(function () {});
  function sync() { google.setAttribute('aria-disabled', consent.checked ? 'false' : 'true'); }
  consent.addEventListener('change', sync);
  sync();
  google.addEventListener('click', function (e) { if (!consent.checked) { e.preventDefault(); banner('Primero aceptá los Términos y la Política de privacidad.', false); } });

  // pestañas
  var tabs = document.querySelectorAll('.tabs button');
  Array.prototype.forEach.call(tabs, function (b) {
    b.addEventListener('click', function () {
      Array.prototype.forEach.call(tabs, function (x) { x.setAttribute('aria-selected', String(x === b)); });
      $('#fLogin').hidden = b.dataset.t !== 'login';
      $('#fSignup').hidden = b.dataset.t !== 'signup';
    });
  });

  $('#fLogin').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = e.target.querySelector('button[type=submit]'), msg = $('#lMsg');
    btn.disabled = true; say(msg, '', false);
    post('/login', { email: $('#lEmail').value, password: $('#lPass').value }).then(function (r) {
      if (r.ok) { location.assign('/cuenta'); return; }
      say(msg, r.d.message || 'No pudimos ingresar.', false);
    }).catch(function () { say(msg, 'No hay conexión con el servidor.', false); }).then(function () { btn.disabled = false; });
  });

  $('#fSignup').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = e.target.querySelector('button[type=submit]'), msg = $('#sMsg');
    if (!consent.checked) { say(msg, 'Tenés que aceptar los Términos y la Política de privacidad.', false); return; }
    btn.disabled = true; say(msg, '', false);
    post('/signup', { email: $('#sEmail').value, password: $('#sPass').value, consent: true }).then(function (r) {
      if (r.ok) { say(msg, 'Listo. Revisá tu email y abrí el enlace para confirmar la cuenta.', true); e.target.reset(); return; }
      say(msg, r.d.message || 'No pudimos crear la cuenta.', false);
    }).catch(function () { say(msg, 'No hay conexión con el servidor.', false); }).then(function () { btn.disabled = false; });
  });
})();
