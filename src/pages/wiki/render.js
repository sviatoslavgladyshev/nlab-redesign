// Turning nLab source into the article view: includes, numbering, references, diagrams,
// link-card lists, category chips, missing-page links, the table of contents and the context panel.
import { hold as holdCharts } from '../../ui/chart.js';
import { esc, clean, pageUrl, fetchSource, resolvePage, displayTitle } from '../../core/nlab.js';
import { renderSource, expandIncludes, contextSource, resolveRefs } from '../../core/markup.js';
import { fillPreview } from '../../ui/preview.js';
import { $, $$, visit } from './shell.js';
import { applyFocusRead } from './reading.js';
import { dbEnabled, pagesExist } from '../../core/db.js';
import { bibliographyText, parseBibliography } from '../../core/bibliography.js';

const getSource = async (n) => (await fetchSource(n)).source;

// a heading's words; its formulas also carry hidden TeX, which must not be copied anywhere
export const headText = (h) => { const c = h.cloneNode(true); c.querySelectorAll('.katex-mathml').forEach((x) => x.remove()); return c.textContent.trim(); };
const headHtml = (h) => { const c = h.cloneNode(true); c.querySelectorAll('.katex-mathml').forEach((x) => x.remove()); c.querySelectorAll('a').forEach((x) => x.replaceWith(...x.childNodes)); c.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id')); return c.innerHTML.trim(); };

export function numberEnvs(root) {
  let n = 0;
  root.querySelectorAll('[class^="num_"] > h6, [class*=" num_"] > h6').forEach((h) => { n += 1; if (!/\d/.test(headText(h))) h.append(` ${n}`); });
}
const previewIO = new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (!e.isIntersecting) return;
    previewIO.unobserve(e.target);
    const a = e.target;
    fillPreview(a.querySelector('.ll-ex'), a.dataset.wiki.split('#')[0], a.classList.contains('missing'));
  });
}, { rootMargin: '300px' });

// Bullet lists that are only links to other pages ("Related entries", "Basic facts"…) become a card grid
function linkLists(root) {
  const linksOf = (li) => [...li.querySelectorAll(':scope > a[href], :scope > p > a[href]')];
  const onlyLinks = (li) => {
    const links = linksOf(li);
    if (!links.length || li.querySelector('ul, ol, .katex')) return false;
    let rest = li.textContent;
    links.forEach((a) => { rest = rest.replace(a.textContent, ''); });
    return /^[\s,;.:·]*$/.test(rest);
  };
  root.querySelectorAll('ul').forEach((ul) => {
    const items = [...ul.children];
    if (items.length < 2 || ul.closest('.link-list') || !items.every(onlyLinks)) return;
    ul.classList.add('link-list');
    items.forEach((li) => {
      const links = linksOf(li);
      if (links.length === 1) {
        const a = links[0];
        const title = document.createElement('span');
        title.className = 'll-t';
        title.append(...a.childNodes);
        if (title.childNodes.length === 1 && title.firstChild.nodeType === 3) title.textContent = displayTitle(title.textContent);
        a.append(title);
        if (a.dataset.wiki) { a.insertAdjacentHTML('beforeend', '<span class="ll-ex"></span>'); previewIO.observe(a); }
        a.insertAdjacentHTML('beforeend', '<span class="ll-go" aria-hidden="true">→</span>');
        li.replaceChildren(a);
      } else {
        li.classList.add('ll-multi');
        li.replaceChildren(...links.flatMap((a, i) => (i ? [document.createTextNode(' · '), a] : [a])));
      }
    });
  });
}

// A diagram the build hasn't drawn yet: say so and link to it on the nLab, never show its source
export function diagramFallback(root, name) {
  root.querySelectorAll('img[data-diagram]').forEach((img) => img.addEventListener('error', () => {
    const page = name || document.querySelector('#crumb-current')?.textContent.trim();
    const note = document.createElement('p');
    note.className = 'no-render';
    note.innerHTML = page ? `<a href="https://ncatlab.org/nlab/show/${encodeURIComponent(page).replace(/%20/g, '+')}" target="_blank" rel="noopener">See this diagram on the nLab</a>` : 'Diagram';
    img.replaceWith(note);
  }, { once: true }));
}

