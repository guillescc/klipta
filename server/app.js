import path from 'node:path';
import express from 'express';
import net from 'node:net';
import { createAudit } from './audit.js';
import { createAppGate, createLaunch } from './gate.js';
import { createUsers } from './users.js';
import { createRateLimiter } from './limits.js';
import { createCampaigns } from './campaigns.js';
import { createLegal } from './legal.js';
import { createGoogle } from './google.js';
import { createLogger } from './log.js';
import { authPages, authRouter } from './routes/auth.js';
import { legalRouter } from './routes/legal.js';
import { adminRouter } from './routes/admin.js';
import { publicRouter } from './routes/public.js';
import { adminIpAllowlist, hostGuard, httpsRedirect, noStore, sameOriginGuard, securityHeaders } from './security.js';
import { createSessions } from './sessions.js';

const log = createLogger('http');
// En el paquete de Netlify (CommonJS) import.meta.dirname no existe: ahí la carpeta se pasa por webRoot.
const WEB = import.meta.dirname ? path.resolve(import.meta.dirname, '..', 'web') : path.resolve(process.cwd(), 'web');

// express.static no sirve el index cuando se pide "/app" o "/admin" sin barra final; lo servimos nosotros.
const serveIndex = (dir) => (req, res, next) => {
  if (req.path !== '/' || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
  return res.sendFile(path.join(dir, 'index.html'), { dotfiles: 'deny', cacheControl: false, etag: false, lastModified: false }, (err) => err && next(err));
};

export function createApp({ config, db, clock = Date.now, mailer = null, webRoot = WEB, fetchImpl }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  const launch = createLaunch({ db, clock });
  const sessions = createSessions({ db, config, clock });
  const audit = createAudit(db, clock);
  const limiter = createRateLimiter({ db, clock });
  const legal = createLegal(webRoot);
  const campaigns = createCampaigns({ db, mailer, clock });
  const users = createUsers({ db, config, clock });
  const google = createGoogle({ config, clock, fetchImpl });

  // Orígenes de los dos sitios. Se arman SOLO con la configuración (nunca con la cabecera Host), salvo el puerto en desarrollo.
  const originFor = (host) => (req) => {
    if (config.isProd) return `https://${host}`;
    const port = /:(\d{1,5})$/.exec(String(req.headers.host || ''))?.[1];
    return `http://${host}${port ? `:${port}` : ''}`;
  };
  const urls = { main: originFor(config.mainHost), waitlist: originFor(config.waitlistHost) };
  const isWaitlistHost = (req) => req.hostname.toLowerCase() === config.waitlistHost;

  // En una plataforma que garantiza una cabecera con la IP real (Netlify: x-nf-client-connection-ip), se usa esa.
  // Solo se activa desde el adaptador de la plataforma, nunca por configuración de entorno ni por defecto.
  if (config.clientIpHeader) {
    app.use((req, res, next) => {
      const v = String(req.headers[config.clientIpHeader] || '').trim();
      if (net.isIP(v)) Object.defineProperty(req, 'ip', { value: v, configurable: true });
      // Netlify solo entrega el sitio por HTTPS.
      if (config.platformHttps) Object.defineProperty(req, 'secure', { value: true, configurable: true });
      next();
    });
  }

  // Health check para el hosting: va antes que el control de Host porque el proveedor consulta con otro Host.
  app.get('/healthz', (req, res) => res.type('text/plain').send('ok'));

  app.use(hostGuard(config));
  app.use(httpsRedirect(config));
  app.use(securityHeaders(config));
  app.use(sameOriginGuard(config));

  /* ---------- subdominio de la lista de espera: solo ve lo público ---------- */
  const WAITLIST_API = new Set(['/api/status', '/api/waitlist', '/api/waitlist/unsubscribe', '/api/legal']);
  app.use(async (req, res, next) => {
    if (!isWaitlistHost(req)) return next();
    const p = req.path;
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (p === '/' && read) {
      res.setHeader('Cache-Control', 'no-store');
      if (await launch.isLaunched()) return res.redirect(302, `${urls.main(req)}/`);
      return res.sendFile(path.join(webRoot, 'waitlist', 'index.html'), { dotfiles: 'deny', cacheControl: false, etag: false, lastModified: false }, (err) => err && next(err));
    }
    if (WAITLIST_API.has(p) || p.startsWith('/assets/') || p.startsWith('/unsubscribe/') || p.startsWith('/legal/') || p.startsWith('/api/legal/') || p === '/robots.txt' || p === '/favicon.ico') return next();
    // Nada de /admin, /app ni la API de administración en este dominio.
    if (read && !p.startsWith('/api/')) return res.redirect(302, '/');
    return res.status(404).json({ error: 'not_found' });
  });

  app.use(legalRouter(legal));
  app.use(authPages({ config, users, google, urls, legal }));
  for (const page of ['login', 'cuenta']) {
    app.get(`/${page}`, noStore, (req, res, next) => res.sendFile(path.join(webRoot, 'auth', `${page}.html`), { dotfiles: 'deny', cacheControl: false, etag: false, lastModified: false }, (err) => err && next(err)));
  }

  /* ---------- API ---------- */
  const api = express.Router();
  // Limpieza oportunista de registros vencidos (no hay un proceso que corra solo).
  let calls = 0;
  api.use(async (req, res, next) => {
    if (++calls % 100 === 0) {
      try {
        await Promise.all([sessions.purgeExpired(), limiter.purge(), audit.prune()]);
      } catch (err) {
        log.error('purge', { message: err.message });
      }
    }
    next();
  });
  api.use('/admin/campaigns', express.json({ limit: '16kb' })); // el texto de un correo puede pasar los 4 KB generales
  api.use(express.json({ limit: '4kb' }));
  api.use('/admin', adminIpAllowlist(config), adminRouter({ config, db, sessions, launch, audit, mailer, clock, limiter, campaigns }));
  api.use('/auth', authRouter({ config, db, users, sessions, google, audit, mailer, clock, limiter, legal, urls, adminIpAllowlist: adminIpAllowlist(config) }));
  api.use(publicRouter({ config, db, launch, sessions, clock, limiter, urls, legal }));
  api.use((req, res) => res.status(404).json({ error: 'not_found' }));
  app.use('/api', api);

  /* ---------- panel de administración (solo admins) ---------- */
  app.get('/admin/login', adminIpAllowlist(config), noStore, async (req, res) => {
    if (await sessions.fromRequest(req)) return res.redirect(302, '/admin');
    return res.sendFile(path.join(webRoot, 'public', 'admin-login.html'));
  });
  app.use(
    '/admin',
    adminIpAllowlist(config),
    noStore,
    async (req, res, next) => {
      if (await sessions.fromRequest(req)) return next();
      if (req.path === '/' || req.path === '') return res.redirect(302, '/admin/login');
      return res.status(404).type('text/plain').send('Not found');
    },
    serveIndex(path.join(webRoot, 'admin')),
    express.static(path.join(webRoot, 'admin'), { dotfiles: 'deny', index: 'index.html', etag: false, lastModified: false, cacheControl: false, redirect: false }),
  );

  /* ---------- sitio completo (dominio principal) ---------- */
  // La portada del dominio principal es la app. Si no sos admin y todavía no se abrió, te manda a la lista de espera al instante.
  const entry = async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Cookie');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if ((await launch.isLaunched()) || (await sessions.fromRequest(req))) {
      return res.sendFile(path.join(webRoot, 'app', 'index.html'), { dotfiles: 'deny', cacheControl: false, etag: false, lastModified: false }, (err) => err && next(err));
    }
    return res.redirect(302, `${urls.waitlist(req)}/`);
  };
  app.get('/', entry);
  app.head('/', entry);

  // Los archivos de la app siguen detrás de la misma puerta. El index ya no vive en /app: va a la portada.
  app.get(['/app', '/app/'], (req, res) => res.redirect(302, '/'));
  app.use(
    '/app',
    createAppGate({ launch, sessions }),
    express.static(path.join(webRoot, 'app'), { dotfiles: 'deny', index: false, etag: false, lastModified: false, cacheControl: false, redirect: false }),
  );

  /* ---------- sitio público ---------- */
  app.get('/unsubscribe/:token', noStore, (req, res) => res.sendFile(path.join(webRoot, 'public', 'unsubscribe.html')));
  app.use(express.static(path.join(webRoot, 'public'), { dotfiles: 'deny', index: false, redirect: false, maxAge: config.isProd ? '1h' : 0 }));

  app.use((req, res) => res.status(404).type('text/plain').send('Not found'));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    let status = 500;
    if (err.type === 'entity.too.large') status = 413;
    else if (err.type === 'entity.parse.failed' || err.type === 'encoding.unsupported' || err.type === 'charset.unsupported') status = 400;
    else if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500) status = err.status;
    if (status === 500) log.error('unhandled', { message: err.message });
    if (res.headersSent) return;
    res.status(status).json({ error: status === 500 ? 'server_error' : 'bad_request' });
  });

  app.locals.campaigns = campaigns;
  return app;
}
