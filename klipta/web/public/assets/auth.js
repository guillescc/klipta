const f = document.getElementById('f');
const msg = document.getElementById('msg');
const go = document.getElementById('go');
const code = document.getElementById('code');

code.addEventListener('input', () => {
  code.value = code.value.replace(/\D/g, '').slice(0, 6);
});

f.addEventListener('submit', async (e) => {
  e.preventDefault();
  msg.className = 'msg';
  msg.textContent = '';
  const body = { username: f.username.value.trim(), password: f.password.value, code: code.value.trim() };
  if (!body.username || !body.password || !/^\d{6}$/.test(body.code)) {
    msg.textContent = 'Completá usuario, contraseña y el código de 6 dígitos.';
    return;
  }
  go.disabled = true;
  try {
    const r = await fetch('/api/admin/login', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) {
      location.replace('/admin');
      return;
    }
    msg.textContent = d.message || 'No se pudo iniciar sesión.';
    f.password.value = '';
    code.value = '';
  } catch {
    msg.textContent = 'No hay conexión con el servidor.';
  } finally {
    go.disabled = false;
  }
});
