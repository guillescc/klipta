import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createMailer } from '../server/mailer.js';
import { csvCell, normalizeEmail } from '../server/validate.js';
import { start } from './helpers.js';

describe('lista de espera pública', () => {
  let s;
  before(async () => {
    s = await start({ config: { limits: { waitlistPerWindow: 1000, waitlistGlobalPerMin: 100000 } } });
  });
  after(() => s.close());
  const post = (json, opts = {}) => s.req('/api/waitlist', { method: 'POST', json, ...opts });
  const count = async () => (await s.db.one('SELECT COUNT(*)::int n FROM waitlist')).n;

  test('guarda un email válido y normaliza mayúsculas y espacios', async () => {
    const r = await post({ email: '  Valeria@Example.COM ' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: true });
    assert.equal((await s.db.one('SELECT email FROM waitlist')).email, 'valeria@example.com');
  });

  test('un duplicado responde igual y no se guarda dos veces (no revela quién está)', async () => {
    const a = await post({ email: 'dup@example.com' });
    const b = await post({ email: 'DUP@example.com' });
    assert.equal(a.text, b.text);
    assert.equal((await s.db.one("SELECT COUNT(*)::int n FROM waitlist WHERE email = 'dup@example.com'")).n, 1);
  });

  test('rechaza emails inválidos y entradas raras sin romper nada', async () => {
    const before = await count();
    const bad = ['', 'a', 'a@b', 'sin-arroba.com', '@x.com', 'a@@x.com', 'a b@x.com', 'a@x..com', '.a@x.com', 'a.@x.com', 'a@-x.com', 'a@x.c', '<script>@x.com', 'a@x.com\r\nBcc: z@z.com', 'a@x.com,b@x.com', 'ñandú@x.com', `${'a'.repeat(65)}@x.com`, `a@${'b'.repeat(250)}.com`, null, 42, {}, [], ['a@x.com'], true];
    for (const email of bad) {
      const r = await post({ email });
      assert.equal(r.status, 400, JSON.stringify(email));
    }
    assert.equal(await count(), before);
  });

  test('el campo trampa descarta a los bots en silencio', async () => {
    const before = await count();
    const r = await post({ email: 'bot@example.com', website: 'http://spam.example' });
    assert.equal(r.status, 200);
    assert.equal(await count(), before);
  });

  test('inyección SQL y XSS se guardan o rechazan sin efecto', async () => {
    const r = await post({ email: "o'brien+x@example.com" });
    assert.equal(r.status, 200);
    assert.equal((await post({ email: "x'); DROP TABLE waitlist;--@example.com" })).status, 400);
    assert.ok((await count()) > 0);
  });

  test('exige JSON, Origin propio y body chico', async () => {
    const wrongType = await s.req('/api/waitlist', { method: 'POST', headers: { 'content-type': 'text/plain' }, origin: s.base });
    assert.equal(wrongType.status, 400);
    assert.equal((await post({ email: 'o@example.com' }, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await post({ email: 'o@example.com' }, { origin: null })).status, 403);
    assert.equal((await post({ email: 'o@example.com', pad: 'x'.repeat(10_000) })).status, 413);
    const bad = await s.req('/api/waitlist', { method: 'POST', headers: { 'content-type': 'application/json' }, origin: s.base });
    assert.ok([400].includes(bad.status));
  });

  test('guarda un hash de la IP, no la IP', async () => {
    const row = (await s.db.one('SELECT ip_hash FROM waitlist LIMIT 1'));
    assert.match(row.ip_hash, /^[0-9a-f]{64}$/);
    assert.ok(!row.ip_hash.includes('127.0.0.1'));
  });

  test('la lista no es legible desde el exterior', async () => {
    for (const p of ['/api/waitlist', '/api/admin/waitlist', '/api/admin/waitlist.csv']) {
      const r = await s.req(p);
      assert.ok(!r.text.includes('valeria@example.com'), p);
    }
  });
});

describe('límites de la lista de espera', () => {
  test('rate limit por IP, sin poder esquivarlo con X-Forwarded-For', async () => {
    const s = await start({ config: { limits: { waitlistPerWindow: 3 } } });
    try {
      const out = [];
      for (let i = 0; i < 5; i++) out.push((await s.req('/api/waitlist', { method: 'POST', headers: { 'x-forwarded-for': `1.2.3.${i}` }, json: { email: `u${i}@example.com` } })).status);
      assert.deepEqual(out, [200, 200, 200, 429, 429]);
    } finally {
      await s.close();
    }
  });

  test('tope global por minuto', async () => {
    const s = await start({ config: { limits: { waitlistGlobalPerMin: 2 } } });
    try {
      const out = [];
      for (let i = 0; i < 4; i++) out.push((await s.req('/api/waitlist', { method: 'POST', json: { email: `g${i}@example.com` } })).status);
      assert.deepEqual(out, [200, 200, 429, 429]);
    } finally {
      await s.close();
    }
  });
});

describe('administración de la lista, exportación y avisos', () => {
  test('listar, buscar, borrar y exportar sin inyección de fórmulas', async () => {
    const s = await start();
    try {
      for (const email of ['ana@example.com', 'bruno@example.com', '=cmd|calc@example.com', '+1@example.com', '@a@example.com']) await s.req('/api/waitlist', { method: 'POST', json: { email }, headers: { 'x-forwarded-for': email } });
      await s.db.run("INSERT INTO waitlist (email, token, created_at) VALUES ('=cmd|calc@example.com','t0',1) ON CONFLICT DO NOTHING");
      const { cookie, csrf } = await s.session();

      const all = await s.req('/api/admin/waitlist', { cookie });
      assert.equal(all.status, 200);
      assert.ok(all.body.total >= 3);

      const found = await s.req('/api/admin/waitlist?q=BRUN', { cookie });
      assert.equal(found.body.items.length, 1);
      assert.equal(found.body.items[0].email, 'bruno@example.com');
      assert.equal((await s.req('/api/admin/waitlist?q=%25', { cookie })).body.items.length, 0);

      const csv = await s.req('/api/admin/waitlist.csv', { cookie });
      assert.match(csv.headers.get('content-type'), /text\/csv/);
      assert.match(csv.headers.get('content-disposition'), /attachment/);
      for (const line of csv.text.split('\r\n').slice(1).filter(Boolean)) {
        const email = line.split(',')[1];
        assert.ok(!/^[=+\-@]/.test(email), `fórmula sin neutralizar: ${email}`);
      }

      const id = found.body.items[0].id;
      assert.equal((await s.req(`/api/admin/waitlist/${id}`, { method: 'DELETE', cookie, csrf })).status, 200);
      assert.equal((await s.req('/api/admin/waitlist?q=bruno', { cookie })).body.items.length, 0);
      assert.equal((await s.req('/api/admin/waitlist/abc', { method: 'DELETE', cookie, csrf })).status, 400);
    } finally {
      await s.close();
    }
  });

  test('aviso de lanzamiento: exige SMTP, página abierta y 2FA; marca avisados; baja con enlace', async () => {
    const mailer = createMailer({ smtpUrl: 'json', publicUrl: 'http://127.0.0.1', mailFrom: 'KLIPTA <no-reply@example.com>' });
    const s = await start({ config: { smtpUrl: 'json', publicUrl: 'http://127.0.0.1' }, mailer });
    try {
      for (const email of ['uno@example.com', 'dos@example.com']) await s.req('/api/waitlist', { method: 'POST', json: { email } });
      const { cookie, csrf } = await s.session();
      const base = { method: 'POST', cookie, csrf };

      assert.equal((await s.req('/api/admin/waitlist/notify', { ...base, json: { code: s.code() } })).status, 409); // todavía cerrado

      s.advance(31_000);
      assert.equal((await s.req('/api/admin/launch', { ...base, json: { action: 'unlock_now', code: s.code() } })).status, 200);

      s.advance(31_000);
      assert.equal((await s.req('/api/admin/waitlist/notify', { ...base, json: { code: '000000' } })).status, 403);
      const sent = await s.req('/api/admin/waitlist/notify', { ...base, json: { code: s.code() } });
      assert.equal(sent.status, 200, sent.text);
      assert.deepEqual(sent.body, { sent: 2, failed: 0, remaining: 0 });
      assert.equal((await s.db.one('SELECT COUNT(*)::int n FROM waitlist WHERE notified_at IS NOT NULL')).n, 2);

      // baja con el enlace del mail
      const token = (await s.db.one("SELECT token FROM waitlist WHERE email = 'uno@example.com'")).token;
      assert.equal((await s.req('/unsubscribe/' + token)).status, 200);
      assert.equal((await s.req('/api/waitlist/unsubscribe', { method: 'POST', json: { token: 'corto' } })).status, 400);
      assert.equal((await s.req('/api/waitlist/unsubscribe', { method: 'POST', json: { token } })).status, 200);
      assert.equal((await s.db.one('SELECT COUNT(*)::int n FROM waitlist')).n, 1);
    } finally {
      await s.close();
    }
  });

  test('sin SMTP el botón de avisar responde 409', async () => {
    const s = await start();
    try {
      const { cookie, csrf } = await s.session();
      const r = await s.req('/api/admin/waitlist/notify', { method: 'POST', cookie, csrf, json: { code: s.code() } });
      assert.equal(r.status, 409);
      assert.equal(r.body.error, 'mail_not_configured');
    } finally {
      await s.close();
    }
  });
});

describe('validadores', () => {
  test('normalizeEmail', () => {
    assert.equal(normalizeEmail('A.B+tag@Sub.Example.com'), 'a.b+tag@sub.example.com');
    assert.equal(normalizeEmail('x@xn--bcher-kva.example'), 'x@xn--bcher-kva.example');
    assert.equal(normalizeEmail('x@1.2.3.4'), null);
  });
  test('csvCell neutraliza fórmulas y escapa comillas', () => {
    assert.equal(csvCell('=1+1'), "'=1+1");
    assert.equal(csvCell('+x'), "'+x");
    assert.equal(csvCell('-x'), "'-x");
    assert.equal(csvCell('@x'), "'@x");
    assert.equal(csvCell('a,"b"'), '"a,""b"""');
    assert.equal(csvCell(null), '');
  });
});
