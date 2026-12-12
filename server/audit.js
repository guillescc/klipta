import { createLogger } from './log.js';

const log = createLogger('audit');

/** Registro de auditoría. Nunca guarda contraseñas, códigos ni cookies. */
export function createAudit(db, clock = Date.now) {
  let n = 0;
  return {
    async record(req, actor, action, detail = null) {
      const text = detail === null ? null : String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400);
      if (++n % 200 === 0) await this.prune();
      await db.run('INSERT INTO audit (at, actor, action, detail, ip) VALUES ($1, $2, $3, $4, $5)', [
        clock(),
        actor ? String(actor).slice(0, 64) : null,
        action,
        text,
        req?.ip ? String(req.ip).slice(0, 64) : null,
      ]);
      log.info(action, { actor: actor || null });
    },
    recent(limit = 100) {
      return db.all('SELECT id, at, actor, action, detail, ip FROM audit ORDER BY id DESC LIMIT $1', [Math.min(Math.max(limit, 1), 500)]);
    },
    async prune(days = 180, maxRows = 20_000) {
      await db.run('DELETE FROM audit WHERE at < $1', [clock() - days * 86_400_000]);
      await db.run('DELETE FROM audit WHERE id <= (SELECT MAX(id) FROM audit) - $1', [maxRows]);
    },
  };
}
