#!/usr/bin/env node
// skillzeb — build the static agent interface for skillzeb.io
//
// Reads the canonical data in the repo (schemas/, indexes/, skills/) and writes
// static, CORS-friendly files that GitHub Pages serves as-is:
//
//   docs/api/v1/index.json              API catalogue (start here)
//   docs/api/v1/skills.min.json         compact index of every skill (used by the site)
//   docs/api/v1/domains.json            domains with counts + shard URLs
//   docs/api/v1/domains/<slug>.json     every skill in one domain
//   docs/api/v1/szi/<xx>.json           lookup shard: skills whose SZI starts with <xx>
//   docs/api/v1/levels.json | capacities.json | sources.json
//   docs/api/v1/templates.json          template index
//   docs/api/v1/skill-md.json           SKILL.md files published in skills/
//   docs/llms.txt                       orientation for language models
//   docs/.well-known/agent.json         agent discovery manifest
//   docs/_data/skillzeb.json            facts used by Jekyll pages (about, home)
//
// Run from anywhere:  node docs/_scripts/build-agent-api.mjs
// Zero dependencies. Node 18+.

import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DOCS = join(HERE, '..');
const ROOT = join(DOCS, '..');
const SITE = 'https://www.skillzeb.io';
const REPO = 'selfdriven-octo/skillzeb';
const RAW = `https://raw.githubusercontent.com/${REPO}/main`;
const TREE = `https://github.com/${REPO}/tree/main`;
const API = '/api/v1';
const SET_VERSION = '1.0.0';
const LICENSE = 'CC0-1.0';

const readJSON = (p) => JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const write = (p, data) => {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data));
};
const writePretty = (p, data) => write(p, JSON.stringify(data, null, 2) + '\n');
export const slugify = (s) => String(s).toLowerCase()
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// ── load canonical data ─────────────────────────────────────────────────────
const domainsSrc = readJSON(join(ROOT, 'schemas/skillzeb.domains-1.0.1.json')).skillzeb.skills.domains;
const levelsSrc = readJSON(join(ROOT, 'schemas/skillzeb.levels-1.0.0.json')).skillzeb.skills.levels;
const capsSrc = readJSON(join(ROOT, 'schemas/skillzeb.capacities-1.0.0.json')).skillzeb.skills.capacities;
const sourcesSrc = readJSON(join(ROOT, 'schemas/skillzeb.sources-1.0.1.json')).skillzeb.skills.sources;
const setSrc = readJSON(join(ROOT, 'schemas/skillzeb.skills.set-1.0.0.json')).skillzeb.skills.set;
const templatesIdx = readJSON(join(ROOT, 'indexes/skillzeb.templates.index-latest.json')).skillzeb;
const templateTypes = readJSON(join(ROOT, 'schemas/skillzeb.templates.types-2.0.0.json')).skillzeb.templates.types;

// ── normalise ───────────────────────────────────────────────────────────────
const domains = [...domainsSrc].sort((a, b) => a.code.localeCompare(b.code))
  .map((d) => ({ name: d.name, code: d.code, slug: slugify(d.name), szi: d.sdi }));
const domainIndex = new Map(domains.map((d, i) => [d.name.toLowerCase(), i]));

const capacities = capsSrc.map((c) => ({
  code: c.name, number: c.code, name: c.caption,
  description: String(c.notes || '').replace(/^[^;]*;\s*/, '').replace(/\s+/g, ' ').trim(),
  szi: c.sdi,
}));
const capacityByCode = new Map(capacities.map((c) => [c.code, c]));

const levelNum = (name) => parseInt(String(name).replace(/[^0-9]/g, ''), 10) || 0;
const phaseFor = (n) => (n === 0 ? 'Universal' : n <= 4 ? 'Introduction to learning' : n <= 10 ? 'Consolidation' : 'Focused');
const levels = [{ name: 'Level 0', code: '00', sdi: 'a28ad783-95f1-42d1-9f88-86a1ea28ff4d', notes: { usage: ['There is no level as such for the skill.'] } }, ...levelsSrc]
  .filter((l, i, all) => all.findIndex((x) => x.name === l.name) === i)
  .map((l) => {
    const n = levelNum(l.name);
    const usage = (l.notes?.usage || []).filter(Boolean);
    return { level: n, name: l.name, code: l.code, phase: phaseFor(n), typical: usage[0] || '', notes: usage.slice(1), szi: l.sdi };
  })
  .sort((a, b) => a.level - b.level);

