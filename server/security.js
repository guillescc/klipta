import helmet from 'helmet';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Si ALLOWED_HOSTS está definido, rechaza cualquier otro Host (evita ataques por cabecera Host). */
export function hostGuard(config) {
  // Sin ALLOWED_HOSTS no se restringe: Netlify solo entrega al sitio los pedidos de sus propios dominios.
  if (config.allowedHosts.length === 0) return (req, res, next) => next();
  const exact = new Set(config.allowedHosts.filter((h) => !h.startsWith('*.')));
  const suffixes = config.allowedHosts.filter((h) => h.startsWith('*.')).map((h) => h.slice(1)); // "*.netlify.app" -> ".netlify.app"
  return (req, res, next) => {
    const host = req.hostname.toLowerCase();
    if (exact.has(host) || suffixes.some((s) => host.endsWith(s) && host.length > s.length)) return next();
    return res.status(421).type('text/plain').send('Misdirected Request');
  };
}

/** Redirige a HTTPS cuando FORCE_HTTPS está activo. */
export function httpsRedirect(config) {
  return (req, res, next) => {
    if (!config.forceHttps || req.secure || req.path === '/healthz') return next();
    return res.redirect(308, `https://${req.hostname}${req.originalUrl}`);
  };
}

function expectedHost(req, config) {
  if (config.trustProxy > 0 && req.headers['x-forwarded-host']) return String(req.headers['x-forwarded-host']).split(',')[0].trim().toLowerCase();
  return String(req.headers.host || '').toLowerCase();
}

/**
 * Protección CSRF de primera línea para todo lo que modifica datos:
 * el Origin debe ser el propio sitio. Si el navegador no manda Origin,
 * exigimos Sec-Fetch-Site: same-origin. Sin ninguno de los dos, se rechaza.
 */
export function sameOriginGuard(config) {
  return (req, res, next) => {
    if (!UNSAFE.has(req.method)) return next();
    const origin = req.headers.origin;
    let ok = false;
    if (origin) {
      try {
        ok = new URL(origin).host.toLowerCase() === expectedHost(req, config);
      } catch {
        ok = false;
      }
    } else {
      ok = req.headers['sec-fetch-site'] === 'same-origin';
    }
    if (!ok) return res.status(403).json({ error: 'forbidden_origin', message: 'Origen no permitido.' });
    return next();
  };
}

export function securityHeaders(config) {
  const csp = {
    defaultSrc: ["'none'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", 'https://fonts.googleapis.com'],
    styleSrcAttr: ["'unsafe-inline'"],
    fontSrc: ['https://fonts.gstatic.com'],
    imgSrc: ["'self'", 'data:'],
    connectSrc: ["'self'"],
    manifestSrc: ["'self'"],
    baseUri: ["'none'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
    objectSrc: ["'none'"],
  };
  if (config.isProd) csp.upgradeInsecureRequests = [];
  const h = helmet({
    contentSecurityPolicy: { useDefaults: false, directives: csp },
    strictTransportSecurity: config.isProd ? { maxAge: 63_072_000, includeSubDomains: true } : false,
    referrerPolicy: { policy: 'no-referrer' },
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    xFrameOptions: { action: 'deny' },
  });
  return (req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
    h(req, res, next);
  };
}

const normIp = (ip) => String(ip || '').replace(/^::ffff:/, '');

/** Si ADMIN_IP_ALLOWLIST está definido, el panel solo existe para esas IP (el resto ve 404). */
export function adminIpAllowlist(config) {
  const list = new Set(config.adminIpAllowlist.map(normIp));
  return (req, res, next) => {
    if (list.size === 0 || list.has(normIp(req.ip))) return next();
    return res.status(404).type('text/plain').send('Not found');
  };
}

export const noStore = (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  next();
};
