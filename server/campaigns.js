import { createLogger } from './log.js';

const log = createLogger('campaigns');
export const BATCH = 50;
const PARALLEL = 10;
const STALE_MS = 10 * 60_000;

/**
 * Envío de un correo a toda la lista de espera, por lotes. Se crea una vez (con 2FA) y después los lotes
 * los dispara el panel o la función programada. Cada destinatario se "reserva" con una inserción única:
 * dos lotes en paralelo no pueden mandarle el mismo correo a la misma persona.
 */
export function createCampaigns({ db, mailer, clock = Date.now, autoLaunch = true }) {
  const counts = async (c) => {
    const rows = await db.all('SELECT status, COUNT(*)::int AS n FROM campaign_sends WHERE campaign_id = $1 GROUP BY status', [c.id]);
    const by = Object.fromEntries(rows.map((r) => [r.status, r.n]));
    const remaining = (
      await db.one('SELECT COUNT(*)::int AS n FROM waitlist w WHERE w.id <= $2 AND NOT EXISTS (SELECT 1 FROM campaign_sends s WHERE s.campaign_id = $1 AND s.waitlist_id = w.id)', [c.id, c.max_wl_id])
    ).n;
    const sent = by.sent || 0;
    const failed = by.failed || 0;
    const sending = by.sending || 0;
    return { id: c.id, subject: c.subject, status: c.status, createdAt: c.created_at, finishedAt: c.finished_at, createdBy: c.created_by, sent, failed, sending, remaining, total: sent + failed + sending + remaining };
  };

  const finishIfDone = async (c) => {
    const s = await counts(c);
    if (c.status === 'sending' && s.remaining === 0 && s.sending === 0) {
      await db.run("UPDATE campaigns SET status = 'done', finished_at = $2 WHERE id = $1 AND status = 'sending'", [c.id, clock()]);
      return { ...s, status: 'done' };
    }
    return s;
  };

  return {
    mailEnabled: !!mailer,

    /** Crea la campaña con la lista tal como está ahora. Solo una activa a la vez. */
    async create({ subject, body, actor }) {
      if (await db.one("SELECT 1 FROM campaigns WHERE status = 'sending'")) {
        const err = new Error('Ya hay un envío en curso. Esperá a que termine o cancelalo.');
        err.code = 'busy';
        throw err;
      }
      const max = (await db.one('SELECT COALESCE(MAX(id), 0)::int AS m FROM waitlist')).m;
      const row = await db.one('INSERT INTO campaigns (subject, body, max_wl_id, created_by, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING *', [subject, body, max, actor || null, clock()]);
      return counts(row);
    },

    /**
     * Aviso de lanzamiento automático: cuando el sitio ya está abierto al público, crea UNA vez la campaña que
     * avisa a toda la lista. La reserva en `settings` es atómica: aunque lo llamen dos funciones a la vez, se crea una sola.
     * Sin correo configurado no hace nada (y no gasta la única oportunidad). Devuelve true si creó la campaña.
     */
    async autoLaunchNotice({ launched, actor = 'automático' }) {
      if (!autoLaunch || !mailer || !launched) return false;
      const claimed = await db.one("INSERT INTO settings (key, value) VALUES ('launch_notice', $1) ON CONFLICT (key) DO NOTHING RETURNING key", [String(clock())]);
      if (!claimed) return false;
      try {
        const max = (await db.one('SELECT COALESCE(MAX(id), 0)::int AS m FROM waitlist')).m;
        await db.run("INSERT INTO campaigns (subject, body, max_wl_id, created_by, created_at, kind) VALUES ($1, '', $2, $3, $4, 'launch')", ['KLIPTA studio ya está abierto', max, actor, clock()]);
      } catch (err) {
        await db.run("DELETE FROM settings WHERE key = 'launch_notice'"); // que se pueda reintentar
        throw err;
      }
      return true;
    },

    async get(id) {
      const c = await db.one('SELECT * FROM campaigns WHERE id = $1', [id]);
      return c ? counts(c) : null;
    },

    async list(limit = 10) {
      const rows = await db.all('SELECT * FROM campaigns ORDER BY id DESC LIMIT $1', [limit]);
      return Promise.all(rows.map(counts));
    },

    async cancel(id) {
      await db.run("UPDATE campaigns SET status = 'cancelled', finished_at = $2 WHERE id = $1 AND status = 'sending'", [id, clock()]);
      return this.get(id);
    },

    /** Manda un lote. Devuelve el estado actualizado de la campaña. */
    async runBatch(id, size = BATCH) {
      const c = await db.one('SELECT * FROM campaigns WHERE id = $1', [id]);
      if (!c) return null;
      if (c.status !== 'sending') return counts(c);
      if (!mailer) {
        const err = new Error('Falta configurar SMTP_URL.');
        err.code = 'mail_not_configured';
        throw err;
      }
      const now = clock();
      // Reservas que quedaron colgadas (la función se cortó a mitad de camino) vuelven a la cola.
      await db.run("DELETE FROM campaign_sends WHERE campaign_id = $1 AND status = 'sending' AND claimed_at < $2", [id, now - STALE_MS]);
      const claimed = await db.all(
        `INSERT INTO campaign_sends (campaign_id, waitlist_id, status, claimed_at)
         SELECT $1, w.id, 'sending', $2 FROM waitlist w
         WHERE w.id <= $3 AND NOT EXISTS (SELECT 1 FROM campaign_sends s WHERE s.campaign_id = $1 AND s.waitlist_id = w.id)
         ORDER BY w.id LIMIT $4
         ON CONFLICT DO NOTHING RETURNING waitlist_id`,
        [id, now, c.max_wl_id, size],
      );
      const ids = claimed.map((r) => r.waitlist_id);
      const people = ids.length ? await db.all('SELECT id, email, token FROM waitlist WHERE id = ANY($1::int[])', [ids]) : [];
      const alive = new Set(people.map((p) => p.id));
      // Alguien que se dio de baja entre la reserva y el envío: se descarta sin mandar nada.
      for (const gone of ids.filter((x) => !alive.has(x))) await db.run('DELETE FROM campaign_sends WHERE campaign_id = $1 AND waitlist_id = $2', [id, gone]);
      for (let i = 0; i < people.length; i += PARALLEL) {
        await Promise.all(
          people.slice(i, i + PARALLEL).map(async (p) => {
            let ok = true;
            try {
              if (c.kind === 'launch') await mailer.sendLaunch(p.email, p.token);
              else await mailer.sendCampaign(p.email, p.token, { subject: c.subject, body: c.body });
            } catch (err) {
              ok = false;
              log.warn('send_failed', { campaign: id, message: String(err.message).slice(0, 120) });
            }
            await db.run('UPDATE campaign_sends SET status = $3 WHERE campaign_id = $1 AND waitlist_id = $2', [id, p.id, ok ? 'sent' : 'failed']);
            if (ok) await db.run('UPDATE waitlist SET notified_at = $1 WHERE id = $2', [clock(), p.id]);
          }),
        );
      }
      return finishIfDone(c);
    },

    /** Para la función programada: avanza las campañas pendientes dentro de un presupuesto de tiempo. */
    async processPending(budgetMs = 8000) {
      const start = Date.now();
      const active = await db.all("SELECT id FROM campaigns WHERE status = 'sending' ORDER BY id");
      let sent = 0;
      for (const { id } of active) {
        while (Date.now() - start < budgetMs) {
          const s = await this.runBatch(id);
          sent += 1;
          if (!s || s.status !== 'sending' || (s.remaining === 0)) break;
        }
      }
      return { campaigns: active.length, batches: sent };
    },
  };
}