// The set labels skillzeb's own skills as "selfdriven"; the sources schema calls them "skillzeb".
const sourceAlias = { selfdriven: 'skillzeb', 'selfdriven PBL': 'skillzeb PBL' };
const sources = sourcesSrc.map((s) => ({ name: s.name, code: s.code, slug: slugify(s.name), szi: s.sdi }));
const sourceIndex = new Map(sources.map((s, i) => [s.name.toLowerCase(), i]));

const seen = new Set();
const skills = [];
for (const s of setSrc) {
  if (!s.sdi || seen.has(s.sdi)) continue;
  seen.add(s.sdi);
  const sourceName = sourceAlias[s.source] || s.source;
  let di = domainIndex.get(String(s.domain).toLowerCase());
  if (di === undefined) { console.warn('unknown domain', s.domain); continue; }
  let si = sourceIndex.get(String(sourceName).toLowerCase());
  if (si === undefined) {
    sources.push({ name: sourceName, code: String(sources.length).padStart(2, '0'), slug: slugify(sourceName), szi: '' });
    si = sources.length - 1; sourceIndex.set(sourceName.toLowerCase(), si);
  }
  skills.push({
    szi: s.sdi, name: String(s.name).trim(), di, si,
    level: levelNum(s.level), capacity: s.capacity, code: s.code, uri: s.uri,
    notes: String(s.notes || '').trim(),
  });
}
skills.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.level - b.level);

const onchainAssetName = (szi) => Buffer.from(szi.replace(/-/g, ''), 'ascii').toString('hex');
// Full record. onchainAssetName is included where a skill is resolved by SZI (the
// lookup shards); domain shards omit it because it is derivable (see index.json).
const fullRecord = (k, withAsset = false) => {
  const d = domains[k.di]; const cap = capacityByCode.get(k.capacity);
  const rec = {
    szi: k.szi, name: k.name,
    domain: d.name, domainCode: d.code,
    source: sources[k.si].name,
    level: k.level, capacity: k.capacity, capacityName: cap ? cap.name : k.capacity,
    code: k.code, uri: k.uri, notes: k.notes,
  };
  if (withAsset) rec.onchainAssetName = onchainAssetName(k.szi);
  return rec;
};

// ── write API ───────────────────────────────────────────────────────────────
const OUT = join(DOCS, 'api/v1');
rmSync(OUT, { recursive: true, force: true });
const generated = new Date().toISOString();
const meta = { set: 'skillzeb universal skill set', version: SET_VERSION, license: LICENSE, generated };

// counts
const domainCounts = new Array(domains.length).fill(0);
const levelCounts = new Map(); const capCounts = new Map(); const sourceCounts = new Array(sources.length).fill(0);
for (const k of skills) {
  domainCounts[k.di]++; sourceCounts[k.si]++;
  levelCounts.set(k.level, (levelCounts.get(k.level) || 0) + 1);
  capCounts.set(k.capacity, (capCounts.get(k.capacity) || 0) + 1);
}

// compact index used by the website and WebMCP tools
write(join(OUT, 'skills.min.json'), {
  ...meta,
  fields: ['name', 'domain', 'source', 'level', 'capacity', 'code', 'uri', 'szi', 'notes'],
  domains: domains.map((d) => d.name),
  sources: sources.map((s) => s.name),
  rows: skills.map((k) => [k.name, k.di, k.si, k.level, k.capacity, k.code, k.uri, k.szi, k.notes]),
});

const domainsOut = domains.map((d, i) => ({ ...d, count: domainCounts[i], url: `${API}/domains/${d.slug}.json` }));
writePretty(join(OUT, 'domains.json'), { ...meta, domains: domainsOut });
for (const [i, d] of domains.entries()) {
  write(join(OUT, 'domains', `${d.slug}.json`), { ...meta, domain: { ...d, count: domainCounts[i] }, skills: skills.filter((k) => k.di === i).map((k) => fullRecord(k)) });
}

const shards = new Map();
for (const k of skills) {
  const key = k.szi.slice(0, 2).toLowerCase();
  if (!shards.has(key)) shards.set(key, []);
  shards.get(key).push(fullRecord(k, true));
}
for (const [key, list] of shards) write(join(OUT, 'szi', `${key}.json`), { ...meta, shard: key, skills: list });

