import express from 'express';
import { encrypt, decrypt, hashPassword, hmacHex, randomToken, safeEqual } from '../crypto.js';
import { passwordProblem } from '../admins.js';
import { createFailureGuard } from '../limits.js';
import { generateSecret, otpauthUri, verifyTotp } from '../totp.js';
import { normalizeEmail } from '../validate.js';

const tooMany = (res) => res.status(429).json({ error: 'rate_limited', message: 'Demasiados intentos. Esperá unos minutos.' });

/**
 * Cuentas: registro con email, ingreso con email o Google, y el paso para activar el panel de administración.
 * Todo vive en el mismo dominio que la lista de espera.
 */
export function authRouter({ config, db, users, sessions, google, audit, mailer, clock, limiter, legal, urls, adminIpAllowlist }) {
  const r = express.Router();
  const guard = createFailureGuard({ db, clock });
  const mac = config.keys.mac;
  const ipHash = (req) => hmacHex(mac, req.ip || '');
  const noStore = (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };
  r.use(noStore);

  const hit = (name, max, windowMs) => async (req, res, next) => ((await limiter.hit(`${name}:${ipHash(req)}`, windowMs)) > max ? tooMany(res) : next());
  const signupLimit = hit('signup-ip', 8, 15 * 60_000);
  const loginIpKey = (req) => `ulogin-ip:${ipHash(req)}`;

  /** Exige sesión de usuario y token CSRF en pedidos que modifican algo. */
  const needUser = async (req, res, next) => {
    const u = await users.fromRequest(req);
    if (!u) return res.status(401).json({ error: 'unauthenticated' });
    if (req.method !== 'GET' && !safeEqual(String(req.headers['x-csrf-token'] || ''), u.csrf)) return res.status(403).json({ error: 'bad_csrf', message: 'Sesión inválida. Recargá la página.' });
    req.user = u;
    return next();
  };

  r.get('/config', (req, res) => res.json({ google: google.enabled, mail: !!mailer, consentVersion: legal.consentVersion() }));

  /* ---------- crear cuenta con email ---------- */
  r.post('/signup', signupLimit, async (req, res) => {
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const email = normalizeEmail(b.email);
    const password = typeof b.password === 'string' ? b.password.slice(0, 256) : '';
    if (!email) return res.status(400).json({ error: 'invalid_email', message: 'Revisá el email.' });
    const problem = passwordProblem(password, email.split('@')[0]);
    if (problem) return res.status(400).json({ error: 'weak_password', message: problem });
    if (b.consent !== true) return res.status(400).json({ error: 'consent_required', message: 'Tenés que aceptar los Términos y la Política de privacidad.' });
    const token = await users.signup({ email, password, consentVersion: legal.consentVersion() });
    if (token && mailer) {
      try {
        await mailer.sendVerify(email, `${urls.main(req)}/auth/verify?token=${token}`);
      } catch {
        /* el usuario puede volver a registrarse para recibir otro enlace */
      }
    }
    // Misma respuesta exista o no la cuenta: no se puede averiguar quién tiene cuenta.
    return res.json({ ok: true, message: 'Si el email es válido, te mandamos un enlace para confirmarlo.' });
  });

  /* ---------- ingresar con email ---------- */
  r.post('/login', async (req, res) => {
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const email = normalizeEmail(b.email);
    const password = typeof b.password === 'string' ? b.password.slice(0, 256) : '';
    const invalid = () => res.status(401).json({ error: 'invalid_credentials', message: 'Email o contraseña incorrectos, o el email todavía no fue confirmado.' });
    if ((await limiter.peek(loginIpKey(req))) >= config.limits.loginFailuresPerWindow) return tooMany(res);
    if (!email || !password) return invalid();
    const key = `ulogin:${email}`;
    if (await guard.isLocked(key)) return res.status(429).json({ error: 'locked', message: 'Demasiados intentos. Esperá unos minutos y volvé a probar.' });
    const u = await users.checkPassword(email, password);
    if (!u) {
      await guard.fail(key);
      await limiter.hit(loginIpKey(req), 15 * 60_000);
      return invalid();
    }
    await guard.reset(key);
    const s = await users.createSession(u.id);
    res.setHeader('Set-Cookie', s.setCookie);
    return res.json({ ok: true });
  });

  r.post('/logout', needUser, async (req, res) => {
    await users.destroySession(req.user.sessionId);
    const admin = await sessions.fromRequest(req);
    if (admin) await sessions.destroy(admin.sessionId);
    res.setHeader('Set-Cookie', [users.clearCookie(), sessions.clearCookie()]);
    res.json({ ok: true });
  });

  /* ---------- estado de la cuenta (para la página /cuenta) ---------- */
  r.get('/me', async (req, res) => {
    const u = await users.fromRequest(req);
    if (!u) return res.status(401).json({ error: 'unauthenticated' });
    const st = await users.adminStatus(u);
    const active = !!(await sessions.fromRequest(req));
    res.json({ email: u.email, csrf: u.csrf, admin: active ? 'active' : st.state, appAccess: active });
  });

  /* ---------- activar el panel: solo correos de ADMIN_EMAILS, con segundo factor ---------- */
  const adminOnly = [adminIpAllowlist, needUser];
  const failAdmin = async (req, key, who) => {
    await guard.fail(key);
    await limiter.hit(loginIpKey(req), 15 * 60_000);
    await audit.record(req, who, 'login_failed', 'cuenta');
  };
  const startAdminSession = async (req, res, admin, how) => {
    const s = await sessions.create(admin.id, req);
    await audit.record(req, admin.username, how);
    res.setHeader('Set-Cookie', s.setCookie);
    return res.json({ ok: true });
  };

  r.post('/admin/enroll/start', ...adminOnly, async (req, res) => {
    const st = await users.adminStatus(req.user);
    if (st.state !== 'enroll') return res.status(403).json({ error: 'forbidden' });
    const secret = generateSecret();
    await users.startEnroll(req.user, secret);
    return res.json({ secret, uri: otpauthUri({ secret, account: req.user.email }) });
  });

  r.post('/admin/enroll/confirm', ...adminOnly, async (req, res) => {
    const st = await users.adminStatus(req.user);
    if (st.state !== 'enroll') return res.status(403).json({ error: 'forbidden' });
    const key = `login:${req.user.email}`;
    if (await guard.isLocked(key) || (await limiter.peek(loginIpKey(req))) >= config.limits.loginFailuresPerWindow) return tooMany(res);
    const secret = await users.pendingEnroll(req.user);
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const step = secret ? verifyTotp(secret, code, { nowMs: clock(), lastStep: 0 }) : null;
    if (step === null) {
      await failAdmin(req, key, req.user.email);
      return res.status(400).json({ error: 'invalid_code', message: 'Código incorrecto o vencido. Empezá de nuevo.' });
    }
    // El nombre de usuario es el correo; la contraseña queda sin uso (nadie la conoce): entra solo por la cuenta + 2FA.
    const row = await db.one(
      'INSERT INTO admins (username, email, pass_hash, totp_enc, last_login_step, created_at) VALUES ($1,$1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id, username',
      [req.user.email, await hashPassword(randomToken(48), config.scrypt), encrypt(secret, config.keys.enc), step, clock()],
    );
    if (!row) return res.status(409).json({ error: 'exists', message: 'Ese administrador ya existe.' });
    await users.clearEnroll(req.user);
    await guard.reset(key);
    return startAdminSession(req, res, row, 'admin_enrolled');
  });

  r.post('/admin/elevate', ...adminOnly, async (req, res) => {
    const st = await users.adminStatus(req.user);
    if (st.state !== 'verify') return res.status(403).json({ error: 'forbidden' });
    const key = `login:${st.admin.username.toLowerCase()}`;
    if (await guard.isLocked(key) || (await limiter.peek(loginIpKey(req))) >= config.limits.loginFailuresPerWindow) return tooMany(res);
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    let step = null;
    try {
      step = verifyTotp(decrypt(st.admin.totp_enc, config.keys.enc), code, { nowMs: clock(), lastStep: st.admin.last_login_step });
    } catch {
      step = null;
    }
    // El código se consume de forma atómica: dos pedidos simultáneos no pueden usar el mismo.
    if (step === null || (await db.run('UPDATE admins SET last_login_step = $1 WHERE id = $2 AND last_login_step < $1', [step, st.admin.id])) !== 1) {
      await failAdmin(req, key, st.admin.username);
      return res.status(401).json({ error: 'invalid_code', message: 'Código incorrecto.' });
    }
    await guard.reset(key);
    return startAdminSession(req, res, st.admin, 'login_ok');
  });

  return r;
}

