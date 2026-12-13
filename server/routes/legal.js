import express from 'express';

const ID = /^[a-z][a-z0-9-]{0,30}$/;

export function legalRouter(legal) {
  const r = express.Router();
  r.get('/api/legal', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.json({ consentVersion: legal.consentVersion(), docs: legal.list() });
  });
  r.get('/api/legal/:id', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    const d = ID.test(req.params.id) ? legal.get(req.params.id) : null;
    if (!d) return res.status(404).json({ error: 'not_found' });
    return res.json({ id: d.id, title: d.title, version: d.version, pending: d.pending, html: d.html });
  });
  r.get('/legal/:id', (req, res) => {
    const d = ID.test(req.params.id) ? legal.get(req.params.id) : null;
    if (!d) return res.redirect(302, '/legal/terms');
    res.setHeader('Cache-Control', 'no-cache');
    return res.type('html').send(legal.page(d));
  });
  return r;
}
