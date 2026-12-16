import crypto from 'node:crypto';
import path from 'node:path';

const DEV_KEY = 'dev-only-insecure-key-do-not-use-in-production-0123456789';

const toInt = (v, d) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};
const toBool = (v, d) => {
  if (v === undefined || v === '') return d;
  return !['0', 'false', 'no', 'off'].includes(String(v).toLowerCase());
};
const toList = (v) =>
  String(v || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

/**
 * Lee y valida la configuración. En producción es estricta a propósito:
 * si falta algo de seguridad el servidor NO arranca, en vez de arrancar inseguro.
 */
export function loadConfig(env = process.env, overrides = {}) {
  const nodeEnv = env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';
  const errors = [];

  let dataKey = env.DATA_KEY || '';
  if (isProd) {
    if (dataKey.length < 32) errors.push('DATA_KEY debe tener al menos 32 caracteres (generala con: npm run gen:key).');
    if (dataKey === DEV_KEY) errors.push('DATA_KEY no puede ser la clave de desarrollo.');
  } else if (!dataKey) {
    dataKey = DEV_KEY;
  }

  // Dos hosts: el sitio completo (MAIN_HOST) y la lista de espera (WAITLIST_HOST, un subdominio).
  // ALLOWED_HOSTS solo agrega hosts extra (ej: *.netlify.app); estos dos siempre están permitidos.
  const HOST_RE = /^(?!-)[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})*$/;
  const mainHost = String(env.MAIN_HOST || (isProd ? '' : 'localhost')).trim().toLowerCase();
  const waitlistHost = String(env.WAITLIST_HOST || (isProd ? '' : 'waitlist.localhost')).trim().toLowerCase();
  if (!HOST_RE.test(mainHost)) errors.push('MAIN_HOST es obligatorio en producción: el dominio del sitio completo, sin https:// (ej: klipta.app).');
  if (!HOST_RE.test(waitlistHost)) errors.push('WAITLIST_HOST es obligatorio en producción: el subdominio de la lista de espera, sin https:// (ej: espera.klipta.app).');
  if (mainHost && mainHost === waitlistHost) errors.push('MAIN_HOST y WAITLIST_HOST deben ser distintos.');
  const allowedHosts = [...new Set([...toList(env.ALLOWED_HOSTS || (isProd ? '' : '127.0.0.1')), mainHost, waitlistHost].filter(Boolean))];

  // El número de proxies delante del servidor. Define de dónde sale req.ip, que usan
  // los límites de intentos. Mal configurado, todos los usuarios comparten el mismo límite.
  let trustProxy = 0;
  if (env.TRUST_PROXY === undefined || env.TRUST_PROXY === '') {
    if (isProd) errors.push('TRUST_PROXY es obligatorio en producción (0 sin proxy, 1 detrás de Render/Fly/Railway/Caddy).');
  } else {
    trustProxy = toInt(env.TRUST_PROXY, NaN);
    if (!Number.isInteger(trustProxy) || trustProxy < 0 || trustProxy > 5) errors.push('TRUST_PROXY debe ser un entero entre 0 y 5.');
  }

  if (errors.length) throw Object.assign(new Error('Configuración inválida:\n - ' + errors.join('\n - ')), { isConfigError: true });

  const dataDir = path.resolve(env.DATA_DIR || 'data');
  const hk = (info) => Buffer.from(crypto.hkdfSync('sha256', dataKey, 'klipta-v1', info, 32));

  const config = {
    nodeEnv,
    isProd,
    port: toInt(env.PORT, 3000),
    host: env.HOST || (isProd ? '0.0.0.0' : '127.0.0.1'),
    dataDir,
    // Postgres si hay URL (Netlify DB la define sola como NETLIFY_DATABASE_URL); si no, PGlite local en DATA_DIR.
    dbTarget: env.DATABASE_URL || env.NETLIFY_DATABASE_URL || (nodeEnv === 'test' ? 'memory' : path.join(dataDir, 'pg')),
    clientIpHeader: null,
    keys: { enc: hk('enc'), mac: hk('mac') },
    allowedHosts,
    trustProxy,
    forceHttps: toBool(env.FORCE_HTTPS, isProd),
    mainHost,
    waitlistHost,
    // Correos con permiso de administrador (cuenta verificada + 2FA propio). Solo estos pueden activar el panel.
    adminEmails: toList(env.ADMIN_EMAILS).map((e) => e.toLowerCase()),
    google: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } : null,
    // Orígenes para enlaces de emails. En desarrollo no hay https ni puerto fijo: el servidor arma las redirecciones con el puerto del pedido.
    mainOrigin: isProd ? `https://${mainHost}` : `http://${mainHost}:${toInt(env.PORT, 3000)}`,
    waitlistOrigin: isProd ? `https://${waitlistHost}` : `http://${waitlistHost}:${toInt(env.PORT, 3000)}`,
    adminIpAllowlist: toList(env.ADMIN_IP_ALLOWLIST),
    smtpUrl: env.SMTP_URL || '',
    mailFrom: env.MAIL_FROM || 'KLIPTA studio <no-reply@localhost>',
    sessionIdleMs: toInt(env.SESSION_IDLE_MIN, 30) * 60_000,
    sessionMaxMs: toInt(env.SESSION_MAX_HOURS, 8) * 3_600_000,
    limits: {
      waitlistPerWindow: 6, // altas por IP cada 15 min
      waitlistGlobalPerMin: 600, // tope total por minuto (frena inundaciones desde muchas IP)
      loginFailuresPerWindow: 10, // intentos fallidos por IP cada 15 min
    },
    scrypt: { N: 2 ** 15, r: 8, p: 1 },
  };
  return Object.freeze({ ...config, ...overrides, limits: { ...config.limits, ...(overrides.limits || {}) } });
}
