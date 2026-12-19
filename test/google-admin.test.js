import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createMailer } from '../server/mailer.js';
import { APP_MARKER, start } from './helpers.js';

const ADMIN = 'guilleschnell47@gmail.com';
const GOOGLE_ENV = { GOOGLE_CLIENT_ID: 'cid.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'sec', ADMIN_EMAILS: ADMIN };
const ck = (r) => r.setCookie.map((c) => c.split(';')[0]).join('; ');

/** Google falso que devuelve el correo que le pidamos. */
function googleAs(getEmail, sub = 'g-x') {
  let nonce;
  const fetchImpl = async () => {
    const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const c = { iss: 'https://accounts.google.com', aud: GOOGLE_ENV.GOOGLE_CLIENT_ID, exp: Math.floor(Date.UTC(2026, 0, 1, 13) / 1000), nonce, sub, email: getEmail(), email_verified: true };
    return { ok: true, json: async () => ({ id_token: `${enc({ alg: 'none' })}.${enc(c)}.x` }) };
  };
  return { fetchImpl, setNonce: (n) => (nonce = n) };
}
async function loginWithGoogle(s, g) {
  const st = await s.req('/auth/google/start?consent=1');
  const u = new URL(st.headers.get('location'));
  g.setNonce(u.searchParams.get('nonce'));
  const cb = await s.req(`/auth/google/callback?code=abc&state=${u.searchParams.get('state')}`, { cookie: ck(st) });
  assert.equal(cb.status, 200, cb.text);
  const cookie = ck({ setCookie: cb.setCookie.filter((c) => /^klipta_(uid|sid)=/.test(c) && !/Max-Age=0/.test(c)) });
  return { cb, cookie, hasAdmin: cb.setCookie.some((c) => c.startsWith('klipta_sid=') && !/Max-Age=0/.test(c)) };
}
const fakeMailer = () => {
  const m = { launch: [], custom: [], verify: [] };
  return Object.assign(m, {
    async sendLaunch(to, token) { m.launch.push({ to, token }); },
    async sendCampaign(to) { m.custom.push(to); },
    async sendVerify() {},
  });
};

describe('Google: el correo de administrador entra a la app y al panel; el resto, solo a la lista de espera', () => {
  test('guilleschnell47@gmail.com: app completa y panel, sin pedir 2FA', async () => {
    const g = googleAs(() => ADMIN);
    const s = await start({ admin: false, env: GOOGLE_ENV, fetchImpl: g.fetchImpl });
    try {
      const { cookie, hasAdmin } = await loginWithGoogle(s, g);
      assert.ok(hasAdmin, 'debería abrir sesión de administrador');
      const home = await s.req('/', { cookie });
      assert.equal(home.status, 200);
      assert.match(home.text, /KLIPTA/);
      assert.equal((await s.req('/admin', { cookie })).status, 200);
      assert.equal((await s.req('/app/app.js', { cookie })).status, 200);
      const me = await s.req('/api/admin/me', { cookie });
      assert.equal(me.status, 200);
      assert.equal(me.body.username, ADMIN);
      assert.equal(me.body.viaGoogle, true);
      // las acciones críticas no piden código: alcanza con la sesión de Google
      const csrf = me.body.csrf;
      const open = await s.req('/api/admin/launch', { method: 'POST', cookie, csrf, json: { action: 'unlock_now' } });
      assert.equal(open.status, 200, open.text);
      assert.equal(open.body.launched, true);
      // queda guardada la dirección real del sitio para los correos automáticos
      assert.ok((await s.db.one("SELECT value FROM settings WHERE key = 'site_origin'")).value.startsWith('http://127.0.0.1'));
    } finally {
      await s.close();
    }
  });

  test('cualquier otra cuenta de Google: solo la lista de espera', async () => {
    const g = googleAs(() => 'otra.persona@gmail.com', 'g-otra');
    const s = await start({ admin: false, env: GOOGLE_ENV, fetchImpl: g.fetchImpl });
    try {
      const { cookie, hasAdmin } = await loginWithGoogle(s, g);
      assert.equal(hasAdmin, false);
      const home = await s.req('/', { cookie });
      assert.equal(home.status, 302);
      assert.equal(home.headers.get('location'), '/waitlist');
      assert.equal((await s.req('/waitlist', { cookie })).status, 200);
      assert.ok(!(await s.req('/app/app.js', { cookie })).text.includes(APP_MARKER));
      assert.equal((await s.req('/app/app.js', { cookie })).status, 404);
      assert.equal((await s.req('/admin', { cookie })).status, 302);
      assert.equal((await s.req('/api/admin/me', { cookie })).status, 401);
      assert.equal((await s.req('/api/admin/launch', { method: 'POST', cookie, json: { action: 'unlock_now' } })).status, 401);
    } finally {
      await s.close();
    }
  });

  test('un correo parecido al de admin no cuenta', async () => {
    for (const mail of ['guilleschnell47@gmail.com.evil.com', 'guilleschnell4@gmail.com', 'xguilleschnell47@gmail.com']) {
      const g = googleAs(() => mail, `g-${mail}`);
      const s = await start({ admin: false, env: GOOGLE_ENV, fetchImpl: g.fetchImpl });
      try {
        assert.equal((await loginWithGoogle(s, g)).hasAdmin, false, mail);
      } finally {
        await s.close();
      }
    }
  });

  test('si el panel tiene lista de IP permitidas, el correo de admin desde otra IP no abre sesión de admin', async () => {
    const g = googleAs(() => ADMIN);
    const s = await start({ admin: false, env: GOOGLE_ENV, config: { adminIpAllowlist: ['203.0.113.9'] }, fetchImpl: g.fetchImpl });
    try {
      assert.equal((await loginWithGoogle(s, g)).hasAdmin, false);
    } finally {
      await s.close();
    }
  });

  test('un administrador deshabilitado no entra', async () => {
    const g = googleAs(() => ADMIN);
    const s = await start({ admin: false, env: GOOGLE_ENV, fetchImpl: g.fetchImpl });
    try {
      assert.equal((await loginWithGoogle(s, g)).hasAdmin, true);
      await s.db.run('UPDATE admins SET disabled = 1');
      assert.equal((await loginWithGoogle(s, g)).hasAdmin, false);
    } finally {
      await s.close();
    }
  });

  test('el acceso con contraseña+2FA sigue exigiendo el código en las acciones críticas', async () => {
    const s = await start();
    try {
      const { cookie, csrf } = await s.session();
      assert.equal((await s.req('/api/admin/me', { cookie })).body.viaGoogle, false);
      assert.equal((await s.req('/api/admin/launch', { method: 'POST', cookie, csrf, json: { action: 'unlock_now' } })).status, 403);
    } finally {
      await s.close();
    }
  });
});

describe('aviso de lanzamiento automático a la lista de espera', () => {
  const join = (s, emails) => Promise.all(emails.map((e) => s.req('/api/waitlist', { method: 'POST', json: { email: e } })));

  test('al abrir desde el panel se avisa a toda la lista, una sola vez por persona', async () => {
    const mailer = fakeMailer();
    const g = googleAs(() => ADMIN);
    const s = await start({ admin: false, mailer, env: GOOGLE_ENV, fetchImpl: g.fetchImpl });
    try {
      await join(s, ['a@example.com', 'b@example.com', 'c@example.com']);
      const { cookie } = await loginWithGoogle(s, g);
      const csrf = (await s.req('/api/admin/me', { cookie })).body.csrf;
      assert.equal(mailer.launch.length, 0, 'antes de abrir no se manda nada');
      const open = await s.req('/api/admin/launch', { method: 'POST', cookie, csrf, json: { action: 'unlock_now' } });
      assert.equal(open.status, 200, open.text);
      assert.deepEqual(mailer.launch.map((m) => m.to).sort(), ['a@example.com', 'b@example.com', 'c@example.com']);
      assert.equal((await s.db.one('SELECT COUNT(*)::int AS n FROM waitlist WHERE notified_at IS NOT NULL')).n, 3);
      const c = (await s.req('/api/admin/campaigns', { cookie })).body.items[0];
      assert.equal(c.status, 'done');
      assert.equal(c.sent, 3);
      // bloquear y volver a abrir no vuelve a mandar nada
      await s.req('/api/admin/launch', { method: 'POST', cookie, csrf, json: { action: 'lock' } });
      s.advance(1000);
      await s.req('/api/admin/launch', { method: 'POST', cookie, csrf, json: { action: 'unlock_now' } });
      assert.equal(mailer.launch.length, 3);
      assert.equal((await s.db.one("SELECT COUNT(*)::int AS n FROM campaigns WHERE kind = 'launch'")).n, 1);
    } finally {
      await s.close();
    }
  });

  test('si se abre por programación, lo toma la función programada (lo mismo que hace send-queue)', async () => {
    const mailer = fakeMailer();
    const s = await start({ mailer });
    try {
      await join(s, ['x@example.com', 'y@example.com']);
      const { campaigns, launch } = s.app.locals;
      assert.equal(await campaigns.autoLaunchNotice({ launched: await launch.isLaunched() }), false); // todavía cerrado
      await launch.set(s.clock() + 60_000);
      assert.equal(await campaigns.autoLaunchNotice({ launched: await launch.isLaunched() }), false);
      s.advance(61_000);
      assert.equal(await campaigns.autoLaunchNotice({ launched: await launch.isLaunched() }), true);
      assert.equal(await campaigns.autoLaunchNotice({ launched: true }), false); // ya creada: no se duplica
      await campaigns.processPending(5000);
      assert.deepEqual(mailer.launch.map((m) => m.to).sort(), ['x@example.com', 'y@example.com']);
      // alguien que se anota después de la apertura no recibe el aviso viejo
      await join(s, ['tarde@example.com']);
      await campaigns.processPending(5000);
      assert.equal(mailer.launch.length, 2);
    } finally {
      await s.close();
    }
  });

  test('sin correo configurado no se gasta el aviso: se manda cuando se configure', async () => {
    const s = await start();
    try {
      await join(s, ['z@example.com']);
      const { campaigns } = s.app.locals;
      assert.equal(await campaigns.autoLaunchNotice({ launched: true }), false);
      assert.equal((await s.db.one("SELECT COUNT(*)::int AS n FROM settings WHERE key = 'launch_notice'")).n, 0);
    } finally {
      await s.close();
    }
  });

  test('AUTO_LAUNCH_EMAIL=0 lo desactiva', async () => {
    const mailer = fakeMailer();
    const s = await start({ mailer, env: { AUTO_LAUNCH_EMAIL: '0' } });
    try {
      assert.equal(await s.app.locals.campaigns.autoLaunchNotice({ launched: true }), false);
    } finally {
      await s.close();
    }
  });
});

describe('dirección del sitio en los correos', () => {
  const cfg = { smtpUrl: 'json', mailFrom: 'K <no-reply@example.com>' };
  test('usa SITE_URL, luego la URL de Netlify, luego la guardada por el admin; sin ninguna, falla con un mensaje claro', async () => {
    const link = async (c, opts) => JSON.parse((await createMailer({ ...cfg, ...c }, opts).sendLaunch('a@example.com', 'T'.repeat(43))).message).text;
    assert.match(await link({ siteOrigin: 'https://klipta.app', siteOriginHint: 'https://otro.netlify.app' }), /https:\/\/klipta\.app\/unsubscribe\//);
    assert.match(await link({ siteOrigin: '', siteOriginHint: 'https://klipta.netlify.app' }), /https:\/\/klipta\.netlify\.app\/unsubscribe\//);
    assert.match(await link({}, { resolveSite: async () => 'https://guardada.example' }), /https:\/\/guardada\.example\/unsubscribe\//);
    await assert.rejects(() => link({}, { resolveSite: async () => '' }), /SITE_URL/);
  });
});
