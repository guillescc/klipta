import { createLogger } from './log.js';

const log = createLogger('audit');

/** Registro de auditoría. Nunca guarda contraseñas, códigos ni cookies. */
export function createAudit(db, clock = Date.now) {
  const insert = db.prepare('INSERT INTO audit (at, actor, action, detail, ip) VALUES (?, ?, ?, ?, ?)');
  let n = 0;
  return {
    record(req, actor, action, detail = null) {
      const text = detail === null ? null : String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400);
      if (++n % 1000 === 0) this.prune();
      insert.run(clock(), actor ? String(actor).slice(0, 64) : null, action, text, req?.ip ? String(req.ip).slice(0, 64) : null);
      log.info(action, { actor: actor || null });
    },
    recent(limit = 100) {
      return db.prepare('SELECT id, at, actor, action, detail, ip FROM audit ORDER BY id DESC LIMIT ?').all(Math.min(Math.max(limit, 1), 500));
    },
    prune(days = 180, maxRows = 20_000) {
      db.prepare('DELETE FROM audit WHERE at < ?').run(clock() - days * 86_400_000);
      db.prepare('DELETE FROM audit WHERE id <= (SELECT MAX(id) FROM audit) - ?').run(maxRows);
    },
  };
}
