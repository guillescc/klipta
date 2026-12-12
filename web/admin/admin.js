'use strict';
/* Panel de administración. Todo lo que viene del servidor se inserta con textContent (nunca innerHTML). */
const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return e;
};

let csrf = '';
let me = null;
let clockOffset = 0; // servidor - navegador, solo para mostrar la cuenta regresiva
let launch = null;
let wl = { q: '', offset: 0, limit: 25, total: 0, filtered: 0 };

async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch(`/api/admin${path}`, {
    method,
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) {
    location.replace('/admin/login');
    throw new Error('Sesión vencida');
  }
  let d = {};
  try {
    d = await r.json();
  } catch {
    /* sin cuerpo */
  }
  if (!r.ok) {
    const e = new Error(d.message || 'Error inesperado');
    e.code = d.error;
    throw e;
  }
  return d;
}

function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), 3500);
}

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '-');
const pad = (n) => String(n).padStart(2, '0');
function fmtLeft(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  return `${d ? `${d} d ` : ''}${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}
const nowServer = () => Date.now() + clockOffset;

/* ---------- confirmación con código 2FA ---------- */
function confirmWithCode({ title, text, button = 'Confirmar', run }) {
  return new Promise((resolve) => {
    const dlg = $('#dlg');
    const code = $('#dlgCode');
    const msg = $('#dlgMsg');
    const ok = $('#dlgOk');
    $('#dlgTitle').textContent = title;
    $('#dlgText').textContent = text;
    ok.textContent = button;
    code.value = '';
    msg.textContent = '';
    dlg.hidden = false;
    code.focus();
    const close = (v) => {
      dlg.hidden = true;
      $('#dlgForm').onsubmit = null;
      $('#dlgCancel').onclick = null;
      resolve(v);
    };
    code.oninput = () => (code.value = code.value.replace(/\D/g, '').slice(0, 6));
    $('#dlgCancel').onclick = () => close(false);
    $('#dlgForm').onsubmit = async (e) => {
      e.preventDefault();
      if (!/^\d{6}$/.test(code.value)) {
        msg.textContent = 'Ingresá los 6 dígitos de tu app.';
        return;
      }
      ok.disabled = true;
      msg.textContent = '';
      try {
        await run(code.value);
        close(true);
      } catch (err) {
        msg.textContent = err.message;
        code.value = '';
        code.focus();
      } finally {
        ok.disabled = false;
      }
    };
  });
}
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#dlg').hidden) $('#dlgCancel').click();
});

/* ---------- lanzamiento ---------- */
function paintLaunch() {
  if (!launch) return;
  const pill = $('#stPill');
  const at = launch.launchAt ? Date.parse(launch.launchAt) : null;
  const open = launch.launched;
  pill.className = `pill ${open ? 'ok' : at ? 'warn' : ''}`;
  $('#stText').textContent = open ? 'Abierto al público' : at ? 'Apertura programada' : 'Bloqueado para el público';
  if (open) {
    $('#stCount').textContent = 'ABIERTO';
    $('#stSub').textContent = `Desde ${fmtDate(launch.launchAt)}. Cualquiera puede entrar a la app.`;
  } else if (at) {
    $('#stCount').textContent = fmtLeft(at - nowServer());
    $('#stSub').textContent = `Se abre el ${fmtDate(launch.launchAt)} (hora del servidor). Hasta entonces el público ve la lista de espera.`;
    if (at - nowServer() <= 0) refreshLaunch();
  } else {
    $('#stCount').textContent = 'BLOQUEADO';
    $('#stSub').textContent = 'El público solo ve la lista de espera. Los administradores pueden entrar a la app.';
  }
  $('#btnNotify').disabled = !(me?.security.mail && open);
  paintNotifyNote();
}

async function refreshLaunch() {
  try {
    launch = await api('/launch');
    clockOffset = Date.parse(launch.serverNow) - Date.now();
    paintLaunch();
  } catch {
    /* se reintenta en el próximo ciclo */
  }
}

const secondsFromInputs = () => (Number($('#d').value) || 0) * 86400 + (Number($('#h').value) || 0) * 3600 + (Number($('#m').value) || 0) * 60;

function paintPreview() {
  const s = secondsFromInputs();
  const ok = s >= 60 && s <= 365 * 86400;
  $('#btnSchedule').disabled = !ok;
  $('#preview').textContent = ok ? `Abrirá el ${new Date(nowServer() + s * 1000).toLocaleString('es-AR', { dateStyle: 'full', timeStyle: 'short' })}` : 'Elegí entre 1 minuto y 365 días.';
}

function setInputs(sec) {
  $('#d').value = Math.floor(sec / 86400);
  $('#h').value = Math.floor((sec % 86400) / 3600);
  $('#m').value = Math.floor((sec % 3600) / 60);
  paintPreview();
}

async function launchAction(action, extra, title, text, button) {
  const done = await confirmWithCode({
    title,
    text,
    button,
    run: async (code) => {
      launch = await api('/launch', { method: 'POST', body: { action, ...extra, code } });
      clockOffset = Date.parse(launch.serverNow) - Date.now();
    },
  });
  if (done) {
    paintLaunch();
    toast('Listo. Cambio aplicado.');
  }
}

/* ---------- lista de espera ---------- */
function paintNotifyNote() {
  const note = $('#notifyNote');
  if (!me) return;
  if (!me.security.mail) note.textContent = 'Para enviar avisos por email hay que configurar SMTP_URL y PUBLIC_URL en el servidor.';
  else if (!launch?.launched) note.textContent = 'El aviso de lanzamiento se puede enviar cuando la página esté abierta al público.';
  else note.textContent = 'Envía un email a quienes todavía no recibieron el aviso (hasta 200 por vez).';
}

async function loadWaitlist() {
  const d = await api(`/waitlist?q=${encodeURIComponent(wl.q)}&limit=${wl.limit}&offset=${wl.offset}`);
  wl.total = d.total;
  wl.filtered = d.filtered;
  $('#wTotal').textContent = d.total;
  $('#wNotified').textContent = d.notified;
  $('#wPending').textContent = d.pending;
  const body = $('#wBody');
  body.replaceChildren();
  if (!d.items.length) body.append(el('tr', {}, el('td', { class: 'empty', colspan: 4 }, wl.q ? 'Ningún email coincide.' : 'Todavía no hay nadie en la lista.')));
  for (const w of d.items) {
    const del = el('button', { class: 'btn g sm', type: 'button' }, 'Borrar');
    let armed = false;
    del.addEventListener('click', async () => {
      if (!armed) {
        armed = true;
        del.textContent = '¿Seguro?';
        setTimeout(() => {
          armed = false;
          del.textContent = 'Borrar';
        }, 3000);
        return;
      }
      try {
        await api(`/waitlist/${w.id}`, { method: 'DELETE' });
        toast('Email borrado.');
        loadWaitlist();
      } catch (e) {
        toast(e.message);
      }
    });
    body.append(el('tr', {}, el('td', { class: 'e' }, w.email), el('td', { class: 'nw' }, fmtDate(w.createdAt)), el('td', { class: 'nw' }, w.notifiedAt ? fmtDate(w.notifiedAt) : 'pendiente'), el('td', {}, del)));
  }
  const from = d.filtered ? wl.offset + 1 : 0;
  $('#pageInfo').textContent = `${from}-${Math.min(wl.offset + wl.limit, d.filtered)} de ${d.filtered}`;
  $('#prev').disabled = wl.offset === 0;
  $('#next').disabled = wl.offset + wl.limit >= d.filtered;
}

/* ---------- seguridad ---------- */
function check(state, title, detail) {
  return el('li', { class: state }, el('b', {}, state === 'ok' ? '✓' : state === 'warn' ? '!' : '✕'), el('span', {}, title, detail ? el('small', {}, detail) : null));
}

const ACTIONS = {
  login_ok: 'Inicio de sesión',
  login_failed: 'Intento de acceso fallido',
  logout: 'Cierre de sesión',
  logout_others: 'Cerró otras sesiones',
  stepup_failed: 'Código de confirmación incorrecto',
  launch_schedule: 'Programó la apertura',
  launch_open_now: 'Abrió al público',
  launch_lock: 'Bloqueó al público',
  waitlist_delete: 'Borró un email',
  waitlist_export: 'Exportó la lista',
  waitlist_notify: 'Envió avisos',
};

async function loadSecurity() {
  const s = me.security;
  const list = $('#checks');
  list.replaceChildren(
    check('ok', 'Verificación en dos pasos obligatoria', 'Contraseña + código de tu app en cada acceso.'),
    s.https ? check('ok', 'Conexión cifrada (HTTPS)') : check(s.production ? 'bad' : 'warn', 'Estás entrando por HTTP', s.production ? 'En producción hay que usar HTTPS.' : 'Es normal en desarrollo local.'),
    s.forceHttps ? check('ok', 'Redirección automática a HTTPS') : check(s.production ? 'bad' : 'warn', 'La redirección a HTTPS está desactivada'),
    s.ipAllowlist ? check('ok', 'El panel solo responde a IP autorizadas') : check('warn', 'El panel es accesible desde cualquier IP', 'Recomendado: definir ADMIN_IP_ALLOWLIST si tenés IP fija.'),
    s.mail ? check('ok', 'Avisos por email configurados') : check('warn', 'Avisos por email sin configurar', 'Definí SMTP_URL y PUBLIC_URL.'),
    check('ok', `Las sesiones vencen a los ${s.sessionIdleMin} min sin actividad y a las ${s.sessionMaxHours} h como máximo`),
  );

  const sess = await api('/sessions');
  const sb = $('#sBody');
  sb.replaceChildren();
  for (const x of sess.items) sb.append(el('tr', {}, el('td', { class: 'nw' }, fmtDate(x.createdAt), x.current ? ' (esta)' : ''), el('td', { class: 'nw' }, fmtDate(x.lastSeen)), el('td', { class: 'nw' }, x.ip || '-')));

  const audit = await api('/audit?limit=100');
  const ab = $('#aBody');
  ab.replaceChildren();
  for (const a of audit.items) ab.append(el('tr', {}, el('td', { class: 'nw' }, fmtDate(a.at)), el('td', {}, a.actor || '-'), el('td', {}, ACTIONS[a.action] || a.action), el('td', { class: 'e' }, a.detail || ''), el('td', { class: 'nw' }, a.ip || '')));
}

/* ---------- pestañas ---------- */
function showTab(name) {
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
  for (const p of document.querySelectorAll('.panel')) p.hidden = p.id !== `tab-${name}`;
  if (name === 'waitlist') loadWaitlist().catch((e) => toast(e.message));
  if (name === 'security') loadSecurity().catch((e) => toast(e.message));
}

/* ---------- arranque ---------- */
async function init() {
  try {
    me = await api('/me');
  } catch {
    return;
  }
  csrf = me.csrf;
  clockOffset = Date.parse(me.serverNow) - Date.now();
  $('#who').textContent = me.username;

  for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => showTab(b.dataset.tab));
  for (const c of document.querySelectorAll('[data-preset]')) c.addEventListener('click', () => setInputs(Number(c.dataset.preset)));
  for (const id of ['d', 'h', 'm']) $(`#${id}`).addEventListener('input', paintPreview);

  $('#btnSchedule').addEventListener('click', () => {
    const s = secondsFromInputs();
    launchAction('schedule', { seconds: s }, 'Programar apertura', `El público podrá entrar en ${fmtLeft(s * 1000)}, el ${new Date(nowServer() + s * 1000).toLocaleString('es-AR', { dateStyle: 'full', timeStyle: 'short' })}`, 'Programar');
  });
  $('#btnOpen').addEventListener('click', () => launchAction('unlock_now', {}, 'Abrir al público ahora', 'Desde este momento cualquier persona podrá entrar a la app.', 'Abrir ahora'));
  $('#btnLock').addEventListener('click', () => launchAction('lock', {}, 'Volver a bloquear', 'El público dejará de poder entrar a la app y volverá a ver la lista de espera.', 'Bloquear'));

  let t;
  $('#q').addEventListener('input', (e) => {
    clearTimeout(t);
    t = setTimeout(() => {
      wl.q = e.target.value.trim();
      wl.offset = 0;
      loadWaitlist().catch((err) => toast(err.message));
    }, 250);
  });
  $('#prev').addEventListener('click', () => {
    wl.offset = Math.max(0, wl.offset - wl.limit);
    loadWaitlist();
  });
  $('#next').addEventListener('click', () => {
    wl.offset += wl.limit;
    loadWaitlist();
  });
  $('#btnNotify').addEventListener('click', async () => {
    let result = null;
    const done = await confirmWithCode({
      title: 'Avisar del lanzamiento',
      text: 'Se envía un email a quienes todavía no recibieron el aviso (hasta 200 por vez).',
      button: 'Enviar avisos',
      run: async (code) => {
        result = await api('/waitlist/notify', { method: 'POST', body: { code } });
      },
    });
    if (done && result) {
      toast(`Enviados: ${result.sent}. Fallidos: ${result.failed}. Pendientes: ${result.remaining}`);
      loadWaitlist();
    }
  });
  $('#btnOthers').addEventListener('click', async () => {
    try {
      const r = await api('/logout-others', { method: 'POST' });
      toast(`Sesiones cerradas: ${r.closed}`);
      loadSecurity();
    } catch (e) {
      toast(e.message);
    }
  });
  $('#logout').addEventListener('click', async () => {
    try {
      await api('/logout', { method: 'POST' });
    } finally {
      location.replace('/admin/login');
    }
  });

  setInputs(86400);
  await refreshLaunch();
  setInterval(paintLaunch, 1000);
  setInterval(refreshLaunch, 20000);
}
init();
