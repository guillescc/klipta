import { decrypt, encrypt, hashPassword, randomToken, sha256hex, verifyPassword } from './crypto.js';
import { generateSecret } from './totp.js';
import { normalizeEmail } from './validate.js';

const USER_IDLE_MS = 2 * 3_600_000;
const USER_MAX_MS = 24 * 3_600_000;
const MAX_USER_SESSIONS = 5;
const VERIFY_TTL_MS = 24 * 3_600_000;
const ENROLL_TTL_MS = 10 * 60_000;

/**
 * Cuentas de usuario (email + contraseña o Google). Una cuenta NO da acceso a la app por sí sola:
 * el acceso es una sesión de administrador, que solo se obtiene con un correo autorizado en ADMIN_EMAILS,
 * verificado, y con el segundo factor (código de la app de autenticación).
 */
export function createUsers({ db, config, clock = Date.now }) {
  const cookieName = config.isProd ? '__Host-klipta_uid' : 'klipta_uid';
  const attrs = () => `Path=/; HttpOnly; SameSite=Strict${config.isProd ? '; Secure' : ''}`;
  const dummyHash = hashPassword('klipta-dummy-user-password', config.scrypt);

  function tokenFrom(req) {
    for (const part of String(req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === cookieName) {
        const v = part.slice(i + 1).trim();
        return /^[A-Za-z0-9_-]{20,128}$/.test(v) ? v : null;
      }
    }
    return null;
  }

  const api = {
    cookieName,
    isAdminEmail: (email) => config.adminEmails.includes(String(email).toLowerCase()),

    /* ---------- sesiones de usuario ---------- */
    async createSession(userId) {
      const token = randomToken(32);
      const csrf = randomToken(24);
      const now = clock();
      await db.run('INSERT INTO user_sessions (id, user_id, csrf, created_at, last_seen, expires_at) VALUES ($1,$2,$3,$4,$5,$6)', [sha256hex(token), userId, csrf, now, now, now + USER_MAX_MS]);
      await db.run('DELETE FROM user_sessions WHERE user_id = $1 AND id IN (SELECT id FROM user_sessions WHERE user_id = $1 ORDER BY created_at DESC OFFSET $2)', [userId, MAX_USER_SESSIONS]);
      await db.run('UPDATE users SET last_login_at = $1 WHERE id = $2', [now, userId]);
      return { setCookie: `${cookieName}=${token}; Max-Age=${Math.floor(USER_MAX_MS / 1000)}; ${attrs()}`, csrf };
    },
    async fromRequest(req) {
      if (req._klipta_user !== undefined) return req._klipta_user;
      let result = null;
      const token = tokenFrom(req);
      if (token) {
        const id = sha256hex(token);
        const row = await db.one(
          'SELECT s.id, s.csrf, s.last_seen, s.expires_at, u.id AS user_id, u.email, u.email_verified FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE s.id = $1',
          [id],
        );
        const now = clock();
        if (row && now <= row.expires_at && now - row.last_seen <= USER_IDLE_MS) {
          if (now - row.last_seen > 30_000) await db.run('UPDATE user_sessions SET last_seen = $1 WHERE id = $2', [now, id]);
          result = { userId: row.user_id, email: row.email, verified: !!row.email_verified, csrf: row.csrf, sessionId: id };
        } else if (row) {
          await db.run('DELETE FROM user_sessions WHERE id = $1', [id]);
        }
      }
      req._klipta_user = result;
      return result;
    },
    destroySession: (sessionId) => db.run('DELETE FROM user_sessions WHERE id = $1', [sessionId]),
    clearCookie: () => `${cookieName}=; Max-Age=0; ${attrs()}`,

    /* ---------- email y contraseña ---------- */
    /** Crea la cuenta (o renueva una sin verificar) y devuelve el token de verificación, o null si el correo ya tiene cuenta verificada. */
    async signup({ email, password, consentVersion }) {
      const hash = await hashPassword(password, config.scrypt); // siempre se calcula: mismo tiempo exista o no la cuenta
      const now = clock();
      const existing = await db.one('SELECT id, email_verified FROM users WHERE lower(email) = lower($1)', [email]);
      let userId;
      if (!existing) {
        const row = await db.one('INSERT INTO users (email, pass_hash, consent_version, consent_at, created_at) VALUES ($1,$2,$3,$4,$4) ON CONFLICT DO NOTHING RETURNING id', [email, hash, consentVersion, now]);
        if (!row) return null;
        userId = row.id;
      } else if (!existing.email_verified) {
        userId = existing.id;
        await db.run('UPDATE users SET pass_hash = $1, consent_version = $2, consent_at = $3 WHERE id = $4', [hash, consentVersion, now, userId]);
      } else {
        return null;
      }
      const token = randomToken(32);
      await db.run("DELETE FROM email_tokens WHERE user_id = $1 AND kind = 'verify'", [userId]);
      await db.run("INSERT INTO email_tokens (token_hash, user_id, kind, expires_at) VALUES ($1,$2,'verify',$3)", [sha256hex(token), userId, now + VERIFY_TTL_MS]);
      return token;
    },
    /** Confirma el correo con el enlace recibido. Devuelve true si el enlace era válido. */
    async verifyEmail(token) {
      if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
      const row = await db.one("DELETE FROM email_tokens WHERE token_hash = $1 AND kind = 'verify' AND expires_at > $2 RETURNING user_id", [sha256hex(token), clock()]);
      if (!row) return false;
      await db.run('UPDATE users SET email_verified = 1 WHERE id = $1', [row.user_id]);
      return true;
    },
    /** Devuelve el usuario si email+contraseña son correctos y el correo está verificado; si no, null. Tiempo constante. */
    async checkPassword(email, password) {
      const u = await db.one('SELECT id, email, email_verified, pass_hash FROM users WHERE lower(email) = lower($1)', [email]);
      const ok = await verifyPassword(password, u && u.pass_hash ? u.pass_hash : await dummyHash);
      return u && u.pass_hash && ok && u.email_verified ? { id: u.id, email: u.email } : null;
    },

    /* ---------- Google ---------- */
    /** El correo ya viene verificado por Google. Une o crea la cuenta. */
    async loginWithGoogle({ sub, email, consentVersion }) {
      const now = clock();
      let u = await db.one('SELECT id, email, email_verified FROM users WHERE google_sub = $1', [sub]);
      if (u) return { id: u.id, email: u.email };
      u = await db.one('SELECT id, email, email_verified FROM users WHERE lower(email) = lower($1)', [email]);
      if (u) {
        if (!u.email_verified) {
          // Alguien pudo haber creado esa cuenta con contraseña sin ser el dueño del correo: se anula la contraseña y todo lo pendiente.
          await db.run('UPDATE users SET pass_hash = NULL WHERE id = $1', [u.id]);
          await db.run('DELETE FROM user_sessions WHERE user_id = $1', [u.id]);
          await db.run('DELETE FROM email_tokens WHERE user_id = $1', [u.id]);
        }
        await db.run('UPDATE users SET google_sub = $1, email_verified = 1 WHERE id = $2', [sub, u.id]);
        return { id: u.id, email: u.email };
      }
      const row = await db.one('INSERT INTO users (email, email_verified, google_sub, consent_version, consent_at, created_at) VALUES ($1, 1, $2, $3, $4, $4) RETURNING id', [email, sub, consentVersion, now]);
      return { id: row.id, email };
    },

    /**
     * Administrador que entra con Google: el correo es de ADMIN_EMAILS y Google ya lo verificó.
     * Se crea (o se reutiliza) su fila de admin. Devuelve { id, username } o null si está deshabilitado.
     * La contraseña y el secreto 2FA de esa fila son aleatorios y nadie los conoce: solo entra por Google.
     */
    async ensureGoogleAdmin(email) {
      let admin = await db.one('SELECT id, username, disabled FROM admins WHERE lower(email) = lower($1)', [email]);
      if (!admin) {
        admin = await db.one(
          'INSERT INTO admins (username, email, pass_hash, totp_enc, created_at) VALUES ($1,$1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id, username, disabled',
          [email, await hashPassword(randomToken(48), config.scrypt), encrypt(generateSecret(), config.keys.enc), clock()],
        );
        admin ??= await db.one('SELECT id, username, disabled FROM admins WHERE lower(email) = lower($1) OR lower(username) = lower($1)', [email]);
      }
      return admin && !admin.disabled ? { id: admin.id, username: admin.username } : null;
    },

    /* ---------- permiso de administrador ---------- */
    /** Estado de la cuenta respecto del panel: 'none' | 'enroll' (autorizada, falta crear su 2FA) | 'verify' (tiene 2FA). */
    async adminStatus(user) {
      if (!user.verified || !api.isAdminEmail(user.email)) return { state: 'none' };
      const admin = await db.one('SELECT * FROM admins WHERE lower(email) = lower($1)', [user.email]);
      if (!admin) return { state: 'enroll' };
      return admin.disabled ? { state: 'none' } : { state: 'verify', admin };
    },
    /** Paso 1 de alta del 2FA: genera un secreto y lo deja guardado (cifrado) unos minutos. */
    async startEnroll(user, secret) {
      await db.run("INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [`enroll:${user.userId}`, encrypt(JSON.stringify({ secret, exp: clock() + ENROLL_TTL_MS }), config.keys.enc)]);
    },
    async pendingEnroll(user) {
      const row = await db.one('SELECT value FROM settings WHERE key = $1', [`enroll:${user.userId}`]);
      if (!row) return null;
      try {
        const v = JSON.parse(decrypt(row.value, config.keys.enc));
        return v.exp > clock() ? v.secret : null;
      } catch {
        return null;
      }
    },
    clearEnroll: (user) => db.run('DELETE FROM settings WHERE key = $1', [`enroll:${user.userId}`]),
  };
  return api;
}
