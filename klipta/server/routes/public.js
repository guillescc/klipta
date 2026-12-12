import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { hmacHex, randomToken } from '../crypto.js';
import { isUnsubToken, normalizeEmail } from '../validate.js';

const tooMany = (req, res) => res.status(429).json({ error: 'rate_limited', message: 'Demasiados intentos. Probá de nuevo en unos minutos.' });

export function publicRouter({ config, db, launch, sessions, clock }) {
  const r = express.Router();

  const perIp = rateLimit({ windowMs: 15 * 60_000, limit: config.limits.waitlistPerWindow, standardHeaders: 'draft-7', legacyHeaders: false, handler: tooMany });
  const global = rateLimit({ windowMs: 60_000, limit: config.limits.waitlistGlobalPerMin, standardHeaders: false, legacyHeaders: false, keyGenerator: () => 'global', handler: tooMany });

  /** Estado público del lanzamiento. Solo expone la hora de apertura mientras está en el futuro. */
  r.get('/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const s = launch.state();
    res.json({
      launched: s.launched,
      launchAt: !s.launched && s.launchAt !== null ? new Date(s.launchAt).toISOString() : null,
      serverNow: new Date(s.serverNow).toISOString(),
    });
  });

  /** Solo sirve para mostrar u ocultar avisos en la interfaz. No concede ningún permiso. */
  r.get('/session', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ admin: !!sessions.fromRequest(req), launched: launch.isLaunched() });
  });

  const insert = db.prepare('INSERT OR IGNORE INTO waitlist (email, token, created_at, ip_hash) VALUES (?, ?, ?, ?)');
  r.post('/waitlist', global, perIp, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    // Campo trampa: los bots lo completan, las personas no lo ven. Se responde "ok" para no darles pista.
    if (typeof body.website === 'string' && body.website.length > 0) return res.json({ ok: true });
    const email = normalizeEmail(body.email);
    if (!email) return res.status(400).json({ error: 'invalid_email', message: 'Revisá el email. Falta algo para que sea válido.' });
    // La respuesta es idéntica si el email ya estaba: no se puede averiguar quién está en la lista.
    insert.run(email, randomToken(32), clock(), hmacHex(config.keys.mac, req.ip || ''));
    return res.json({ ok: true });
  });

  const remove = db.prepare('DELETE FROM waitlist WHERE token = ?');
  r.post('/waitlist/unsubscribe', perIp, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = req.body && req.body.token;
    if (!isUnsubToken(token)) return res.status(400).json({ error: 'invalid_token', message: 'El enlace no es válido.' });
    remove.run(token);
    return res.json({ ok: true });
  });

  return r;
}
