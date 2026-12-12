import fs from 'node:fs';
import path from 'node:path';

// Capa de base de datos. Postgres en producción (Netlify DB / Neon, por HTTP, apto para funciones sin estado)
// y PGlite (Postgres embebido) en desarrollo y tests. El mismo SQL corre en ambos.
// Tiempos en milisegundos como DOUBLE PRECISION: los drivers los devuelven como número JS.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS admins (
    id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username         TEXT NOT NULL,
    pass_hash        TEXT NOT NULL,
    totp_enc         TEXT NOT NULL,
    last_login_step  DOUBLE PRECISION NOT NULL DEFAULT 0,
    last_stepup_step DOUBLE PRECISION NOT NULL DEFAULT 0,
    disabled         INTEGER NOT NULL DEFAULT 0,
    created_at       DOUBLE PRECISION NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS admins_username_ci ON admins (lower(username))`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id         TEXT PRIMARY KEY,
    admin_id   INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
    csrf       TEXT NOT NULL,
    created_at DOUBLE PRECISION NOT NULL,
    last_seen  DOUBLE PRECISION NOT NULL,
    expires_at DOUBLE PRECISION NOT NULL,
    ip         TEXT,
    ua         TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS waitlist (
    id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email       TEXT NOT NULL UNIQUE,
    token       TEXT NOT NULL UNIQUE,
    created_at  DOUBLE PRECISION NOT NULL,
    ip_hash     TEXT,
    notified_at DOUBLE PRECISION
  )`,
  `CREATE TABLE IF NOT EXISTS audit (
    id     INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at     DOUBLE PRECISION NOT NULL,
    actor  TEXT,
    action TEXT NOT NULL,
    detail TEXT,
    ip     TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS audit_at ON audit (at DESC)`,
  // Límites de uso y bloqueos por intentos fallidos. Viven en la base porque las funciones no comparten memoria.
  `CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at DOUBLE PRECISION NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS lockouts (
    key          TEXT PRIMARY KEY,
    count        INTEGER NOT NULL DEFAULT 0,
    locks        INTEGER NOT NULL DEFAULT 0,
    locked_until DOUBLE PRECISION NOT NULL DEFAULT 0,
    updated_at   DOUBLE PRECISION NOT NULL DEFAULT 0
  )`,
];

/**
 * Devuelve un objeto con:
 *   query(sql, params) -> { rows, rowCount }
 *   one(sql, params)   -> primera fila o undefined
 *   all(sql, params)   -> filas
 *   run(sql, params)   -> cantidad de filas afectadas
 *   ready              -> promesa que se resuelve cuando el esquema existe
 *   close()
 * Placeholders estilo Postgres: $1, $2...
 */
export function openDb(target = 'memory') {
  let exec;
  let closer = async () => {};

  if (/^postgres(ql)?:\/\//i.test(target)) {
    exec = (async () => {
      const { neon } = await import('@neondatabase/serverless');
      const sql = neon(target);
      return async (text, params = []) => {
        const r = await sql.query(text, params, { fullResults: true });
        return { rows: r.rows, rowCount: r.rowCount ?? r.rows.length };
      };
    })();
  } else {
    // Desarrollo y tests. Se importa con un nombre en variable para que el empaquetado de Netlify no lo incluya.
    exec = (async () => {
      const mod = '@electric-sql/pglite';
      const { PGlite } = await import(mod);
      if (target !== 'memory') fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
      const pg = target === 'memory' ? new PGlite() : new PGlite(target);
      await pg.waitReady;
      closer = () => pg.close();
      return async (text, params = []) => {
        const r = await pg.query(text, params);
        return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
      };
    })();
  }

  const query = async (text, params) => (await exec)(text, params);
  const ready = (async () => {
    const check = await query("SELECT to_regclass('public.lockouts') AS t", []);
    if (check.rows[0]?.t) return;
    for (const stmt of SCHEMA) await query(stmt, []);
  })();
  // Evita "unhandled rejection" si nadie espera todavía; el error vuelve a salir al primer uso.
  ready.catch(() => {});

  const wrapped = async (text, params) => {
    await ready;
    return query(text, params);
  };
  return {
    ready,
    query: wrapped,
    one: async (text, params) => (await wrapped(text, params)).rows[0],
    all: async (text, params) => (await wrapped(text, params)).rows,
    run: async (text, params) => (await wrapped(text, params)).rowCount,
    close: async () => {
      await ready.catch(() => {});
      await closer();
    },
  };
}
