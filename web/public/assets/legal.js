/* Ventanas emergentes con los textos legales. Cualquier enlace con data-legal="terms|privacy|cookies" abre el texto en una ventana.
   Si el enlace está dentro de un bloque .consent, la ventana ofrece "Aceptar" y marca la casilla de ese bloque.
   Con clic medio o Ctrl/Cmd+clic se abre la página completa, que es el href del enlace. */
(function () {
  var dlg;
  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'legal-dlg';
    dlg.setAttribute('aria-labelledby', 'ldTitle');
    dlg.innerHTML =
      '<div class="ld-head"><h2 id="ldTitle"></h2><button type="button" class="x" aria-label="Cerrar">Cerrar</button></div>' +
      '<div class="ld-body" tabindex="0"></div>' +
      '<div class="ld-foot"><a class="full" href="#" target="_blank" rel="noopener">Abrir en una página</a><button type="button" class="ok">Aceptar</button></div>';
    document.body.appendChild(dlg);
    dlg.querySelector('.x').addEventListener('click', function () { dlg.close(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  }
  function open(id, box) {
    if (!dlg) build();
    var title = dlg.querySelector('h2'), body = dlg.querySelector('.ld-body'), ok = dlg.querySelector('.ok');
    title.textContent = 'Cargando…';
    body.textContent = '';
    dlg.querySelector('.full').setAttribute('href', '/legal/' + encodeURIComponent(id));
    ok.hidden = !box;
    ok.onclick = function () { if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); } dlg.close(); };
    if (!dlg.open) dlg.showModal();
    fetch('/api/legal/' + encodeURIComponent(id), { headers: { accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
      .then(function (d) {
        title.textContent = d.title;
        body.innerHTML = (d.pending ? '<p class="pending">Texto provisional: todavía no es el documento definitivo.</p>' : '') + d.html;
      })
      .catch(function () { title.textContent = 'No se pudo cargar'; body.textContent = 'Probá de nuevo en un momento.'; });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-legal]');
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    var wrap = a.closest('.consent');
    open(a.getAttribute('data-legal'), wrap ? wrap.querySelector('input[type=checkbox]') : null);
  });
  window.KliptaLegal = { open: open };
})();
