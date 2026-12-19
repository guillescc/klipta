process.env.NODE_ENV = 'test';
import http from 'node:http';
import { createAdmin } from '../server/admins.js';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db.js';
import { totpNow } from '../server/totp.js';

export const PASSWORD = 'correct-horse-battery-staple-9';
export const APP_MARKER = 'klipta-app-bundle';

/** Levanta un servidor real en un puerto libre con base en memoria y reloj controlable. */
export async function start({ config: over = {}, mailer = null, admin = true, env = {}, fetchImpl } = {}) {
  const t = { now: Date.UTC(2026, 0, 1, 12, 0, 0) };
  const clock = () => t.now;
  const config = loadConfig({ NODE_ENV: 'test', ...env }, { scrypt: { N: 2 ** 10, r: 8, p: 1 }, ...over });
  const db = openDb('memory');
  const app = createApp({ config, db, clock, mailer, fetchImpl });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  let secret = null;
  if (admin) ({ secret } = await createAdmin({ db, config, username: 'valeria', password: PASSWORD, now: t.now }));

  async function req(path, { method = 'GET', json, headers = {}, cookie, csrf, origin = base } = {}) {
    const h = { ...headers };
    if (cookie) h.cookie = cookie;
    if (csrf) h['x-csrf-token'] = csrf;
    if (method !== 'GET' && method !== 'HEAD' && origin) h.origin = origin;
    // La lista de espera exige aceptar lo legal: los tests lo aceptan salvo que digan lo contrario.
    if (path === '/api/waitlist' && json && typeof json === 'object' && !('consent' in json)) json = { ...json, consent: true };
    if (json !== undefined) h['content-type'] = 'application/json';
    const r = await fetch(base + path, { method, headers: h, body: json !== undefined ? JSON.stringify(json) : undefined, redirect: 'manual' });
    const text = await r.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      /* no es JSON */
    }
    return { status: r.status, headers: r.headers, text, body, setCookie: r.headers.getSetCookie() };
  }

  /** Request con la ruta EXACTA, sin que el cliente la normalice (para probar ../ y %2e). */
  const raw = (path, { method = 'GET', headers = {} } = {}) =>
    new Promise((resolve, reject) => {
      const r = http.request({ host: '127.0.0.1', port, path, method, headers }, (resp) => {
        let d = '';
        resp.on('data', (c) => (d += c));
        resp.on('end', () => resolve({ status: resp.statusCode, headers: resp.headers, text: d }));
      });
      r.on('error', reject);
      r.end();
    });

  const login = (over2 = {}) => req('/api/admin/login', { method: 'POST', json: { username: 'valeria', password: PASSWORD, code: totpNow(secret, t.now), ...over2 } });
  async function session() {
    const r = await login();
    if (r.status !== 200) throw new Error(`login falló: ${r.status} ${r.text}`);
    return { cookie: r.setCookie[0].split(';')[0], csrf: r.body.csrf, setCookie: r.setCookie[0] };
  }
  const code = () => totpNow(secret, t.now);
  const advance = (ms) => {
    t.now += ms;
  };

  return {
    app,
    req,
    raw,
    login,
    session,
    code,
    advance,
    db,
    config,
    base,
    secret,
    clock,
    close: () =>
      new Promise((resolve) => {
        server.close(async () => {
          await db.close();
          resolve();
        });
        server.closeAllConnections?.();
      }),
  };
}
