// Aviso solo visual para administradores. No concede ni quita ningún permiso:
// el acceso a /app lo decide el servidor en cada request.
(async () => {
  try {
    const r = await fetch('/api/session', { cache: 'no-store', credentials: 'same-origin' });
    const s = await r.json();
    if (!s.admin) return;
    const bar = document.createElement('div');
    bar.className = 'adminbar';
    bar.setAttribute('role', 'status');
    const t = document.createElement('span');
    t.textContent = s.launched ? 'Sesión de administrador' : 'Vista previa de administrador. El público todavía no ve esta página.';
    const a = document.createElement('a');
    a.href = '/admin';
    a.textContent = 'Panel';
    bar.append(t, a);
    document.body.append(bar);
  } catch {
    /* sin conexión: no se muestra nada */
  }
})();
