import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { start } from './helpers.js';

describe('modo Netlify (IP desde la cabecera de la plataforma, hosts con comodín)', () => {
  test('con clientIpHeader, el límite por IP usa esa cabecera y no X-Forwarded-For', async () => {
    const s = await start({ config: { clientIpHeader: 'x-nf-client-connection-ip', limits: { waitlistPerWindow: 2 } } });
    try {
      const post = (ip, xff) =>
        s.req('/api/waitlist', { method: 'POST', json: { email: `a${Math.random().toString(36).slice(2)}@example.com` }, headers: { 'x-nf-client-connection-ip': ip, ...(xff ? { 'x-forwarded-for': xff } : {}) } });
      assert.equal((await post('203.0.113.7', '9.9.9.1')).status, 200);
      assert.equal((await post('203.0.113.7', '9.9.9.2')).status, 200);
      assert.equal((await post('203.0.113.7', '9.9.9.3')).status, 429); // cambiar X-Forwarded-For no sirve
      assert.equal((await post('203.0.113.8')).status, 200); // otra IP real tiene su propio cupo
    } finally {
      await s.close();
    }
  });

  test('una cabecera de IP inválida se ignora', async () => {
    const s = await start({ config: { clientIpHeader: 'x-nf-client-connection-ip', limits: { waitlistPerWindow: 1 } } });
    try {
      const post = () => s.req('/api/waitlist', { method: 'POST', json: { email: `b${Math.random().toString(36).slice(2)}@example.com` }, headers: { 'x-nf-client-connection-ip': 'no-es-una-ip' } });
      assert.equal((await post()).status, 200);
      assert.equal((await post()).status, 429);
    } finally {
      await s.close();
    }
  });

  test('ALLOWED_HOSTS acepta *.netlify.app pero no otros dominios ni el dominio pelado', async () => {
    const s = await start({ config: { allowedHosts: ['*.netlify.app', 'klipta.app'] } });
    try {
      const host = (h) => s.raw('/api/status', { headers: { host: h } }).then((r) => r.status);
      assert.equal(await host('klipta-demo.netlify.app'), 200);
      assert.equal(await host('klipta.app'), 200);
      assert.equal(await host('netlify.app'), 421);
      assert.equal(await host('evil.netlify.app.evil.com'), 421);
      assert.equal(await host('evil.com'), 421);
    } finally {
      await s.close();
    }
  });

  test('dos pedidos simultáneos con el mismo código 2FA: solo uno entra', async () => {
    const s = await start();
    try {
      const results = await Promise.all([s.login(), s.login(), s.login()]);
      assert.equal(results.filter((r) => r.status === 200).length, 1);
    } finally {
      await s.close();
    }
  });

  test('el bloqueo por intentos fallidos queda guardado en la base', async () => {
    const s = await start();
    try {
      for (let i = 0; i < 5; i++) await s.login({ code: '000000' });
      const row = await s.db.one("SELECT locked_until FROM lockouts WHERE key = 'login:valeria'");
      assert.ok(row.locked_until > s.clock());
      assert.equal((await s.login()).status, 429); // aunque ahora los datos sean correctos
    } finally {
      await s.close();
    }
  });
});

describe('adaptador de función (serverless-http con el prefijo de Netlify)', async () => {
  const { default: serverless } = await import('serverless-http');
  const { createApp } = await import('../server/app.js');
  const { loadConfig } = await import('../server/config.js');
  const { openDb } = await import('../server/db.js');
  const { createAdmin } = await import('../server/admins.js');
  const { totpNow } = await import('../server/totp.js');

  test('status, gate, login con cookie y panel funcionan a través del adaptador', async () => {
    const t = { now: Date.UTC(2026, 0, 1, 12) };
    const config = loadConfig({ NODE_ENV: 'test' }, { scrypt: { N: 2 ** 10, r: 8, p: 1 }, clientIpHeader: 'x-nf-client-connection-ip', platformHttps: true });
    const db = openDb('memory');
    const { secret } = await createAdmin({ db, config, username: 'valeria', password: 'correct-horse-battery-staple-9', now: t.now });
    const handler = serverless(createApp({ config, db, clock: () => t.now }), { basePath: '/.netlify/functions/server' });
    const call = (method, path, { headers = {}, body } = {}) =>
      handler(
        {
          httpMethod: method,
          path: `/.netlify/functions/server${path}`,
          rawUrl: `https://localhost${path}`,
          headers: { host: 'localhost', origin: 'https://localhost', 'x-nf-client-connection-ip': '198.51.100.4', ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
          multiValueHeaders: {},
          queryStringParameters: {},
          body: body ? JSON.stringify(body) : null,
          isBase64Encoded: false,
        },
        {},
      );
    try {
      const st = await call('GET', '/api/status');
      assert.equal(st.statusCode, 200);
      assert.equal(JSON.parse(st.body).launched, false);
      const gate = await call('GET', '/'); // la redirección de Netlify entrega la portada con el prefijo y barra final
      assert.equal(gate.statusCode, 302);
      assert.equal(gate.headers.location, '/waitlist');
      assert.equal((await call('GET', '/waitlist')).statusCode, 200);
      assert.equal((await call('GET', '/app/app.js')).statusCode, 404);
      const bad = await call('POST', '/api/admin/login', { body: { username: 'valeria', password: 'x', code: '000000' } });
      assert.equal(bad.statusCode, 401);
      const ok = await call('POST', '/api/admin/login', { body: { username: 'valeria', password: 'correct-horse-battery-staple-9', code: totpNow(secret, t.now) } });
      assert.equal(ok.statusCode, 200, ok.body);
      const cookies = ok.multiValueHeaders?.['set-cookie'] || [ok.headers['set-cookie']];
      assert.match(cookies[0], /HttpOnly/);
      const cookie = cookies[0].split(';')[0];
      assert.equal((await call('GET', '/', { headers: { cookie } })).statusCode, 200);
      assert.equal((await call('GET', '/app/app.js', { headers: { cookie } })).statusCode, 200);
      assert.equal((await call('GET', '/admin', { headers: { cookie } })).statusCode, 200);
    } finally {
      await db.close();
    }
  });
});
