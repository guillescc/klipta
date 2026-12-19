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

// Migraciones posteriores. Cada una es idempotente; el número queda en settings.schema_version.
const MIGRATIONS = [
  // 2: consentimiento legal, cuentas de usuario, envíos de correo
  [
    `ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS consent_version TEXT`,
    `ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS consent_at DOUBLE PRECISION`,
    `ALTER TABLE admins ADD COLUMN IF NOT EXISTS email TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS admins_email_ci ON admins (lower(email)) WHERE email IS NOT NULL`,
    `CREATE TABLE IF NOT EXISTS users (
      id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      email          TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 0,
      pass_hash      TEXT,
      google_sub     TEXT,
      consent_version TEXT,
      consent_at     DOUBLE PRECISION,
      created_at     DOUBLE PRECISION NOT NULL,
      last_login_at  DOUBLE PRECISION
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS users_email_ci ON users (lower(email))`,
    `CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users (google_sub) WHERE google_sub IS NOT NULL`,
    `CREATE TABLE IF NOT EXISTS user_sessions (
      id         TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      csrf       TEXT NOT NULL,
      created_at DOUBLE PRECISION NOT NULL,
      last_seen  DOUBLE PRECISION NOT NULL,
      expires_at DOUBLE PRECISION NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS email_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL,
      expires_at DOUBLE PRECISION NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS campaigns (
      id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      subject     TEXT NOT NULL,
      body        TEXT NOT NULL,
      max_wl_id   INTEGER NOT NULL,
      status      TEXT NOT NULL DEFAULT 'sending',
      created_by  TEXT,
      created_at  DOUBLE PRECISION NOT NULL,
      finished_at DOUBLE PRECISION
    )`,
    `CREATE TABLE IF NOT EXISTS campaign_sends (
      campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      waitlist_id INTEGER NOT NULL,
      status      TEXT NOT NULL,
      claimed_at  DOUBLE PRECISION NOT NULL,
      PRIMARY KEY (campaign_id, waitlist_id)
    )`,
  ],
  // 3: sesiones de admin iniciadas con Google, y tipo de campaña (el aviso de lanzamiento automático)
  [
    `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS via_google INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'custom'`,
  ],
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
    // Neon se usa por HTTP (ideal para funciones sin estado). Cualquier otro Postgres (incluido Netlify Database) va por el driver estándar.
    let host = '';
    try {
      host = new URL(target).hostname.toLowerCase();
    } catch {
      /* se deja que el driver informe el error */
    }
    if (host.endsWith('.neon.tech')) {
      exec = (async () => {
        const { neon } = await import('@neondatabase/serverless');
        const sql = neon(target);
        return async (text, params = []) => {
          const r = await sql.query(text, params, { fullResults: true });
          return { rows: r.rows, rowCount: r.rowCount ?? r.rows.length };
        };
      })();
    } else {
      exec = (async () => {
        const { default: pg } = await import('pg');
        const pool = new pg.Pool({ connectionString: target, max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 8_000 });
        pool.on('error', () => {}); // un cliente ocioso que se cae no debe tumbar la función
        closer = () => pool.end();
        return async (text, params = []) => {
          const r = await pool.query(text, params);
          return { rows: r.rows, rowCount: r.rowCount ?? r.rows.length };
        };
      })();
    }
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
  const init = async () => {
    const check = await query("SELECT to_regclass('public.lockouts') AS t", []);
    if (!check.rows[0]?.t) for (const stmt of SCHEMA) await query(stmt, []);
    const cur = await query("SELECT value FROM settings WHERE key = 'schema_version'", []);
    let version = cur.rows[0] ? Number(cur.rows[0].value) : 1;
    for (let v = version + 1; v <= MIGRATIONS.length + 1; v++) {
      for (const stmt of MIGRATIONS[v - 2]) await query(stmt, []);
      await query("INSERT INTO settings (key, value) VALUES ('schema_version', $1) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [String(v)]);
    }
  };
  let ready = init();
  // Evita "unhandled rejection" si nadie espera todavía; el error vuelve a salir al primer uso.
  ready.catch(() => {});

  const wrapped = async (text, params) => {
    try {
      await ready;
    } catch {
      // Un arranque fallido (por ejemplo dos instancias migrando a la vez) no deja la instancia rota: se reintenta.
      ready = init();
      ready.catch(() => {});
      await ready;
    }
    return query(text, params);
  };
  return {
    get ready() {
      return ready;
    },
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
