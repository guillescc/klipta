// Adaptador de Netlify: la misma app Express del servidor local, como una función.
// Netlify DB (Postgres) entrega NETLIFY_DATABASE_URL automáticamente.
import fs from 'node:fs';
import path from 'node:path';
import serverless from 'serverless-http';
import { createApp } from '../../server/app.js';
import { loadConfig } from '../../server/config.js';
import { openDb } from '../../server/db.js';
import { createMailer } from '../../server/mailer.js';

const BASE = '/.netlify/functions/server';

// Los archivos de web/ viajan con la función (included_files en netlify.toml). Se busca dónde quedaron.
function findWebRoot() {
  const candidates = [process.env.LAMBDA_TASK_ROOT && path.join(process.env.LAMBDA_TASK_ROOT, 'web'), path.join(process.cwd(), 'web'), path.resolve(import.meta.dirname, '..', '..', 'web')].filter(Boolean);
  const found = candidates.find((c) => fs.existsSync(path.join(c, 'app', 'index.html')));
  if (!found) throw new Error('No se encontró la carpeta web/ dentro de la función (revisá included_files en netlify.toml).');
  return found;
}

let cached;
function build() {
  const env = { ...process.env, NODE_ENV: 'production', TRUST_PROXY: '0' };
  // Se exige Postgres: en Netlify el disco es de solo lectura y efímero.
  const config = loadConfig(env, { clientIpHeader: 'x-nf-client-connection-ip', platformHttps: true, forceHttps: false });
  if (!/^postgres(ql)?:\/\//i.test(config.dbTarget)) {
    throw new Error('Falta la base de datos: activá Netlify DB (o definí DATABASE_URL con una URL de Postgres).');
  }
  const db = openDb(config.dbTarget);
  const app = createApp({ config, db, mailer: createMailer(config), webRoot: findWebRoot() });
  return serverless(app, { basePath: BASE });
}

export const handler = async (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false;
  try {
    cached ??= build();
  } catch (err) {
    cached = undefined;
    console.error(`[klipta] arranque fallido: ${err.message}`);
    return { statusCode: 500, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }, body: 'Servicio no configurado.' };
  }
  return cached(event, context);
};
