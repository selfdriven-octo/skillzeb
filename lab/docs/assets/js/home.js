/* skillzeb.io — homepage: live search over the stripes */
(function () {
  'use strict';
  const SZ = window.skillzeb;
  const input = document.getElementById('hero-q');
  const list = document.getElementById('hero-results');
  const status = document.getElementById('hero-status');
  const zebra = document.querySelector('.zebra');
  let data = null; let timer = 0; let loading = false;

  // Motion: the stripes run for 8 seconds after the page loads, then hold
  // still. Typing in the search box starts them again until 8 seconds after
  // the last key press. Pausing keeps their position, so nothing jumps.
  const RUN_MS = 8000; let motionTimer = 0;
  function runStripes() {
    zebra.classList.remove('paused');
    clearTimeout(motionTimer);
    motionTimer = setTimeout(() => zebra.classList.add('paused'), RUN_MS);
  }
  runStripes();

  async function ensureData() {
    if (data) return data;
    if (!loading) { loading = true; status.textContent = 'Loading the skill set…'; }
    try { data = await SZ.load(); status.textContent = ''; }
    catch { status.textContent = 'The skill set did not load. Check your connection and try again.'; }
    return data;
  }

  // The stripes re-draw themselves from the matching skills, so the zebra
  // becomes a picture of the search. Clearing the box restores the original.
  const tracks = Array.from(document.querySelectorAll('.stripe-track'));
  const original = tracks.map((t) => t.innerHTML);
  const shortName = (n) => n.replace(/\s*\[?\d{1,2}-[ACKN]\]?\s*$/, '').trim();
  function restoreStripes() {
    if (!zebra.classList.contains('restriped')) return;
    tracks.forEach((t, i) => { t.innerHTML = original[i]; });
    zebra.classList.remove('restriped', 'searching');
  }
  function restripe(results, toks) {
    if (!results.length) { restoreStripes(); zebra.classList.add('searching'); return; }
    const names = [...new Set(results.map((s) => shortName(s.name)))];
    tracks.forEach((t, i) => {
      const row = [];
      for (let j = 0; j < Math.max(8, Math.min(names.length, 18)); j++) row.push(names[(i * 5 + j) % names.length]);
      const html = row.map((n) => `<span>${SZ.highlight(n, toks).replace(/<mark>/g, '<b class="m">').replace(/<\/mark>/g, '</b>')}</span>`).join('');
      t.innerHTML = html + html;
    });
    zebra.classList.remove('searching');
    zebra.classList.add('restriped');
  }

  async function run() {
    const q = input.value.trim();
    const toks = SZ.tokens(q);
    if (q.length < 2) { list.innerHTML = ''; status.textContent = 'Try curiosity, welding or espresso.'; restoreStripes(); zebra.classList.remove('searching'); return; }
    const d = await ensureData(); if (!d || input.value.trim() !== q) return;
    const all = SZ.search(d, { q });
    const top = all.slice(0, 7);
    restripe(all.slice(0, 120), toks);
    list.innerHTML = top.map((s) => `<li><a href="/skillset-explorer/#szi=${s.szi}">
      <span class="cap" data-c="${s.capacity}" title="${SZ.CAPS[s.capacity] || ''}">${s.capacity}</span>
      <span><span class="r-name">${SZ.highlight(s.name, toks)}</span><span class="r-meta"><br>${SZ.esc(s.domain)}</span></span>
      <span class="lvl" title="Level ${s.level}">L${s.level}</span></a></li>`).join('');
    status.innerHTML = all.length
      ? `${SZ.fmt(all.length)} ${all.length === 1 ? 'skill matches' : 'skills match'}. <a href="/skillset-explorer/#q=${encodeURIComponent(q)}">See ${all.length > 7 ? 'all' : 'them'} in the explorer</a>`
      : `No skills match “${SZ.esc(q)}”. Try a shorter word, or <a href="https://forms.gle/qMPECWSMTp3tLfqh8">request the skill</a>.`;
  }

  if (input) {
    input.addEventListener('focus', ensureData, { once: true });
    input.addEventListener('input', () => { runStripes(); clearTimeout(timer); timer = setTimeout(run, 110); });
    document.getElementById('hero-search').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = input.value.trim();
      location.href = `/skillset-explorer/${q ? `#q=${encodeURIComponent(q)}` : ''}`;
    });
  }

  const btn = document.getElementById('anatomy-skillmd');
  if (btn) btn.addEventListener('click', async () => {
    btn.disabled = true; const label = btn.textContent; btn.textContent = 'Preparing…';
    try {
      const d = await SZ.load();
      const s = d.bySzi.get(document.getElementById('anatomy').dataset.szi);
      const md = SZ.skillToSkillMd(s);
      SZ.download(`${md.name}.zip`, SZ.zip([{ path: `${md.name}/SKILL.md`, data: md.text }]));
      SZ.toast(`Downloaded ${md.name}.zip`);
    } catch { SZ.toast('Could not build the SKILL.md — try again'); }
    btn.disabled = false; btn.textContent = label;
  });
})();