// Links to pages that don't exist yet turn red and open the editor. A page is missing if neither the
// nLab index nor the site's database (pages created here) has it.
async function markMissing(root) {
  const target = (a) => a.dataset.wiki.split('#')[0];
  const links = $$('a[data-wiki]', root);
  const missing = (await Promise.all(links.map(async (a) => ((await resolvePage(target(a))) ? null : a)))).filter(Boolean);
  let created = new Set();
  if (missing.length && dbEnabled) { try { created = await pagesExist([...new Set(missing.map(target))]); } catch { /* offline */ } }
  missing.filter((a) => !created.has(target(a).toLowerCase())).forEach((a) => {
    a.classList.add('missing'); a.title = 'This page doesn’t exist yet — click to create it'; a.href = pageUrl(target(a), 'new');
  });
}

let spy;
export function buildToc(body) {
  if (!body.isConnected) return; // another page has been opened meanwhile
  spy?.disconnect();
  const heads = [...body.querySelectorAll('h2[id], h3[id]')];
  const toc = $('#a-toc');
  toc.innerHTML = ''; $('#toc-top').hidden = true;
  const hasCtx = !$('#ctx-tab').hidden;
  $('#a-side').hidden = !heads.length && !hasCtx;
  document.body.classList.toggle('has-side', heads.length > 0 || hasCtx);
  $('[data-tab="toc"]').hidden = !heads.length;
  if (!heads.length) { if (hasCtx) activateTab('ctx'); return; }
  if (!hasCtx) activateTab('toc');
  let s2 = 0, s3 = 0;
  toc.innerHTML = heads.map((h) => {
    const lvl = h.tagName[1];
    if (lvl === '2') { s2 += 1; s3 = 0; } else s3 += 1;
    return `<a href="#${esc(h.id)}" class="lvl-${lvl}" data-s="${s2}"><span class="no">${lvl === '2' ? s2 : `${s2}.${s3}`}</span>${headHtml(h)}</a>`;
  }).join('');
  // where there is no room beside the text, its sections are also listed before it; the button leads to all of them
  const main = heads.filter((h) => h.tagName === 'H2');
  $('#toc-top').innerHTML = `<h2>Contents</h2>${main.map((h) => `<a href="#${esc(h.id)}">${headHtml(h)}</a>`).join('')}`;
  $('#toc-top').hidden = main.length < 2;
  // a long list opens only at the section being read
  const open = (n) => { if (heads.length > 14) toc.querySelectorAll('.lvl-3').forEach((a) => a.classList.toggle('is-shut', a.dataset.s !== n)); };
  open('1');
  const links = new Map([...toc.querySelectorAll('a')].map((a) => [a.getAttribute('href').slice(1), a]));
  toc.firstElementChild.classList.add('on');
  spy = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      toc.querySelectorAll('.on').forEach((a) => a.classList.remove('on'));
      const a = links.get(e.target.id);
      if (!a) return;
      a.classList.add('on'); open(a.dataset.s);
      if (toc.hidden || toc.scrollHeight <= toc.clientHeight) return;
      const item = a.getBoundingClientRect();
      const panel = toc.getBoundingClientRect();
      if (item.top < panel.top) toc.scrollTop += item.top - panel.top;
      else if (item.bottom > panel.bottom) toc.scrollTop += item.bottom - panel.bottom;
    });
  }, { rootMargin: '-80px 0px -70% 0px' });
  heads.forEach((h) => spy.observe(h));
}
// Phones and upright tablets: the contents become a floating button with a bottom sheet
const tocFab = Object.assign(document.createElement('button'), { type: 'button', className: 'toc-fab', innerHTML: '<i data-lucide="list-tree"></i><span>Contents</span>' });
tocFab.setAttribute('aria-expanded', 'false');
const toggleToc = (on) => { $('#a-side').classList.toggle('open', on); tocFab.setAttribute('aria-expanded', String(on)); document.body.classList.toggle('sheet-open', on && innerWidth <= 960); };

