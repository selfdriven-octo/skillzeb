/* skillzeb.io — agents page: endpoint console, WebMCP status, tool list */
(function () {
  'use strict';
  const SZ = window.skillzeb;
  const $ = (id) => document.getElementById(id);
  const MAX = 6000;

  // Syntax-colour JSON for the console (input is escaped first).
  function colour(json) {
    return SZ.esc(json).replace(/(&quot;(?:[^&]|&(?!quot;))*?&quot;)(\s*:)?|\b(-?\d+(?:\.\d+)?)\b|\b(true|false|null)\b/g, (m, str, colon, num, lit) => {
      if (str) return colon ? `<span class="k-key">${str}</span>${colon}` : `<span class="k-str">${str}</span>`;
      if (num) return `<span class="k-num">${num}</span>`;
      return `<span class="k-num">${lit}</span>`;
    });
  }

  async function run(path, btn) {
    document.querySelectorAll('[data-run]').forEach((b) => b.removeAttribute('aria-pressed'));
    btn.setAttribute('aria-pressed', 'true');
    $('console-title').textContent = `GET ${path}`;
    $('console-meta').textContent = '…';
    $('console').innerHTML = '<span class="k-dim">Requesting…</span>';
    const t0 = performance.now();
    try {
      const r = await fetch(path, { cache: 'no-cache' });
      const text = await r.text();
      const ms = Math.round(performance.now() - t0);
      let pretty = text;
      try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch {}
      const kb = text.length > 1e6 ? `${(text.length / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(text.length / 1024))} KB`;
      $('console-meta').textContent = `${r.status}, ${kb}, ${ms} ms`;
      const cut = pretty.length > MAX;
      $('console').innerHTML = colour(cut ? pretty.slice(0, MAX) : pretty) + (cut ? `\n<span class="k-dim">… trimmed for display, ${SZ.fmt(pretty.length - MAX)} more characters</span>` : '');
    } catch (e) {
      $('console-meta').textContent = 'error';
      $('console').textContent = `The request failed: ${e.message}. Check your connection and try again.`;
    }
  }

  document.getElementById('endpoints').addEventListener('click', (e) => {
    const b = e.target.closest('[data-run]'); if (b) run(b.dataset.run, b);
  });

  $('tool-rows').innerHTML = SZ.agentTools.map((t) => `<tr><td><code>${t.name}</code></td><td>${SZ.esc(t.description.split('. ')[0].replace(/\.$/, ''))}.</td><td>${t.annotations && t.annotations.readOnlyHint ? 'Yes' : 'No — opens a page'}</td></tr>`).join('');

  function showStatus(st) {
    const pill = $('webmcp-status');
    pill.dataset.on = String(!!st.available);
    pill.querySelector('span').textContent = st.available
      ? `This browser supports WebMCP: ${st.registered.length} skillzeb tools registered`
      : 'This browser does not expose WebMCP — the JSON API works everywhere';
  }
  document.addEventListener('skillzeb:tools', (e) => showStatus(e.detail));
  setTimeout(() => showStatus(SZ.toolsState), 400);
})();
