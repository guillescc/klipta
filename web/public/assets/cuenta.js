(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var csrf = '';
  function post(path, body) {
    return fetch('/api/auth' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); });
  }
  function show(id) { ['plain', 'verify', 'enroll', 'active'].forEach(function (s) { $('#' + s).hidden = s !== id; }); }

  function load() {
    fetch('/api/auth/me', { cache: 'no-store' }).then(function (r) {
      if (r.status === 401) { location.replace('/login'); return null; }
      return r.json();
    }).then(function (me) {
      if (!me) return;
      csrf = me.csrf;
      $('#who').textContent = me.email;
      $('#logout').hidden = false;
      show({ none: 'plain', verify: 'verify', enroll: 'enroll', active: 'active' }[me.admin] || 'plain');
    }).catch(function () { $('#who').textContent = 'No se pudo cargar tu cuenta.'; });
  }

  function digits(el) { el.addEventListener('input', function () { el.value = el.value.replace(/\D/g, '').slice(0, 6); }); }
  digits($('#vCode')); digits($('#eCode'));

  $('#fVerify').addEventListener('submit', function (e) {
    e.preventDefault();
    $('#vMsg').textContent = '';
    post('/admin/elevate', { code: $('#vCode').value }).then(function (r) {
      if (r.ok) { location.assign('/'); return; }
      $('#vMsg').textContent = r.d.message || 'No se pudo verificar.'; $('#vCode').value = '';
    });
  });

  $('#eStart').addEventListener('click', function () {
    post('/admin/enroll/start').then(function (r) {
      if (!r.ok) { $('#eMsg').textContent = r.d.message || 'No disponible.'; return; }
      $('#eSecret').textContent = r.d.secret;
      $('#eUri').setAttribute('href', r.d.uri);
      $('#eBox').hidden = false; $('#eStart').hidden = true;
      $('#eCode').focus();
    });
  });
  $('#fEnroll').addEventListener('submit', function (e) {
    e.preventDefault();
    $('#eMsg').textContent = '';
    post('/admin/enroll/confirm', { code: $('#eCode').value }).then(function (r) {
      if (r.ok) { location.assign('/'); return; }
      $('#eMsg').textContent = r.d.message || 'No se pudo confirmar.'; $('#eCode').value = '';
    });
  });

  $('#logout').addEventListener('click', function () {
    post('/logout').then(function () { location.replace('/login'); });
  });
  load();
})();
