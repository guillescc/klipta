import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { totpNow } from '../server/totp.js';
import { PASSWORD, start } from './helpers.js';

describe('login de administrador', () => {
  let s;
  beforeEach(async () => {
    s = await start();
  });
  afterEach(() => s.close());

  test('credenciales correctas + 2FA => sesión con cookie HttpOnly y SameSite=Strict', async () => {
    const r = await s.login();
    assert.equal(r.status, 200, r.text);
    const c = r.setCookie[0];
    assert.match(c, /^klipta_sid=[A-Za-z0-9_-]{40,}/);
    assert.match(c, /HttpOnly/);
    assert.match(c, /SameSite=Strict/);
    assert.match(c, /Path=\//);
    assert.ok(r.body.csrf.length >= 20);
  });

  test('un código 2FA ya usado no sirve de nuevo (anti-replay)', async () => {
    const code = s.code();
    const a = await s.login({ code });
    assert.equal(a.status, 200);
    const b = await s.login({ code });
    assert.equal(b.status, 401);
  });

  test('contraseña mal, código mal o usuario inexistente dan la MISMA respuesta', async () => {
    const msgs = new Set();
    for (const over of [{ password: 'x'.repeat(20) }, { code: '000000' }, { username: 'nadie' }, { username: 'nadie', password: 'x', code: '123456' }]) {
      const r = await s.login(over);
      assert.equal(r.status, 401);
      msgs.add(r.text);
    }
    assert.equal(msgs.size, 1);
  });

  test('sin código 2FA no entra aunque la contraseña sea correcta', async () => {
    for (const code of ['', undefined, 'abcdef', '12345']) {
      const r = await s.req('/api/admin/login', { method: 'POST', json: { username: 'valeria', password: PASSWORD, code } });
      assert.equal(r.status, 401, String(code));
    }
  });

  test('no existe ninguna ruta para crear admins ni cambiar permisos', async () => {
    const { cookie, csrf } = await s.session();
    for (const [method, path] of [
      ['POST', '/api/admin/register'],
      ['POST', '/api/admin/users'],
      ['POST', '/api/admin/admins'],
      ['PUT', '/api/admin/users/1'],
      ['POST', '/api/register'],
      ['POST', '/api/signup'],
      ['POST', '/api/admin/promote'],
      ['PATCH', '/api/admin/me'],
      ['POST', '/api/admin/password'],
    ]) {
      const r = await s.req(path, { method, cookie, csrf, json: { username: 'hacker', password: 'x'.repeat(20), role: 'admin', admin: true } });
      assert.ok([404, 405].includes(r.status), `${method} ${path} => ${r.status}`);
    }
    assert.equal((await s.db.one('SELECT COUNT(*)::int n FROM admins')).n, 1);
  });

  test('mass assignment: ningún campo del body puede darse permisos', async () => {
    const r = await s.req('/api/waitlist', { method: 'POST', json: { email: 'a@b.co', admin: true, role: 'admin', launched: true } });
    assert.equal(r.status, 200);
    assert.equal((await s.db.one('SELECT COUNT(*)::int n FROM admins')).n, 1);
    assert.equal((await s.req('/api/status')).body.launched, false);
  });
});

describe('rutas de administración sin sesión', () => {
  let s;
  before(async () => {
    s = await start();
  });
  after(() => s.close());

  test('la API devuelve 401 y el panel redirige al login', async () => {
    for (const p of ['/api/admin/me', '/api/admin/launch', '/api/admin/waitlist', '/api/admin/waitlist.csv', '/api/admin/audit', '/api/admin/sessions']) {
      assert.equal((await s.req(p)).status, 401, p);
    }
    const page = await s.req('/admin');
    assert.equal(page.status, 302);
    assert.equal(page.headers.get('location'), '/admin/login');
    assert.equal((await s.req('/admin/admin.js')).status, 404);
    assert.equal((await s.req('/admin/admin.css')).status, 404);
    assert.equal((await s.raw('/admin/../admin/admin.js')).status === 200, false);
    assert.equal((await s.req('/admin/login')).status, 200);
  });

  test('cookie inventada, mal formada o de otro valor => 401', async () => {
    for (const cookie of ['klipta_sid=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'klipta_sid=1', 'klipta_sid=', 'klipta_sid=../../etc/passwd', 'klipta_sid=admin']) {
      assert.equal((await s.req('/api/admin/me', { cookie })).status, 401, cookie);
    }
  });

  test('inyección SQL en el login no entra', async () => {
    for (const username of ["valeria' OR '1'='1", "' OR 1=1 --", 'valeria"; DROP TABLE admins; --']) {
      const r = await s.req('/api/admin/login', { method: 'POST', json: { username, password: "' OR '1'='1", code: '123456' } });
      assert.equal(r.status, 401);
    }
    assert.equal((await s.db.one('SELECT COUNT(*)::int n FROM admins')).n, 1);
  });
});

describe('CSRF, origen y confirmación con 2FA', () => {
  let s;
  let sess;
  before(async () => {
    s = await start();
    sess = await s.session();
  });
  after(() => s.close());

  test('sin token CSRF o con uno falso: 403', async () => {
    const body = { action: 'lock', code: s.code() };
    assert.equal((await s.req('/api/admin/launch', { method: 'POST', cookie: sess.cookie, json: body })).status, 403);
    assert.equal((await s.req('/api/admin/launch', { method: 'POST', cookie: sess.cookie, csrf: 'falso', json: body })).status, 403);
    assert.equal((await s.req('/api/admin/logout-others', { method: 'POST', cookie: sess.cookie })).status, 403);
    assert.equal((await s.req('/api/admin/waitlist/1', { method: 'DELETE', cookie: sess.cookie })).status, 403);
  });

  test('Origin de otro sitio o ausente en un POST: 403 aunque haya cookie y token', async () => {
    const json = { action: 'lock', code: s.code() };
    for (const origin of ['https://evil.example', 'http://127.0.0.1:1', 'null', null]) {
      const r = await s.req('/api/admin/launch', { method: 'POST', cookie: sess.cookie, csrf: sess.csrf, json, origin });
      assert.equal(r.status, 403, String(origin));
    }
    const ok = await s.req('/api/admin/launch', { method: 'POST', cookie: sess.cookie, csrf: sess.csrf, json: { action: 'lock', code: s.code() } });
    assert.equal(ok.status, 200);
  });

  test('cambiar el lanzamiento exige un código 2FA válido, aunque la sesión sea buena', async () => {
    s.advance(31_000);
    const base = { method: 'POST', cookie: sess.cookie, csrf: sess.csrf };
    for (const code of [undefined, '', '000000', 'abc']) {
      const r = await s.req('/api/admin/launch', { ...base, json: { action: 'unlock_now', code } });
      assert.equal(r.status, 403, String(code));
    }
    assert.equal((await s.req('/api/status')).body.launched, false);
    assert.equal((await s.req('/app/app.js')).status, 404);
  });

  test('un código de confirmación solo sirve una vez', async () => {
    s.advance(31_000);
    const code = s.code();
    const base = { method: 'POST', cookie: sess.cookie, csrf: sess.csrf };
    assert.equal((await s.req('/api/admin/launch', { ...base, json: { action: 'lock', code } })).status, 200);
    assert.equal((await s.req('/api/admin/launch', { ...base, json: { action: 'lock', code } })).status, 403);
  });

  test('valores inválidos de tiempo se rechazan antes de gastar el código', async () => {
    s.advance(31_000);
    const base = { method: 'POST', cookie: sess.cookie, csrf: sess.csrf };
    for (const seconds of [0, 59, -5, 1.5, '3600', null, 365 * 86400 + 1, 1e12, NaN]) {
      const r = await s.req('/api/admin/launch', { ...base, json: { action: 'schedule', seconds, code: s.code() } });
      assert.equal(r.status, 400, String(seconds));
    }
    assert.equal((await s.req('/api/admin/launch', { ...base, json: { action: 'hack', code: s.code() } })).status, 400);
  });
});

describe('bloqueo por intentos y sesiones', () => {
  test('5 fallos bloquean al usuario aunque luego use las credenciales correctas', async () => {
    const s = await start();
    try {
      for (let i = 0; i < 5; i++) assert.equal((await s.login({ password: 'mala-contraseña-larga' })).status, 401);
      const r = await s.login();
      assert.equal(r.status, 429);
      s.advance(16 * 60_000);
      assert.equal((await s.login()).status, 200);
    } finally {
      await s.close();
    }
  });

  test('el límite por IP corta el goteo de intentos (la IP no se falsea con X-Forwarded-For)', async () => {
    const s = await start({ config: { limits: { loginFailuresPerWindow: 3 } } });
    try {
      let last;
      for (let i = 0; i < 6; i++) {
        last = await s.req('/api/admin/login', { method: 'POST', headers: { 'x-forwarded-for': `10.0.0.${i}` }, json: { username: `u${i}`, password: 'x', code: '123456' } });
      }
      assert.equal(last.status, 429);
    } finally {
      await s.close();
    }
  });

  test('la sesión vence por inactividad y por tiempo máximo', async () => {
    const s = await start();
    try {
      const a = await s.session();
      assert.equal((await s.req('/api/admin/me', { cookie: a.cookie })).status, 200);
      s.advance(31 * 60_000);
      assert.equal((await s.req('/api/admin/me', { cookie: a.cookie })).status, 401);

      const b = await s.session();
      for (let i = 0; i < 17; i++) {
        s.advance(29 * 60_000);
        assert.equal((await s.req('/api/admin/me', { cookie: b.cookie })).status, i < 16 ? 200 : 401, `paso ${i}`);
      }
    } finally {
      await s.close();
    }
  });

  test('cerrar sesión invalida la cookie; un admin desactivado pierde el acceso al instante', async () => {
    const s = await start();
    try {
      const a = await s.session();
      assert.equal((await s.req('/api/admin/logout', { method: 'POST', cookie: a.cookie, csrf: a.csrf })).status, 200);
      assert.equal((await s.req('/api/admin/me', { cookie: a.cookie })).status, 401);

      s.advance(31_000);
      const b = await s.session();
      await s.db.run('UPDATE admins SET disabled = 1');
      assert.equal((await s.req('/api/admin/me', { cookie: b.cookie })).status, 401);
      assert.equal((await s.req('/app/app.js', { cookie: b.cookie })).status, 404);
      s.advance(31_000);
      assert.equal((await s.login({ code: totpNow(s.secret, s.clock()) })).status, 401);
    } finally {
      await s.close();
    }
  });

  test('la base solo guarda el hash del token de sesión', async () => {
    const s = await start();
    try {
      const a = await s.session();
      const token = a.cookie.split('=')[1];
      const rows = (await s.db.all('SELECT id FROM sessions'));
      assert.equal(rows.length, 1);
      assert.notEqual(rows[0].id, token);
      assert.match(rows[0].id, /^[0-9a-f]{64}$/);
    } finally {
      await s.close();
    }
  });

  test('IP no autorizada: el panel directamente no existe (404)', async () => {
    const s = await start({ config: { adminIpAllowlist: ['203.0.113.9'] } });
    try {
      for (const p of ['/admin', '/admin/login', '/api/admin/me']) assert.equal((await s.req(p)).status, 404, p);
      assert.equal((await s.login()).status, 404);
    } finally {
      await s.close();
    }
  });
});
