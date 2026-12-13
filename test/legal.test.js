import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { renderMarkdown } from '../server/markdown.js';
import { start } from './helpers.js';

describe('markdown de los textos legales', () => {
  test('escapa todo el HTML y bloquea enlaces peligrosos', () => {
    const html = renderMarkdown('# Hola <script>alert(1)</script>\n\n[x](javascript:alert(1)) y [ok](https://example.com/a?b=1) y <img src=x onerror=alert(1)>');
    assert.ok(!html.includes('<script'));
    assert.ok(!html.includes('<img'));
    assert.ok(!html.includes('href="javascript'));
    assert.match(html, /<a href="https:\/\/example\.com\/a\?b=1" target="_blank" rel="noopener noreferrer">ok<\/a>/);
    assert.match(html, /<h2>Hola &lt;script&gt;/);
  });
  test('títulos, listas, negrita y comentarios', () => {
    const html = renderMarkdown('<!-- oculto -->\n## Sub\n\n- uno\n- **dos**\n\n1. a\n2. b\n\n---');
    assert.match(html, /<h3>Sub<\/h3>/);
    assert.match(html, /<ul>\s*<li>uno<\/li>\s*<li><strong>dos<\/strong><\/li>\s*<\/ul>/);
    assert.match(html, /<ol>/);
    assert.ok(html.includes('<hr>'));
    assert.ok(!html.includes('oculto'));
  });
});

describe('estructura legal: páginas, ventanas y aceptación', () => {
  let s;
  before(async () => {
    s = await start();
  });
  after(() => s.close());

  test('lista de documentos y versión de consentimiento', async () => {
    const r = await s.req('/api/legal');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.docs.map((d) => d.id), ['terms', 'privacy', 'cookies']);
    assert.match(r.body.consentVersion, /^[0-9a-f]{16}$/);
    assert.ok(r.body.docs.every((d) => d.pending), 'los textos de ejemplo deben figurar como provisionales');
  });

  test('cada documento sale como JSON (ventana) y como página', async () => {
    for (const id of ['terms', 'privacy', 'cookies']) {
      const j = await s.req(`/api/legal/${id}`);
      assert.equal(j.status, 200);
      assert.ok(j.body.html.includes('<p>'));
      const page = await s.req(`/legal/${id}`);
      assert.equal(page.status, 200);
      assert.match(page.text, /<h1>/);
      assert.match(page.text, /Texto provisional/);
    }
    assert.equal((await s.req('/api/legal/../../etc/passwd')).status, 404);
    assert.equal((await s.req('/api/legal/nope')).status, 404);
    assert.equal((await s.req('/legal/nope')).status, 302);
  });

  test('anotarse sin aceptar lo legal falla y no guarda nada', async () => {
    const r = await s.req('/api/waitlist', { method: 'POST', json: { email: 'sin@example.com', consent: false } });
    assert.equal(r.status, 400);
    assert.equal(r.body.error, 'consent_required');
    assert.equal((await s.req('/api/waitlist', { method: 'POST', json: { email: 'sin@example.com', consent: 'true' } })).status, 400);
    assert.equal(await s.db.one("SELECT 1 FROM waitlist WHERE email = 'sin@example.com'"), undefined);
  });

  test('al aceptar queda guardada la versión y la hora', async () => {
    const v = (await s.req('/api/legal')).body.consentVersion;
    assert.equal((await s.req('/api/waitlist', { method: 'POST', json: { email: 'con@example.com', consent: true } })).status, 200);
    const row = await s.db.one("SELECT consent_version, consent_at FROM waitlist WHERE email = 'con@example.com'");
    assert.equal(row.consent_version, v);
    assert.equal(row.consent_at, s.clock());
  });

  test('el subdominio de la lista de espera también sirve los textos legales', async () => {
    const port = new URL(s.base).port;
    const r = await s.raw('/api/legal', { headers: { host: `waitlist.localhost:${port}` } });
    assert.equal(r.status, 200);
    assert.equal((await s.raw('/legal/privacy', { headers: { host: `waitlist.localhost:${port}` } })).status, 200);
  });
});
