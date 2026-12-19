// Función programada: cada 5 minutos sigue enviando los correos que quedaron a medias
// (por ejemplo, si cerraste el panel antes de que terminara) y, cuando el sitio se abre al público, crea el aviso de lanzamiento.
import { getRuntime } from '../lib/runtime.js';

export default async () => {
  try {
    const { app } = getRuntime();
    // Si el sitio ya se abrió (por programación o a mano) y todavía no se avisó a la lista, se crea el aviso acá.
    await app.locals.campaigns.autoLaunchNotice({ launched: await app.locals.launch.isLaunched() });
    const r = await app.locals.campaigns.processPending(8000);
    return new Response(JSON.stringify(r), { headers: { 'content-type': 'application/json' } });
  } catch (err) {
    console.error(`[klipta] send-queue: ${err.message}`);
    return new Response('error', { status: 500 });
  }
};

export const config = { schedule: '*/5 * * * *' };
