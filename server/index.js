// Servidor local (desarrollo o cualquier hosting con proceso permanente).
// En Netlify se usa netlify/functions/server.js, que arma la misma app.
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { createLogger } from './log.js';
import { createMailer, resolveSite } from './mailer.js';

const log = createLogger('server');

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const db = openDb(config.dbTarget);
const app = createApp({ config, db, mailer: createMailer(config, { resolveSite: () => resolveSite(db) }) });

if (!(await db.one('SELECT 1 AS x FROM admins LIMIT 1'))) {
  log.warn('No hay administradores. Creá el primero con: npm run admin -- create');
}
if (!config.isProd) log.warn('Modo desarrollo: cookies sin Secure y clave de datos de ejemplo. No lo uses en internet.');

const server = app.listen(config.port, config.host, () => log.info('listening', { host: config.host, port: config.port, env: config.nodeEnv }));

function shutdown(signal) {
  log.info('shutdown', { signal });
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
