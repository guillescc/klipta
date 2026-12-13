// Adaptador de Netlify: la misma app Express del servidor local, como una función.
// Netlify DB (Postgres) entrega NETLIFY_DATABASE_URL automáticamente.
import serverless from 'serverless-http';
import { getRuntime, resetRuntime } from '../lib/runtime.js';

const BASE = '/.netlify/functions/server';
let handlerCache;

export const handler = async (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false;
  try {
    handlerCache ??= serverless(getRuntime().app, { basePath: BASE });
  } catch (err) {
    handlerCache = undefined;
    resetRuntime();
    console.error(`[klipta] arranque fallido: ${err.message}`);
    return { statusCode: 500, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }, body: 'Servicio no configurado.' };
  }
  return handlerCache(event, context);
};
