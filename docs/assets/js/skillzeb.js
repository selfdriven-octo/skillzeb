/* skillzeb.io core — data, search, SKILL.md, zip, WebMCP tools.
   No dependencies. Exposed as window.skillzeb for pages, people and agents. */
(function () {
  'use strict';

  const API = '/api/v1';
  const SITE = 'https://www.skillzeb.io';
  const REPO = 'selfdriven-octo/skillzeb';
  const RAW_SET = `https://raw.githubusercontent.com/${REPO}/main/schemas/skillzeb.skills.set-1.0.0.json`;
  const SET_VERSION = '1.0.0';

  const CAPS = { A: 'Aware', C: 'Capable', K: 'Knowledgeable', N: 'Natural' };
  const CAP_DESC = {
    A: 'Is aware of the skill, but has no capacity for it yet.',
    C: 'Has a demonstrable understanding of the skill.',
    K: 'Is knowledgeable about the skill — a specialist, built on effort (cognitive).',
    N: 'Is a natural at the skill, performing it with little cognitive effort (limbic).',
  };
  const CAP_ASSESS = {
    A: ['Can the subject say what the skill is, and recognise when it is being used?',
      'A short explanation, a reflection, or spotting the skill in someone else\'s work.'],
    C: ['Can the subject demonstrate the skill to the standard expected at this level?',
      'A work sample, an observed task, a project artefact or an assessment result.'],
    K: ['Can the subject explain why it works, adapt it to new situations and teach it?',
      'Documented reasoning, teaching or mentoring others, a body of work over time.'],
    N: ['Does the subject perform the skill fluently and unprompted, across varied real settings?',
      'A sustained record of performance, peer testimony, observation in unplanned situations.'],
  };
  const LEVEL_TYPICAL = ['No level as such — done or not done', 'Preschool / kindergarten', 'Year 1/2', 'Year 3/4', 'Year 5/6',
    'Year 7', 'Year 8', 'Year 9', 'Year 10', 'Year 11', 'Year 12', 'Certificate I', 'Certificate II', 'Certificate III',
    'Certificate IV', 'Diploma', 'Associate degree, advanced diploma', 'Bachelor degree',
    'Graduate diploma or certificate, bachelor honours', 'Masters degree', 'Doctoral degree'];
  const phase = (n) => (n === 0 ? 'Universal' : n <= 4 ? 'Introduction to learning' : n <= 10 ? 'Consolidation' : 'Focused');
  const PHASES = [
    { id: 'universal', name: 'Universal', min: 0, max: 0 },
    { id: 'intro', name: 'Introduction', min: 1, max: 4 },
    { id: 'consolidation', name: 'Consolidation', min: 5, max: 10 },
    { id: 'focused', name: 'Focused', min: 11, max: 20 },
  ];

  // ── small helpers ─────────────────────────────────────────────────────────
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  const slug = (s) => norm(s).replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const fmt = (n) => Number(n).toLocaleString('en-AU');
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const onchainAssetName = (szi) => Array.from(String(szi).replace(/-/g, '')).map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  const levelLabel = (n) => `Level ${n} — ${LEVEL_TYPICAL[n] || ''}`;

  function toast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2400);
  }
  async function copy(text, label = 'Copied') {
    try { await navigator.clipboard.writeText(text); toast(label); return true; }
    catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch {}
      ta.remove(); toast(ok ? label : 'Copy blocked by the browser — select the text instead'); return ok;
    }
  }
  function download(filename, data, type = 'text/plain;charset=utf-8') {
    const blob = data instanceof Blob ? data : new Blob([data], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function highlight(text, toks) {
    let html = esc(text);
    if (!toks || !toks.length) return html;
    const parts = toks.filter((t) => t.length > 1).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!parts.length) return html;
    return html.replace(new RegExp(`(${parts.join('|')})`, 'gi'), '<mark>$1</mark>');
  }
  const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const toCSV = (skills) => ['szi,name,domain,level,capacity,source,code,uri,notes']
    .concat(skills.map((s) => [s.szi, s.name, s.domain, s.level, s.capacity, s.source, s.code, s.uri, s.notes].map(csvCell).join(','))).join('\n') + '\n';

  // ── data ──────────────────────────────────────────────────────────────────
  let dataPromise = null;
  function shape(domains, sources, rows) {
    const skills = rows.map((r) => {
      const s = { name: r[0], di: r[1], domain: domains[r[1]], si: r[2], source: sources[r[2]], level: r[3], capacity: r[4], code: r[5], uri: r[6], szi: r[7], notes: r[8] || '' };
      s._n = norm(s.name);
      s._h = `${s._n} ${norm(s.notes)} ${s.code} ${s.uri} ${s.szi} ${norm(s.domain)}`;
      return s;
    });
    const bySzi = new Map(skills.map((s) => [s.szi.toLowerCase(), s]));
    return { domains, sources, skills, bySzi, version: SET_VERSION };
  }
  function fromRawSet(json) {
    const alias = { selfdriven: 'skillzeb', 'selfdriven PBL': 'skillzeb PBL' };
    const set = json.skillzeb.skills.set; const seen = new Set();
    const domains = []; const sources = []; const di = new Map(); const si = new Map(); const rows = [];
    for (const s of set) {
      if (seen.has(s.sdi)) continue; seen.add(s.sdi);
      const src = alias[s.source] || s.source;
      if (!di.has(s.domain)) { di.set(s.domain, domains.length); domains.push(s.domain); }
      if (!si.has(src)) { si.set(src, sources.length); sources.push(src); }
      rows.push([String(s.name).trim(), di.get(s.domain), si.get(src), parseInt(String(s.level).replace(/\D/g, ''), 10) || 0, s.capacity, s.code, s.uri, s.sdi, s.notes || '']);
    }
    rows.sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base' }));
    return shape(domains, sources, rows);
  }
  function load() {
    if (!dataPromise) {
      dataPromise = fetch(`${API}/skills.min.json`)
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then((j) => shape(j.domains, j.sources, j.rows))
        .catch(() => fetch(RAW_SET).then((r) => r.json()).then(fromRawSet));
      dataPromise.catch(() => { dataPromise = null; });
    }
    return dataPromise;
  }
  const jsonCache = new Map();
  function getJSON(path) {
    if (!jsonCache.has(path)) {
      const p = fetch(path).then((r) => { if (!r.ok) throw new Error(`${r.status} ${path}`); return r.text(); })
        .then((t) => JSON.parse(t.replace(/^﻿/, '')));
      p.catch(() => jsonCache.delete(path));
      jsonCache.set(path, p);
    }
    return jsonCache.get(path);
  }

  function tokens(q) { return norm(q).trim().split(/\s+/).filter(Boolean); }

  function search(data, opts = {}) {
    const q = String(opts.q ?? opts.query ?? '').trim();
    const toks = tokens(q);
    const dset = opts.domains && opts.domains.length ? new Set(opts.domains.map((d) => norm(d))) : null;
    const src = opts.source ? norm(opts.source) : '';
    const cap = opts.capacity ? String(opts.capacity).toUpperCase() : '';
    const lmin = Number.isFinite(+opts.levelMin) ? +opts.levelMin : 0;
    const lmax = Number.isFinite(+opts.levelMax) ? +opts.levelMax : 20;
    if (UUID.test(q)) { const s = data.bySzi.get(q.toLowerCase()); return s ? [s] : []; }
    const phrase = norm(q);
    const out = [];
    for (const s of data.skills) {
      if (dset && !dset.has(norm(s.domain))) continue;
      if (src && norm(s.source) !== src) continue;
      if (cap && s.capacity !== cap) continue;
      if (s.level < lmin || s.level > lmax) continue;
      let score = 0;
      if (toks.length) {
        let ok = true;
        for (const t of toks) { if (!s._h.includes(t)) { ok = false; break; } if (s._n.includes(t)) score += 1; }
        if (!ok) continue;
        if (s._n === phrase) score += 6; else if (s._n.startsWith(phrase)) score += 4; else if (s._n.includes(phrase)) score += 2;
      }
      out.push([score, s]);
    }
    if (toks.length) out.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name));
    const res = out.map((x) => x[1]);
    return opts.limit ? res.slice(0, opts.limit) : res;
  }

  const publicSkill = (s) => ({
    szi: s.szi, name: s.name, domain: s.domain, level: s.level, capacity: s.capacity, capacityName: CAPS[s.capacity],
    source: s.source, code: s.code, uri: s.uri, notes: s.notes, url: `${SITE}/skillset-explorer/#szi=${s.szi}`,
  });

  // ── SKILL.md (Agent Skills spec: agentskills.io/specification) ───────────
  const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const yq = (s) => JSON.stringify(String(s)); // JSON strings are valid YAML double-quoted scalars
  const clip = (s, n) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);
  function specName(prefix, text, suffix = '') {
    const room = 64 - prefix.length - (suffix ? suffix.length + 1 : 0) - 1;
    let core = slug(text).slice(0, Math.max(room, 1)).replace(/-+$/, '');
    let name = [prefix, core, suffix].filter(Boolean).join('-').replace(/-{2,}/g, '-').replace(/^-|-$/g, '');
    return name.slice(0, 64).replace(/-+$/, '');
  }
  const skillMdName = (s) => specName('skillzeb', s.name, s.szi.slice(0, 8).toLowerCase());

  function skillToSkillMd(s) {
    const name = skillMdName(s);
    const typical = LEVEL_TYPICAL[s.level] || '';
    const desc = clip(`${s.name} — a ${s.domain} skill at level ${s.level} (${typical}), capacity ${CAPS[s.capacity] || s.capacity}, from the skillzeb universal skill set (SZI ${s.szi}). Use when planning learning toward, assessing, evidencing or issuing a credential for "${s.name}", or when tagging people, work, templates or AI agents with this skill.`, 1024);
    const [ask, evidence] = CAP_ASSESS[s.capacity] || CAP_ASSESS.C;
    const lines = [
      '---',
      `name: ${name}`,
      `description: ${yq(desc)}`,
      'license: CC0-1.0',
      'metadata:',
      `  skillzeb-szi: ${yq(s.szi)}`,
      `  skillzeb-uri: ${yq(s.uri)}`,
      `  skillzeb-domain: ${yq(s.domain)}`,
      `  skillzeb-level: ${yq(String(s.level))}`,
      `  skillzeb-capacity: ${yq(s.capacity)}`,
      `  skillzeb-set: ${yq(SET_VERSION)}`,
      '---',
      '',
      `# ${s.name}`,
      '',
      `A skill from the [skillzeb universal skill set](${SITE}) — one shared vocabulary that people, learning communities and AI agents use to say what someone or something can do.`,
      '',
      '## The skill',
      '',
      '| Field | Value |',
      '|---|---|',
      `| SZI | \`${s.szi}\` |`,
      `| Domain | ${s.domain} |`,
      `| Level | ${s.level} — ${typical} (${phase(s.level)}) |`,
      `| Capacity | ${s.capacity} — ${CAPS[s.capacity]}: ${CAP_DESC[s.capacity] || ''} |`,
      `| Source | ${s.source} |`,
      `| Code / URI | \`${s.code}\` / \`${s.uri}\` |`,
      `| On-chain asset name | \`${onchainAssetName(s.szi)}\` |`,
      s.notes ? `| Source notes | ${s.notes.replace(/\|/g, '\\|')} |` : null,
      '',
      '## How to use this skill',
      '',
      `1. **Recognise it.** Match work, goals or role descriptions against "${s.name}" in the ${s.domain} domain. Level ${s.level} sets the expected depth: ${typical.toLowerCase()}.`,
      `2. **Assess at capacity ${s.capacity}.** ${ask}`,
      `3. **Ask for evidence.** ${evidence} When the subject is an AI agent, evidence is its outputs, logs and evaluations — accountability stays with whoever directs it.`,
      `4. **Record it by SZI.** Cite \`${s.szi}\` in credentials, template "skills gained/required" lists, or another SKILL.md's metadata, so every system means the same skill.`,
      '5. **Point to the next step.** Look up the same skill at other capacities or levels in the explorer to plan growth.',
      '',
      '## Reference it',
      '',
      'In a credential or record:',
      '',
      '```json',
      JSON.stringify({ skillzeb: { szi: s.szi, name: s.name, level: s.level, capacity: s.capacity, set: SET_VERSION } }, null, 2),
      '```',
      '',
      'In another SKILL.md:',
      '',
      '```yaml',
      'metadata:',
      `  skillzeb-szi: "${s.szi}"`,
      '```',
      '',
      '## Links',
      '',
      `- Explorer: ${SITE}/skillset-explorer/#szi=${s.szi}`,
      `- Record: ${SITE}${API}/szi/${s.szi.slice(0, 2).toLowerCase()}.json`,
      '- Licence: CC0 1.0 Universal (public domain). Use and share without limits.',
      '',
    ];
    return { name, text: lines.filter((l) => l !== null).join('\n') };
  }

  function describeFilters(f = {}) {
    const bits = [];
    if (f.q) bits.push(`matching "${f.q}"`);
    if (f.domains && f.domains.length) bits.push(`in ${f.domains.slice(0, 4).join(', ')}${f.domains.length > 4 ? ` and ${f.domains.length - 4} more domains` : ''}`);
    if (f.levelMin > 0 || (f.levelMax ?? 20) < 20) bits.push(`at levels ${f.levelMin ?? 0}–${f.levelMax ?? 20}`);
    if (f.capacity) bits.push(`capacity ${CAPS[f.capacity]}`);
    if (f.source) bits.push(`from ${f.source}`);
    return bits.join(', ');
  }

  function packToFiles(skills, filters = {}) {
    const label = filters.title || filters.q || (filters.domains && filters.domains.slice(0, 2).join(' ')) || 'skill set';
    const name = specName('skillzeb', label, 'skills').replace(/-skills-skills$/, '-skills');
    const scope = describeFilters(filters) || 'across the whole set';
    const domainsIn = [...new Set(skills.map((s) => s.domain))];
    const desc = clip(`Tag, match and assess people, work or AI agents against ${fmt(skills.length)} skills from the skillzeb universal skill set ${scope}. Use when a task mentions skills, competencies, credentials, learning plans, role profiles or capability gaps in ${domainsIn.slice(0, 5).join(', ')}${domainsIn.length > 5 ? ' and related domains' : ''}; always cite skills by their skillzeb SZI.`, 1024);
    const sample = skills.slice(0, 12).map((s) => `| \`${s.szi}\` | ${s.name.replace(/\|/g, '\\|')} | ${s.level} | ${s.capacity} |`);
    const md = [
      '---',
      `name: ${name}`,
      `description: ${yq(desc)}`,
      'license: CC0-1.0',
      'metadata:',
      `  skillzeb-set: ${yq(SET_VERSION)}`,
      `  skillzeb-count: ${yq(String(skills.length))}`,
      `  skillzeb-filter: ${yq(scope)}`,
      '---',
      '',
      `# skillzeb skills: ${label}`,
      '',
      `This skill carries ${fmt(skills.length)} skills from the skillzeb universal skill set (${scope}). Each skill has a stable identifier, the SZI, that people, learning systems and other agents share.`,
      '',
      '## When to use it',
      '',
      '- Tagging a task, project, template or credential with the skills it exercises',
      '- Matching a person or agent to work, or finding capability gaps',
      '- Drafting learning plans and role profiles that other systems can read',
      '',
      '## How to use it',
      '',
      '1. Load `references/skills.csv` (columns: szi, name, domain, level, capacity, source, code, uri, notes). `references/skills.json` holds the same records.',
      '2. Match on the skill name first, then the notes column (it often carries the original unit or course code).',
      '3. Choose the level that fits the depth required (0 universal; 1–4 introduction; 5–10 consolidation; 11–20 focused, e.g. 13 Certificate III, 17 bachelor degree, 20 doctorate).',
      '4. Choose the capacity: A aware, C capable (can demonstrate), K knowledgeable (can explain and teach), N natural (fluent with little effort).',
      '5. Report every skill with its SZI and name, for example `0688e6bf-… Abseil in easy to intermediate canyons (L14, C)`. Never invent an SZI — if nothing matches, say so and suggest the closest skills.',
      `6. For skills outside this pack, search ${SITE}/skillset-explorer/ or the API at ${SITE}${API}/index.json.`,
      '',
      '## A few of the skills',
      '',
      '| SZI | Name | Level | Capacity |',
      '|---|---|---|---|',
      ...sample,
      skills.length > 12 ? `\n…and ${fmt(skills.length - 12)} more in references/skills.csv.` : '',
      '',
      'Licence: CC0 1.0 Universal (public domain).',
      '',
    ].join('\n');
    return {
      name,
      files: [
        { path: `${name}/SKILL.md`, data: md },
        { path: `${name}/references/skills.csv`, data: toCSV(skills) },
        { path: `${name}/references/skills.json`, data: JSON.stringify({ set: SET_VERSION, license: 'CC0-1.0', filter: scope, skills: skills.map(publicSkill) }, null, 2) },
      ],
    };
  }

  function templateToSkillMd(def, extra = {}) {
    const listText = (arr, f) => (Array.isArray(arr) ? arr.map(f).filter(Boolean) : []);
    const title = def.title || def.name || 'Template';
    const name = specName('skillzeb-template', def.name || title);
    const summary = [def.summary, def.usage, def.description].find((x) => x && String(x).trim().length > 2) || title;
    const type = def.type || 'template';
    const gained = listText(def.skills?.gained, (s) => s.name && `- ${s.name}${s.sdi ? ` — SZI \`${s.sdi}\`` : ''}`);
    const required = listText(def.skills?.required, (s) => s.name && `- ${s.name}${s.sdi ? ` — SZI \`${s.sdi}\`` : ''}`);
    const sziList = [...listText(def.skills?.gained, (s) => s.sdi), ...listText(def.skills?.required, (s) => s.sdi)].filter((x) => UUID.test(x));
    const desc = clip(`${title}: ${String(summary).replace(/\s+/g, ' ').trim()} A skillzeb ${type} template. Use when guiding a learner, learning partner or agent through this ${type}, tracking its milestones, or recording the skills it grants.`, 1024);
    const out = ['---', `name: ${name}`, `description: ${yq(desc)}`, 'license: CC0-1.0', 'metadata:', `  skillzeb-template: ${yq(def.name || '')}`, `  skillzeb-template-type: ${yq(type)}`];
    if (extra.templateId) out.push(`  skillzeb-template-id: ${yq(extra.templateId)}`);
    if (sziList.length) out.push(`  skillzeb-szi: ${yq(sziList.join(','))}`);
    out.push('---', '', `# ${title}`, '');
    if (def.summary && def.summary.length > 2) out.push(def.summary, '');
    if (def.usage && def.usage.length > 2 && def.usage !== def.summary) out.push('## Usage', '', def.usage, '');
    if (def.description && def.description.length > 2 && def.description !== def.summary) out.push('## Description', '', def.description, '');
    const outcomes = listText(def.outcomes, (o) => o.description && o.description.length > 2 && `- ${o.by ? `**${o.by}:** ` : ''}${o.description}`);
    if (outcomes.length) out.push('## Outcomes', '', ...outcomes, '');
    const ms = Array.isArray(def.milestones) ? def.milestones : [];
    const msLines = [];
    ms.forEach((m, i) => {
      const head = m.subject || m.title || m.description;
      if (!head) return;
      msLines.push(`${i + 1}. **${head}**${m.description && m.description !== head ? ` — ${m.description}` : ''}`);
      listText(m.tasks, (t) => (t.subject || t.description) && `   - ${t.subject || t.description}${t.by ? ` (${t.by})` : ''}`).forEach((l) => msLines.push(l));
    });
    if (msLines.length) out.push('## Milestones', '', 'Work through these in order:', '', ...msLines, '');
    if (gained.length) out.push('## Skills gained', '', ...gained, '');
    if (required.length) out.push('## Skills required', '', ...required, '');
    if (Array.isArray(def.domains) && def.domains.length) out.push('## Domains', '', def.domains.join(', '), '');
    const links = [...listText(def.links, (l) => l.url && `- ${l.description && l.description.length > 1 ? `${l.description}: ` : ''}${l.url}`),
      ...listText(def.resources, (r) => r.url && `- ${r.subject || r.description || 'Resource'}: ${r.url}`)];
    if (def.url) links.unshift(`- ${def.urlCaption || 'Home'}: ${def.url}`);
    if (links.length) out.push('## Links', '', ...links, '');
    out.push('## Source', '', 'The original template JSON is in `references/template.json`.');
    if (extra.templateId) out.push(`Template ID (BLAKE2b-256 of the definition): \`${extra.templateId}\`.`);
    out.push(`Explorer: ${SITE}/template-explorer/#${def.name || ''}`, '', 'Licence: CC0 1.0 Universal unless the template states otherwise.', '');
    return { name, text: out.join('\n') };
  }

  // Minimal YAML front-matter reader for SKILL.md checks (key: value, quoted
  // scalars, folded/literal blocks, and one nested map for metadata).
  function parseSkillMd(text) {
    const src = String(text ?? '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    const m = src.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
    if (!m) return { ok: false, fm: {}, body: src, keys: [], error: 'No front matter: SKILL.md must start with a line of three dashes (---), the YAML fields, then another ---.' };
    const lines = m[1].split('\n');
    const fm = {}; const keys = [];
    const unquote = (v) => {
      v = v.trim();
      if (v.startsWith('"')) { try { return JSON.parse(v); } catch { return v.slice(1, -1); } }
      if (v.startsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
      return v.replace(/\s+#.*$/, '');
    };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim() || line.trim().startsWith('#')) continue;
      const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (!kv) continue;
      const key = kv[1]; let val = kv[2]; keys.push(key);
      if (/^[>|][+-]?$/.test(val.trim())) {
        const folded = val.trim().startsWith('>'); const buf = [];
        while (i + 1 < lines.length && (/^\s+/.test(lines[i + 1]) || !lines[i + 1].trim())) buf.push(lines[++i].trim());
        fm[key] = folded ? buf.join(' ').replace(/\s+/g, ' ').trim() : buf.join('\n').trim();
      } else if (val.trim() === '') {
        const map = {}; const list = []; let nested = false;
        while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) {
          nested = true;
          const sub = lines[++i].trim();
          const li = sub.match(/^-\s+(.*)$/);
          if (li) { list.push(unquote(li[1])); continue; }
          const skv = sub.match(/^([^:]+):\s*(.*)$/);
          if (skv) map[skv[1].trim()] = skv[2].trim() === '' ? {} : unquote(skv[2]);
        }
        fm[key] = !nested ? '' : list.length ? list : map;
      } else {
        // plain or quoted scalar; YAML lets a plain scalar continue on indented lines
        if (!/^["']/.test(val.trim())) {
          while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1]) && !/^\s+[A-Za-z0-9_-]+:\s/.test(lines[i + 1])) val += ` ${lines[++i].trim()}`;
        }
        fm[key] = unquote(val);
      }
    }
    return { ok: true, fm, keys, body: src.slice(m[0].length), frontmatter: m[1] };
  }

  function validateSkillMd(text, folderName) {
    const res = parseSkillMd(text);
    const issues = [];
    const err = (msg) => issues.push({ level: 'error', msg });
    const warn = (msg) => issues.push({ level: 'warn', msg });
    const ok = (msg) => issues.push({ level: 'ok', msg });
    if (!res.ok) { err(res.error); return { ...res, issues, valid: false }; }
    const { fm } = res;
    const known = ['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'];
    if (fm.name && typeof fm.name !== 'string') err('name must be plain text.');
    else if (!fm.name) err('Missing name. Add a lowercase, hyphenated name (for example pdf-processing).');
    else {
      const n = String(fm.name);
      if (n.length > 64) err(`name is ${n.length} characters; the limit is 64.`);
      if (/[A-Z]/.test(n)) err('name has uppercase letters; use lowercase only.');
      if (/^-|-$/.test(n)) err('name must not start or end with a hyphen.');
      if (n.includes('--')) err('name must not contain two hyphens in a row.');
      if (/[^a-z0-9-]/.test(n.toLowerCase())) err('name may only use letters a–z, digits and hyphens.');
      if (NAME_RE.test(n) && n.length <= 64) ok(`name "${n}" is valid.`);
      if (folderName && folderName !== n) err(`name must match the folder name; the folder is "${folderName}".`);
      else if (!folderName) warn(`Put this file in a folder called "${n}" — the spec requires the folder and name to match.`);
    }
    if (fm.description && typeof fm.description !== 'string') err('description must be plain text, not a list or map.');
    else if (!fm.description) err('Missing description. Say what the skill does and when to use it (up to 1,024 characters).');
    else {
      const d = String(fm.description);
      if (d.length > 1024) err(`description is ${fmt(d.length)} characters; the limit is 1,024.`);
      else ok(`description is ${fmt(d.length)} of 1,024 characters.`);
      if (d.length < 60) warn('description is short. Agents choose skills from this text, so include what it does, when to use it and key terms.');
      if (!/\b(use|when|whenever|for)\b/i.test(d)) warn('description does not say when to use the skill. Add a sentence such as "Use when …".');
    }
    if (fm.compatibility !== undefined && String(fm.compatibility).length > 500) err('compatibility is over 500 characters.');
    if (fm.metadata !== undefined) {
      if (typeof fm.metadata !== 'object' || Array.isArray(fm.metadata)) err('metadata must be a map of string keys to string values.');
      else for (const [k, v] of Object.entries(fm.metadata)) if (typeof v !== 'string') err(`metadata.${k} must be a string value.`);
    }
    if (fm['allowed-tools'] !== undefined && typeof fm['allowed-tools'] !== 'string') warn('allowed-tools should be a space-separated string (experimental field).');
    const extra = Object.keys(fm).filter((k) => !known.includes(k));
    if (extra.length) warn(`Not in the Agent Skills spec: ${extra.join(', ')}. Some agents use these; others ignore them. Consider moving them under metadata.`);
    const bodyLines = res.body.split('\n').length;
    if (bodyLines > 500) warn(`Body is ${fmt(bodyLines)} lines. Keep SKILL.md under 500 lines and move detail into references/.`);
    const tokensEst = Math.round(res.body.length / 4);
    if (tokensEst > 5000) warn(`Body is roughly ${fmt(tokensEst)} tokens; under 5,000 is recommended.`);
    const szis = fm.metadata && typeof fm.metadata['skillzeb-szi'] === 'string'
      ? fm.metadata['skillzeb-szi'].split(/[\s,]+/).filter(Boolean) : [];
    const badSzi = szis.filter((x) => !UUID.test(x));
    if (badSzi.length) err(`metadata.skillzeb-szi has values that are not SZIs: ${badSzi.join(', ')}`);
    return { ...res, issues, szis, valid: !issues.some((i) => i.level === 'error') };
  }

  // Set or replace keys under metadata: in a SKILL.md front matter.
  function setSkillMdMetadata(text, entries) {
    const src = String(text).replace(/\r\n?/g, '\n');
    const m = src.match(/^---\n([\s\S]*?)\n---/);
    if (!m) return src;
    let lines = m[1].split('\n');
    const metaIdx = lines.findIndex((l) => /^metadata:\s*$/.test(l));
    const newLines = Object.entries(entries).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `  ${k}: ${yq(v)}`);
    if (metaIdx === -1) lines = lines.concat(['metadata:'], newLines);
    else {
      let end = metaIdx + 1;
      while (end < lines.length && /^\s+/.test(lines[end])) end++;
      const kept = lines.slice(metaIdx + 1, end).filter((l) => !Object.keys(entries).some((k) => new RegExp(`^\\s+${k}:`).test(l)));
      lines = [...lines.slice(0, metaIdx + 1), ...kept, ...newLines, ...lines.slice(end)];
    }
    return `---\n${lines.join('\n')}\n---${src.slice(m[0].length)}`;
  }

  // Suggest skillzeb skills for a piece of text (SKILL.md description, role, task).
  const STOP = new Set('a an and are as at be by can for from has have how in into is it its of on or that the this to use used uses using when where which while with you your will skill skills work tasks task user users agent agents mentions ability able build create help helps make new over such than their them then these they those through via what who also any each more most other some'.split(' '));
  function suggest(data, text, { limit = 25, capacity } = {}) {
    const stem = (w) => (w.length > 5 ? w.replace(/(ings|ing|ed|es|s)$/, '') : w);
    const words = norm(text).replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)).map(stem);
    const uniq = [...new Set(words)];
    if (!uniq.length) return [];
    // Match at word starts so "text" does not hit "context" and stems match their words.
    const hasWord = (s, w) => (s._w || (s._w = ` ${s._n.replace(/[^a-z0-9]+/g, ' ')}`)).includes(` ${w}`);
    const freq = new Map();
    for (const s of data.skills) for (const w of uniq) if (hasWord(s, w)) freq.set(w, (freq.get(w) || 0) + 1);
    // Rare words dominate (squared IDF), so "software" outweighs "test" or "systems".
    const weight = new Map(uniq.map((w) => [w, freq.get(w) ? Math.log(1 + data.skills.length / freq.get(w)) ** 2 : 0]));
    const scored = [];
    for (const s of data.skills) {
      if (capacity && s.capacity !== capacity) continue;
      let sc = 0; let hits = 0;
      for (const w of uniq) if (hasWord(s, w)) { sc += weight.get(w); hits++; }
      if (hits >= (uniq.length > 3 ? 2 : 1)) scored.push([sc - s.name.length / 400, s]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    const seen = new Set(); const out = [];
    for (const [, s] of scored) { const k = s._n; if (seen.has(k)) continue; seen.add(k); out.push(s); if (out.length >= limit) break; }
    return out;
  }

  // ── zip (store, no compression) ───────────────────────────────────────────
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(); const parts = []; const central = []; let offset = 0;
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of files) {
      const name = enc.encode(f.path); const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
      ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((n, p) => n + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  }

  // ── WebMCP: expose tools to in-browser agents ─────────────────────────────
  // https://developer.chrome.com/docs/ai/webmcp — origin trial / flag in Chrome.
  const json = (x) => JSON.stringify(x);
  const agentTools = [
    {
      name: 'search_skills',
      description: 'Search the skillzeb universal skill set (about 15,600 skills, CC0). Filter by domain, level (0–20), capacity (A aware, C capable, K knowledgeable, N natural) or source. Returns skills with their SZI identifiers; cite skills by SZI.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Words to match in the skill name or notes, or an SZI.' },
          domain: { type: 'string', description: 'Domain name, e.g. "Information Technology". Use list_domains for names.' },
          level_min: { type: 'integer', minimum: 0, maximum: 20 },
          level_max: { type: 'integer', minimum: 0, maximum: 20 },
          capacity: { type: 'string', enum: ['A', 'C', 'K', 'N'] },
          source: { type: 'string' },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
        },
      },
      annotations: { readOnlyHint: true },
      async execute(input = {}) {
        const data = await load();
        const all = search(data, { q: input.query || '', domains: input.domain ? [input.domain] : [], levelMin: input.level_min ?? 0, levelMax: input.level_max ?? 20, capacity: input.capacity, source: input.source });
        const limit = Math.min(Math.max(parseInt(input.limit, 10) || 20, 1), 100);
        return json({ total: all.length, returned: Math.min(limit, all.length), skills: all.slice(0, limit).map(publicSkill) });
      },
    },
    {
      name: 'get_skill',
      description: 'Get the full skillzeb record for one skill by its SZI (a UUID).',
      inputSchema: { type: 'object', properties: { szi: { type: 'string', description: 'The skill identifier (UUID).' } }, required: ['szi'] },
      annotations: { readOnlyHint: true },
      async execute({ szi } = {}) {
        if (!UUID.test(String(szi || '').trim())) return json({ error: 'szi must be a UUID such as 0688e6bf-6f96-471d-8d48-7c530bbf22ab' });
        const data = await load(); const s = data.bySzi.get(String(szi).trim().toLowerCase());
        return json(s ? { ...publicSkill(s), onchainAssetName: onchainAssetName(s.szi), levelDescription: LEVEL_TYPICAL[s.level], capacityDescription: CAP_DESC[s.capacity] } : { error: `No skill with SZI ${szi}` });
      },
    },
    {
      name: 'list_domains',
      description: 'List the 69 skillzeb domains with their codes and skill counts.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      async execute() { const j = await getJSON(`${API}/domains.json`); return json(j.domains.map((d) => ({ name: d.name, code: d.code, count: d.count }))); },
    },
    {
      name: 'skill_to_skill_md',
      description: 'Turn a skillzeb skill into an Agent Skills SKILL.md file (agentskills.io spec) that describes the skill and how to assess and evidence it.',
      inputSchema: { type: 'object', properties: { szi: { type: 'string' } }, required: ['szi'] },
      annotations: { readOnlyHint: true },
      async execute({ szi } = {}) {
        const data = await load(); const s = data.bySzi.get(String(szi || '').trim().toLowerCase());
        if (!s) return json({ error: `No skill with SZI ${szi}` });
        const md = skillToSkillMd(s); return json({ folder: md.name, skill_md: md.text });
      },
    },
    {
      name: 'search_templates',
      description: 'Search skillzeb templates (community, resource, project, verification, next step) that learning partners share.',
      inputSchema: { type: 'object', properties: { query: { type: 'string' }, type: { type: 'string', enum: ['community', 'resource', 'project', 'verification', 'nextstep'] } } },
      annotations: { readOnlyHint: true },
      async execute({ query = '', type } = {}) {
        const j = await getJSON(`${API}/templates.json`); const toks = tokens(query);
        const list = j.templates.filter((t) => (!type || t.type === type) && toks.every((w) => norm(`${t.title} ${t.summary} ${t.name} ${(t.domains || []).join(' ')}`).includes(w)));
        return json({ total: list.length, templates: list });
      },
    },
    {
      name: 'show_skills_in_explorer',
      description: 'Open the skillzeb skill explorer in this tab with a search and optional domain filter, so the person can see the results.',
      inputSchema: { type: 'object', properties: { query: { type: 'string' }, domain: { type: 'string' } } },
      async execute({ query = '', domain = '' } = {}) {
        const p = new URLSearchParams(); if (query) p.set('q', query); if (domain) p.set('d', slug(domain));
        const url = `/skillset-explorer/#${p.toString()}`;
        if (location.pathname.startsWith('/skillset-explorer')) { location.hash = p.toString(); } else { location.href = url; }
        return `Opened ${url}`;
      },
    },
  ];

  const modelContext = () => (typeof document !== 'undefined' && document.modelContext) || (typeof navigator !== 'undefined' && navigator.modelContext) || null;
  let toolsState = { available: false, registered: [] };
  async function registerAgentTools() {
    const mc = modelContext();
    if (!mc || typeof mc.registerTool !== 'function') { toolsState = { available: false, registered: [] }; return toolsState; }
    const registered = [];
    for (const t of agentTools) {
      try { await mc.registerTool(t); registered.push(t.name); } catch (e) { console.warn('WebMCP registerTool failed', t.name, e); }
    }
    toolsState = { available: true, registered };
    document.dispatchEvent(new CustomEvent('skillzeb:tools', { detail: toolsState }));
    return toolsState;
  }

  // ── page chrome ───────────────────────────────────────────────────────────
  function initChrome() {
    const head = document.querySelector('.site-head');
    const btn = head && head.querySelector('.nav-toggle');
    if (btn) btn.addEventListener('click', () => {
      const open = head.dataset.open !== 'true';
      head.dataset.open = String(open); btn.setAttribute('aria-expanded', String(open)); btn.textContent = open ? 'Close' : 'Menu';
    });
    document.addEventListener('click', (e) => {
      const c = e.target.closest('[data-copy]');
      if (c) { e.preventDefault(); const src = c.getAttribute('data-copy'); const el = src.startsWith('#') ? document.querySelector(src) : null; copy(el ? (el.value ?? el.textContent) : src, c.getAttribute('data-copied') || 'Copied'); }
    });
  }

  const SZ = {
    API, SITE, REPO, SET_VERSION, CAPS, CAP_DESC, LEVEL_TYPICAL, PHASES,
    esc, norm, slug, fmt, highlight, tokens, toast, copy, download, toCSV, phase, levelLabel, onchainAssetName, UUID,
    load, getJSON, search, suggest, publicSkill,
    skillMdName, skillToSkillMd, packToFiles, templateToSkillMd, parseSkillMd, validateSkillMd, setSkillMdMetadata, describeFilters,
    zip, agentTools, registerAgentTools, get toolsState() { return toolsState; },
  };
  window.skillzeb = SZ;

  const ready = () => { initChrome(); registerAgentTools(); document.dispatchEvent(new CustomEvent('skillzeb:ready')); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
