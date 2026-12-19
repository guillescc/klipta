// Arma la app una sola vez por instancia de función. Lo comparten la función web y la programada.
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../../server/app.js';
import { loadConfig } from '../../server/config.js';
import { openDb } from '../../server/db.js';
import { createMailer, resolveSite } from '../../server/mailer.js';

// Los archivos de web/ viajan con la función (included_files en netlify.toml). Se busca dónde quedaron.
function findWebRoot() {
  const candidates = [process.env.LAMBDA_TASK_ROOT && path.join(process.env.LAMBDA_TASK_ROOT, 'web'), path.join(process.cwd(), 'web'), import.meta.dirname && path.resolve(import.meta.dirname, '..', '..', 'web')].filter(Boolean);
  const found = candidates.find((c) => fs.existsSync(path.join(c, 'app', 'index.html')));
  if (!found) throw new Error('No se encontró la carpeta web/ dentro de la función (revisá included_files en netlify.toml).');
  return found;
}

let cached;
export function getRuntime() {
  if (cached) return cached;
  const env = { ...process.env, NODE_ENV: 'production', TRUST_PROXY: '0' };
  // Si la cadena de Postgres está en una variable con otro nombre, se la encuentra por su forma (postgres://...).
  if (!env.DATABASE_URL && !env.NETLIFY_DB_URL && !env.NETLIFY_DATABASE_URL) {
    const k = Object.keys(env).find((n) => /^postgres(ql)?:\/\//i.test(String(env[n] || '').trim()));
    if (k) env.DATABASE_URL = String(env[k]).trim();
  }
  // Se exige Postgres: en Netlify el disco es de solo lectura y efímero.
  const config = loadConfig(env, { clientIpHeader: 'x-nf-client-connection-ip', platformHttps: true, forceHttps: false });
  if (!/^postgres(ql)?:\/\//i.test(config.dbTarget)) {
    // Solo nombres de variables (nunca valores) para poder diagnosticar sin exponer secretos.
    // Solo el estado (presente/ausente) de las variables que importan, nunca valores ni otros nombres.
    const KEYS = ['DATA_KEY', 'DATABASE_URL', 'NETLIFY_DB_URL', 'NETLIFY_DATABASE_URL'];
    const hint = `Estado en la función: ${KEYS.map((k) => `${k}=${process.env[k] ? 'presente' : 'ausente'}`).join(', ')}.`;
    throw Object.assign(new Error(`Falta la base de datos: activá Netlify DB (variable NETLIFY_DB_URL) o definí DATABASE_URL con una URL de Postgres (postgres://...). ${hint}`), { isConfigError: true });
  }
  const db = openDb(config.dbTarget);
  const app = createApp({ config, db, mailer: createMailer(config, { resolveSite: () => resolveSite(db) }), webRoot: findWebRoot() });
  cached = { config, db, app };
  return cached;
}

export function resetRuntime() {
  cached = undefined;
}