writePretty(join(OUT, 'levels.json'), { ...meta, levels: levels.map((l) => ({ ...l, count: levelCounts.get(l.level) || 0 })) });
writePretty(join(OUT, 'capacities.json'), { ...meta, capacities: capacities.map((c) => ({ ...c, count: capCounts.get(c.code) || 0 })) });
writePretty(join(OUT, 'sources.json'), { ...meta, sources: sources.map((s, i) => ({ ...s, count: sourceCounts[i] })) });

// templates — the index has a few stale file names, so resolve each URL to a real file
const TPL_DIR = join(ROOT, 'templates/json');
const tplFiles = existsSync(TPL_DIR) ? readdirSync(TPL_DIR).filter((f) => f.endsWith('.json')) : [];
const tplByName = new Map();
for (const f of tplFiles) {
  try { const t = readJSON(join(TPL_DIR, f)).template || {}; const d = t.definition || t.defintion; if (d && d.name && !tplByName.has(d.name)) tplByName.set(d.name, f); } catch {}
}
const resolveTemplateUrl = (t) => {
  const file = String(t.url || '').split('/').pop();
  if (tplFiles.includes(file)) return `${RAW}/templates/json/${file}`;
  const guess = `skillzeb.template.${t.type}.${String(t.name).replace(new RegExp(`^${t.type}-`), '')}.json`;
  const loose = (n) => String(n).replace(/(^|-)learning-/g, '$1');
  const fuzzy = [...tplByName.entries()].find(([n]) => loose(n) === loose(t.name));
  const found = tplByName.get(t.name) || (tplFiles.includes(guess) ? guess : null) || (fuzzy && fuzzy[1]);
  if (found) { console.warn(`template ${t.name}: index points to ${file}, using ${found}`); return `${RAW}/templates/json/${found}`; }
  console.warn(`template ${t.name}: ${file} not found in templates/json`);
  return String(t.url || '').replace('selfdriven-foundation/skillzeb', REPO);
};
const seenT = new Set();
const templates = (templatesIdx.templates?.set || []).filter((t) => {
  const key = t.url; if (seenT.has(key)) return false; seenT.add(key); return true;
}).map((t) => ({
  name: t.name, title: t.title || t.name, type: t.type, summary: t.summary || t.usage || '',
  domains: t.domains || [], szt: t.id || t.szt || '',
  version: t.version?.number || '', url: resolveTemplateUrl(t),
  explorer: `${SITE}/template-explorer/#${t.name}`,
}));
writePretty(join(OUT, 'templates.json'), { ...meta, version: templatesIdx.version, types: templateTypes, templates });

// SKILL.md files in skills/
const SKILL_NAME = /^(?!-)(?!.*--)[a-z0-9-]{1,64}(?<!-)$/;
const parseFrontmatter = (md) => {
  const m = md.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, '');
  }
  return out;
};
const walk = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : (f === 'SKILL.md' ? [p] : []);
});
const skillMd = existsSync(join(ROOT, 'skills')) ? walk(join(ROOT, 'skills')).map((p) => {
  const rel = relative(ROOT, p).split('\\').join('/');
  const folder = rel.split('/').slice(-2, -1)[0];
  const fm = parseFrontmatter(readFileSync(p, 'utf8')) || {};
  const issues = [];
  if (!fm.name) issues.push('missing name');
  else {
    if (!SKILL_NAME.test(fm.name)) issues.push('name is not lowercase-hyphenated (max 64)');
    if (fm.name !== folder) issues.push('name does not match folder');
  }
  if (!fm.description) issues.push('missing description');
  else if (fm.description.length > 1024) issues.push('description over 1024 characters');
  return {
    name: fm.name || folder, folder, description: fm.description || '',
    intelligence: rel.includes('/organic-human/') ? 'organic (human)' : 'inorganic (agent)',
    path: rel, github: `${TREE}/${rel.replace(/\/SKILL\.md$/, '')}`, raw: `${RAW}/${rel}`,
    valid: issues.length === 0, issues,
  };
}).sort((a, b) => a.intelligence.localeCompare(b.intelligence) || a.name.localeCompare(b.name)) : [];
writePretty(join(OUT, 'skill-md.json'), { ...meta, spec: 'https://agentskills.io/specification', skills: skillMd });

