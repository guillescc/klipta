import { randomToken, sha256hex } from './crypto.js';

const MAX_SESSIONS_PER_ADMIN = 5;

/**
 * Sesiones de administrador. El navegador solo guarda un token aleatorio;
 * la base guarda su hash, así que un volcado de la base no sirve para entrar.
 */
export function createSessions({ db, config, clock = Date.now }) {
  const cookieName = config.isProd ? '__Host-klipta_sid' : 'klipta_sid';
  const maxAgeSec = Math.floor(config.sessionMaxMs / 1000);

  function tokenFrom(req) {
    const header = req.headers.cookie;
    if (!header) return null;
    for (const part of header.split(';')) {
      const i = part.indexOf('=');
      if (i < 0) continue;
      if (part.slice(0, i).trim() === cookieName) {
        const v = part.slice(i + 1).trim();
        return /^[A-Za-z0-9_-]{20,128}$/.test(v) ? v : null;
      }
    }
    return null;
  }

  const attrs = () => `Path=/; HttpOnly; SameSite=Strict${config.isProd ? '; Secure' : ''}`;

  return {
    cookieName,

    async create(adminId, req, { viaGoogle = false } = {}) {
      const token = randomToken(32);
      const csrf = randomToken(24);
      const now = clock();
      await db.run('INSERT INTO sessions (id, admin_id, csrf, created_at, last_seen, expires_at, ip, ua, via_google) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [
        sha256hex(token),
        adminId,
        csrf,
        now,
        now,
        now + config.sessionMaxMs,
        req.ip || null,
        String(req.headers['user-agent'] || '').slice(0, 200),
        viaGoogle ? 1 : 0,
      ]);
      // Se conservan solo las MAX_SESSIONS_PER_ADMIN más recientes.
      await db.run('DELETE FROM sessions WHERE admin_id = $1 AND id IN (SELECT id FROM sessions WHERE admin_id = $1 ORDER BY created_at DESC OFFSET $2)', [adminId, MAX_SESSIONS_PER_ADMIN]);
      return { token, csrf, setCookie: `${cookieName}=${token}; Max-Age=${maxAgeSec}; ${attrs()}` };
    },

    /** Devuelve { adminId, username, csrf, sessionId } o null. Valida expiración absoluta e inactividad. */
    async fromRequest(req) {
      if (req._klipta_admin !== undefined) return req._klipta_admin;
      let result = null;
      const token = tokenFrom(req);
      if (token) {
        const id = sha256hex(token);
        const row = await db.one(
          'SELECT s.id, s.admin_id, s.csrf, s.created_at, s.last_seen, s.expires_at, s.via_google, a.username, a.disabled FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.id = $1',
          [id],
        );
        const now = clock();
        if (row && !row.disabled && now <= row.expires_at && now - row.last_seen <= config.sessionIdleMs) {
          if (now - row.last_seen > 30_000) await db.run('UPDATE sessions SET last_seen = $1 WHERE id = $2', [now, id]);
          result = { adminId: row.admin_id, username: row.username, csrf: row.csrf, sessionId: id, viaGoogle: !!row.via_google };
        } else if (row) {
          await db.run('DELETE FROM sessions WHERE id = $1', [id]);
        }
      }
      req._klipta_admin = result;
      return result;
    },

    async destroy(sessionId) {
      await db.run('DELETE FROM sessions WHERE id = $1', [sessionId]);
    },
    destroyOthers(adminId, keepId) {
      return db.run('DELETE FROM sessions WHERE admin_id = $1 AND id != $2', [adminId, keepId]);
    },
    destroyAll(adminId) {
      return db.run('DELETE FROM sessions WHERE admin_id = $1', [adminId]);
    },
    list(adminId) {
      return db.all('SELECT id, created_at, last_seen, expires_at, ip, ua FROM sessions WHERE admin_id = $1 ORDER BY last_seen DESC', [adminId]);
    },
    async purgeExpired() {
      const now = clock();
      await db.run('DELETE FROM sessions WHERE expires_at < $1 OR last_seen < $2', [now, now - config.sessionIdleMs]);
    },
    clearCookie: () => `${cookieName}=; Max-Age=0; ${attrs()}`,
  };
}
