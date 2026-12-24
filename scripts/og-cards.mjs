// Draws the pictures people see when they share a link (1200×630 JPEG), in the look of the site: one for each section and one
// for each of the most-linked articles, with the title, the first sentence and the 3D model of the article's field.
// Uses the locally installed Chrome. The models, the shelf and the quantum computer in scripts/og/ are photographs of the site.
//
//   node scripts/og-cards.mjs [number-of-articles]     (default 1000; the rest use og/article.jpg)
//
// Writes public/og/<section>.jpg and public/og/wiki/<slug>.jpg. Articles that have one are skipped; --force draws all again.
// After a change of the look, raise OG_VERSION in vite.config.js, so that other sites fetch the new pictures.
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync, readFileSync } from 'node:fs';
import { articleMeta, allArticles, ogSlug } from './article-meta.mjs';

const LIMIT = +(process.argv.find((a) => /^\d+$/.test(a)) || 1000);
const FORCE = process.argv.includes('--force');
const ROOT = new URL('../', import.meta.url);
const OUT = new URL('public/og/', ROOT);
mkdirSync(new URL('wiki/', OUT), { recursive: true });
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const data = (path, type) => `data:${type};base64,${readFileSync(new URL(path, ROOT)).toString('base64')}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const LOGO = '<svg class="brand-mark" width="29" height="28" viewBox="0 0 190 181" aria-hidden="true"><path fill="#226622" d="M72.8 145c-1.6 17.3-15.7 10-23.6 20.2-5.6 7.3 4.8 15 11.4 15 11.5-.2 19-13.4 26.4-20.3 3.3-3 8.2-4 11.2-7.2a14 14 0 0 0 2.9-11.1c-1.4-9.6-12.4-18.6-16.9-27.2-5-9.6-10.7-27.4-24.1-27.7-17.4-.3-.4 26 4.7 30.7 2.4 2.3 5.4 4.1 7.3 6.9 1.6 2.3 2.1 5.8-1 7.2-5.9 2.6-12.4-6.3-15.5-10-8.8-10.6-15.5-23-26.2-31.8-5.2-4.3-11.8-8-18-3.7-7.3 4.9-4.2 12.9.2 18.5a81 81 0 0 0 30.7 23c3.3 1.5 12.8 5.6 10 10.7-2.5 5.2-11.7 3-15.6 1.1-8.4-3.8-24.3-21.3-34.4-13.7-3.5 2.6-2.3 7.6-1.2 11.1 2.8 9 12.2 17.2 20.9 20.5 17.3 6.7 34.3-8 50.8-12.1z"/><path fill="#a41e32" d="M145.9 121.3c-.2-7.5 0-19.6-4.5-26-5.4-7.5-12.9-1-14.1 5.8-1.4 7.8 2.7 14.1 4.8 21.3 3.4 12 5.8 29-.8 40.1-3.6-6.7-5.2-13-7-20.4-2.1-8.2-12.8-13.2-15.1-1.9-2 9.7 9 21.2 12 30.1 1.2 4 2 8.8 6.4 10.3 6.9 2.3 13.3-4.7 17.7-8.8 12.2-11.5 36.6-20.7 43.4-36.4 6.7-15.7-13.7-14-21.3-7.2-9.1 8-11.9 20.5-23.6 25.1 7.5-23.7 31.8-37.6 38.4-61.4 2-7.3-.8-29.6-13-19.8-14.5 11.6-6.6 37.6-23.3 49.2z"/><path fill="#193c78" d="M86.3 47.5c0-13-10.2-27.6-5.8-40.4 2.8-8.4 14.1-10.1 17-1 3.8 11.6-.3 26.3-1.8 38 11.7-.7 10.5-16 14.8-24.3 2.1-4.2 5.7-9.1 11-6.7 6 2.7 7.4 9.2 6.6 15.1-2.2 14-12.2 18.8-22.4 27-3.4 2.7-8 6.6-5.9 11.6 2 4.4 7 4.5 10.7 2.8 7.4-3.3 13.4-16.5 21.7-16 14.6.7 12 21.9.9 26.2-5 1.9-10.2 2.3-15.2 3.9-5.8 1.8-9.4 8.7-15.7 8.9-6.1.1-9-6.9-14.3-9-14.4-6-33.3-2-44.7-14.7-3.7-4.2-9.6-12-4.9-17.4 9.3-10.7 28 7.2 35.7 12 2 1.1 11 6.9 11.4 1.1.4-5.2-10-8.2-13.5-10-11.1-5.2-30-15.3-35-27.3-2.5-6 2.8-13.8 9.4-13.6 6.9.2 13.4 7 17.5 12C70.9 34 75 43.8 86.3 47.4z"/></svg>';
const BLUE = '#1d4f91', GREEN = '#226622', RED = '#a41e32';
const GLOW = { [BLUE]: '#5b8cff', [GREEN]: '#5fcf6e', [RED]: '#ff6f86' }; // the light is the same colour, only brighter
// the model that stands for a field, as on the home page
const MODELS = { 'Category theory': ['category', BLUE], 'Topos theory': ['category', BLUE], 'Homotopy theory & topology': ['topology', GREEN], Cohomology: ['topology', GREEN], Physics: ['physics', RED],
  'Logic & foundations': ['logic', BLUE], Combinatorics: ['logic', BLUE], Geometry: ['geometry', GREEN], Analysis: ['geometry', GREEN], Algebra: ['algebra', RED], 'Lie theory': ['algebra', RED] };
const NAMES = [...new Set(Object.values(MODELS).map(([name]) => name))];

const CSS = `
@font-face { font-family: Geist; src: url(${data('src/fonts/geist/Geist-VariableFont_wght.ttf', 'font/ttf')}); font-weight: 100 900; }
@font-face { font-family: KMath; src: url(${data('node_modules/katex/dist/fonts/KaTeX_Math-Italic.woff2', 'font/woff2')}); }
@font-face { font-family: KMain; src: url(${data('node_modules/katex/dist/fonts/KaTeX_Main-Regular.woff2', 'font/woff2')}); }
@font-face { font-family: KBig; src: url(${data('node_modules/katex/dist/fonts/KaTeX_Size2-Regular.woff2', 'font/woff2')}); }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; overflow: hidden; font-family: Geist, sans-serif; -webkit-font-smoothing: antialiased; }
.card { position: relative; width: 1200px; height: 630px; overflow: hidden; background: #fff; color: #111214; }
.light { position: absolute; inset: 0; background: radial-gradient(closest-side, color-mix(in srgb, var(--l) var(--much, 40%), transparent), color-mix(in srgb, var(--l) 13%, transparent) 55%, transparent) var(--x, 50%) var(--y, 45%) / 1300px 900px no-repeat; }
.brand { position: absolute; left: 72px; top: 60px; display: flex; align-items: center; gap: 13px; font-size: 34px; font-weight: 600; letter-spacing: -.035em; }
.brand svg { width: 45px; height: 43px; }
h1 { font-weight: 600; letter-spacing: -.045em; line-height: 1.04; text-wrap: balance; overflow-wrap: break-word; }
h1 span { color: var(--c); }
.lead { font-size: 34px; letter-spacing: -.025em; color: #4b4f56; }
.middle { position: absolute; inset: 60px 60px 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 14px; }
.middle h1 { font-size: 98px; }
.sign { position: absolute; color: var(--c); line-height: 1; }
.article { position: absolute; left: 72px; top: 130px; bottom: 60px; width: 660px; display: flex; flex-direction: column; justify-content: center; gap: 26px; }
.article.wide { width: 930px; }
.article p { font-size: 29px; line-height: 1.42; letter-spacing: -.015em; color: #4b4f56; text-wrap: pretty; }
.model { position: absolute; right: 78px; top: 0; bottom: 0; width: 330px; display: grid; place-items: center; }
.model div { width: 330px; height: 400px; background: center / contain no-repeat; }
${NAMES.map((n) => `.m-${n} { background-image: url(${data(`scripts/og/${n}.webp`, 'image/webp')}) !important; }`).join('\n')}
.shelf { position: absolute; left: 195px; top: 268px; width: 810px; mix-blend-mode: multiply; -webkit-mask: linear-gradient(#000 86%, transparent); }
.dark { background: #000 center / cover no-repeat; color: #fff; }
.dark .side { position: absolute; left: 72px; top: 215px; }
.dark h1 { font-size: 76px; } .dark .lead { color: #bdb3cc; margin-top: 22px; font-size: 32px; }
`;
const brand = `<div class="brand">${LOGO}nLab</div>`;
// symbols float in the light: near ones sharp, far ones blurred
const SIGNS = [['∮', 'KBig', 80, 158, 60, 0, .5], ['ψ', 'KMath', 300, 70, 50, 3, .35], ['∇', 'KMain', 812, 62, 48, 3, .35], ['λ', 'KMath', 1030, 128, 72, 1, .45], ['ℵ', 'KMain', 70, 452, 54, 3, .35], ['Σ', 'KMain', 272, 528, 64, 1.5, .4], ['⊗', 'KMain', 700, 556, 46, 3, .35], ['∂', 'KMain', 1078, 420, 84, 0, .5]];
const signs = (some = SIGNS) => some.map(([s, f, x, y, size, blur, o]) => `<span class="sign" style="font:${size}px ${f};left:${x}px;top:${y}px;filter:blur(${blur}px);opacity:${o}">${s}</span>`).join('');
const middle = (c, lead, title) => `<div class="card" style="--c:${c};--l:${GLOW[c]}"><i class="light"></i>${signs()}${brand}<div class="middle"><p class="lead">${lead}</p><h1>${title}</h1></div></div>`;

const SECTIONS = {
  home: middle(BLUE, 'A wiki-lab for', 'mathematics <span>&amp;</span> physics'),
  article: middle(BLUE, 'A page of', 'the nLab'),
  write: middle(BLUE, 'Write mathematics', 'as it will look'),
  search: middle(BLUE, 'Search the nLab', 'Every page'),
  all: middle(GREEN, 'From A to Z', 'All pages'),
  recent: middle(RED, 'On the nLab', 'Recent changes'),
  forum: middle(RED, 'The forum', 'Talk it over'),
  library: `<div class="card" style="--c:${GREEN};--l:${GLOW[GREEN]};--y:20%"><i class="light"></i>${brand}<div class="middle" style="inset:104px 60px auto;gap:4px"><p class="lead">The library</p><h1 style="font-size:78px">Take a book off the shelf</h1></div><img class="shelf" src="${data('scripts/og/shelf.jpg', 'image/jpeg')}"></div>`,
  cqts: `<div class="card dark" style="background-image:url(${data('scripts/og/computer.jpg', 'image/jpeg')})"><div class="side"><h1>Quantum and<br>topological<br>systems</h1><p class="lead">CQTS, NYU Abu Dhabi</p></div></div>`,
};

// the first sentence, if it can be read without formulas in it
const sentence = (m) => {
  if (!m.known || !m.summary) return '';
  const s = m.summary.match(/^.{25,}?[^.\s]{3,}\.(?=\s+[A-Z(]|$)/)?.[0] || m.summary;
  return s.length <= 170 && /^[A-Z“"(∞]/.test(s) && !/^(One of|More |That |This |These |Then |Here |There |Hence |Thus |Therefore |However|So |But |And |Also |Now |Let |If |We |It |They |Such |For |Similarly|Equivalently|Another|In particular|In effect|Again|Notice|Recall|See )/.test(s) && /[.!?)]$/.test(s) && !/[\\^_{}|=…]|\(\)|:$/.test(s) ? s : '';
};
const article = (raw) => {
  const m = { ...raw, title: raw.title.replace(/infinity(?=[,-])/gi, '∞').replace(/\s--\s/g, ' – '), summary: raw.summary.replace(/\b(is|the|a|of) \1\b/g, '$1') };
  const [model, c] = (m.kind !== 'p' && m.fields.map((f) => MODELS[f]).find(Boolean)) || ['', m.kind === 'p' ? RED : BLUE];
  const said = sentence(m), n = m.title.length, longest = Math.max(...m.title.split(/[\s-]/).map((w) => w.length));
  const size = Math.min(n > 70 ? 46 : n > 44 ? 56 : n > 24 ? 68 : 84, (model ? 1120 : 1700) / longest);
  return `<div class="card" style="--c:${c};--l:${GLOW[c]};--much:32%;--x:${model ? 128 : 60}%;--y:50%"><i class="light"></i>${model ? '' : signs(SIGNS.filter(([s]) => 'λ∂∇'.includes(s)))}${brand}
    <div class="article ${model ? '' : 'wide'}"><h1 style="font-size:${size}px">${esc(m.title)}</h1>${said ? `<p>${esc(said)}</p>` : ''}</div>${model ? `<div class="model"><div class="m-${model}"></div></div>` : ''}</div>`;
};

const lib = JSON.parse(readFileSync(new URL('public/snapshot/library.json', ROOT), 'utf8'));
const names = lib.pages.filter((p) => p[1] !== 's').sort((a, b) => b[2] - a[2]).slice(0, LIMIT).map((p) => p[0]);
if (!names.includes('Center for Quantum and Topological Systems')) names.push('Center for Quantum and Topological Systems');
// articles that were among them once have a picture too
for (const { name } of allArticles()) if (existsSync(new URL(`wiki/${ogSlug(name)}.jpg`, OUT)) && !names.includes(name)) names.push(name);
const todo = [...Object.entries(SECTIONS).map(([file, html]) => [`${file}.jpg`, () => html]),
  ...names.map((n) => [`wiki/${ogSlug(n)}.jpg`, () => article(articleMeta(n))]).filter(([file]) => FORCE || !existsSync(new URL(file, OUT)))];

const browser = await chromium.launch({ executablePath: CHROME });
let next = 0, tight = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(`<!doctype html><html><head><style>${CSS}</style></head><body></body></html>`);
  await page.evaluate(() => Promise.all(['600 80px Geist', '400 30px Geist', '40px KMath', '40px KMain', '40px KBig'].map((f) => document.fonts.load(f, 'aψ∮'))));
  while (next < todo.length) {
    const [file, html] = todo[next++];
    // a title that is still too long gets smaller until everything fits
    tight += await page.evaluate(async (html) => {
      document.body.innerHTML = html; await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode()));
      const box = document.querySelector('.article'), h = box?.querySelector('h1');
      const over = () => box && (h.scrollWidth > box.clientWidth + 1 || [...box.children].reduce((s, e) => s + e.offsetHeight, 26) > box.clientHeight);
      for (let k = 0; k < 20 && over(); k++) h.style.fontSize = `${parseFloat(h.style.fontSize) * 0.93}px`;
      return over() ? 1 : 0;
    }, html());
    await page.screenshot({ path: new URL(file, OUT).pathname, type: 'jpeg', quality: file.includes('/') ? 82 : 90 });
  }
}));
await browser.close();
console.log(`Link pictures: ${todo.length} drawn, ${names.length + Object.keys(SECTIONS).length - todo.length} were there already${tight ? `, ${tight} with a title that does not fit` : ''}.`);
