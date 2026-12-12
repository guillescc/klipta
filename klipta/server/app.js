import path from 'node:path';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { createAudit } from './audit.js';
import { createAppGate, createLaunch } from './gate.js';
import { createLogger } from './log.js';
import { adminRouter } from './routes/admin.js';
import { publicRouter } from './routes/public.js';
import { adminIpAllowlist, hostGuard, httpsRedirect, noStore, sameOriginGuard, securityHeaders } from './security.js';
import { createSessions } from './sessions.js';

const log = createLogger('http');
const WEB = path.resolve(import.meta.dirname, '..', 'web');

// express.static no sirve el index cuando se pide "/app" o "/admin" sin barra final; lo servimos nosotros.
const serveIndex = (dir) => (req, res, next) => {
  if (req.path !== '/' || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
  return res.sendFile(path.join(dir, 'index.html'), { dotfiles: 'deny', cacheControl: false, etag: false, lastModified: false }, (err) => err && next(err));
};

export function createApp({ config, db, clock = Date.now, mailer = null, webRoot = WEB }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  const launch = createLaunch({ db, clock });
  const sessions = createSessions({ db, config, clock });
  const audit = createAudit(db, clock);
  audit.prune();
  sessions.purgeExpired();
  setInterval(() => sessions.purgeExpired(), 10 * 60_000).unref();

  // Health check para el hosting: va antes que el control de Host porque el proveedor consulta con otro Host.
  app.get('/healthz', (req, res) => res.type('text/plain').send('ok'));

  app.use(hostGuard(config));
  app.use(httpsRedirect(config));
  app.use(securityHeaders(config));
  app.use(sameOriginGuard(config));

  /* ---------- API ---------- */
  const api = express.Router();
  api.use(rateLimit({ windowMs: 60_000, limit: config.limits.apiPerMinute, standardHeaders: 'draft-7', legacyHeaders: false, handler: (req, res) => res.status(429).json({ error: 'rate_limited' }) }));
  api.use(express.json({ limit: '4kb' }));
  api.use('/admin', adminIpAllowlist(config), adminRouter({ config, db, sessions, launch, audit, mailer, clock }));
  api.use(publicRouter({ config, db, launch, sessions, clock }));
  api.use((req, res) => res.status(404).json({ error: 'not_found' }));
  app.use('/api', api);

  /* ---------- panel de administración (solo admins) ---------- */
  app.get('/admin/login', adminIpAllowlist(config), noStore, (req, res) => {
    if (sessions.fromRequest(req)) return res.redirect(302, '/admin');
    return res.sendFile(path.join(webRoot, 'public', 'admin-login.html'));
  });
  app.use(
    '/admin',
    adminIpAllowlist(config),
    noStore,
    (req, res, next) => {
      if (sessions.fromRequest(req)) return next();
      if (req.path === '/' || req.path === '') return res.redirect(302, '/admin/login');
      return res.status(404).type('text/plain').send('Not found');
    },
    serveIndex(path.join(webRoot, 'admin')),
    express.static(path.join(webRoot, 'admin'), { dotfiles: 'deny', index: 'index.html', etag: false, lastModified: false, cacheControl: false, redirect: false }),
  );

  /* ---------- la app: bloqueada hasta el lanzamiento (o para admins) ---------- */
  app.use(
    '/app',
    createAppGate({ launch, sessions }),
    serveIndex(path.join(webRoot, 'app')),
    express.static(path.join(webRoot, 'app'), { dotfiles: 'deny', index: 'index.html', etag: false, lastModified: false, cacheControl: false, redirect: false }),
  );

  /* ---------- sitio público ---------- */
  app.get('/unsubscribe/:token', noStore, (req, res) => res.sendFile(path.join(webRoot, 'public', 'unsubscribe.html')));
  app.use(express.static(path.join(webRoot, 'public'), { dotfiles: 'deny', index: 'index.html', redirect: false, maxAge: config.isProd ? '1h' : 0 }));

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

  return app;
}
