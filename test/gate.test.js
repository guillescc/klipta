import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { APP_MARKER, start } from './helpers.js';

describe('gate de /app: el público no puede entrar antes del lanzamiento', () => {
  let s;
  before(async () => {
    s = await start();
  });
  after(() => s.close());

  test('la portada del dominio principal manda al público a la lista de espera, al instante y sin contenido', async () => {
    const r = await s.req('/');
    assert.equal(r.status, 302);
    assert.match(r.headers.get('location'), /^http:\/\/waitlist\.localhost:\d+\/$/);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.ok(!r.text.includes('KLIPTA'));
  });

  test('/app y sus variantes no filtran contenido', async () => {
    for (const p of ['/app', '/app/', '/app/index.html']) {
      const r = await s.req(p);
      assert.ok([302, 404].includes(r.status), `${p} => ${r.status}`);
      assert.ok(!r.text.includes(APP_MARKER));
    }
    assert.equal((await s.req('/app')).headers.get('location'), '/');
  });

  test('los assets de la app dan 404', async () => {
    for (const p of ['/app/app.js', '/app/app.css', '/app/preview.js']) {
      const r = await s.req(p);
      assert.equal(r.status, 404, p);
      assert.ok(!r.text.includes(APP_MARKER));
    }
  });

  test('variantes de ruta (mayúsculas, dobles barras, traversal, codificación) no saltan el gate', async () => {
    const paths = [
      '/APP/app.js',
      '/App/app.js',
      '/app/./app.js',
      '//app/app.js',
      '/app//app.js',
      '/app/../app/app.js',
      '/app/%2e%2e/app/app.js',
      '/app/%2E%2E/app/app.js',
      '/%61pp/app.js',
      '/app%2fapp.js',
      '/app%2Fapp.js',
      '/app;x=1/app.js',
      '/app/app.js%00.png',
      '/app/app.js%20',
      '/assets/../app/app.js',
      '/assets/%2e%2e/app/app.js',
      '/admin/../app/app.js',
      '/web/app/app.js',
      '/web/public/../app/app.js',
      '/../web/app/app.js',
      '/%2e%2e/web/app/app.js',
      '/app/app.js?launched=1',
      '/app/app.js#x',
      '/app\\app.js',
    ];
    for (const p of paths) {
      const r = await s.raw(p);
      assert.ok(!r.text.includes(APP_MARKER), `FILTRADO: ${p} => ${r.status}`);
      assert.notEqual(r.status, 200, `${p} => ${r.status}`);
    }
  });

  test('cabeceras y cookies falsas no abren el gate', async () => {
    const fakes = [
      { 'x-forwarded-for': '127.0.0.1' },
      { 'x-real-ip': '127.0.0.1' },
      { 'x-original-url': '/' },
      { 'x-rewrite-url': '/' },
      { 'x-http-method-override': 'GET' },
      { 'x-forwarded-host': 'localhost' },
      { 'x-forwarded-proto': 'https' },
      { authorization: 'Bearer admin' },
      { cookie: 'klipta_sid=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
      { cookie: 'klipta_sid=admin; admin=true; launched=1' },
      { cookie: '__Host-klipta_sid=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
    ];
    for (const headers of fakes) {
      const r = await s.raw('/app/app.js', { headers });
      assert.equal(r.status, 404, JSON.stringify(headers));
      assert.ok(!r.text.includes(APP_MARKER));
    }
  });

  test('otros métodos tampoco', async () => {
    for (const method of ['HEAD', 'OPTIONS', 'POST', 'PUT', 'DELETE']) {
      const r = await s.raw('/app/app.js', { method });
      assert.notEqual(r.status, 200, method);
      assert.ok(!r.text.includes(APP_MARKER));
    }
  });

  test('el estado público no filtra nada de más', async () => {
    const r = await s.req('/api/status');
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.body).sort(), ['launchAt', 'launched', 'mainUrl', 'serverNow']);
    assert.equal(r.body.launched, false);
    assert.equal(r.body.launchAt, null);
    assert.equal(r.headers.get('cache-control'), 'no-store');
  });

  test('Host no autorizado recibe 421', async () => {
    const r = await s.raw('/', { headers: { host: 'evil.example.com' } });
    assert.equal(r.status, 421);
  });
});

describe('ciclo de lanzamiento controlado por el servidor', () => {
  let s;
  before(async () => {
    s = await start();
  });
  after(() => s.close());

  test('un admin programa, abre y vuelve a bloquear; el público lo nota en cada paso', async () => {
    const { cookie, csrf } = await s.session();

    // admin entra a la app aunque el público no pueda
    assert.equal((await s.req('/')).status, 302); // el público va a la lista de espera
    const adminView = await s.req('/', { cookie });
    assert.equal(adminView.status, 200);
    assert.ok(adminView.text.includes('KLIPTA'));
    assert.equal((await s.req('/app', { cookie })).status, 302);
    assert.equal((await s.req('/admin', { cookie })).status, 200);
    assert.equal((await s.req('/app/app.js', { cookie })).status, 200);
    assert.equal((await s.req('/app/app.js')).status, 404);
    assert.equal(adminView.headers.get('cache-control'), 'no-store');

    // programar en 1 hora: sigue cerrado para el público
    const sch = await s.req('/api/admin/launch', { method: 'POST', cookie, csrf, json: { action: 'schedule', seconds: 3600, code: s.code() } });
    assert.equal(sch.status, 200, sch.text);
    assert.equal(sch.body.launched, false);
    const st = await s.req('/api/status');
    assert.equal(st.body.launched, false);
    assert.equal(new Date(st.body.launchAt).getTime(), s.clock() + 3600_000);
    assert.equal((await s.req('/app/app.js')).status, 404);

    // 59 min: sigue cerrado
    s.advance(59 * 60_000);
    assert.equal((await s.req('/app/app.js')).status, 404);
    assert.equal((await s.req('/api/status')).body.launched, false);

    // pasó la hora: abre solo, sin ninguna acción
    s.advance(61_000);
    const open = await s.req('/app/app.js');
    assert.equal(open.status, 200);
    assert.ok(open.text.includes(APP_MARKER));
    assert.equal((await s.req('/')).status, 200); // ya sin sesión: el público entra a la portada
    const st2 = await s.req('/api/status');
    assert.equal(st2.body.launched, true);
    assert.equal(st2.body.launchAt, null);

    // la sesión anterior venció por inactividad: se vuelve a entrar y se bloquea de nuevo
    assert.equal((await s.req('/api/admin/me', { cookie })).status, 401);
    const again = await s.session();
    s.advance(31_000);
    const lock = await s.req('/api/admin/launch', { method: 'POST', cookie: again.cookie, csrf: again.csrf, json: { action: 'lock', code: s.code() } });
    assert.equal(lock.status, 200, lock.text);
    assert.equal((await s.req('/app/app.js')).status, 404);

    // abrir ahora
    s.advance(31_000);
    const now = await s.req('/api/admin/launch', { method: 'POST', cookie: again.cookie, csrf: again.csrf, json: { action: 'unlock_now', code: s.code() } });
    assert.equal(now.status, 200, now.text);
    assert.equal((await s.req('/app/app.js')).status, 200);
    // la portada del dominio principal sirve la app; "/app" sin barra manda a la portada
    assert.equal((await s.req('/app')).headers.get('location'), '/');
    const bare = await s.req('/');
    assert.equal(bare.status, 200);
    assert.ok(bare.text.includes('KLIPTA'));
    assert.equal(bare.headers.get('cache-control'), 'no-store');
  });
});