const endpoints = [
  { path: `${API}/index.json`, about: 'This catalogue.' },
  { path: `${API}/skills.min.json`, about: 'Every skill, compact. fields[] names the columns of rows[]; domain and source are indexes into domains[] and sources[].' },
  { path: `${API}/domains.json`, about: 'The 69 domains with codes, SZIs, skill counts and shard URLs.' },
  { path: `${API}/domains/{slug}.json`, about: 'Full records for every skill in one domain, e.g. /api/v1/domains/information-technology.json.' },
  { path: `${API}/szi/{xx}.json`, about: 'Look up a skill by SZI: xx is the first two characters of the SZI.' },
  { path: `${API}/levels.json`, about: 'Levels 0–20 with learning phase and typical usage.' },
  { path: `${API}/capacities.json`, about: 'Capacities A (Aware), C (Capable), K (Knowledgeable), N (Natural).' },
  { path: `${API}/sources.json`, about: 'Where skills were collated from.' },
  { path: `${API}/templates.json`, about: 'Learning, community, resource, verification and next-step templates.' },
  { path: `${API}/skill-md.json`, about: 'SKILL.md files published in the skillzeb repository, with spec checks.' },
];
writePretty(join(OUT, 'index.json'), {
  ...meta,
  site: SITE, repository: `https://github.com/${REPO}`,
  counts: { skills: skills.length, domains: domains.length, levels: levels.length, capacities: capacities.length, sources: sources.filter((_, i) => sourceCounts[i]).length, templates: templates.length },
  identifiers: {
    szi: 'skillzeb identifier — a UUID per skill (field sdi in the source set). Stable; use it to cite a skill.',
    uri: '14-digit skill URI. Not unique on its own; prefer the SZI.',
    onchainAssetName: 'Hex of the SZI without hyphens; the asset name used on Cardano.',
  },
  endpoints,
  related: { llms: `${SITE}/llms.txt`, agent: `${SITE}/.well-known/agent.json`, skillMd: `${SITE}/skill-md/`, agents: `${SITE}/agents/` },
});

// ── llms.txt ────────────────────────────────────────────────────────────────
const n = (x) => x.toLocaleString('en-AU');
write(join(DOCS, 'llms.txt'), `# skillzeb

> skillzeb is a universal skill set for everyone and everything: ${n(skills.length)} skills across ${domains.length} domains, levels 0–20 and four capacities, shared as Creative Commons CC0 (public domain). People, learning communities and AI agents use the same skills — each with a stable identifier (SZI) — to describe what someone or something can do.

Everything below is static JSON served with CORS enabled. No key, no rate limit beyond GitHub Pages. Cite skills by SZI.

## Start here

- [API catalogue](${SITE}${API}/index.json): endpoints, counts, identifier rules
- [Agent manifest](${SITE}/.well-known/agent.json): machine-readable description of every interface
- [AI agent guide](${SITE}/agents/): how to search, cite and package skills

## Data

- [Compact skill index](${SITE}${API}/skills.min.json): every skill in one file (~${Math.round(JSON.stringify(skills).length / 1e6)} MB), columns named in fields[]
- [Domains](${SITE}${API}/domains.json): ${domains.length} domains, each with a full shard at /api/v1/domains/{slug}.json
- [SZI lookup](${SITE}${API}/szi/00.json): /api/v1/szi/{first two characters of the SZI}.json
- [Levels](${SITE}${API}/levels.json): 0 (universal) to 20 (doctoral)
- [Capacities](${SITE}${API}/capacities.json): Aware, Capable, Knowledgeable, Natural
- [Templates](${SITE}${API}/templates.json): learning, community, resource, verification and next-step templates

## SKILL.md

- [SKILL.md compatibility](${SITE}/skill-md/): tag any Agent Skill with skillzeb SZIs in metadata, or export skillzeb skills as Agent Skills
- [Published SKILL.md files](${SITE}${API}/skill-md.json)
- [Agent Skills specification](https://agentskills.io/specification)

## Optional

- [About the skill set](${SITE}/about/): domains, sources, levels and capacities explained
- [Integrate](${SITE}/integrate/): for learning partners and system providers
- [Source repository](https://github.com/${REPO})
- [Litepaper](${SITE}/assets/pdfs/skillzeb-litepaper.pdf)
`);

