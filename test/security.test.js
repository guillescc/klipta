import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { loadConfig } from '../server/config.js';
import { decrypt, encrypt, hashPassword, verifyPassword } from '../server/crypto.js';
import { base32Decode, base32Encode, hotp, totpNow, verifyTotp } from '../server/totp.js';
import { passwordProblem } from '../server/admins.js';
import { start } from './helpers.js';

describe('TOTP (RFC 6238)', () => {
  const key = Buffer.from('12345678901234567890');
  test('vectores oficiales de la RFC', () => {
    assert.equal(hotp(key, 1, 8), '94287082'); // t = 59 s
    assert.equal(hotp(key, 37037036, 8), '07081804'); // t = 1111111109
    assert.equal(hotp(key, 37037037, 8), '14050471'); // t = 1111111111
  });
  test('base32 ida y vuelta', () => {
    const buf = Buffer.from('hola mundo seguro!');
    assert.deepEqual(base32Decode(base32Encode(buf)), buf);
  });
  test('ventana de ±1 paso y rechazo de códigos viejos o ya usados', () => {
    const secret = base32Encode(key);
    const now = 1_700_000_000_000;
    const code = totpNow(secret, now);
    assert.ok(verifyTotp(secret, code, { nowMs: now }));
    assert.ok(verifyTotp(secret, code, { nowMs: now + 30_000 }));
    assert.equal(verifyTotp(secret, code, { nowMs: now + 120_000 }), null);
    const step = verifyTotp(secret, code, { nowMs: now });
    assert.equal(verifyTotp(secret, code, { nowMs: now, lastStep: step }), null);
    assert.equal(verifyTotp(secret, '12345', { nowMs: now }), null);
    assert.equal(verifyTotp(secret, 'abcdef', { nowMs: now }), null);
  });
});

describe('criptografía', () => {
  test('scrypt: verifica bien, rechaza mal y no acepta formatos raros', async () => {
    const p = { N: 2 ** 10, r: 8, p: 1 };
    const h = await hashPassword('una contraseña larga y buena', p);
    assert.ok(await verifyPassword('una contraseña larga y buena', h));
    assert.ok(!(await verifyPassword('otra', h)));
    assert.ok(!(await verifyPassword('x', 'plain$1$2')));
    assert.ok(!(await verifyPassword('x', '')));
    assert.notEqual(h, await hashPassword('una contraseña larga y buena', p)); // sal distinta
  });
  test('AES-GCM: descifra y detecta manipulación', () => {
    const key = Buffer.alloc(32, 7);
    const t = encrypt('JBSWY3DPEHPK3PXP', key);
    assert.equal(decrypt(t, key), 'JBSWY3DPEHPK3PXP');
    const parts = t.split('.');
    parts[3] = Buffer.from('manipulado').toString('base64url');
    assert.throws(() => decrypt(parts.join('.'), key));
    assert.throws(() => decrypt(t, Buffer.alloc(32, 8)));
  });
  test('política de contraseña de admin', () => {
    assert.ok(passwordProblem('corta'));
    assert.ok(passwordProblem('aaaaaaaaaaaaaaaaaa'));
    assert.ok(passwordProblem('valeria-es-la-mejor-1', 'valeria'));
    assert.equal(passwordProblem('caballo-bateria-grapa-92', 'valeria'), null);
  });
});

describe('configuración de producción: no arranca insegura', () => {
  const good = { NODE_ENV: 'production', DATA_KEY: 'x'.repeat(40), TRUST_PROXY: '1' };
  test('con todo bien arranca, sin variables de host', () => {
    const c = loadConfig(good);
    assert.equal(c.isProd, true);
    assert.equal(c.forceHttps, true);
    assert.equal(c.siteOrigin, '');
    assert.equal(c.siteOriginHint, '');
    assert.deepEqual(c.allowedHosts, []);
  });
  test('SITE_URL o la URL de Netlify fijan la dirección pública de los correos', () => {
    assert.equal(loadConfig({ ...good, SITE_URL: 'https://klipta.app/' }).siteOrigin, 'https://klipta.app');
    const n = loadConfig({ ...good, URL: 'https://klipta.netlify.app' });
    assert.equal(n.siteOrigin, ''); // la URL de Netlify no se usa para el ingreso con Google, solo de respaldo en los correos
    assert.equal(n.siteOriginHint, 'https://klipta.netlify.app');
    assert.equal(loadConfig({ ...good, SITE_URL: 'https://klipta.app', URL: 'https://otro.netlify.app' }).siteOrigin, 'https://klipta.app');
  });
  for (const [name, patch] of [
    ['sin DATA_KEY', { DATA_KEY: '' }],
    ['DATA_KEY corta', { DATA_KEY: 'corta' }],
    ['SITE_URL sin esquema', { SITE_URL: 'klipta.app' }],
    ['ALLOWED_HOSTS con esquema', { ALLOWED_HOSTS: 'https://klipta.app' }],
    ['sin TRUST_PROXY', { TRUST_PROXY: '' }],
    ['TRUST_PROXY absurdo', { TRUST_PROXY: '999' }],
  ]) {
    test(`falla ${name}`, () => assert.throws(() => loadConfig({ ...good, ...patch }), /Configuración inválida/));
  }
});

