// Estado de lanzamiento. Vive solo en el servidor (tabla settings) y se compara
// siempre con el reloj del servidor: ningún dato del navegador interviene.

export function createLaunch({ db, clock = Date.now }) {
  return {
    async state() {
      const row = await db.one("SELECT value FROM settings WHERE key = 'launch_at'");
      const launchAt = row ? Number(row.value) : null;
      const now = clock();
      return { launchAt: Number.isFinite(launchAt) ? launchAt : null, launched: Number.isFinite(launchAt) && now >= launchAt, serverNow: now };
    },
    async isLaunched() {
      return (await this.state()).launched;
    },
    async set(ms) {
      if (ms === null) await db.run("DELETE FROM settings WHERE key = 'launch_at'");
      else await db.run("INSERT INTO settings (key, value) VALUES ('launch_at', $1) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [String(Math.trunc(ms))]);
    },
  };
}

/**
 * Puerta de /app. Se evalúa en CADA request: abre solo si ya es la hora de lanzamiento
 * o si hay una sesión de administrador válida. Todo lo demás recibe 404 (o redirección
 * a la landing si pide la página), sin revelar nada del contenido.
 */
export function createAppGate({ launch, sessions }) {
  return async function appGate(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Cookie');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if ((await launch.isLaunched()) || (await sessions.fromRequest(req))) return next();
    const isPage = req.path === '/' || req.path === '';
    if (isPage && (req.method === 'GET' || req.method === 'HEAD')) return res.redirect(302, '/');
    return res.status(404).type('text/plain').send('Not found');
  };
}