// ── /.well-known/agent.json ────────────────────────────────────────────────
writePretty(join(DOCS, '.well-known/agent.json'), {
  name: 'skillzeb',
  description: 'A universal skill set for everyone and everything. Search, cite and package skills that people, communities and AI agents share.',
  url: SITE,
  provider: { name: 'selfdriven Foundation', url: 'https://selfdriven.foundation' },
  license: LICENSE,
  version: SET_VERSION,
  documentation: `${SITE}/agents/`,
  llms: `${SITE}/llms.txt`,
  authentication: 'none',
  interfaces: [
    { type: 'static-json-api', url: `${SITE}${API}/index.json`, cors: true, readOnly: true },
    { type: 'webmcp', page: `${SITE}/skillset-explorer/`, note: 'Tools registered with document.modelContext when the browser supports WebMCP.',
      tools: ['search_skills', 'get_skill', 'list_domains', 'skill_to_skill_md', 'search_templates'] },
    { type: 'agent-skills', url: `${SITE}/skill-md/`, spec: 'https://agentskills.io/specification',
      metadataKeys: { 'skillzeb-szi': 'Comma-separated SZIs the skill exercises', 'skillzeb-set': 'Skill set version, e.g. 1.0.0' } },
  ],
  capabilities: [
    { id: 'search_skills', description: 'Find skills by text, domain, level, capacity or source.', how: `${API}/skills.min.json` },
    { id: 'get_skill', description: 'Resolve an SZI to its full record.', how: `${API}/szi/{xx}.json` },
    { id: 'list_domains', description: 'List the 69 domains and their skill counts.', how: `${API}/domains.json` },
    { id: 'skill_to_skill_md', description: 'Turn a skill or a set of skills into an Agent Skill (SKILL.md).', how: `${SITE}/skillset-explorer/` },
    { id: 'search_templates', description: 'Find templates that require or grant skills.', how: `${API}/templates.json` },
  ],
  counts: { skills: skills.length, domains: domains.length },
  repository: `https://github.com/${REPO}`,
  updated: generated,
});

// ── Jekyll data ─────────────────────────────────────────────────────────────
mkdirSync(join(DOCS, '_data'), { recursive: true });
// Liquid has no thousands separator, so labels are pre-formatted here.
const fmt = (x) => x.toLocaleString('en-AU');
writePretty(join(DOCS, '_data/skillzeb.json'), {
  counts: { skills: skills.length, domains: domains.length, templates: templates.length, skillmd: skillMd.length },
  labels: { skills: fmt(skills.length), domains: fmt(domains.length), templates: fmt(templates.length) },
  domains: domainsOut.map((d) => ({ ...d, label: fmt(d.count) })),
  levels: levels.map((l) => ({ ...l, count: levelCounts.get(l.level) || 0, label: fmt(levelCounts.get(l.level) || 0) })),
  capacities: capacities.map((c) => ({ ...c, count: capCounts.get(c.code) || 0, label: fmt(capCounts.get(c.code) || 0) })),
  sources: sources.map((s, i) => ({ ...s, count: sourceCounts[i], label: fmt(sourceCounts[i]) })).filter((s) => s.count || s.szi),
  generated,
});

// Hero stripes: real skill names, spread across domains, in a stable order.
const display = (name) => name.replace(/\s*\[?\d{1,2}-[ACKN]\]?\s*$/, '').trim();
const hash = (str) => { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const pool = new Map();
for (const k of skills) {
  const d = display(k.name);
  if (d.length < 6 || d.length > 40 || /^[a-z]/.test(d) || pool.has(d.toLowerCase())) continue;
  pool.set(d.toLowerCase(), { d, di: k.di, h: hash(k.szi) });
}
const byDomain = new Map();
for (const v of pool.values()) { if (!byDomain.has(v.di)) byDomain.set(v.di, []); byDomain.get(v.di).push(v); }
for (const list of byDomain.values()) list.sort((a, b) => a.h - b.h);
const picked = []; let round = 0;
while (picked.length < 16 * 24 && round < 40) {
  for (const list of byDomain.values()) if (list[round]) picked.push(list[round]);
  round++;
}
picked.sort((a, b) => a.h - b.h);
const stripes = Array.from({ length: 16 }, (_, i) => picked.slice(i * 24, i * 24 + 24).map((p) => p.d));
writePretty(join(DOCS, '_data/stripes.json'), stripes);

console.log(`skills ${skills.length} · domains ${domains.length} · shards ${shards.size} · templates ${templates.length} · SKILL.md ${skillMd.length}`);
