// Contador en memoria de intentos fallidos con bloqueo exponencial.
// Se usa por nombre de usuario (exista o no, para no revelar qué usuarios existen)
// y por acción de confirmación. Un reinicio del proceso lo limpia.
export function createFailureGuard({ clock = Date.now, maxFailures = 5, baseLockMs = 15 * 60_000, maxLockMs = 4 * 3_600_000, maxEntries = 10_000 } = {}) {
  const map = new Map();
  return {
    isLocked(key) {
      const e = map.get(key);
      return !!e && e.lockedUntil > clock();
    },
    fail(key) {
      const now = clock();
      const e = map.get(key) || { count: 0, lockedUntil: 0, locks: 0 };
      e.count += 1;
      if (e.count >= maxFailures) {
        e.lockedUntil = now + Math.min(baseLockMs * 2 ** e.locks, maxLockMs);
        e.locks += 1;
        e.count = 0;
      }
      map.delete(key);
      map.set(key, e);
      if (map.size > maxEntries) map.delete(map.keys().next().value);
    },
    reset(key) {
      map.delete(key);
    },
  };
}
