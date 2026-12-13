// Función programada: cada 5 minutos sigue enviando los correos que quedaron a medias
// (por ejemplo, si cerraste el panel antes de que terminara). Si no hay envíos pendientes, no hace nada.
import { getRuntime } from '../lib/runtime.js';

export default async () => {
  try {
    const { app } = getRuntime();
    const r = await app.locals.campaigns.processPending(8000);
    return new Response(JSON.stringify(r), { headers: { 'content-type': 'application/json' } });
  } catch (err) {
    console.error(`[klipta] send-queue: ${err.message}`);
    return new Response('error', { status: 500 });
  }
};

export const config = { schedule: '*/5 * * * *' };
