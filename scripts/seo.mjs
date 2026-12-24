// After `vite build`: makes the site findable and shareable.
//  • dist/wiki/<Page>/index.html for the most-linked articles — real pages (HTTP 200) with their own
//    title, description, canonical URL, link-preview tags and structured data
//  • dist/cqts/<section>/index.html for every CQTS page
//  • dist/write.html, recent.html, all.html and search.html, each with its own preview
//  • dist/404.html — the app shell that serves every other article and old .html links
//  • dist/sitemap.xml and dist/robots.txt
//
//   node scripts/seo.mjs [path-to-mirror-clone] [number-of-articles]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { SITE, PAGES, TOOLS, JSONLD, seoTags, articleJsonld } from '../vite.config.js';
import { isExcludedPage } from '../src/core/page-visibility.js';
import { articleMeta } from './article-meta.mjs';
import { PEOPLE } from '../src/pages/cqts/people.js';

const mirror = process.argv[2] || join(tmpdir(), 'nlab-content');
const LIMIT = +(process.argv[3] || 3000);
// the built site (DIST_DIR may point outside the project, e.g. when the project folder is synced by iCloud)
const DIST = process.env.DIST_DIR ? new URL(`file://${process.env.DIST_DIR.replace(/\/?$/, '/')}`) : new URL('../dist/', import.meta.url);
const read = (rel) => readFile(new URL(rel, DIST), 'utf8');
const write = async (rel, text) => { const u = new URL(rel, DIST); await mkdir(new URL('.', u), { recursive: true }); await writeFile(u, text); };

// strip the generic SEO tags the build put in, so a page can get its own
const stripSeo = (html) => html
  .replace(/<title>[\s\S]*?<\/title>\n?/, '')
  .replace(/<meta (name="description"|property="og:[^"]+"|name="twitter:[^"]+"|name="theme-color")[^>]*>\n?/g, '')
  .replace(/<link rel="canonical"[^>]*>\n?/, '')
  .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\n?/g, '');
const withSeo = (shell, tags) => stripSeo(shell).replace('</head>', `${tags}\n</head>`);

