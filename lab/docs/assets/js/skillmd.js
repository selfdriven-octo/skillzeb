/* skillzeb.io — SKILL.md checker, tagger and gallery */
(function () {
  'use strict';
  const SZ = window.skillzeb;
  const $ = (id) => document.getElementById(id);
  const SAMPLE = `---
name: claims-triage
description: Triage new insurance claims — check the policy covers the loss, list missing evidence and flag signs of fraud. Use when a new claim arrives or a claimant sends more documents.
---

# Claims triage

## Steps
1. Read the claim and the policy schedule.
2. Confirm the loss is covered; note any exclusions that apply.
3. List the evidence still needed and draft a request to the claimant.
4. Flag fraud indicators for a human adjuster. Never decline a claim yourself.
`;
  let gallery = []; let exampleIdx = 0;

  const input = $('md-in');
  input.value = SAMPLE;

  function bodyHeadings(text) {
    return (SZ.parseSkillMd(text).body || '').split('\n').filter((l) => /^#{1,3}\s/.test(l)).map((l) => l.replace(/^#+\s*/, '')).join(' ');
  }

  async function check() {
    const v = SZ.validateSkillMd(input.value, $('md-folder').value.trim() || null);
    const items = v.issues.slice();
    if (v.szis && v.szis.length) {
      try {
        const data = await SZ.load();
        for (const id of v.szis) {
          const s = data.bySzi.get(id.toLowerCase());
          items.push(s ? { level: 'ok', msg: `skillzeb-szi ${id.slice(0, 8)}… is “${s.name}” (${s.domain}, level ${s.level}, ${SZ.CAPS[s.capacity]}).` }
            : SZ.UUID.test(id) ? { level: 'error', msg: `skillzeb-szi ${id} is not in the skill set.` } : null);
        }
      } catch { items.push({ level: 'warn', msg: 'Could not load the skill set to confirm the SZIs.' }); }
    } else if (v.ok) {
      items.push({ level: 'warn', msg: 'No skillzeb-szi in metadata yet. Use Suggest skillzeb skills to add some.' });
    }
    const errors = items.filter((i) => i && i.level === 'error').length;
    $('md-summary').textContent = errors ? `${errors} ${errors === 1 ? 'problem' : 'problems'} to fix before this is a valid Agent Skill.` : 'This is a valid Agent Skill.';
    $('md-issues').innerHTML = items.filter(Boolean).map((i) => `<li class="${i.level === 'error' ? '' : i.level}">${SZ.esc(i.msg)}</li>`).join('');
    return v;
  }

  async function suggest() {
    const v = SZ.parseSkillMd(input.value);
    const text = [v.fm && v.fm.name ? String(v.fm.name).replace(/-/g, ' ') : '', v.fm && typeof v.fm.description === 'string' ? v.fm.description : '', bodyHeadings(input.value)].join(' ');
    $('md-suggest-box').hidden = false;
    $('md-suggestions').innerHTML = '<li class="muted" style="padding:.75rem 0">Loading the skill set…</li>';
    const data = await SZ.load();
    const existing = new Set((v.fm && v.fm.metadata && typeof v.fm.metadata['skillzeb-szi'] === 'string' ? v.fm.metadata['skillzeb-szi'] : '').split(/[\s,]+/).filter(Boolean).map((x) => x.toLowerCase()));
    const list = SZ.suggest(data, text, { limit: 20 });
    const extra = [...existing].map((id) => data.bySzi.get(id)).filter((s) => s && !list.includes(s));
    const all = [...extra, ...list];
    $('md-suggestions').innerHTML = all.length
      ? all.map((s) => `<li><label><input type="checkbox" value="${s.szi}" ${existing.has(s.szi) ? 'checked' : ''}><span>${SZ.esc(s.name)}<small>${SZ.esc(s.domain)}, level ${s.level}</small></span><span class="cap" data-c="${s.capacity}">${s.capacity}</span></label></li>`).join('')
      : '<li class="muted" style="padding:.75rem 0">No close matches. Add more detail to the description, or search the <a href="/skillset-explorer/">explorer</a>.</li>';
    syncApply();
  }
  function syncApply() { $('md-apply').disabled = !$('md-suggestions').querySelector('input:checked'); }

  function apply() {
    const ids = [...$('md-suggestions').querySelectorAll('input:checked')].map((i) => i.value);
    input.value = SZ.setSkillMdMetadata(input.value, { 'skillzeb-szi': ids.join(','), 'skillzeb-set': SZ.SET_VERSION });
    SZ.toast(`Added ${ids.length} ${ids.length === 1 ? 'skill' : 'skills'} to metadata`);
    check();
  }

  async function loadExample(item) {
    const pick = item || gallery[exampleIdx++ % Math.max(gallery.length, 1)];
    if (!pick) { input.value = SAMPLE; $('md-folder').value = ''; return check(); }
    try {
      const r = await fetch(pick.raw); if (!r.ok) throw new Error(r.status);
      input.value = (await r.text()).replace(/^﻿/, '');
      $('md-folder').value = pick.folder;
      $('md-suggest-box').hidden = true;
      await check();
      document.getElementById('check').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch { SZ.toast('Could not fetch that SKILL.md from GitHub'); }
  }

  function renderGallery() {
    $('gallery').innerHTML = gallery.map((g, i) => `<li>
      <div>
        <h4>${SZ.esc(g.name)}</h4>
        <p>${g.description ? SZ.esc(g.description.length > 260 ? `${g.description.slice(0, 257)}…` : g.description) : '<em>No description yet, so agents cannot tell when to use it.</em>'}</p>
        <div class="btn-row" style="margin-top:.6rem;gap:.5rem">
          <span class="tag">${SZ.esc(g.intelligence)}</span>
          <span class="tag" style="background:${g.valid ? 'var(--signal-wash)' : 'rgba(255,111,138,.18)'}">${g.valid ? 'Meets the spec' : SZ.esc(g.issues.join(', '))}</span>
        </div>
      </div>
      <div class="btn-row" style="justify-content:flex-end">
        <button class="btn btn--small" type="button" data-g="${i}">Check and tag</button>
        <a class="btn btn--small btn--ghost" href="${SZ.esc(g.github)}">GitHub</a>
      </div></li>`).join('');
  }

  $('md-check').addEventListener('click', check);
  $('md-suggest').addEventListener('click', suggest);
  $('md-load').addEventListener('click', () => loadExample());
  $('md-apply').addEventListener('click', apply);
  $('md-suggestions').addEventListener('change', syncApply);
  $('md-copy').addEventListener('click', () => SZ.copy(input.value, 'SKILL.md copied'));
  $('md-download').addEventListener('click', () => {
    const v = SZ.parseSkillMd(input.value);
    const name = (v.fm && typeof v.fm.name === 'string' && v.fm.name) || 'my-skill';
    SZ.download(`${name}.zip`, SZ.zip([{ path: `${name}/SKILL.md`, data: input.value }]));
  });
  $('gallery').addEventListener('click', (e) => { const b = e.target.closest('[data-g]'); if (b) loadExample(gallery[+b.dataset.g]); });

  SZ.getJSON(`${SZ.API}/skill-md.json`).then((j) => { gallery = j.skills; renderGallery(); })
    .catch(() => { $('gallery').innerHTML = '<li>Could not load the list. Browse <a href="https://github.com/selfdriven-octo/skillzeb/tree/main/skills">skills on GitHub</a>.</li>'; });
  check();
})();
