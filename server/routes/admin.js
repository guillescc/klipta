import express from 'express';
import { decrypt, hashPassword, hmacHex, safeEqual, verifyPassword } from '../crypto.js';
import { createFailureGuard } from '../limits.js';
import { verifyTotp } from '../totp.js';
import { csvCell } from '../validate.js';

const NOTIFY_BATCH = 50;
const NOTIFY_PARALLEL = 10;
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const DUMMY_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const int = (v, d) => (Number.isInteger(Number(v)) && v !== '' && v !== undefined ? Number(v) : d);
const iso = (ms) => (ms === null || ms === undefined ? null : new Date(ms).toISOString());

export function adminRouter({ config, db, sessions, launch, audit, mailer, clock, limiter }) {
  const r = express.Router();
  const guard = createFailureGuard({ db, clock });
  const dummyHash = hashPassword('klipta-dummy-password-never-valid', config.scrypt);

  // Intentos fallidos de login por IP en 15 min (solo cuentan los fallidos).
  const ipKey = (req) => `login-ip:${hmacHex(config.keys.mac, req.ip || '')}`;
  const loginLimiter = async (req, res, next) => {
    if ((await limiter.peek(ipKey(req))) >= config.limits.loginFailuresPerWindow) {
      return res.status(429).json({ error: 'rate_limited', message: 'Demasiados intentos. Esperá unos minutos.' });
    }
    return next();
  };

  // Compara y avanza el paso TOTP en una sola sentencia: dos pedidos simultáneos no pueden usar el mismo código.
  const claimStep = async (column, adminId, step) => (await db.run(`UPDATE admins SET ${column} = $1 WHERE id = $2 AND ${column} < $1`, [step, adminId])) === 1;

  /* ---------- login (único endpoint sin sesión) ---------- */
  r.post('/login', loginLimiter, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const username = typeof b.username === 'string' ? b.username.trim().slice(0, 64) : '';
    const password = typeof b.password === 'string' ? b.password.slice(0, 256) : '';
    const code = typeof b.code === 'string' ? b.code.trim() : '';
    const invalid = () => res.status(401).json({ error: 'invalid_credentials', message: 'Usuario, contraseña o código incorrectos.' });
    if (!username || !password) return invalid();

    const key = `login:${username.toLowerCase()}`;
    if (await guard.isLocked(key)) return res.status(429).json({ error: 'locked', message: 'Demasiados intentos. Esperá unos minutos y volvé a probar.' });

    const admin = await db.one('SELECT * FROM admins WHERE lower(username) = lower($1)', [username]);
    // Siempre se calcula el hash y se valida el código, exista o no el usuario: mismo tiempo de respuesta.
    const passOk = (await verifyPassword(password, admin ? admin.pass_hash : await dummyHash)) && !!admin && !admin.disabled;
    let step = null;
    try {
      const secret = admin ? decrypt(admin.totp_enc, config.keys.enc) : DUMMY_SECRET;
      step = verifyTotp(secret, code, { nowMs: clock(), lastStep: admin ? admin.last_login_step : 0 });
    } catch {
      step = null;
    }
    if (!passOk || step === null || !admin || !(await claimStep('last_login_step', admin.id, step))) {
      await guard.fail(key);
      await limiter.hit(ipKey(req), 15 * 60_000);
      await audit.record(req, admin ? admin.username : null, 'login_failed', admin ? null : 'usuario_inexistente');
      return invalid();
    }

    await guard.reset(key);
    const s = await sessions.create(admin.id, req);
    await audit.record(req, admin.username, 'login_ok');
    res.setHeader('Set-Cookie', s.setCookie);
    return res.json({ ok: true, csrf: s.csrf });
  });

  /* ---------- desde acá, todo exige sesión de administrador ---------- */
  r.use(async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    const s = await sessions.fromRequest(req);
    if (!s) return res.status(401).json({ error: 'unauthorized', message: 'Sesión vencida.' });
    if (UNSAFE.has(req.method) && !safeEqual(req.get('x-csrf-token') || '', s.csrf)) {
      return res.status(403).json({ error: 'bad_csrf', message: 'Token de seguridad inválido. Recargá la página.' });
    }
    req.admin = s;
    return next();
  });

  /** Confirmación con un código 2FA nuevo para acciones críticas. Devuelve true si pasó. */
  async function stepUp(req, res) {
    const key = `stepup:${req.admin.adminId}`;
    if (await guard.isLocked(key)) {
      res.status(429).json({ error: 'locked', message: 'Demasiados intentos. Esperá unos minutos.' });
      return false;
    }
    const row = await db.one('SELECT totp_enc, last_stepup_step FROM admins WHERE id = $1', [req.admin.adminId]);
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    let step = null;
    try {
      step = row ? verifyTotp(decrypt(row.totp_enc, config.keys.enc), code, { nowMs: clock(), lastStep: row.last_stepup_step }) : null;
    } catch {
      step = null;
    }
    if (step === null || !(await claimStep('last_stepup_step', req.admin.adminId, step))) {
      await guard.fail(key);
      await audit.record(req, req.admin.username, 'stepup_failed');
      res.status(403).json({ error: 'bad_code', message: 'Código incorrecto o ya usado. Esperá al próximo código de tu app e intentá de nuevo.' });
      return false;
    }
    await guard.reset(key);
    return true;
  }

  const launchView = async () => {
    const s = await launch.state();
    return { launched: s.launched, launchAt: iso(s.launchAt), serverNow: iso(s.serverNow) };
  };

  /* ---------- sesión ---------- */
  r.get('/me', (req, res) => {
    res.json({
      username: req.admin.username,
      csrf: req.admin.csrf,
      serverNow: iso(clock()),
      security: {
        production: config.isProd,
        https: req.secure,
        forceHttps: config.forceHttps,
        ipAllowlist: config.adminIpAllowlist.length > 0,
        mail: !!mailer && !!config.publicUrl,
        sessionIdleMin: Math.round(config.sessionIdleMs / 60_000),
        sessionMaxHours: Math.round(config.sessionMaxMs / 3_600_000),
      },
    });
  });

  r.post('/logout', async (req, res) => {
    await sessions.destroy(req.admin.sessionId);
    await audit.record(req, req.admin.username, 'logout');
    res.setHeader('Set-Cookie', sessions.clearCookie());
    res.json({ ok: true });
  });

  r.post('/logout-others', async (req, res) => {
    const n = await sessions.destroyOthers(req.admin.adminId, req.admin.sessionId);
    await audit.record(req, req.admin.username, 'logout_others', { closed: n });
    res.json({ ok: true, closed: n });
  });

  r.get('/sessions', async (req, res) => {
    res.json({
      items: (await sessions.list(req.admin.adminId)).map((s) => ({
        id: s.id.slice(0, 8),
        current: s.id === req.admin.sessionId,
        createdAt: iso(s.created_at),
        lastSeen: iso(s.last_seen),
        ip: s.ip,
        ua: s.ua,
      })),
    });
  });

  r.get('/audit', async (req, res) => {
    const items = (await audit.recent(int(req.query.limit, 100))).map((a) => ({ id: a.id, at: iso(a.at), actor: a.actor, action: a.action, detail: a.detail, ip: a.ip }));
    res.json({ items });
  });

  /* ---------- lanzamiento ---------- */
  r.get('/launch', async (req, res) => res.json(await launchView()));

  r.post('/launch', async (req, res) => {
    const { action, seconds } = req.body && typeof req.body === 'object' ? req.body : {};
    if (!['schedule', 'unlock_now', 'lock'].includes(action)) return res.status(400).json({ error: 'bad_action', message: 'Acción inválida.' });
    if (action === 'schedule' && !(Number.isInteger(seconds) && seconds >= 60 && seconds <= 365 * 86_400)) {
      return res.status(400).json({ error: 'bad_seconds', message: 'El tiempo debe estar entre 1 minuto y 365 días.' });
    }
    if (!(await stepUp(req, res))) return;
    // La hora de apertura la calcula SIEMPRE el servidor con su propio reloj.
    const now = clock();
    if (action === 'schedule') {
      await launch.set(now + seconds * 1000);
      await audit.record(req, req.admin.username, 'launch_schedule', { seconds, opensAt: iso(now + seconds * 1000) });
    } else if (action === 'unlock_now') {
      await launch.set(now);
      await audit.record(req, req.admin.username, 'launch_open_now');
    } else {
      await launch.set(null);
      await audit.record(req, req.admin.username, 'launch_lock');
    }
    return res.json(await launchView());
  });

  /* ---------- lista de espera ---------- */
  const like = (q) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

  r.get('/waitlist', async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase().slice(0, 100);
    const limit = Math.min(Math.max(int(req.query.limit, 50), 1), 200);
    const offset = Math.max(int(req.query.offset, 0), 0);
    const rows = await db.all("SELECT id, email, created_at, notified_at FROM waitlist WHERE email LIKE $1 ESCAPE '\\' ORDER BY id DESC LIMIT $2 OFFSET $3", [like(q), limit, offset]);
    const items = rows.map((w) => ({ id: w.id, email: w.email, createdAt: iso(w.created_at), notifiedAt: iso(w.notified_at) }));
    const filtered = (await db.one("SELECT COUNT(*)::int AS n FROM waitlist WHERE email LIKE $1 ESCAPE '\\'", [like(q)])).n;
    const totals = await db.one('SELECT COUNT(*)::int AS total, COUNT(notified_at)::int AS notified FROM waitlist');
    res.json({ items, filtered, total: totals.total, notified: totals.notified, pending: totals.total - totals.notified });
  });

  r.delete('/waitlist/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'bad_id' });
    const deleted = await db.run('DELETE FROM waitlist WHERE id = $1', [id]);
    if (deleted) await audit.record(req, req.admin.username, 'waitlist_delete', { id });
    res.json({ ok: true, deleted });
  });

  r.get('/waitlist.csv', async (req, res) => {
    const rows = await db.all('SELECT id, email, created_at, notified_at FROM waitlist ORDER BY id');
    await audit.record(req, req.admin.username, 'waitlist_export', { rows: rows.length });
    const lines = ['id,email,anotado,avisado', ...rows.map((w) => [w.id, w.email, iso(w.created_at), iso(w.notified_at)].map(csvCell).join(','))];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="lista-de-espera-${new Date(clock()).toISOString().slice(0, 10)}.csv"`);
    res.send(`${lines.join('\r\n')}\r\n`);
  });

  r.post('/waitlist/notify', async (req, res) => {
    if (!mailer || !config.publicUrl) {
      return res.status(409).json({ error: 'mail_not_configured', message: 'Falta configurar SMTP_URL y PUBLIC_URL para enviar avisos.' });
    }
    if (!(await launch.isLaunched())) return res.status(409).json({ error: 'not_launched', message: 'Primero abrí la página al público.' });
    if (!(await stepUp(req, res))) return;
    // Lotes chicos: una función de Netlify tiene pocos segundos de ejecución.
    const batch = await db.all('SELECT id, email, token FROM waitlist WHERE notified_at IS NULL ORDER BY id LIMIT $1', [NOTIFY_BATCH]);
    let sent = 0;
    let failed = 0;
    for (let i = 0; i < batch.length; i += NOTIFY_PARALLEL) {
      await Promise.all(
        batch.slice(i, i + NOTIFY_PARALLEL).map(async (w) => {
          try {
            await mailer.sendLaunch(w.email, w.token);
            await db.run('UPDATE waitlist SET notified_at = $1 WHERE id = $2', [clock(), w.id]);
            sent += 1;
          } catch {
            failed += 1;
          }
        }),
      );
    }
    const remaining = (await db.one('SELECT COUNT(*)::int AS n FROM waitlist WHERE notified_at IS NULL')).n;
    await audit.record(req, req.admin.username, 'waitlist_notify', { sent, failed, remaining });
    res.json({ sent, failed, remaining });
  });

  return r;
}
