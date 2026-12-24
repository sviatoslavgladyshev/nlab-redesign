import { defineConfig, loadEnv } from 'vite';
import { resolve } from 'node:path';
import { articleMeta } from './scripts/article-meta.mjs';

// Live nLab content is fetched through this proxy, so the browser never hits CORS.
const nlabProxy = {
  '/nlab-api': {
    target: 'https://ncatlab.org',
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/nlab-api/, ''),
    headers: { 'User-Agent': 'Mozilla/5.0 (nLab redesign prototype)' },
    // Keep nLab's redirects (e.g. "anyon" → "braid group statistics") inside the proxy
    configure: (proxy) => proxy.on('proxyRes', (res) => {
      const loc = res.headers.location;
      if (loc) res.headers.location = loc.replace(/^https?:\/\/ncatlab\.org/, '/nlab-api');
    }),
  },
  // nForum (Zulip): anonymous read access to its public channels
  '/nforum-api': {
    target: 'https://nforum.ncatlab.org',
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/nforum-api/, ''),
  },
};

// One page, index.html, answers every address of the app; src/router.js shows the right view. In dev through this
// rewrite; for the published site scripts/seo.mjs writes a copy for each address, with its own title and preview.
const APP_ROUTES = /^\/((library|forum|cqts)(\/[a-z0-9-]*)?|wiki\/.*|search|recent|all|write|suggestions|profile(?:\/settings)?|page\.html)(\/)?$/;
const PAGE_OF = (path) => (/^\/(library|forum|cqts)(\/|$)/.exec(path)?.[1] || (APP_ROUTES.test(path) ? 'wiki' : '')).replace(/$/, '/index.html').replace(/^\//, '');
// ---------- SEO: titles, descriptions, link previews, structured data ----------
export const SITE = 'https://sviatoslavgladyshev.github.io/nlab-redesign/';
export const PAGES = {
  'index.html': { path: '', image: 'og/home.jpg',
    title: 'nLab — the open wiki for mathematics and physics',
    description: 'Read and write the nLab: 20,000+ pages on mathematics and physics from the higher-structures point of view. Search, browse by field and author, discuss in the forum, and edit with LaTeX.' },
  'library/index.html': { path: 'library/', image: 'og/library.jpg',
    title: 'Library — every nLab page by field, kind and author',
    description: 'Browse all 20,000+ pages of the nLab: concepts, theorems, people and references, filtered by field (category theory, homotopy theory, geometry, physics…) and sorted by how often they are cited.' },
  'forum/index.html': { path: 'forum/', image: 'og/forum.jpg',
    title: 'Forum — discussion of and around the nLab',
    description: 'Questions about nLab pages, corrections, new results and announcements of every edit, in the nForum community.' },
  'cqts/index.html': { path: 'cqts/', image: 'og/cqts.jpg',
    title: 'Center for Quantum and Topological Systems (CQTS) — NYU Abu Dhabi',
    description: 'CQTS at NYU Abu Dhabi studies fundamental questions of quantum systems with a focus on topological stabilization: topological order, quantum materials, sensing and computing. People, talks and the calendar of the Quantum Colloquium.' },
  'wiki/index.html': { path: 'wiki/', image: 'og/article.jpg',
    title: 'nLab', description: 'An article on the nLab, the open wiki for mathematics and physics.' },
};
// pages without a folder of their own
export const TOOLS = {
  write: { path: 'write', image: 'og/write.jpg', title: 'Write a page — nLab',
    description: 'Write a page of the nLab as it will look, with formulas, theorems, diagrams, tables and charts, in text or in LaTeX.' },
  recent: { path: 'recent', image: 'og/recent.jpg', title: 'Recent changes — nLab', description: 'The latest edits to the pages of the nLab, who made them and what they changed.' },
  all: { path: 'all', image: 'og/all.jpg', title: 'All pages — nLab', description: 'Every page of the nLab from A to Z.' },
  search: { path: 'search', image: 'og/search.jpg', title: 'Search — nLab', description: 'Search every page of the nLab by title, person and meaning.' },
};
const OG_VERSION = 2; // raise it when the look of the link pictures changes: other sites keep a picture until its address changes
const attr = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export function seoTags({ title, description, url, image, type = 'website', jsonld }) {
  const picture = `${SITE}${image}?v=${OG_VERSION}`;
  return [
    `<title>${attr(title)}</title>`,
    `<meta name="description" content="${attr(description)}">`,
    `<link rel="canonical" href="${attr(url)}">`,
    '<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">',
    '<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">',
    `<meta property="og:type" content="${type}">`,
    '<meta property="og:site_name" content="nLab">',
    `<meta property="og:title" content="${attr(title)}">`,
    `<meta property="og:description" content="${attr(description)}">`,
    `<meta property="og:url" content="${attr(url)}">`,
    `<meta property="og:image" content="${attr(picture)}">`,
    '<meta property="og:image:type" content="image/jpeg">',
    `<meta property="og:image:alt" content="${attr(title)}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${attr(title)}">`,
    `<meta name="twitter:description" content="${attr(description)}">`,
    `<meta name="twitter:image" content="${attr(picture)}">`,
    jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>` : '',
  ].filter(Boolean).join('\n');
}
export const JSONLD = {
  'index.html': { '@context': 'https://schema.org', '@type': 'WebSite', name: 'nLab', url: SITE,
    potentialAction: { '@type': 'SearchAction', target: `${SITE}search?q={query}`, 'query-input': 'required name=query' } },
  'cqts/index.html': { '@context': 'https://schema.org', '@type': 'ResearchOrganization', name: 'Center for Quantum and Topological Systems',
    alternateName: 'CQTS', url: `${SITE}cqts/`, logo: `${SITE}brand/cqts-logo.png`, foundingDate: '2021',
    parentOrganization: { '@type': 'CollegeOrUniversity', name: 'New York University Abu Dhabi' } },
};

export const articleJsonld = (m) => {
  const url = `${SITE}wiki/${encodeURIComponent(m.name).replace(/%20/g, '+')}/`;
  return m.kind === 'p'
    ? { '@context': 'https://schema.org', '@type': 'ProfilePage', name: `${m.title} — nLab`, url, description: m.description, mainEntity: { '@type': 'Person', name: m.title } }
    : { '@context': 'https://schema.org', '@type': 'Article', headline: m.title, name: m.title, url, description: m.description, image: SITE + m.image, about: m.fields, inLanguage: 'en', isPartOf: { '@type': 'WebSite', name: 'nLab', url: SITE } };
};
// The first paint waits for the page's own small script (about 30 KB), which fills in icons and the header's light;
// otherwise a page change would show the page half built.
const wholeFirstPaint = {
  name: 'whole-first-paint',
  transformIndexHtml: { order: 'post', handler: (html) => html.replace(/<script type="module"(?=[^>]*src="[^"]*\/(?:src\/main|assets\/))/g, '<script type="module" blocking="render"') },
};
const cleanUrls = (base) => ({
  name: 'clean-urls',
  transformIndexHtml(html, ctx) {
    const key = PAGE_OF(decodeURIComponent((ctx.originalUrl || '/').split('?')[0]));
    let out = html.replace('<head>', `<head>\n<base href="${base}">`);
    // an article (dev server): its own title, summary and preview image
    const art = key === 'wiki/index.html' && decodeURIComponent((ctx.originalUrl || '').split('?')[0]).match(/^\/wiki\/(.+?)\/?$/);
    if (art) {
      const m = articleMeta(art[1]);
      out = out.replace(/<title>[\s\S]*?<\/title>\n?/, '').replace(/<meta name="description"[^>]*>\n?/, '');
      return out.replace('</head>', `${seoTags({ title: `${m.title} — nLab`, description: m.description, url: `${SITE}wiki/${encodeURIComponent(m.name).replace(/%20/g, '+')}/`, image: m.image, type: 'article', jsonld: articleJsonld(m) })}\n</head>`);
    }
    if (key) {
      const pg = TOOLS[(ctx.originalUrl || '').split('?')[0].slice(1)] || PAGES[key];
      out = out.replace(/<title>[\s\S]*?<\/title>\n?/, '').replace(/<meta name="description"[^>]*>\n?/, '');
      out = out.replace('</head>', `${seoTags({ ...pg, url: SITE + pg.path, jsonld: JSONLD[key] })}\n</head>`);
    }
    return out;
  },
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const [path, query = ''] = req.url.split('?');
      if (APP_ROUTES.test(path) && !/\.(js|css|svg|json|png|jpg|woff2?)$/.test(path)) req.url = `/index.html${query ? `?${query}` : ''}`;
      next();
    });
  },
});

export default defineConfig(({ command, mode }) => {
  const token = loadEnv(mode, import.meta.dirname, 'VITE_POSTHOG_').VITE_POSTHOG_PROJECT_TOKEN?.trim();
  if (token && !token.startsWith('phc_')) {
    throw new Error('VITE_POSTHOG_PROJECT_TOKEN must contain a public PostHog project token beginning with phc_.');
  }
  const base = command === 'build' ? '/nlab-redesign/' : '/';
  return {
    base,
    plugins: [cleanUrls(base), wholeFirstPaint],
    server: { port: 5173, open: true, proxy: nlabProxy },
    preview: { port: 4173, proxy: nlabProxy },
    build: { manifest: true }, // scripts/seo.mjs reads from it which files each view needs
  };
});
