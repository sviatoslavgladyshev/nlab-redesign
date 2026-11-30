// Builds the page index for the nLab content mirror (github.com/ncatlab/nlab-content).
// The mirror holds the source of every nLab page; raw.githubusercontent.com serves it with
// CORS headers, so the site can load *any* page in the browser and render it itself.
// This script only needs to know which directory holds which page name (and redirects):
//
//   node scripts/mirror-index.mjs [path-to-existing-clone]
//
// Writes public/snapshot/nlab-index.json and public/snapshot/pages.json.
import { readdir, readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isExcludedPage } from '../src/core/page-visibility.js';
import { summarize, categoriesOf, includesOf, linksOf, aliasesOf, kindOf as kindFor, FIELDS } from '../supabase/functions/_shared/page-meta.js';

const OUT = new URL('../public/snapshot/', import.meta.url);
const REPO = 'https://github.com/ncatlab/nlab-content.git';
let dir = process.argv[2] || join(tmpdir(), 'nlab-content');

const exists = (p) => stat(p).then(() => true, () => false);
if (await exists(join(dir, '.git'))) {
  console.log(`Updating ${dir}…`);
  execFileSync('git', ['-C', dir, 'fetch', '-q', '--depth', '1', 'origin', 'master'], { stdio: 'inherit' });
  execFileSync('git', ['-C', dir, 'reset', '-q', '--hard', 'FETCH_HEAD'], { stdio: 'inherit' });
} else {
  console.log(`Cloning ${REPO} (shallow)…`);
  execFileSync('git', ['clone', '-q', '--depth', '1', REPO, dir], { stdio: 'inherit' });
}
const commit = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD']).toString().trim();
const committed = execFileSync('git', ['-C', dir, 'log', '-1', '--format=%cI']).toString().trim();

