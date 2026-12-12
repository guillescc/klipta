const go = document.getElementById('go');
const msg = document.getElementById('msg');
const token = location.pathname.split('/').filter(Boolean).pop() || '';

go.addEventListener('click', async () => {
  go.disabled = true;
  msg.className = 'msg';
  msg.textContent = '';
  try {
    const r = await fetch('/api/waitlist/unsubscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) {
      msg.className = 'msg ok';
      msg.textContent = 'Listo. Borramos tu email de la lista.';
      go.hidden = true;
    } else {
      msg.textContent = d.message || 'No pudimos procesar la baja.';
      go.disabled = false;
    }
  } catch {
    msg.textContent = 'No hay conexión con el servidor.';
    go.disabled = false;
  }
});
