import express from 'express';
import { hmacHex, randomToken } from '../crypto.js';
import { isUnsubToken, normalizeEmail } from '../validate.js';

const tooMany = (req, res) => res.status(429).json({ error: 'rate_limited', message: 'Demasiados intentos. Probá de nuevo en unos minutos.' });

/** Middleware de límite por clave, guardado en la base. Cada pedido suma uno; al pasar el tope responde 429. */
const limit = (limiter, { name, windowMs, max, perIp = true, mac }) => async (req, res, next) => {
  const key = perIp ? `${name}:${hmacHex(mac, req.ip || '')}` : name;
  if ((await limiter.hit(key, windowMs)) > max) return tooMany(req, res);
  return next();
};

export function publicRouter({ config, db, launch, sessions, clock, limiter, urls, legal }) {
  const r = express.Router();
  const mac = config.keys.mac;
  const perIp = limit(limiter, { name: 'wl-ip', windowMs: 15 * 60_000, max: config.limits.waitlistPerWindow, mac });
  const global = limit(limiter, { name: 'wl-global', windowMs: 60_000, max: config.limits.waitlistGlobalPerMin, perIp: false, mac });
  const unsubIp = limit(limiter, { name: 'unsub-ip', windowMs: 15 * 60_000, max: config.limits.waitlistPerWindow * 5, mac });

  /** Estado público del lanzamiento. Solo expone la hora de apertura mientras está en el futuro. */
  r.get('/status', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const s = await launch.state();
    res.json({
      launched: s.launched,
      launchAt: !s.launched && s.launchAt !== null ? new Date(s.launchAt).toISOString() : null,
      serverNow: new Date(s.serverNow).toISOString(),
      mainUrl: urls.main(req),
    });
  });

  /** Solo sirve para mostrar u ocultar avisos en la interfaz. No concede ningún permiso. */
  r.get('/session', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ admin: !!(await sessions.fromRequest(req)), launched: await launch.isLaunched() });
  });

  r.post('/waitlist', global, perIp, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    // Campo trampa: los bots lo completan, las personas no lo ven. Se responde "ok" para no darles pista.
    if (typeof body.website === 'string' && body.website.length > 0) return res.json({ ok: true });
    const email = normalizeEmail(body.email);
    if (!email) return res.status(400).json({ error: 'invalid_email', message: 'Revisá el email. Falta algo para que sea válido.' });
    // Hay que haber aceptado los textos legales obligatorios. Se guarda qué versión se aceptó y cuándo.
    if (body.consent !== true) return res.status(400).json({ error: 'consent_required', message: 'Para anotarte tenés que aceptar los Términos y la Política de privacidad.' });
    // La respuesta es idéntica si el email ya estaba: no se puede averiguar quién está en la lista.
    await db.run('INSERT INTO waitlist (email, token, created_at, ip_hash, consent_version, consent_at) VALUES ($1, $2, $3, $4, $5, $3) ON CONFLICT DO NOTHING', [email, randomToken(32), clock(), hmacHex(mac, req.ip || ''), legal.consentVersion()]);
    return res.json({ ok: true });
  });

  r.post('/waitlist/unsubscribe', unsubIp, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = req.body && req.body.token;
    if (!isUnsubToken(token)) return res.status(400).json({ error: 'invalid_token', message: 'El enlace no es válido.' });
    await db.run('DELETE FROM waitlist WHERE token = $1', [token]);
    return res.json({ ok: true });
  });

  return r;
}