// same rules as the site's displayTitle (title case; name particles stay lower case)
const SMALL = new Set('a an and as at but by for from in into nor of on onto or over per the to under via vs with without'.split(' '));
const PARTICLES = new Set('ibn bin bint ben bar al el de da di del della dei der den des du dos das van von vom zu zur ter ten te af av la le lo y e'.split(' '));
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
function displayTitle(name, person) {
  let k = -1;
  return name.split(/(\s+)/).map((w) => {
    if (!w || /^\s+$/.test(w)) return w; k += 1;
    if (/[A-Z]/.test(w) || !/^[a-z]/.test(w)) return w;
    if (person) return PARTICLES.has(w) ? w : w.split('-').map(cap).join('-');
    if (k > 0 && SMALL.has(w)) return w;
    if (/^[a-z](-|$)/.test(w)) return w;
    return cap(w);
  }).join('');
}
// a plain-text description from the page source: the first real sentences of its "Idea"
function describe(src, title) {
  const body = src.replace(/^\s*\+--[^\n]*rightHandSide[\s\S]*?\n=--\s*\n=--\s*\n=--/m, '');
  const part = body.split(/^#{2,3}\s+(?:Idea|Definition|Statement)\b.*$/m)[1] || body;
  const para = part.split(/\n\s*\n/).map((x) => x.trim()).find((x) => x.length > 60 && !/^([+#*{=<|>\\-]|\$\$|\[\[!)/.test(x)) || '';
  let text = para.replace(/&lbrack;/g, '[').replace(/&rbrack;/g, ']').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/\[\[([^\]|]+?)(?:\|([^\]]+))?\]\]/g, (_, a, b) => b || a).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\$\$?([^$]*)\$\$?/g, (_, m) => m.replace(/\\[a-zA-Z]+/g, ' ').replace(/[{}^_\\]/g, '')).replace(/[*_`>]/g, '')
    .replace(/\{#[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
  if (text.length > 158) text = `${text.slice(0, 155).replace(/\s+\S*$/, '')}…`;
  return text || `${title} on the nLab, the open wiki for mathematics and physics.`;
}

// The app is one page; every address gets a copy of it. The sections also carry their own text for search engines
// (hidden until the app has started, which then draws it itself).
const built = await read('index.html');
const viewHtml = (name) => readFile(new URL(`../src/pages/${name}/view.html`, import.meta.url), 'utf8');
const withView = async (name) => built.replace('<div id="view"></div>', `<div id="view">${(await viewHtml(name)).replace(/\$/g, '$$$$')}</div>`);
// Each copy names the files its view needs, so the browser fetches them at once instead of finding them one after another.
const manifest = JSON.parse(await read('.vite/manifest.json'));
const chunksOf = (key, seen = new Set()) => { if (!seen.has(key)) { seen.add(key); (manifest[key].imports || []).forEach((k) => chunksOf(k, seen)); } return seen; };
const hints = (view, data = '') => [...chunksOf(`src/pages/${view}/index.js`)].filter((k) => !manifest[k].isEntry).map((k) => `<link rel="modulepreload" crossorigin href="${manifest[k].file}">`).join('\n')
  + (data && `\n<link rel="preload" as="fetch" crossorigin href="${data}">`);
const hinted = (html, ...of) => html.replace('</head>', `${hints(...of)}\n</head>`);
const shell = withSeo(hinted(built, 'wiki'), seoTags({ ...PAGES['wiki/index.html'], url: SITE }));
await write('wiki/index.html', shell);
for (const [name, file] of [['home', 'index.html'], ['library', 'library/index.html'], ['forum', 'forum/index.html'], ['cqts', 'cqts/index.html']]) {
  const page = PAGES[file];
  await write(file, withSeo(hinted(await withView(name), name, name === 'library' ? 'snapshot/library.json' : ''), seoTags({ ...page, url: SITE + page.path, jsonld: JSONLD[file] })));
}
for (const [name, page] of Object.entries(TOOLS)) await write(`${name}.html`, withSeo(built, seoTags({ ...page, url: SITE + page.path })));
const lib = JSON.parse(await readFile(new URL('../public/snapshot/library.json', import.meta.url), 'utf8'));
const idx = JSON.parse(await readFile(new URL('../public/snapshot/nlab-index.json', import.meta.url), 'utf8'));
const dirOf = new Map(idx.pages.map(([d, n]) => [n, d]));
const ranked = lib.pages.filter(([name]) => !isExcludedPage(name)).sort((a, b) => b[2] - a[2]).slice(0, LIMIT);
if (!ranked.some((p) => p[0] === 'Center for Quantum and Topological Systems')) ranked.push(lib.pages.find((p) => p[0] === 'Center for Quantum and Topological Systems'));

const urls = [];
const taken = new Set();
let made = 0;
for (const [name, kind] of ranked.filter(Boolean)) {
  if (/[/?#%+\\]/.test(name) || taken.has(name.toLowerCase())) continue; // unsafe as a folder name, or a case clash
  taken.add(name.toLowerCase());
  const folder = name.replace(/ /g, '+');
  const src = existsSync(join(mirror, 'pages', dirOf.get(name) || '', 'content.md')) ? await readFile(join(mirror, 'pages', dirOf.get(name), 'content.md'), 'utf8') : '';
  const m = articleMeta(name);
  if (!m.known) m.description = describe(src, m.title);
  const url = `${SITE}wiki/${encodeURIComponent(name).replace(/%20/g, '+')}/`;
  await write(`wiki/${folder}/index.html`, withSeo(shell, seoTags({ title: `${m.title} — nLab`, description: m.description, url, image: m.image, type: 'article', jsonld: articleJsonld(m) })));
  urls.push(url);
  made += 1;
}

// CQTS pages
const CQTS = {
  people: ['People', 'The director, principal investigators, investigators, researchers and alumni of the Center for Quantum and Topological Systems at NYU Abu Dhabi.'],
  talks: ['Talks', 'A calendar of the talks of the Center for Quantum and Topological Systems at NYU Abu Dhabi, with slides, videos and papers.'],
};
const cqShell = await read('cqts/index.html');
urls.push(`${SITE}cqts/`);
for (const [slug, [title, description]] of Object.entries(CQTS)) {
  const url = `${SITE}cqts/${slug}/`;
  await write(`cqts/${slug}/index.html`, withSeo(cqShell, seoTags({ title: `${title} — CQTS, NYU Abu Dhabi`, description, url, image: 'og/cqts.jpg' })));
  urls.push(url);
}
for (const [slug, { name }] of Object.entries(PEOPLE)) {
  const url = `${SITE}cqts/${slug}/`;
  await write(`cqts/${slug}/index.html`, withSeo(cqShell, seoTags({
    title: `${name} — CQTS, NYU Abu Dhabi`,
    description: `${name} — profile, research interests and contact details at the Center for Quantum and Topological Systems, NYU Abu Dhabi.`,
    url, image: 'og/cqts.jpg', type: 'profile',
    jsonld: { '@context': 'https://schema.org', '@type': 'ProfilePage', name: `${name} — CQTS`, url, mainEntity: { '@type': 'Person', name }, isPartOf: { '@type': 'ResearchOrganization', name: 'Center for Quantum and Topological Systems' } },
  })));
  urls.push(url);
}

// 404: the app shell (serves every other article and old .html links), not indexed itself
await write('404.html', withSeo(shell, `<title>nLab</title>\n<meta name="robots" content="noindex">`));
await write('suggestions/index.html', withSeo(shell, `<title>Suggestions — nLab</title>\n<meta name="robots" content="noindex">`));
await write('profile/index.html', withSeo(shell, `<title>My profile — nLab</title>\n<meta name="robots" content="noindex">`));
await write('profile/settings/index.html', withSeo(shell, `<title>Profile settings — nLab</title>\n<meta name="robots" content="noindex">`));

const today = new Date().toISOString().slice(0, 10);
const top = [SITE, `${SITE}library/`, `${SITE}forum/`, `${SITE}recent`, `${SITE}all`, `${SITE}write`];
await write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...top, ...urls].map((u) => `  <url><loc>${u.replace(/&/g, '&amp;')}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`);
await write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
console.log(`SEO: ${made} article pages, ${Object.keys(CQTS).length} CQTS pages, sitemap with ${top.length + urls.length} URLs.`);