function activateTab(name) {
  $$('.side-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
  $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== name; });
}
export function bindSide(root) { // once, when the wiki is first shown
  root.append(tocFab);
  tocFab.addEventListener('click', () => toggleToc(!$('#a-side').classList.contains('open')));
  $('#a-side').addEventListener('click', (e) => { if (e.target.closest('a') || e.target === $('#a-side')) toggleToc(false); });
  document.addEventListener('click', (e) => { if (root.isConnected && $('#a-side').classList.contains('open') && !e.target.closest('#a-side, .toc-fab')) { e.preventDefault(); toggleToc(false); } }); // a tap beside it
  $$('.side-tabs button').forEach((b) => b.addEventListener('click', () => activateTab(b.dataset.tab)));
}

// "category: people, physics" lines at the end of a page become links
const CATS = [[/^people$/, 'library/?kind=p', 'People'], [/^reference/, 'library/?kind=r', 'References']];
function categoryChips(body) {
  $$('p', body).forEach((p) => {
    const m = p.textContent.trim().match(/^category:\s*(.+)$/i);
    if (!m || p.children.length > 3) return;
    const cats = m[1].split(',').map((c) => c.trim()).filter(Boolean);
    if (!cats.length) return;
    const nav = document.createElement('nav');
    nav.className = 'a-cats';
    nav.setAttribute('aria-label', 'Categories');
    nav.innerHTML = `<span class="a-cats-l">Filed under</span>${cats.map((c) => {
      const lc = c.toLowerCase();
      const [, href, label] = CATS.find(([re]) => re.test(lc)) || [];
      return `<a href="${esc(href || `search?q=${encodeURIComponent(c)}`)}">${esc(label || c.replace(/^./, (x) => x.toUpperCase()))}</a>`;
    }).join('')}`;
    p.replaceWith(nav);
  });
}

// page names in links are typed with "--" for a dash
const linkDashes = (el) => el.querySelectorAll('a').forEach((a) => a.childNodes.forEach((n) => { if (n.nodeType === 3) n.data = n.data.replace(/ ---? /g, ' – '); }));

// `book`: the page's name, for an article set in a book (pages/library/book.js): plain lists, no previews, no contents
// `preview`: the same article, beside its source in the editor
export async function renderInto(body, src, { book, preview } = {}) {
  const expanded = await expandIncludes(src, getSource);
  const bib = bibliographyText(expanded);
  const bibliography = bib ? (await parseBibliography(bib).catch(() => ({ entries: [] }))).entries : undefined;
  body.innerHTML = renderSource(expanded, { bibliography });
  clean(body);
  linkDashes(body);
  numberEnvs(body);
  resolveRefs(body);
  diagramFallback(body, book);
  if (book) { body.querySelectorAll('nlab-chart').forEach((c, i) => { c.dataset.hold = ''; c.dataset.no = i; }); body.querySelectorAll('p').forEach((p) => { if (/^category:/i.test(p.textContent.trim())) p.remove(); }); markMissing(body).then(() => body.dispatchEvent(new Event('links'))); return; }
  linkLists(body);
  body.classList.toggle('has-photos', /^category:\s*people/im.test(src)); // dark mode adapts drawings, not faces
  categoryChips(body);
  if (preview) { markMissing(body); return; }
  holdCharts(body);
  applyFocusRead(body);
  markMissing(body);
  buildToc(body);
}

export async function renderContext(src) {
  const ctx = contextSource(src);
  const box = $('#a-ctx');
  if (!ctx.trim()) { $('#ctx-tab').hidden = true; box.innerHTML = ''; return; }
  const still = visit(), text = await expandIncludes(ctx, getSource);
  if (!still()) return;
  box.innerHTML = renderSource(text, { context: true });
  clean(box);
  linkDashes(box);
  box.querySelectorAll('.hide').forEach((h, i) => {
    const head = h.previousElementSibling;
    if (!head || !/^H[3-6]$/.test(head.tagName)) return;
    head.classList.add('ctx-toggle');
    head.setAttribute('aria-expanded', String(i === 0));
    h.hidden = i !== 0;
    head.addEventListener('click', () => { h.hidden = !h.hidden; head.setAttribute('aria-expanded', String(!h.hidden)); });
  });
  box.querySelectorAll('h1, h2, h3').forEach((h) => { if (/^\s*context\s*$/i.test(h.textContent)) h.remove(); });
  $('#ctx-tab').hidden = false;
}
