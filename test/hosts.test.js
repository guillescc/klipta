import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import { APP_MARKER, start } from './helpers.js';

describe('un solo dominio: la lista de espera es la subpágina /waitlist', () => {
  let s;
  let admin;
  before(async () => {
    s = await start();
    admin = await s.session();
  });
  after(() => s.close());

  /** Pedido con Host exacto (fetch no deja cambiarlo). */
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
  const host = () => `localhost:${new URL(s.base).port}`;

  test('/waitlist muestra la lista de espera sin sesión, y sin contenido de la app', async () => {
    for (const p of ['/waitlist', '/waitlist/']) {
      const r = await s.req(p);
      assert.equal(r.status, 200, p);
      assert.match(r.text, /id="wl"/);
      assert.equal(r.headers.get('cache-control'), 'no-store');
      assert.ok(!r.text.includes(APP_MARKER));
    }
    assert.equal((await s.req('/waitlist', { method: 'HEAD' })).status, 200);
  });

  test('anotarse desde /waitlist guarda el email en la base', async () => {
    const r = await s.req('/api/waitlist', { method: 'POST', json: { email: 'Persona@Example.com' } });
    assert.equal(r.status, 200, r.text);
    const row = await s.db.one("SELECT email, created_at FROM waitlist WHERE email = 'persona@example.com'");
    assert.ok(row, 'el email no quedó guardado');
    assert.equal(row.created_at, s.clock());
  });

  test('la portada manda al público a /waitlist sin mostrar nada', async () => {
    const r = await s.req('/');
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), '/waitlist');
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.text.includes('KLIPTA studio'), false);
    assert.equal((await s.req('/', { method: 'HEAD' })).status, 302);
  });

  test('sin ningún admin configurado, el sitio entero redirige a la lista de espera', async () => {
    const solo = await start({ admin: false });
    try {
      assert.equal((await solo.req('/')).headers.get('location'), '/waitlist');
      assert.equal((await solo.req('/waitlist')).status, 200);
      assert.equal((await solo.req('/app/app.js')).status, 404);
      assert.equal((await solo.req('/admin')).status, 302);
    } finally {
      await solo.close();
    }
  });

  test('un admin ve la app en la portada', async () => {
    const r = await s.req('/', { cookie: admin.cookie });
    assert.equal(r.status, 200);
    assert.match(r.text, /KLIPTA/);
    assert.equal(r.headers.get('cache-control'), 'no-store');
  });

  test('cabeceras Host o X-Forwarded-Host falsas no cambian a dónde redirige', async () => {
    const r = await call(host(), '/', { headers: { 'x-forwarded-host': 'evil.example.com', 'x-original-host': 'evil.example.com' } });
    assert.equal(r.status, 302);
    assert.equal(r.headers.location, '/waitlist');
    assert.equal((await call('evil.example.com', '/')).status, 421); // en desarrollo solo se aceptan localhost y 127.0.0.1
  });

  test('al abrir al público: la portada muestra la app y /waitlist manda a la portada', async () => {
    const { cookie, csrf } = admin;
    const open = await s.req('/api/admin/launch', { method: 'POST', cookie, csrf, json: { action: 'unlock_now', code: s.code() } });
    assert.equal(open.status, 200, open.text);
    assert.equal((await s.req('/')).status, 200);
    const w = await s.req('/waitlist');
    assert.equal(w.status, 302);
    assert.equal(w.headers.get('location'), '/');
    const st = (await s.req('/api/status')).body;
    assert.equal(st.launched, true);
    assert.equal(st.mainUrl, s.base);
  });
});
