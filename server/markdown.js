// Conversor mínimo de Markdown a HTML para los textos legales. Todo se escapa primero:
// lo único que genera etiquetas son las reglas de abajo, así un texto no puede inyectar HTML ni scripts.

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function inline(raw) {
  let s = esc(raw);
  // enlaces: solo https, mailto o rutas internas
  s = s.replace(/\[([^\]]{1,200})\]\(((?:https:\/\/|mailto:|\/)[^\s)"'<>]{0,500})\)/g, (m, text, url) => {
    const external = url.startsWith('https://');
    return `<a href="${url}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${text}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  return s;
}

export function renderMarkdown(src) {
  const lines = String(src).replace(/<!--[\s\S]*?-->/g, '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let para = [];
  let list = null; // 'ul' | 'ol'
  const flushPara = () => {
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`);
    para = [];
  };
  const closeList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (const line of lines) {
    const t = line.trim();
    let m;
    if (!t) {
      flushPara();
      closeList();
    } else if ((m = /^(#{1,3})\s+(.+)$/.exec(t))) {
      flushPara();
      closeList();
      const level = m[1].length + 1; // # -> h2 (el h1 es el título del documento)
      out.push(`<h${level}>${inline(m[2])}</h${level}>`);
    } else if (/^-{3,}$/.test(t)) {
      flushPara();
      closeList();
      out.push('<hr>');
    } else if ((m = /^[-*]\s+(.+)$/.exec(t)) || (m = /^\d+[.)]\s+(.+)$/.exec(t))) {
      flushPara();
      const kind = /^\d/.test(t) ? 'ol' : 'ul';
      if (list !== kind) {
        closeList();
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline(m[1])}</li>`);
    } else {
      closeList();
      para.push(t);
    }
  }
  flushPara();
  closeList();
  return out.join('\n');
}

export const escapeHtml = esc;
