/* skillzeb.io — skill explorer */
(function () {
  'use strict';
  const SZ = window.skillzeb;
  const $ = (id) => document.getElementById(id);
  const PAGE = 60;

  const state = { q: '', domains: new Set(), levelMin: 0, levelMax: 20, capacity: '', source: '', open: '', shown: PAGE };
  let data = null; let domainSlugs = new Map(); let sourceSlugs = new Map(); let results = []; let timer = 0;

  // ── URL state: #q=&d=slug,slug&l=11-14&c=C&s=slug&szi=uuid ──────────────
  function readHash() {
    let h = decodeURIComponent(location.hash.replace(/^#/, ''));
    const qs = new URLSearchParams(location.search);
    Object.assign(state, { q: '', domains: new Set(), levelMin: 0, levelMax: 20, capacity: '', source: '', open: '', shown: PAGE });
    if (qs.get('q') && !h) h = `q=${qs.get('q')}`;
    if (!h) return;
    if (/^domain:/i.test(h)) { // legacy: #domain:arts
      const d = SZ.slug(h.replace(/^domain:/i, '').replace(/-/g, ' ')); state.domains.add(d); return;
    }
    if (!/(^|&)(q|d|l|c|s|szi)=/.test(h)) { // legacy: #anything is a search
      if (SZ.UUID.test(h)) state.open = h.toLowerCase();
      state.q = h; return;
    }
    const p = new URLSearchParams(h);
    state.q = p.get('q') || '';
    (p.get('d') || '').split(',').filter(Boolean).forEach((d) => state.domains.add(d));
    const l = (p.get('l') || '').match(/^(\d+)-(\d+)$/);
    if (l) { state.levelMin = Math.min(+l[1], 20); state.levelMax = Math.min(+l[2], 20); }
    state.capacity = /^[ACKN]$/.test(p.get('c') || '') ? p.get('c') : '';
    state.source = p.get('s') || '';
    if (SZ.UUID.test(p.get('szi') || '')) { state.open = p.get('szi').toLowerCase(); if (!state.q) state.q = state.open; }
  }
  function writeHash() {
    const p = new URLSearchParams();
    if (state.q && state.q !== state.open) p.set('q', state.q);
    if (state.domains.size) p.set('d', [...state.domains].join(','));
    if (state.levelMin > 0 || state.levelMax < 20) p.set('l', `${state.levelMin}-${state.levelMax}`);
    if (state.capacity) p.set('c', state.capacity);
    if (state.source) p.set('s', state.source);
    if (state.open) p.set('szi', state.open);
    const h = p.toString().replace(/%2C/g, ',');
    const url = `${location.pathname}${h ? `#${h}` : ''}`;
    if (url !== location.pathname + location.hash) history.replaceState(null, '', url);
  }

  // ── controls ─────────────────────────────────────────────────────────────
  function buildControls() {
    const opts = Array.from({ length: 21 }, (_, n) => `<option value="${n}">${n}</option>`).join('');
    $('lvl-min').innerHTML = opts; $('lvl-max').innerHTML = opts;
    $('phases').innerHTML = SZ.PHASES.map((p) => `<button type="button" class="chip" data-min="${p.min}" data-max="${p.max}" aria-pressed="false">${p.name} <span class="n">${p.min === p.max ? p.min : `${p.min}–${p.max}`}</span></button>`).join('');
    $('source').innerHTML = '<option value="">Any source</option>' + data.sources.map((s) => `<option value="${SZ.slug(s)}">${SZ.esc(s)}</option>`).join('');
  }
  function syncControls() {
    $('q').value = state.q === state.open && state.open ? state.q : state.q;
    $('lvl-min').value = state.levelMin; $('lvl-max').value = state.levelMax;
    $('phases').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.min === state.levelMin && +b.dataset.max === state.levelMax)));
    $('capacity').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.c === state.capacity)));
    $('source').value = state.source;
  }

  function query(withDomains) {
    return {
      q: state.q,
      domains: withDomains ? [...state.domains].map((s) => domainSlugs.get(s)).filter(Boolean) : [],
      levelMin: state.levelMin, levelMax: state.levelMax, capacity: state.capacity,
      source: state.source ? sourceSlugs.get(state.source) : '',
    };
  }

  function renderDomains(base) {
    const counts = new Map();
    for (const s of base) counts.set(s.di, (counts.get(s.di) || 0) + 1);
    const f = SZ.norm($('domain-filter').value.trim());
    const items = data.domains.map((name, i) => ({ name, i, slug: SZ.slug(name), n: counts.get(i) || 0 }))
      .filter((d) => !f || SZ.norm(d.name).includes(f))
      .sort((a, b) => (state.domains.has(b.slug) - state.domains.has(a.slug)) || (b.n > 0) - (a.n > 0) || a.name.localeCompare(b.name));
    $('domains').innerHTML = items.map((d) => `<li><label class="${d.n ? '' : 'zero'}"><input type="checkbox" value="${d.slug}" ${state.domains.has(d.slug) ? 'checked' : ''}><span>${SZ.esc(d.name)}</span><span class="n">${SZ.fmt(d.n)}</span></label></li>`).join('')
      || '<li class="muted" style="padding:.75rem 0">No domain by that name.</li>';
  }

  function renderActive() {
    const chips = [];
    for (const d of state.domains) chips.push(`<button type="button" class="chip" data-remove="d:${d}">${SZ.esc(domainSlugs.get(d) || d)}</button>`);
    if (state.levelMin > 0 || state.levelMax < 20) chips.push(`<button type="button" class="chip" data-remove="l">Levels ${state.levelMin}–${state.levelMax}</button>`);
    if (state.capacity) chips.push(`<button type="button" class="chip" data-remove="c">${SZ.CAPS[state.capacity]}</button>`);
    if (state.source) chips.push(`<button type="button" class="chip" data-remove="s">${SZ.esc(sourceSlugs.get(state.source) || state.source)}</button>`);
    if (chips.length > 1) chips.push('<button type="button" class="chip" data-remove="all" style="background:transparent;text-decoration:underline">Clear all</button>');
    $('active').innerHTML = chips.join('');
  }

  const cell = (k, v, cls = '') => `<div class="${cls}"><div class="k">${k}</div><div class="v ${cls.includes('mono') ? 'mono' : ''}">${v}</div></div>`;
  function detail(s) {
    return `<div class="skill-detail" id="d-${s.szi}">
      <div class="anatomy-grid">
        ${cell('Level', `${s.level}, ${SZ.esc(SZ.LEVEL_TYPICAL[s.level] || '')}<br><span class="muted">${SZ.phase(s.level)}</span>`)}
        ${cell('Capacity', `${SZ.CAPS[s.capacity] || s.capacity}<br><span class="muted">${SZ.esc(SZ.CAP_DESC[s.capacity] || '')}</span>`)}
        ${cell('Domain', SZ.esc(s.domain))}
        ${cell('Source', SZ.esc(s.source))}
        ${cell('Code', `<span class="mono">${SZ.esc(s.code)}</span>`)}
        ${cell('URI', `<span class="mono">${SZ.esc(s.uri)}</span>`)}
        ${s.notes ? cell('Notes', SZ.esc(s.notes), 'wide') : ''}
        ${cell('SZI — cite this', `<span class="mono">${s.szi}</span>`, 'wide')}
        ${cell('On-chain asset name', `<span class="mono" style="font-size:.8rem">${SZ.onchainAssetName(s.szi)}</span>`, 'wide')}
      </div>
      <div class="btn-row">
        <button class="btn btn--small" type="button" data-act="copy-szi" data-szi="${s.szi}">Copy SZI</button>
        <button class="btn btn--small btn--ghost" type="button" data-act="preview-md" data-szi="${s.szi}" aria-expanded="false">Preview SKILL.md</button>
        <button class="btn btn--small btn--ghost" type="button" data-act="download-md" data-szi="${s.szi}">Download SKILL.md</button>
        <button class="btn btn--small btn--ghost" type="button" data-act="json" data-szi="${s.szi}" aria-expanded="false">JSON</button>
        <button class="btn btn--small btn--ghost" type="button" data-act="related" data-code="${SZ.esc(s.code)}">Other capacities</button>
      </div>
      <div class="term" hidden><div class="term-bar"><span class="dot"></span><span class="grow"></span><button class="btn btn--small btn--signal" type="button" data-act="copy-term">Copy</button></div><pre></pre></div>
    </div>`;
  }

  function rowHTML(s, toks) {
    const open = state.open === s.szi;
    return `<li class="skill-row" data-szi="${s.szi}" data-open="${open}">
      <button type="button" aria-expanded="${open}" aria-controls="d-${s.szi}">
        <span class="cap" data-c="${s.capacity}" title="${SZ.CAPS[s.capacity] || ''}">${s.capacity}</span>
        <span style="min-width:0"><span class="s-name">${SZ.highlight(s.name, toks)}</span><span class="s-meta">${SZ.esc(s.domain)} <span class="mono" style="margin-left:.6rem">${SZ.esc(s.code)}</span></span></span>
        <span class="s-right"><span class="lvl" title="Level ${s.level}: ${SZ.esc(SZ.LEVEL_TYPICAL[s.level] || '')}">L${s.level}</span></span>
      </button>
      ${open ? detail(s) : ''}
    </li>`;
  }

  function renderResults() {
    const toks = SZ.tokens(state.q === state.open ? '' : state.q);
    const list = results.slice(0, state.shown);
    $('results').innerHTML = list.map((s) => rowHTML(s, toks)).join('');
    const n = results.length;
    $('count').innerHTML = n
      ? `${SZ.fmt(n)} ${n === 1 ? 'skill' : 'skills'} <small>${SZ.esc(SZ.describeFilters({ ...query(true), q: state.q === state.open ? '' : state.q }) || 'in the whole set')}</small>`
      : 'No skills match';
    $('more').innerHTML = n > state.shown
      ? `<button class="btn btn--ghost" type="button" id="show-more">Show ${SZ.fmt(Math.min(PAGE, n - state.shown))} more</button> <span class="muted" style="margin-left:.75rem">${SZ.fmt(state.shown)} of ${SZ.fmt(n)} shown</span>`
      : '';
    if (!n) $('results').innerHTML = `<li class="empty"><h3>Nothing matches that combination.</h3><p>Try fewer words, widen the level range or clear a filter. Still missing? <a href="https://forms.gle/qMPECWSMTp3tLfqh8">Request the skill</a>.</p><button class="btn btn--ghost" type="button" data-remove="all">Clear all filters</button></li>`;
    $('export-csv').disabled = !n; $('export-pack').disabled = !n;
  }

  function update({ keepShown = false } = {}) {
    if (!data) return;
    if (!keepShown) state.shown = PAGE;
    const base = SZ.search(data, query(false));
    renderDomains(base);
    const ds = new Set([...state.domains].map((s) => domainSlugs.get(s)).filter(Boolean));
    results = ds.size ? base.filter((s) => ds.has(s.domain)) : base;
    if (state.open) {
      const i = results.findIndex((s) => s.szi === state.open);
      if (i >= state.shown) state.shown = i + 1;
    }
    syncControls(); renderActive(); renderResults(); writeHash();
    $('facets-done').textContent = `Show ${SZ.fmt(results.length)} ${results.length === 1 ? 'skill' : 'skills'}`;
  }

  // ── events ──────────────────────────────────────────────────────────────
  function bind() {
    $('q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { state.q = $('q').value.trim(); state.open = ''; update(); }, 120); });
    $('search-form').addEventListener('submit', (e) => { e.preventDefault(); state.q = $('q').value.trim(); update(); });
    $('domain-filter').addEventListener('input', () => renderDomains(SZ.search(data, query(false))));
    $('domains').addEventListener('change', (e) => { const v = e.target.value; e.target.checked ? state.domains.add(v) : state.domains.delete(v); update(); });
    $('lvl-min').addEventListener('change', () => { state.levelMin = +$('lvl-min').value; if (state.levelMax < state.levelMin) state.levelMax = state.levelMin; update(); });
    $('lvl-max').addEventListener('change', () => { state.levelMax = +$('lvl-max').value; if (state.levelMin > state.levelMax) state.levelMin = state.levelMax; update(); });
    $('phases').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const on = b.getAttribute('aria-pressed') === 'true';
      state.levelMin = on ? 0 : +b.dataset.min; state.levelMax = on ? 20 : +b.dataset.max; update();
    });
    $('capacity').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; state.capacity = b.dataset.c; update(); });
    $('source').addEventListener('change', () => { state.source = $('source').value; update(); });
    document.querySelectorAll('[data-reset]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.reset === 'level') { state.levelMin = 0; state.levelMax = 20; } else { state.domains.clear(); $('domain-filter').value = ''; }
      update();
    }));
    $('facets-toggle').addEventListener('click', () => {
      const f = $('facets'); const open = f.dataset.open !== 'true';
      f.dataset.open = String(open); $('facets-toggle').setAttribute('aria-expanded', String(open));
    });
    $('facets-done').addEventListener('click', () => { $('facets').dataset.open = 'false'; $('facets-toggle').setAttribute('aria-expanded', 'false'); $('q').scrollIntoView({ block: 'center' }); });
    document.addEventListener('click', onClick);
    $('export-csv').addEventListener('click', () => SZ.download(`skillzeb-skills-${new Date().toISOString().slice(0, 10)}.csv`, SZ.toCSV(results), 'text/csv;charset=utf-8'));
    $('export-pack').addEventListener('click', () => {
      const pack = SZ.packToFiles(results, { ...query(true), q: state.q === state.open ? '' : state.q });
      SZ.download(`${pack.name}.zip`, SZ.zip(pack.files));
      SZ.toast(`Downloaded ${pack.name}.zip — ${SZ.fmt(results.length)} skills`);
    });
    $('copy-link').addEventListener('click', () => SZ.copy(location.href, 'Link copied'));
    window.addEventListener('hashchange', () => { readHash(); update(); });
  }

  function onClick(e) {
    const rm = e.target.closest('[data-remove]');
    if (rm) {
      const v = rm.dataset.remove;
      if (v === 'all') { Object.assign(state, { q: '', levelMin: 0, levelMax: 20, capacity: '', source: '', open: '' }); state.domains.clear(); }
      else if (v.startsWith('d:')) state.domains.delete(v.slice(2));
      else if (v === 'l') { state.levelMin = 0; state.levelMax = 20; }
      else if (v === 'c') state.capacity = ''; else if (v === 's') state.source = '';
      update(); return;
    }
    if (e.target.closest('#show-more')) { state.shown += PAGE; update({ keepShown: true }); return; }
    const rowBtn = e.target.closest('.skill-row > button');
    if (rowBtn) {
      const li = rowBtn.parentElement; const szi = li.dataset.szi;
      state.open = state.open === szi ? '' : szi;
      document.querySelectorAll('.skill-row[data-open="true"]').forEach((r) => { if (r !== li) { r.dataset.open = 'false'; r.querySelector('button').setAttribute('aria-expanded', 'false'); r.querySelector('.skill-detail')?.remove(); } });
      const open = state.open === szi;
      li.dataset.open = String(open); rowBtn.setAttribute('aria-expanded', String(open));
      if (open) li.insertAdjacentHTML('beforeend', detail(data.bySzi.get(szi))); else li.querySelector('.skill-detail')?.remove();
      writeHash(); return;
    }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const s = act.dataset.szi ? data.bySzi.get(act.dataset.szi) : null;
    const box = act.closest('.skill-detail');
    const term = box && box.querySelector('.term');
    const showTerm = (title, text, btn) => {
      const same = !term.hidden && term.dataset.kind === btn.dataset.act;
      box.querySelectorAll('[aria-expanded]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
      if (same) { term.hidden = true; return; }
      term.hidden = false; term.dataset.kind = btn.dataset.act; btn.setAttribute('aria-expanded', 'true');
      term.querySelector('.grow').textContent = title; term.querySelector('pre').textContent = text;
    };
    switch (act.dataset.act) {
      case 'copy-szi': SZ.copy(s.szi, 'SZI copied'); break;
      case 'preview-md': { const md = SZ.skillToSkillMd(s); showTerm(`${md.name}/SKILL.md`, md.text, act); break; }
      case 'download-md': { const md = SZ.skillToSkillMd(s); SZ.download(`${md.name}.zip`, SZ.zip([{ path: `${md.name}/SKILL.md`, data: md.text }])); SZ.toast(`Downloaded ${md.name}.zip`); break; }
      case 'json': showTerm(`/api/v1/szi/${s.szi.slice(0, 2)}.json`, JSON.stringify({ ...SZ.publicSkill(s), onchainAssetName: SZ.onchainAssetName(s.szi) }, null, 2), act); break;
      case 'related': Object.assign(state, { q: act.dataset.code, open: '', capacity: '', levelMin: 0, levelMax: 20 }); state.domains.clear(); update(); window.scrollTo({ top: $('q').getBoundingClientRect().top + scrollY - 120 }); break;
      case 'copy-term': SZ.copy(term.querySelector('pre').textContent); break;
      default:
    }
  }

  // ── start ───────────────────────────────────────────────────────────────
  readHash();
  $('q').value = state.q;
  SZ.load().then((d) => {
    data = d;
    domainSlugs = new Map(d.domains.map((n) => [SZ.slug(n), n]));
    sourceSlugs = new Map(d.sources.map((n) => [SZ.slug(n), n]));
    $('loading').remove();
    buildControls(); bind(); update();
    if (state.open) setTimeout(() => document.querySelector(`.skill-row[data-szi="${state.open}"]`)?.scrollIntoView({ block: 'center' }), 50);
  }).catch(() => {
    $('loading').remove();
    $('count').textContent = 'The skill set did not load.';
    $('results').innerHTML = '<li class="empty"><h3>Could not load the skills.</h3><p>Check your connection and reload the page. The data is also on <a href="https://github.com/selfdriven-octo/skillzeb/tree/main/schemas">GitHub</a>.</p></li>';
  });
})();
