// Estado de lanzamiento. Vive solo en el servidor (tabla settings) y se compara
// siempre con el reloj del servidor: ningún dato del navegador interviene.

export function createLaunch({ db, clock = Date.now }) {
  const get = db.prepare("SELECT value FROM settings WHERE key = 'launch_at'");
  const upsert = db.prepare("INSERT INTO settings (key, value) VALUES ('launch_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  const del = db.prepare("DELETE FROM settings WHERE key = 'launch_at'");

  return {
    state() {
      const row = get.get();
      const launchAt = row ? Number(row.value) : null;
      const now = clock();
      return { launchAt: Number.isFinite(launchAt) ? launchAt : null, launched: Number.isFinite(launchAt) && now >= launchAt, serverNow: now };
    },
    isLaunched() {
      return this.state().launched;
    },
    set(ms) {
      if (ms === null) del.run();
      else upsert.run(String(Math.trunc(ms)));
    },
  };
}

/**
 * Puerta de /app. Se evalúa en CADA request: abre solo si ya es la hora de lanzamiento
 * o si hay una sesión de administrador válida. Todo lo demás recibe 404 (o redirección
 * a la landing si pide la página), sin revelar nada del contenido.
 */
export function createAppGate({ launch, sessions }) {
  return function appGate(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Cookie');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (launch.isLaunched() || sessions.fromRequest(req)) return next();
    const isPage = req.path === '/' || req.path === '';
    if (isPage && (req.method === 'GET' || req.method === 'HEAD')) return res.redirect(302, '/');
    return res.status(404).type('text/plain').send('Not found');
  };
}
