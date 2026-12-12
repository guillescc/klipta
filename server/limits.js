// Límites de uso y bloqueos, guardados en la base para que valgan entre todas las instancias de la función.

/** Cuenta eventos por clave en una ventana fija. Devuelve el conteo después de sumar. Atómico. */
export function createRateLimiter({ db, clock = Date.now }) {
  return {
    async hit(key, windowMs) {
      const now = clock();
      const row = await db.one(
        `INSERT INTO rate_limits (key, count, reset_at) VALUES ($1, 1, $2)
         ON CONFLICT (key) DO UPDATE SET
           count    = CASE WHEN rate_limits.reset_at <= $3 THEN 1 ELSE rate_limits.count + 1 END,
           reset_at = CASE WHEN rate_limits.reset_at <= $3 THEN $2 ELSE rate_limits.reset_at END
         RETURNING count`,
        [key, now + windowMs, now],
      );
      return row.count;
    },
    /** Cuenta actual sin sumar. */
    async peek(key) {
      const row = await db.one('SELECT count FROM rate_limits WHERE key = $1 AND reset_at > $2', [key, clock()]);
      return row ? row.count : 0;
    },
    async purge() {
      await db.run('DELETE FROM rate_limits WHERE reset_at < $1', [clock()]);
      await db.run('DELETE FROM lockouts WHERE locked_until < $1 AND updated_at < $2', [clock(), clock() - 24 * 3_600_000]);
    },
  };
}

/**
 * Bloqueo exponencial por intentos fallidos (5 fallos: 15 min, luego se duplica hasta 4 h).
 * Se usa por nombre de usuario exista o no, así no se puede averiguar qué usuarios existen.
 */
export function createFailureGuard({ db, clock = Date.now, maxFailures = 5, baseLockMs = 15 * 60_000, maxLockMs = 4 * 3_600_000 } = {}) {
  return {
    async isLocked(key) {
      const row = await db.one('SELECT locked_until FROM lockouts WHERE key = $1', [key]);
      return !!row && row.locked_until > clock();
    },
    async fail(key) {
      const now = clock();
      await db.run(
        `INSERT INTO lockouts (key, count, locks, locked_until, updated_at) VALUES ($1, 1, 0, 0, $2)
         ON CONFLICT (key) DO UPDATE SET
           count        = CASE WHEN lockouts.count + 1 >= $3 THEN 0 ELSE lockouts.count + 1 END,
           locked_until = CASE WHEN lockouts.count + 1 >= $3 THEN $2 + LEAST($4 * POWER(2, lockouts.locks), $5) ELSE lockouts.locked_until END,
           locks        = CASE WHEN lockouts.count + 1 >= $3 THEN lockouts.locks + 1 ELSE lockouts.locks END,
           updated_at   = $2`,
        [key, now, maxFailures, baseLockMs, maxLockMs],
      );
    },
    async reset(key) {
      await db.run('DELETE FROM lockouts WHERE key = $1', [key]);
    },
  };
}
