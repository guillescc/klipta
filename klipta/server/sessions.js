import { randomToken, sha256hex } from './crypto.js';

const MAX_SESSIONS_PER_ADMIN = 5;

/**
 * Sesiones de administrador. El navegador solo guarda un token aleatorio;
 * la base guarda su hash, así que un volcado de la base no sirve para entrar.
 */
export function createSessions({ db, config, clock = Date.now }) {
  const cookieName = config.isProd ? '__Host-klipta_sid' : 'klipta_sid';
  const maxAgeSec = Math.floor(config.sessionMaxMs / 1000);

  const q = {
    insert: db.prepare('INSERT INTO sessions (id, admin_id, csrf, created_at, last_seen, expires_at, ip, ua) VALUES (?,?,?,?,?,?,?,?)'),
    byId: db.prepare(
      'SELECT s.id, s.admin_id, s.csrf, s.created_at, s.last_seen, s.expires_at, a.username, a.disabled FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.id = ?',
    ),
    touch: db.prepare('UPDATE sessions SET last_seen = ? WHERE id = ?'),
    del: db.prepare('DELETE FROM sessions WHERE id = ?'),
    delAllBut: db.prepare('DELETE FROM sessions WHERE admin_id = ? AND id != ?'),
    delAll: db.prepare('DELETE FROM sessions WHERE admin_id = ?'),
    list: db.prepare('SELECT id, created_at, last_seen, expires_at, ip, ua FROM sessions WHERE admin_id = ? ORDER BY last_seen DESC'),
    oldest: db.prepare('SELECT id FROM sessions WHERE admin_id = ? ORDER BY created_at DESC LIMIT -1 OFFSET ?'),
    purge: db.prepare('DELETE FROM sessions WHERE expires_at < ? OR last_seen < ?'),
  };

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

    create(adminId, req) {
      const token = randomToken(32);
      const csrf = randomToken(24);
      const now = clock();
      q.insert.run(sha256hex(token), adminId, csrf, now, now, now + config.sessionMaxMs, req.ip || null, String(req.headers['user-agent'] || '').slice(0, 200));
      for (const row of q.oldest.all(adminId, MAX_SESSIONS_PER_ADMIN)) q.del.run(row.id);
      return { token, csrf, setCookie: `${cookieName}=${token}; Max-Age=${maxAgeSec}; ${attrs()}` };
    },

    /** Devuelve { adminId, username, csrf, sessionId } o null. Valida expiración absoluta e inactividad. */
    fromRequest(req) {
      if (req._klipta_admin !== undefined) return req._klipta_admin;
      let result = null;
      const token = tokenFrom(req);
      if (token) {
        const id = sha256hex(token);
        const row = q.byId.get(id);
        const now = clock();
        if (row && !row.disabled && now <= row.expires_at && now - row.last_seen <= config.sessionIdleMs) {
          if (now - row.last_seen > 30_000) q.touch.run(now, id);
          result = { adminId: row.admin_id, username: row.username, csrf: row.csrf, sessionId: id };
        } else if (row) {
          q.del.run(id);
        }
      }
      req._klipta_admin = result;
      return result;
    },

    destroy(sessionId) {
      q.del.run(sessionId);
    },
    destroyOthers(adminId, keepId) {
      return q.delAllBut.run(adminId, keepId).changes;
    },
    destroyAll(adminId) {
      return q.delAll.run(adminId).changes;
    },
    list(adminId) {
      return q.list.all(adminId);
    },
    purgeExpired() {
      const now = clock();
      q.purge.run(now, now - config.sessionIdleMs);
    },
    clearCookie: () => `${cookieName}=; Max-Age=0; ${attrs()}`,
  };
}