/** Rutas con redirecciones (no son API): confirmar email y vuelta de Google. */
export function authPages({ config, db, users, sessions, audit, google, urls, legal }) {
  const r = express.Router();
  const noStore = (res) => res.setHeader('Cache-Control', 'no-store');
  const normIp = (ip) => String(ip || '').replace(/^::ffff:/, '');
  const ipAllowed = (req) => config.adminIpAllowlist.length === 0 || config.adminIpAllowlist.map(normIp).includes(normIp(req.ip));

  r.get('/auth/verify', async (req, res) => {
    noStore(res);
    const ok = await users.verifyEmail(String(req.query.token || ''));
    res.redirect(302, `/login?verified=${ok ? '1' : '0'}`);
  });

  r.get('/auth/google/start', (req, res) => {
    noStore(res);
    if (!google.enabled) return res.redirect(302, '/login?error=google_off');
    if (req.query.consent !== '1') return res.redirect(302, '/login?error=consent');
    const { url, setCookie } = google.start({ redirectUri: `${urls.main(req)}/auth/google/callback`, consentVersion: legal.consentVersion() });
    res.setHeader('Set-Cookie', setCookie);
    return res.redirect(302, url);
  });

  r.get('/auth/google/callback', async (req, res) => {
    noStore(res);
    res.setHeader('Set-Cookie', google.clearCookie());
    if (!google.enabled) return res.redirect(302, '/login?error=google_off');
    if (req.query.error) return res.redirect(302, '/login?error=google_cancel');
    try {
      const g = await google.finish(req, { redirectUri: `${urls.main(req)}/auth/google/callback` });
      const email = normalizeEmail(g.email);
      if (!email) throw new Error('email');
      const u = await users.loginWithGoogle({ sub: g.sub, email, consentVersion: g.consentVersion });
      const s = await users.createSession(u.id);
      const cookies = [google.clearCookie(), s.setCookie];
      // Un correo de ADMIN_EMAILS (verificado por Google) entra también como administrador: app completa y panel.
      // Cualquier otra cuenta de Google solo tiene su cuenta: ve la lista de espera hasta el lanzamiento.
      if (users.isAdminEmail(email) && ipAllowed(req)) {
        const admin = await users.ensureGoogleAdmin(email);
        if (admin) {
          const a = await sessions.create(admin.id, req, { viaGoogle: true });
          cookies.push(a.setCookie);
          await audit.record(req, admin.username, 'login_google');
          // La dirección real del sitio queda guardada para armar los enlaces de los correos automáticos.
          await db.run("INSERT INTO settings (key, value) VALUES ('site_origin', $1) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [urls.main(req)]);
        }
      }
      res.setHeader('Set-Cookie', cookies);
      // Página intermedia en vez de redirección: así las cookies (SameSite=Strict) viajan en la navegación siguiente.
      // "/" decide: administradores ven la app; el resto va a /waitlist (o ve la app si ya se abrió al público).
      return res.type('html').send('<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/"><title>Entrando…</title><p>Entrando… <a href="/">Continuar</a></p>');
    } catch {
      return res.redirect(302, '/login?error=google');
    }
  });
  return r;
}
