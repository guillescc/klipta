import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { generateSecret, totpNow } from '../server/totp.js';
import http from 'node:http';
import { start, APP_MARKER } from './helpers.js';

const ADMIN = 'guilleschnell47@gmail.com';
const GOOGLE_ENV = { GOOGLE_CLIENT_ID: 'cid.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'sec' };
const PASS = 'una-clave-larga-y-rara-77';

function fakeMailer() {
  const verify = [];
  return { verify, async sendVerify(to, link) { verify.push({ to, link }); }, async sendCampaign() {} };
}
const tokenOf = (link) => new URL(link).searchParams.get('token');
const ck = (r) => r.setCookie.map((c) => c.split(';')[0]).join('; ');

/** Crea una cuenta con email, la confirma y entra. Devuelve { cookie, csrf }. */
async function userLogin(s, mailer, email = 'ana@example.com') {
  assert.equal((await s.req('/api/auth/signup', { method: 'POST', json: { email, password: PASS, consent: true } })).status, 200);
  const v = mailer.verify.at(-1);
  assert.equal((await s.req(`/auth/verify?token=${tokenOf(v.link)}`)).status, 302);
  const l = await s.req('/api/auth/login', { method: 'POST', json: { email, password: PASS } });
  assert.equal(l.status, 200);
  const cookie = ck(l);
  const me = await s.req('/api/auth/me', { cookie });
  return { cookie, csrf: me.body.csrf, me: me.body };
}

/** Google falso: devuelve un id_token con los datos que le pidamos. */
function googleFake(claimsFor) {
  return async (url, init) => {
    const p = new URLSearchParams(init.body);
    const c = claimsFor(p);
    const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    return { ok: true, json: async () => ({ id_token: `${enc({ alg: 'none' })}.${enc(c)}.x` }) };
  };
}
async function googleRun(s, claimsOver = {}, { mutateState = false } = {}) {
  const st = await s.req('/auth/google/start?consent=1');
  assert.equal(st.status, 302);
  const u = new URL(st.headers.get('location'));
  const cookie = ck(st);
  const cb = await s.req(`/auth/google/callback?code=abc&state=${mutateState ? 'otro' : u.searchParams.get('state')}`, { cookie });
  return { cb, nonce: u.searchParams.get('nonce'), u };
}
const base = (nonce, o = {}) => ({ iss: 'https://accounts.google.com', aud: GOOGLE_ENV.GOOGLE_CLIENT_ID, exp: Math.floor(Date.UTC(2026, 0, 1, 13) / 1000), nonce, sub: 'g-1', email: 'ana@example.com', email_verified: true, ...o });

describe('cuentas con email', () => {
  test('registro: misma respuesta exista o no, exige consentimiento, no deja entrar sin confirmar', async () => {
    const mailer = fakeMailer();
    const s = await start({ mailer, env: { ADMIN_EMAILS: ADMIN } });
    try {
      const noConsent = await s.req('/api/auth/signup', { method: 'POST', json: { email: 'bruno@example.com', password: PASS } });
      assert.equal(noConsent.status, 400);
      assert.equal(noConsent.body.error, 'consent_required');
      assert.equal((await s.req('/api/auth/signup', { method: 'POST', json: { email: 'bruno@example.com', password: '123', consent: true } })).status, 400);
      const a = await s.req('/api/auth/signup', { method: 'POST', json: { email: 'bruno@example.com', password: PASS, consent: true } });
      assert.equal(a.status, 200);
      assert.equal(mailer.verify.length, 1);
      // sin confirmar no entra
      assert.equal((await s.req('/api/auth/login', { method: 'POST', json: { email: 'bruno@example.com', password: PASS } })).status, 401);
      await s.req(`/auth/verify?token=${tokenOf(mailer.verify[0].link)}`);
      assert.equal((await s.req('/api/auth/login', { method: 'POST', json: { email: 'bruno@example.com', password: PASS } })).status, 200);
      // el enlace sirve una sola vez
      const again = await s.req(`/auth/verify?token=${tokenOf(mailer.verify[0].link)}`);
      assert.match(again.headers.get('location'), /verified=0/);
      // cuenta ya confirmada: misma respuesta y no manda otro correo
      const dup = await s.req('/api/auth/signup', { method: 'POST', json: { email: 'bruno@example.com', password: PASS, consent: true } });
      assert.deepEqual(dup.body, a.body);
      assert.equal(mailer.verify.length, 1);
    } finally {
      await s.close();
    }
  });

  test('contraseña incorrecta: mensaje genérico y bloqueo tras varios intentos', async () => {
    const mailer = fakeMailer();
    const s = await start({ mailer });
    try {
      await userLogin(s, mailer);
      let last;
      for (let i = 0; i < 12; i++) last = await s.req('/api/auth/login', { method: 'POST', json: { email: 'ana@example.com', password: 'mala-mala-mala-1' } });
      assert.equal(last.status, 429);
      // aun con la clave correcta, bloqueada
      assert.equal((await s.req('/api/auth/login', { method: 'POST', json: { email: 'ana@example.com', password: PASS } })).status, 429);
    } finally {
      await s.close();
    }
  });

  test('un usuario común NO tiene acceso a la app ni al panel', async () => {
    const mailer = fakeMailer();
    const s = await start({ mailer, env: { ADMIN_EMAILS: ADMIN } });
    try {
      const { cookie, csrf, me } = await userLogin(s, mailer);
      assert.equal(me.admin, 'none');
      assert.equal(me.appAccess, false);
      const home = await s.req('/', { cookie });
      assert.equal(home.status, 302);
      assert.ok(!home.text.includes(APP_MARKER));
      assert.equal((await s.req('/app/', { cookie })).status, 302);
      assert.equal((await s.req('/api/admin/me', { cookie })).status, 401);
      for (const p of ['/api/auth/admin/enroll/start', '/api/auth/admin/enroll/confirm', '/api/auth/admin/elevate']) {
        assert.equal((await s.req(p, { method: 'POST', cookie, csrf, json: { code: '000000' } })).status, 403, p);
      }
    } finally {
      await s.close();
    }
  });

  test('CSRF y Origin en las rutas de cuenta', async () => {
    const mailer = fakeMailer();
    const s = await start({ mailer, env: { ADMIN_EMAILS: ADMIN } });
    try {
      const { cookie } = await userLogin(s, mailer);
      assert.equal((await s.req('/api/auth/logout', { method: 'POST', cookie })).status, 403);
      assert.equal((await s.req('/api/auth/signup', { method: 'POST', origin: 'https://evil.example', json: { email: 'x@example.com', password: PASS, consent: true } })).status, 403);
    } finally {
      await s.close();
    }
  });

  test('cerrar sesión invalida la cookie', async () => {
    const mailer = fakeMailer();
    const s = await start({ mailer });
    try {
      const { cookie, csrf } = await userLogin(s, mailer);
      assert.equal((await s.req('/api/auth/logout', { method: 'POST', cookie, csrf })).status, 200);
      assert.equal((await s.req('/api/auth/me', { cookie })).status, 401);
    } finally {
      await s.close();
    }
  });
});

describe('correo autorizado: acceso a la app y al panel', () => {
  test('alta del 2FA, sesión de administrador, app visible y reingreso con código', async () => {
    const mailer = fakeMailer();
    const s = await start({ mailer, env: { ADMIN_EMAILS: ADMIN }, admin: false });
    try {
      const { cookie, csrf, me } = await userLogin(s, mailer, ADMIN);
      assert.equal(me.admin, 'enroll');
      assert.equal((await s.req('/', { cookie })).status, 302);

      // código sin haber empezado: falla
      assert.equal((await s.req('/api/auth/admin/enroll/confirm', { method: 'POST', cookie, csrf, json: { code: '123456' } })).status, 400);
      const st = await s.req('/api/auth/admin/enroll/start', { method: 'POST', cookie, csrf });
      assert.equal(st.status, 200);
      assert.match(st.body.uri, /^otpauth:\/\/totp\//);
      const okc = await s.req('/api/auth/admin/enroll/confirm', { method: 'POST', cookie, csrf, json: { code: totpNow(st.body.secret, s.clock()) } });
      assert.equal(okc.status, 200);
      const adminCookie = `${cookie}; ${ck(okc)}`;

      const home = await s.req('/', { cookie: adminCookie });
      assert.equal(home.status, 200);
      assert.ok(home.text.includes('KLIPTA'));
      assert.equal((await s.req('/api/admin/me', { cookie: adminCookie })).status, 200);
      assert.equal((await s.req('/api/auth/me', { cookie })).body.admin, 'verify');

      // ya inscripto: no se puede volver a inscribir otro secreto
      assert.equal((await s.req('/api/auth/admin/enroll/start', { method: 'POST', cookie, csrf })).status, 403);

      // nueva sesión: pide código; el mismo código ya usado no sirve (repetición)
      const l = await s.req('/api/auth/login', { method: 'POST', json: { email: ADMIN, password: PASS } });
      const c2 = ck(l);
      const csrf2 = (await s.req('/api/auth/me', { cookie: c2 })).body.csrf;
      assert.equal((await s.req('/api/auth/admin/elevate', { method: 'POST', cookie: c2, csrf: csrf2, json: { code: totpNow(st.body.secret, s.clock()) } })).status, 401);
      s.advance(30_000);
      const el = await s.req('/api/auth/admin/elevate', { method: 'POST', cookie: c2, csrf: csrf2, json: { code: totpNow(st.body.secret, s.clock()) } });
      assert.equal(el.status, 200);
      assert.equal((await s.req('/', { cookie: `${c2}; ${ck(el)}` })).status, 200);
    } finally {
      await s.close();
    }
  });

  test('un código incorrecto repetido bloquea el alta', async () => {
    const mailer = fakeMailer();
    const s = await start({ mailer, env: { ADMIN_EMAILS: ADMIN }, admin: false });
    try {
      const { cookie, csrf } = await userLogin(s, mailer, ADMIN);
      await s.req('/api/auth/admin/enroll/start', { method: 'POST', cookie, csrf });
      let last;
      for (let i = 0; i < 12; i++) last = await s.req('/api/auth/admin/enroll/confirm', { method: 'POST', cookie, csrf, json: { code: '000000' } });
      assert.equal(last.status, 429);
    } finally {
      await s.close();
    }
  });

  test('el correo autorizado sin confirmar no puede activar nada (nadie se registra con el correo ajeno)', async () => {
    const mailer = fakeMailer();
    const s = await start({ mailer, env: { ADMIN_EMAILS: ADMIN }, admin: false });
    try {
      await s.req('/api/auth/signup', { method: 'POST', json: { email: ADMIN, password: PASS, consent: true } });
      // un atacante que conoce la clave que puso no puede ingresar: falta confirmar el correo
      assert.equal((await s.req('/api/auth/login', { method: 'POST', json: { email: ADMIN, password: PASS } })).status, 401);
    } finally {
      await s.close();
    }
  });
});

describe('ingreso con Google', () => {
  test('flujo correcto: crea cuenta confirmada; usuario común sin acceso', async () => {
    let nonce;
    const s = await start({ env: GOOGLE_ENV, fetchImpl: googleFake((p) => { assert.ok(p.get('code_verifier')); return base(nonce); }) });
    try {
      assert.equal((await s.req('/api/auth/config')).body.google, true);
      const st = await s.req('/auth/google/start?consent=1');
      const u = new URL(st.headers.get('location'));
      assert.equal(u.origin, 'https://accounts.google.com');
      assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
      assert.equal(u.searchParams.get('client_id'), GOOGLE_ENV.GOOGLE_CLIENT_ID);
      nonce = u.searchParams.get('nonce');
      const cb = await s.req(`/auth/google/callback?code=abc&state=${u.searchParams.get('state')}`, { cookie: ck(st) });
      assert.equal(cb.status, 200);
      assert.match(cb.text, /\/cuenta/);
      const cookie = ck({ setCookie: cb.setCookie.filter((c) => c.startsWith('klipta_uid=')) });
      const me = await s.req('/api/auth/me', { cookie });
      assert.equal(me.body.email, 'ana@example.com');
      assert.equal(me.body.admin, 'none');
      assert.equal((await s.req('/', { cookie })).status, 302);
    } finally {
      await s.close();
    }
  });

  test('sin consentimiento o sin configurar no arranca', async () => {
    const s = await start({ env: GOOGLE_ENV });
    const s2 = await start();
    try {
      assert.match((await s.req('/auth/google/start')).headers.get('location'), /error=consent/);
      assert.match((await s2.req('/auth/google/start?consent=1')).headers.get('location'), /error=google_off/);
    } finally {
      await s.close();
      await s2.close();
    }
  });

  const cases = [
    ['emisor falso', (n) => base(n, { iss: 'https://evil.example' })],
    ['destinatario ajeno', (n) => base(n, { aud: 'otro' })],
    ['token vencido', (n) => base(n, { exp: 1000 })],
    ['nonce distinto', () => base('otro')],
    ['correo sin verificar', (n) => base(n, { email_verified: false })],
  ];
  for (const [name, mk] of cases) {
    test(`rechaza: ${name}`, async () => {
      let nonce;
      const s = await start({ env: GOOGLE_ENV, fetchImpl: googleFake(() => mk(nonce)) });
      try {
        const st = await s.req('/auth/google/start?consent=1');
        const u = new URL(st.headers.get('location'));
        nonce = u.searchParams.get('nonce');
        const cb = await s.req(`/auth/google/callback?code=abc&state=${u.searchParams.get('state')}`, { cookie: ck(st) });
        assert.equal(cb.status, 302);
        assert.match(cb.headers.get('location'), /error=google/);
        assert.equal((await s.db.one('SELECT COUNT(*)::int AS n FROM users')).n, 0);
      } finally {
        await s.close();
      }
    });
  }

  test('rechaza state alterado y vuelta sin cookie', async () => {
    const s = await start({ env: GOOGLE_ENV, fetchImpl: googleFake(() => base('x')) });
    try {
      const { cb } = await googleRun(s, {}, { mutateState: true });
      assert.match(cb.headers.get('location'), /error=google/);
      assert.match((await s.req('/auth/google/callback?code=a&state=b')).headers.get('location'), /error=google/);
    } finally {
      await s.close();
    }
  });

  test('cuenta con contraseña sin confirmar: Google la toma y anula la contraseña del atacante', async () => {
    let nonce;
    const mailer = fakeMailer();
    const s = await start({ mailer, env: GOOGLE_ENV, fetchImpl: googleFake(() => base(nonce)) });
    try {
      await s.req('/api/auth/signup', { method: 'POST', json: { email: 'ana@example.com', password: PASS, consent: true } });
      const st = await s.req('/auth/google/start?consent=1');
      const u = new URL(st.headers.get('location'));
      nonce = u.searchParams.get('nonce');
      await s.req(`/auth/google/callback?code=abc&state=${u.searchParams.get('state')}`, { cookie: ck(st) });
      // la contraseña que había puesto otro ya no sirve ni siquiera con el correo confirmado
      assert.equal((await s.req('/api/auth/login', { method: 'POST', json: { email: 'ana@example.com', password: PASS } })).status, 401);
      assert.equal((await s.db.one('SELECT COUNT(*)::int AS n FROM email_tokens')).n, 0);
    } finally {
      await s.close();
    }
  });
});

describe('separación de dominios', () => {
  test('la lista de espera no expone ni cuentas ni /login', async () => {
    const s = await start({ env: { ADMIN_EMAILS: ADMIN } });
    try {
      const port = new URL(s.base).port;
      const call = (path) => new Promise((resolve, reject) => {
        http.get({ host: '127.0.0.1', port, path, headers: { host: `waitlist.localhost:${port}` } }, (resp) => {
          let d = '';
          resp.on('data', (c) => (d += c));
          resp.on('end', () => resolve({ status: resp.statusCode, headers: resp.headers, text: d }));
        }).on('error', reject);
      });
      for (const p of ['/login', '/cuenta', '/auth/google/start?consent=1']) {
        const r = await call(p);
        assert.ok([302, 404].includes(r.status), p);
        assert.ok(!r.text.includes('fSignup'), p);
        assert.ok(!(r.headers.location || '').includes('/login'), p);
      }
      assert.equal((await call('/api/auth/config')).status, 404);
    } finally {
      await s.close();
    }
  });

  test('en el dominio principal se sirven /login y /cuenta', async () => {
    const s = await start();
    try {
      const l = await s.req('/login');
      assert.equal(l.status, 200);
      assert.match(l.text, /id="fSignup"/);
      assert.equal((await s.req('/cuenta')).status, 200);
    } finally {
      await s.close();
    }
  });
});
