import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { start } from './helpers.js';

/** Mailer falso: guarda lo que "enviaría" y puede fallar para ciertas direcciones. */
function fakeMailer({ failFor = [] } = {}) {
  const sent = [];
  return {
    sent,
    async sendCampaign(to, token, msg) {
      if (failFor.includes(to)) throw new Error('smtp rechazó');
      sent.push({ to, token, ...msg });
    },
  };
}

const fill = async (s, n) => {
  for (let i = 0; i < n; i++) await s.db.run('INSERT INTO waitlist (email, token, created_at) VALUES ($1, $2, 1)', [`p${i}@example.com`, `tok${i}`.padEnd(43, 'x')]);
};

describe('correos a toda la lista desde el panel', () => {
  test('sin SMTP: 409', async () => {
    const s = await start();
    try {
      const { cookie, csrf } = await s.session();
      const r = await s.req('/api/admin/campaigns', { method: 'POST', cookie, csrf, json: { subject: 'Hola', body: 'Cuerpo', code: s.code() } });
      assert.equal(r.status, 409);
      assert.equal(r.body.error, 'mail_not_configured');
    } finally {
      await s.close();
    }
  });

  test('crear exige sesión, CSRF y 2FA; valida asunto y mensaje', async () => {
    const mailer = fakeMailer();
    const s = await start({ mailer });
    try {
      await fill(s, 3);
      assert.equal((await s.req('/api/admin/campaigns', { method: 'POST', json: { subject: 'a', body: 'b', code: s.code() } })).status, 401);
      const { cookie, csrf } = await s.session();
      const post = (json) => s.req('/api/admin/campaigns', { method: 'POST', cookie, csrf, json });
      assert.equal((await s.req('/api/admin/campaigns', { method: 'POST', cookie, json: { subject: 'a', body: 'b', code: s.code() } })).status, 403); // sin CSRF
      assert.equal((await post({ subject: '', body: 'b', code: s.code() })).status, 400);
      assert.equal((await post({ subject: 'x'.repeat(151), body: 'b', code: s.code() })).status, 400);
      assert.equal((await post({ subject: 'a', body: 'y'.repeat(5001), code: s.code() })).status, 400);
      assert.equal((await post({ subject: 'a', body: 'b', code: '000000' })).status, 403);
      assert.equal(mailer.sent.length, 0, 'nada sale antes de crear la campaña');
      const ok = await post({ subject: 'Abrimos\nBCC: x@y.z', body: 'Hola\n\nYa abrimos', code: s.code() });
      assert.equal(ok.status, 200, ok.text);
      assert.equal(ok.body.total, 3);
      assert.ok(!ok.body.subject.includes('\n'), 'el asunto no puede traer saltos de línea (inyección de cabeceras)');
      assert.equal(mailer.sent.length, 0, 'crear no envía; los lotes lo hacen');
    } finally {
      await s.close();
    }
  });

  test('envía a toda la lista en lotes, una sola vez cada uno, y marca terminada', async () => {
    const mailer = fakeMailer({ failFor: ['p7@example.com'] });
    const s = await start({ mailer });
    try {
      await fill(s, 120);
      const { cookie, csrf } = await s.session();
      const c = (await s.req('/api/admin/campaigns', { method: 'POST', cookie, csrf, json: { subject: 'Hola', body: 'Texto', code: s.code() } })).body;
      assert.equal(c.total, 120);
      // dos lotes a la vez: no pueden pisarse
      const [a, b] = await Promise.all([1, 2].map(() => s.req(`/api/admin/campaigns/${c.id}/send`, { method: 'POST', cookie, csrf })));
      assert.equal(a.status, 200);
      assert.equal(b.status, 200);
      let last = b.body;
      for (let i = 0; i < 5 && last.status === 'sending'; i++) last = (await s.req(`/api/admin/campaigns/${c.id}/send`, { method: 'POST', cookie, csrf })).body;
      assert.equal(last.status, 'done');
      assert.equal(last.sent, 119);
      assert.equal(last.failed, 1);
      assert.equal(last.remaining, 0);
      const to = mailer.sent.map((m) => m.to);
      assert.equal(new Set(to).size, to.length, 'ningún destinatario recibió el correo dos veces');
      assert.equal(to.length, 119);
      assert.equal((await s.db.one('SELECT COUNT(*)::int n FROM waitlist WHERE notified_at IS NOT NULL')).n, 119);
      // una campaña terminada no vuelve a mandar nada
      const again = await s.req(`/api/admin/campaigns/${c.id}/send`, { method: 'POST', cookie, csrf });
      assert.equal(again.body.status, 'done');
      assert.equal(mailer.sent.length, 119);
    } finally {
      await s.close();
    }
  });

  test('quien se da de baja a mitad del envío no recibe nada; los que se anotan después no entran', async () => {
    const mailer = fakeMailer();
    const s = await start({ mailer });
    try {
      await fill(s, 60);
      const { cookie, csrf } = await s.session();
      const c = (await s.req('/api/admin/campaigns', { method: 'POST', cookie, csrf, json: { subject: 'Hola', body: 'Texto', code: s.code() } })).body;
      await s.db.run("DELETE FROM waitlist WHERE email = 'p55@example.com'");
      await fill(s, 0);
      await s.db.run("INSERT INTO waitlist (email, token, created_at) VALUES ('tarde@example.com', $1, 2)", ['t'.repeat(43)]);
      let last;
      for (let i = 0; i < 4; i++) last = (await s.req(`/api/admin/campaigns/${c.id}/send`, { method: 'POST', cookie, csrf })).body;
      assert.equal(last.status, 'done');
      const to = mailer.sent.map((m) => m.to);
      assert.ok(!to.includes('p55@example.com'));
      assert.ok(!to.includes('tarde@example.com'));
      assert.equal(to.length, 59);
    } finally {
      await s.close();
    }
  });

  test('solo una campaña activa; se puede cancelar', async () => {
    const mailer = fakeMailer();
    const s = await start({ mailer });
    try {
      await fill(s, 5);
      const { cookie, csrf } = await s.session();
      const mk = () => s.req('/api/admin/campaigns', { method: 'POST', cookie, csrf, json: { subject: 'Hola', body: 'Texto', code: s.code() } });
      const first = await mk();
      assert.equal(first.status, 200);
      s.advance(31_000);
      assert.equal((await mk()).status, 409);
      const canc = await s.req(`/api/admin/campaigns/${first.body.id}/cancel`, { method: 'POST', cookie, csrf });
      assert.equal(canc.body.status, 'cancelled');
      assert.equal((await s.req(`/api/admin/campaigns/${first.body.id}/send`, { method: 'POST', cookie, csrf })).body.status, 'cancelled');
      assert.equal(mailer.sent.length, 0);
      s.advance(31_000);
      assert.equal((await mk()).status, 200);
      assert.equal((await s.req('/api/admin/campaigns/abc/send', { method: 'POST', cookie, csrf })).status, 404);
    } finally {
      await s.close();
    }
  });

  test('el correo real: texto, HTML escapado, enlace de baja a la lista de espera', async () => {
    const { createMailer } = await import('../server/mailer.js');
    const config = { smtpUrl: 'json', mailFrom: 'KLIPTA <no-reply@example.com>', mainOrigin: 'https://klipta.app', waitlistOrigin: 'https://espera.klipta.app' };
    const info = await createMailer(config).sendCampaign('a@example.com', 'T'.repeat(43), { subject: 'Hola', body: 'Línea <b>1</b>\n\nLínea 2' });
    const msg = JSON.parse(info.message);
    assert.match(msg.text, /https:\/\/espera\.klipta\.app\/unsubscribe\/T{43}/);
    assert.ok(!msg.html.includes('<b>1</b>'));
    assert.match(msg.html, /&lt;b&gt;1&lt;\/b&gt;/);
    assert.ok(msg.headers['List-Unsubscribe'] || msg.headers.some?.((h) => /List-Unsubscribe/i.test(h.key || '')));
  });
});