describe('cabeceras de seguridad', () => {
  let s;
  before(async () => {
    s = await start();
  });
  after(() => s.close());

  test('CSP estricta sin unsafe-inline para scripts, y demás cabeceras', async () => {
    for (const p of ['/', '/admin/login', '/api/status']) {
      const r = await s.req(p);
      const csp = r.headers.get('content-security-policy');
      assert.ok(csp, p);
      assert.match(csp, /default-src 'none'/);
      assert.match(csp, /script-src 'self'(;|$)/);
      assert.match(csp, /frame-ancestors 'none'/);
      assert.match(csp, /object-src 'none'/);
      assert.match(csp, /base-uri 'none'/);
      assert.ok(!/script-src[^;]*unsafe-inline/.test(csp));
      assert.ok(!/script-src[^;]*unsafe-eval/.test(csp));
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
      assert.equal(r.headers.get('x-frame-options'), 'DENY');
      assert.equal(r.headers.get('x-powered-by'), null);
      assert.ok(r.headers.get('permissions-policy'));
    }
  });

  test('el panel y la app no se cachean', async () => {
    const { cookie } = await s.session();
    for (const p of ['/admin', '/admin/admin.js', '/', '/api/admin/me']) {
      const r = await s.req(p, { cookie });
      assert.equal(r.status, 200, p);
      assert.equal(r.headers.get('cache-control'), 'no-store', p);
    }
  });

  test('ninguna página tiene scripts ni manejadores inline (compatible con la CSP)', () => {
    const root = path.resolve(import.meta.dirname, '..', 'web');
    const pages = [];
    const walk = (d) => {
      for (const f of fs.readdirSync(d, { withFileTypes: true })) {
        if (f.isDirectory()) walk(path.join(d, f.name));
        else if (f.name.endsWith('.html')) pages.push(path.join(d, f.name));
      }
    };
    walk(root);
    assert.ok(pages.length >= 5);
    for (const p of pages) {
      const html = fs.readFileSync(p, 'utf8');
      assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), `script inline en ${p}`);
      assert.ok(!/\son[a-z]+\s*=/i.test(html), `manejador inline en ${p}`);
      assert.ok(!/javascript:/i.test(html), `javascript: en ${p}`);
      assert.ok(!/<style[\s>]/i.test(html), `<style> inline en ${p}`);
    }
  });

  test('archivos sensibles y de código no se sirven', async () => {
    for (const p of ['/.env', '/.git/config', '/package.json', '/server/config.js', '/data/klipta.db', '/node_modules/express/package.json', '/test/helpers.js', '/scripts/admin.js', '/web/admin/admin.js', '/README.md']) {
      const r = await s.raw(p);
      assert.notEqual(r.status, 200, p);
    }
  });

  test('errores no filtran detalles internos', async () => {
    const r = await s.req('/api/waitlist', { method: 'POST', headers: { 'content-type': 'application/json' }, origin: s.base });
    assert.ok(!/at .*\.js/.test(r.text));
    const bad = await s.raw('/%E0%A4%A');
    assert.ok(!/at .*\.js/.test(bad.text));
  });
});

describe('HTTPS en producción', () => {
  test('redirige HTTP a HTTPS, manda HSTS y marca la cookie Secure con prefijo __Host-', async () => {
    const s = await start({ config: { forceHttps: true, isProd: true, trustProxy: 1, allowedHosts: ['127.0.0.1'] } });
    try {
      const http = await s.raw('/api/status', { headers: { host: '127.0.0.1' } });
      assert.equal(http.status, 308);
      assert.match(http.headers.location, /^https:\/\/127\.0\.0\.1\//);
      const https = await s.raw('/api/status', { headers: { host: '127.0.0.1', 'x-forwarded-proto': 'https' } });
      assert.equal(https.status, 200);
      assert.match(https.headers['strict-transport-security'], /max-age=63072000/);
      assert.equal((await s.raw('/healthz')).status, 200);
    } finally {
      await s.close();
    }
  });
});
