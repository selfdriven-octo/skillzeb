/* skillzeb.io — template explorer */
(function () {
  'use strict';
  const SZ = window.skillzeb;
  const $ = (id) => document.getElementById(id);
  const TYPE_NAMES = { community: 'Community', resource: 'Resource', project: 'Project', verification: 'Verification', nextstep: 'Next step' };
  const state = { q: '', type: '', domain: '', starter: false };
  let index = null; let current = null; let lastFocus = null;

  const typeName = (t) => TYPE_NAMES[t] || t;
  const isStarter = (t) => /starter/i.test(`${t.name} ${t.title}`);

  function readHash() {
    const h = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (!h) return null;
    if (/^type:/i.test(h)) { state.type = h.slice(5).toLowerCase(); return null; }
    if (/^domain:/i.test(h)) { state.domain = h.slice(7).replace(/-/g, ' '); return null; }
    return h; // template name (or legacy free text)
  }

  function filtered() {
    const toks = SZ.tokens(state.q);
    return index.templates.filter((t) => (!state.type || t.type === state.type)
      && (!state.domain || (t.domains || []).some((d) => SZ.norm(d) === SZ.norm(state.domain)))
      && (!state.starter || isStarter(t))
      && toks.every((w) => SZ.norm(`${t.title} ${t.summary} ${t.name} ${(t.domains || []).join(' ')}`).includes(w)));
  }

  function render() {
    const list = filtered();
    $('t-count').innerHTML = `${list.length} ${list.length === 1 ? 'template' : 'templates'}`;
    $('t-list').innerHTML = list.map((t) => `<li class="tpl" data-type="${SZ.esc(t.type)}">
      <button type="button" data-name="${SZ.esc(t.name)}" data-i="${index.templates.indexOf(t)}">
        <span class="t-type"><i></i>${SZ.esc(typeName(t.type))}${isStarter(t) ? ', starter' : ''}</span>
        <h3>${SZ.highlight(t.title, SZ.tokens(state.q))}</h3>
        <p>${SZ.esc(t.summary)}</p>
      </button></li>`).join('')
      || '<li class="empty" style="grid-column:1/-1"><h3>No templates match.</h3><p>Clear a filter or try another word.</p></li>';
    $('t-type').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.t === state.type)));
    $('t-domain').value = state.domain;
  }

  // ── detail drawer ───────────────────────────────────────────────────────
  const para = (s) => (s && String(s).trim().length > 1 ? `<p>${SZ.esc(s)}</p>` : '');
  const listOf = (arr, f) => (Array.isArray(arr) ? arr.map(f).filter(Boolean) : []);
  function renderDef(def, meta, id) {
    const parts = [];
    const ver = def.version && (def.version.number || def.version.name) ? `Version ${SZ.esc(def.version.number || '')}${def.version.date ? `, ${SZ.esc(def.version.date)}` : def.version.name ? `, ${SZ.esc(def.version.name)}` : ''}` : '';
    parts.push(para(def.summary));
    if (def.usage && def.usage !== def.summary) parts.push(`<h4>Usage</h4>${para(def.usage)}`);
    if (def.description && def.description !== def.summary && def.description.length > 1) parts.push(`<h4>Description</h4>${para(def.description)}`);
    if (def.domains && def.domains.length) parts.push(`<h4>Domains</h4><div class="chips">${def.domains.map((d) => `<a class="chip" href="/skillset-explorer/#d=${SZ.slug(d)}">${SZ.esc(d)}</a>`).join('')}</div>`);
    const outcomes = listOf(def.outcomes, (o) => o.description && o.description.length > 2 && `<li>${o.by ? `<b>${SZ.esc(o.by)}:</b> ` : ''}${SZ.esc(o.description)}</li>`);
    if (outcomes.length) parts.push(`<h4>Outcomes</h4><ul>${outcomes.join('')}</ul>`);
    const ms = listOf(def.milestones, (m, i) => {
      const head = m.subject || m.title || m.description; if (!head) return '';
      const dd = m['duration-days'] || m.durationdays;
      const tasks = listOf(m.tasks, (t) => (t.subject || t.description) && `<li>${SZ.esc(t.subject || t.description)}${t.by ? ` <span class="muted">(${SZ.esc(t.by)})</span>` : ''}</li>`);
      const support = listOf(m['support-items'], (t) => t.subject && `<li>${SZ.esc(t.subject)}</li>`);
      return `<div class="milestone"><h5>${i + 1}. ${SZ.esc(head)}</h5>${dd && (dd.minimum || dd.maximum) ? `<div class="muted" style="font-size:.88rem">${dd.minimum || '?'}–${dd.maximum || '?'} days</div>` : ''}
        ${m.description && m.description !== head ? para(m.description) : ''}${tasks.length ? `<ul>${tasks.join('')}</ul>` : ''}${support.length ? `<details><summary class="muted">Support for learning partners</summary><ul>${support.join('')}</ul></details>` : ''}</div>`;
    });
    if (ms.length) parts.push(`<h4>Milestones</h4>${ms.join('')}`);
    const skillItem = (s) => s.name && `<li>${s.sdi && SZ.UUID.test(s.sdi) ? `<a href="/skillset-explorer/#szi=${s.sdi}">${SZ.esc(s.name)}</a>` : `<a href="/skillset-explorer/#q=${encodeURIComponent(s.name.replace(/\s+\d+$/, ''))}">${SZ.esc(s.name)}</a>`}${s.sdi ? ` <span class="mono muted" style="font-size:.78rem">${SZ.esc(s.sdi)}</span>` : ''}</li>`;
    const gained = listOf(def.skills && def.skills.gained, skillItem); const required = listOf(def.skills && def.skills.required, skillItem);
    if (gained.length) parts.push(`<h4>Skills gained</h4><ul>${gained.join('')}</ul>`);
    if (required.length) parts.push(`<h4>Skills required</h4><ul>${required.join('')}</ul>`);
    const links = [...listOf(def.links, (l) => l.url && `<li><a href="${SZ.esc(l.url)}">${SZ.esc(l.description && l.description.length > 1 ? l.description : l.url)}</a></li>`),
      ...listOf(def.resources, (r) => r.url && `<li><a href="${SZ.esc(r.url)}">${SZ.esc(r.subject || r.description || r.url)}</a></li>`)];
    if (def.url) links.unshift(`<li><a href="${SZ.esc(def.url)}">${SZ.esc(def.urlCaption || def.url)}</a></li>`);
    if (links.length) parts.push(`<h4>Links</h4><ul>${links.join('')}</ul>`);
    const sharing = def.sharing || (def.source && def.source.sharing);
    if (sharing && sharing.type) parts.push(`<h4>Sharing</h4><p>${SZ.esc(sharing.type)}${sharing.notes ? `. ${SZ.esc(sharing.notes)}` : ''}</p>`);
    parts.push(`<h4>Template ID</h4><p class="muted" style="margin-bottom:.35rem">BLAKE2b-256 of the JSON definition${ver ? `. ${ver}` : ''}.</p><p class="mono" style="overflow-wrap:anywhere;font-size:.85rem">${id}</p>`);
    parts.push(`<div class="btn-row" style="margin-top:1.5rem">
      <button class="btn btn--small" type="button" data-t-act="skillmd">Download as SKILL.md</button>
      <button class="btn btn--small btn--ghost" type="button" data-t-act="json">Download JSON</button>
      <button class="btn btn--small btn--ghost" type="button" data-t-act="view" aria-expanded="false">View JSON</button>
      <button class="btn btn--small btn--ghost" type="button" data-t-act="link">Copy link</button>
    </div>
    <div class="term" hidden id="t-term" style="margin-top:1rem"><div class="term-bar"><span class="dot"></span><span class="grow">${SZ.esc(meta.url.split('/').pop())}</span></div><pre></pre></div>`);
    return parts.join('');
  }

  async function open(name, { push = true, meta: given } = {}) {
    const meta = given || index.templates.find((t) => t.name === name);
    if (!meta) return false;
    lastFocus = document.activeElement;
    const swatch = { community: 'var(--cap-n)', resource: 'var(--cap-k)', project: 'var(--signal)', verification: '#7b9dff', nextstep: 'var(--cap-a)' }[meta.type] || 'var(--ink)';
    $('t-kind').innerHTML = `<i style="display:inline-block;width:.6rem;height:.6rem;border-radius:2px;background:${swatch};margin-right:.4rem"></i>${SZ.esc(typeName(meta.type))}`;
    $('t-title').textContent = meta.title;
    $('t-body').innerHTML = '<div class="loading-bar"></div><p class="muted" style="margin-top:1rem">Loading the template…</p>';
    const drawer = $('t-drawer'); drawer.hidden = false;
    requestAnimationFrame(() => document.body.classList.add('drawer-open'));
    $('t-close').focus();
    if (push) history.replaceState(null, '', `#${name}`);
    try {
      const raw = await SZ.getJSON(meta.url);
      const def = raw.template && (raw.template.definition || raw.template.defintion);
      if (!def) throw new Error('No template definition');
      const id = typeof window.blake2bHex === 'function' ? window.blake2bHex(JSON.stringify(raw), null, 32) : '';
      current = { meta, raw, def, id };
      $('t-body').innerHTML = renderDef(def, meta, id);
    } catch (e) {
      $('t-body').innerHTML = `<p>This template could not be loaded. <a href="${SZ.esc(meta.url)}">Open the JSON on GitHub</a>.</p>`;
    }
    return true;
  }
  function close() {
    document.body.classList.remove('drawer-open');
    setTimeout(() => { $('t-drawer').hidden = true; }, 280);
    history.replaceState(null, '', location.pathname);
    current = null;
    if (lastFocus) lastFocus.focus();
  }

  function onDrawerClick(e) {
    const b = e.target.closest('[data-t-act]'); if (!b || !current) return;
    const { meta, raw, def, id } = current;
    const file = meta.url.split('/').pop();
    if (b.dataset.tAct === 'json') SZ.download(file, JSON.stringify(raw, null, 2), 'application/json');
    if (b.dataset.tAct === 'link') SZ.copy(`${SZ.SITE}/template-explorer/#${meta.name}`, 'Link copied');
    if (b.dataset.tAct === 'view') {
      const t = $('t-term'); t.hidden = !t.hidden; b.setAttribute('aria-expanded', String(!t.hidden));
      if (!t.hidden) t.querySelector('pre').textContent = JSON.stringify(raw, null, 2);
    }
    if (b.dataset.tAct === 'skillmd') {
      const md = SZ.templateToSkillMd(def, { templateId: id });
      SZ.download(`${md.name}.zip`, SZ.zip([{ path: `${md.name}/SKILL.md`, data: md.text }, { path: `${md.name}/references/template.json`, data: JSON.stringify(raw, null, 2) }]));
      SZ.toast(`Downloaded ${md.name}.zip`);
    }
  }

  function bind() {
    $('t-q').addEventListener('input', () => { state.q = $('t-q').value.trim(); render(); });
    $('t-form').addEventListener('submit', (e) => e.preventDefault());
    $('t-domain').addEventListener('change', () => { state.domain = $('t-domain').value; render(); });
    $('t-starter').addEventListener('change', () => { state.starter = $('t-starter').checked; render(); });
    $('t-type').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { state.type = b.dataset.t; render(); } });
    $('t-list').addEventListener('click', (e) => { const b = e.target.closest('button[data-name]'); if (b) open(b.dataset.name, { meta: index.templates[+b.dataset.i] }); });
    $('t-close').addEventListener('click', close);
    $('t-backdrop').addEventListener('click', close);
    $('t-drawer').addEventListener('click', onDrawerClick);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('drawer-open')) close(); });
    window.addEventListener('hashchange', () => { const n = readHash(); if (n && n !== (current && current.meta.name)) open(n, { push: false }); render(); });
  }

  const wanted = readHash();
  SZ.getJSON(`${SZ.API}/templates.json`).then((j) => {
    index = j;
    const types = [...new Set(j.templates.map((t) => t.type))];
    const order = ['community', 'project', 'resource', 'verification', 'nextstep'];
    types.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    $('t-type').insertAdjacentHTML('beforeend', types.map((t) => `<button type="button" data-t="${t}" aria-pressed="false">${typeName(t)}</button>`).join(''));
    const domains = [...new Set(j.templates.flatMap((t) => t.domains || []))].sort();
    $('t-domain').insertAdjacentHTML('beforeend', domains.map((d) => `<option value="${SZ.esc(d)}">${SZ.esc(d)}</option>`).join(''));
    bind(); render();
    if (wanted) {
      open(wanted, { push: false }).then((ok) => { if (!ok) { state.q = wanted.replace(/-/g, ' '); $('t-q').value = state.q; render(); } });
    }
  }).catch(() => { $('t-count').textContent = 'Templates did not load. Reload the page to try again.'; });
})();
