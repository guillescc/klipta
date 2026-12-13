import fs from 'node:fs';
import path from 'node:path';
import { sha256hex } from './crypto.js';
import { escapeHtml, renderMarkdown } from './markdown.js';

const PENDING = /<!--\s*PENDIENTE/i;

/**
 * Textos legales. Viven en web/legal/*.md y docs.json. Para cargar un texto se reemplaza el archivo.
 * La versión es un hash del contenido: si el texto cambia, cambia la versión que queda registrada junto a cada aceptación.
 */
export function createLegal(webRoot) {
  const dir = path.join(webRoot, 'legal');
  const docs = JSON.parse(fs.readFileSync(path.join(dir, 'docs.json'), 'utf8')).map((d) => {
    const md = fs.readFileSync(path.join(dir, path.basename(d.file)), 'utf8');
    return { id: d.id, title: d.title, required: !!d.required, pending: PENDING.test(md), version: sha256hex(md).slice(0, 12), html: renderMarkdown(md) };
  });
  const byId = new Map(docs.map((d) => [d.id, d]));
  const required = docs.filter((d) => d.required);
  return {
    list: () => docs.map(({ id, title, required, pending, version }) => ({ id, title, required, pending, version })),
    get: (id) => byId.get(String(id)) || null,
    /** Versión conjunta de los documentos obligatorios. Es lo que se guarda al aceptar. */
    consentVersion: () => sha256hex(required.map((d) => `${d.id}:${d.version}`).join('|')).slice(0, 16),
    requiredIds: () => required.map((d) => d.id),
    page(doc) {
      const nav = docs.map((d) => `<a href="/legal/${d.id}"${d.id === doc.id ? ' aria-current="page"' : ''}>${escapeHtml(d.title)}</a>`).join('');
      return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(doc.title)} · KLIPTA studio</title>
<link rel="icon" href="/assets/brand/favicon-32x32.png">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&family=Geist:wght@300..700&display=swap">
<link rel="stylesheet" href="/assets/legal.css"></head>
<body><header class="lh"><a class="brand" href="/"><img src="/assets/brand/klipta-symbol.svg" alt="" width="28" height="28"><span>KLIPTA studio</span></a></header>
<main class="doc"><nav class="docnav" aria-label="Documentos legales">${nav}</nav>
<article><h1>${escapeHtml(doc.title)}</h1>${doc.pending ? '<p class="pending">Texto provisional: todavía no es el documento definitivo.</p>' : ''}
${doc.html}<p class="ver">Versión ${doc.version}</p></article></main></body></html>`;
    },
  };
}
