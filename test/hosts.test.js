import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import { APP_MARKER, start } from './helpers.js';

describe('dos dominios: sitio completo y subdominio de lista de espera', () => {
  let s;
  let WL; // Host del subdominio, con puerto
  let MAIN;
  let admin;
  before(async () => {
    s = await start();
    admin = await s.session();
    const port = new URL(s.base).port;
    WL = `waitlist.localhost:${port}`;
    MAIN = `localhost:${port}`;
  });
  after(() => s.close());

  /** Pedido con Host exacto y cuerpo JSON opcional (fetch no deja cambiar Host). */
  const call = (host, path, { method = 'GET', json, headers = {}, cookie } = {}) =>
    new Promise((resolve, reject) => {
      const body = json === undefined ? null : JSON.stringify(json);
      const h = { host, ...headers };
      if (cookie) h.cookie = cookie;
      if (body) {
        h['content-type'] = 'application/json';
        h['content-length'] = Buffer.byteLength(body);
        h.origin = `http://${host}`;
      }
      const r = http.request({ host: '127.0.0.1', port: new URL(s.base).port, path, method, headers: h }, (resp) => {
        let d = '';
        resp.on('data', (c) => (d += c));
        resp.on('end', () => resolve({ status: resp.statusCode, headers: resp.headers, text: d }));
      });
      r.on('error', reject);
      r.end(body);
    });

  test('el subdominio muestra la lista de espera', async () => {
    const r = await call(WL, '/');
    assert.equal(r.status, 200);
    assert.match(r.text, /id="wl"/);
    assert.match(r.text, /KLIPTA/);
    assert.ok(!r.text.includes(APP_MARKER));
  });

  test('anotarse desde el subdominio guarda el email en la base', async () => {
    const r = await call(WL, '/api/waitlist', { method: 'POST', json: { email: 'Persona@Example.com', consent: true } });
    assert.equal(r.status, 200, r.text);
    const row = await s.db.one("SELECT email, created_at FROM waitlist WHERE email = 'persona@example.com'");
    assert.ok(row, 'el email no quedó guardado');
    assert.equal(row.created_at, s.clock());
  });

  test('el subdominio no expone admin, app ni API de administración', async () => {
    const { cookie } = admin; // aunque alguien llevara una cookie válida
    for (const p of ['/admin', '/admin/', '/admin/login', '/admin/admin.js', '/app', '/app/app.js', '/app/']) {
      const r = await call(WL, p, { cookie });
      assert.ok([302, 404].includes(r.status), `${p} => ${r.status}`);
      assert.ok(!r.text.includes(APP_MARKER) && !r.text.includes('Panel'), p);
      if (r.status === 302) assert.equal(r.headers.location, '/');
    }
    for (const p of ['/api/admin/me', '/api/admin/login', '/api/admin/launch', '/api/session', '/api/admin/waitlist.csv']) {
      assert.equal((await call(WL, p, { cookie })).status, 404, p);
    }
    assert.equal((await call(WL, '/api/admin/login', { method: 'POST', json: { username: 'valeria', password: 'x', code: '000000' } })).status, 404);
  });

  test('el dominio principal redirige al público a la lista de espera sin mostrar nada', async () => {
    for (const p of ['/']) {
      const r = await call(MAIN, p);
      assert.equal(r.status, 302);
      assert.equal(r.headers.location, `http://${WL}/`);
      assert.equal(r.headers['cache-control'], 'no-store');
      assert.equal(r.text.includes('KLIPTA studio'), false);
    }
    assert.equal((await call(MAIN, '/', { method: 'HEAD' })).status, 302);
  });

  test('un admin ve la página completa en el dominio principal', async () => {
    const { cookie } = admin;
    const r = await call(MAIN, '/', { cookie });
    assert.equal(r.status, 200);
    assert.match(r.text, /KLIPTA/);
    assert.equal(r.headers['cache-control'], 'no-store');
    // la cookie de admin no sirve en el subdominio para ver la app
    assert.notEqual((await call(WL, '/app/app.js', { cookie })).status, 200);
  });

  test('cabeceras Host o X-Forwarded-Host falsas no cambian a dónde redirige', async () => {
    const r = await call(MAIN, '/', { headers: { 'x-forwarded-host': 'evil.example.com', 'x-original-host': 'evil.example.com' } });
    assert.equal(r.status, 302);
    assert.equal(r.headers.location, `http://${WL}/`);
    assert.equal((await call('evil.example.com', '/')).status, 421);
  });

  test('al abrir al público: el principal muestra la app y el subdominio manda al principal', async () => {
    const { cookie, csrf } = admin;
    const open = await s.req('/api/admin/launch', { method: 'POST', cookie, csrf, json: { action: 'unlock_now', code: s.code() } });
    assert.equal(open.status, 200, open.text);
    assert.equal((await call(MAIN, '/')).status, 200);
    const w = await call(WL, '/');
    assert.equal(w.status, 302);
    assert.equal(w.headers.location, `http://${MAIN}/`);
    const st = JSON.parse((await call(WL, '/api/status')).text);
    assert.equal(st.launched, true);
    assert.equal(st.mainUrl, `http://${MAIN}`);
  });
});