// Walk pages/** for directories containing a `name` file
const pages = [];
const meta = []; // per page: { cats, includes, links }
async function walk(rel) {
  const entries = await readdir(join(dir, rel), { withFileTypes: true });
  if (entries.some((e) => e.isFile() && e.name === 'name')) {
    const name = (await readFile(join(dir, rel, 'name'), 'utf8')).trim();
    if (isExcludedPage(name)) return;
    const src = await readFile(join(dir, rel, 'content.md'), 'utf8').catch(() => '');
    pages.push([rel.replace(/^pages\//, ''), name, ...aliasesOf(src)]);
    meta.push({ cats: categoriesOf(src), includes: includesOf(src), summary: summarize(src), links: linksOf(src) });
    return;
  }
  for (const e of entries) if (e.isDirectory()) await walk(`${rel}/${e.name}`);
}
await walk('pages');

// ---------- Library: kind, field and how often each page is linked to ----------
const fieldNames = Object.keys(FIELDS);
const subToField = new Map();
fieldNames.forEach((f, i) => FIELDS[f].forEach((sub) => subToField.set(sub.toLowerCase(), i)));
const subs = []; // subfield names in use
const subIndex = new Map();
const subId = (name) => { const k = name.toLowerCase(); if (!subIndex.has(k)) { subIndex.set(k, subs.length); subs.push([name, subToField.get(k) ?? -1]); } return subIndex.get(k); };

// name / alias → page index, for counting incoming links
const lookup = new Map();
pages.forEach(([, name, ...aliases], i) => { [name, ...aliases].forEach((n) => { const k = n.toLowerCase(); if (!lookup.has(k)) lookup.set(k, i); }); });
const inbound = new Array(pages.length).fill(0);
const citedFrom = new Array(pages.length).fill(null).map(() => []);
meta.forEach((m, i) => {
  const seen = new Set();
  for (const l of m.links) {
    const j = lookup.get(l) ?? lookup.get(l.replace(/s$/, '')) ?? lookup.get(l.replace(/es$/, ''));
    if (j != null && j !== i && !seen.has(j)) { seen.add(j); inbound[j] += 1; citedFrom[j].push(i); }
  }
});
const ownSubs = (m) => [...new Set([...m.includes, ...m.cats.filter((c) => subToField.has(c))].map(subId))];
const kindOf = (name, m) => kindFor(name, m.cats);
const lib = [];
const fieldMask = new Array(pages.length).fill(0);
pages.forEach(([, name], i) => {
  if (name === 'HomePage' || name.includes(' > ') || /^(nLab|nForum)[ :]/i.test(name) && name.length > 40) return;
  const m = meta[i];
  let fieldSubs = ownSubs(m);
  // People rarely declare a field: use the subjects of the pages that cite them
  if (!fieldSubs.length && m.cats.includes('people')) {
    const tally = new Map();
    citedFrom[i].forEach((k) => ownSubs(meta[k]).forEach((sid) => tally.set(sid, (tally.get(sid) || 0) + 1)));
    fieldSubs = [...tally].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([sid]) => sid);
  }
  lib.push([name, kindOf(name, m), inbound[i], fieldSubs]);
  fieldSubs.forEach((sid) => { const f = subs[sid][1]; if (f >= 0) fieldMask[i] |= 1 << f; });
});
// Search index: name, kind, inbound links, aliases, summary (loaded lazily by the search page)
const search = [];
pages.forEach(([, name, ...aliases], i) => {
  if (name === 'HomePage' || name.includes(' > ') || /^Sandbox/i.test(name)) return;
  const seen = new Set([name.toLowerCase()]);
  const al = aliases.filter((a) => { const k = a.toLowerCase(); if (seen.has(k) || seen.has(`${k.replace(/s$/, '')}`) && k.endsWith('s')) return false; seen.add(k); return true; });
  search.push([name, kindOf(name, meta[i]), inbound[i], meta[i].summary, fieldMask[i], ...al]);
});
await mkdir(OUT, { recursive: true });
await writeFile(new URL('search.json', OUT), JSON.stringify(search));
console.log(`Search: ${search.length} pages, ${search.filter((x) => x[3]).length} with a summary.`);
await writeFile(new URL('library.json', OUT), JSON.stringify({ fields: fieldNames, subs, pages: lib }));

// ---------- Knowledge graph for the home page: the most-linked concepts and the real links between them ----------
const conceptIdx = pages.map((_, i) => i)
  .filter((i) => { const n = pages[i][1]; return kindOf(n, meta[i]) === 'c' && n.length < 28 && n !== 'HomePage' && !/^(nLab|nForum|Sandbox)/i.test(n); })
  .sort((a, b) => inbound[b] - inbound[a]).slice(0, 90);
const pos = new Map(conceptIdx.map((i, k) => [i, k]));
const gEdges = new Set();
conceptIdx.forEach((i, k) => {
  for (const l of meta[i].links) {
    const j = lookup.get(l) ?? lookup.get(l.replace(/s$/, '')) ?? lookup.get(l.replace(/es$/, ''));
    if (j == null || j === i || !pos.has(j)) continue;
    const a = Math.min(k, pos.get(j)), b = Math.max(k, pos.get(j));
    gEdges.add(`${a},${b}`);
  }
});
const gNodes = conceptIdx.map((i) => {
  const own = [...new Set([...meta[i].includes, ...meta[i].cats.filter((c) => subToField.has(c))])];
  const f = own.map((x) => subToField.get(x.toLowerCase())).find((x) => x != null);
  return [pages[i][1], inbound[i], f ?? -1];
});
await writeFile(new URL('graph.json', OUT), JSON.stringify({ fields: fieldNames, nodes: gNodes, edges: [...gEdges].map((e) => e.split(',').map(Number)) }));
console.log(`Graph: ${gNodes.length} concepts, ${gEdges.size} real links between them.`);
console.log(`Library: ${lib.length} pages, ${subs.length} subject menus, ${lib.filter((x) => x[1] === 'p').length} people.`);

const names = pages.map((p) => p[1]).filter((n) => n !== 'HomePage' && !n.includes(' > ') && !/^Sandbox/i.test(n));
await mkdir(OUT, { recursive: true });
await writeFile(new URL('nlab-index.json', OUT), JSON.stringify({ commit, committed, pages }));
await writeFile(new URL('pages.json', OUT), JSON.stringify(names));
console.log(`Index: ${pages.length} pages, ${pages.reduce((s, p) => s + p.length - 2, 0)} redirects (mirror ${commit.slice(0, 8)}, ${committed}).`);
