// Which address shows which view, and the change from one to the next.
//
// A view is a module in pages/<name>/index.js with
//   html, css      its markup and its styles (only the styles of the view on screen are on the page)
//   init(root)     called once, when the view is first shown; returns { enter, leave }
//   enter()        every time it is shown, also for a new address in the same view: reads the address and draws
//   leave()        before it goes
// A view is kept when you leave it, so coming back finds it as it was. While it is away or on its way out,
// `here(root)` is false: listeners on the whole document ask that first.
import { icons, prepare } from './ui/app.js';
import { stage, clearStage } from './ui/sky.js';
import { step, showBack } from './ui/back.js';
import { track } from './core/analytics.js';
import { fetchSource } from './core/nlab.js';

const NLAB = 'Content from the nLab and the nForum.';
const VIEWS = {
  home: { load: () => import('./pages/home/index.js'), body: 'home', title: 'nLab — a wiki-lab for mathematics, physics and philosophy' },
  library: { load: () => import('./pages/library/index.js'), body: 'library-page', title: 'Library — nLab' },
  forum: { load: () => import('./pages/forum/index.js'), body: 'forum-page', title: 'Forum — nLab', own: true },
  cqts: { load: () => import('./pages/cqts/index.js'), body: 'center-page', title: 'CQTS — NYU Abu Dhabi', source: 'Content from the nLab page “Center for Quantum and Topological Systems”.' },
  wiki: { load: () => import('./pages/wiki/index.js'), body: 'article-page', title: 'nLab' },
}; // own: the view answers back and forward between its own addresses itself

const BASE = new URL(document.baseURI).pathname;
const inside = (url) => (url.origin === location.origin && url.pathname.startsWith(BASE) ? url.pathname.slice(BASE.length) : null);
const viewOf = (path) => (/^(index\.html)?$/.test(path) ? 'home' : /^(library|forum|cqts)(\/|$)/.exec(path)?.[1] || 'wiki');
const toneOf = (path) => (/^(library|all)(\/|$)/.test(path) ? 'green' : /^(forum|recent)(\/|$)/.test(path) ? 'red' : /^cqts(\/|$)/.test(path) ? 'violet' : '');
const isFile = (path) => /\.(?!html$)[a-z0-9]{2,5}$/i.test(path) && !/^wiki\//.test(path);

const box = document.querySelector('#view'), footer = document.querySelector('body > footer');
const css = document.head.appendChild(document.createElement('style'));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const live = {}; // the views shown so far: { root, enter, leave, css }
let current = null, turn = 0;
history.scrollRestoration = 'manual';

/* ---------- where each entry of the history was scrolled to ---------- */
const spots = new Map((() => { try { return JSON.parse(sessionStorage.getItem('nlab-scroll')) || []; } catch { return []; } })());
const entry = () => window.navigation?.currentEntry?.key || location.href;
let turning = false;
addEventListener('scroll', () => { if (!turning) spots.set(entry(), scrollY); }, { passive: true });
addEventListener('pagehide', () => { try { sessionStorage.setItem('nlab-scroll', JSON.stringify([...spots].slice(-60))); } catch { /* not remembered */ } });
// content may still be arriving: keep at it for a moment, unless the reader scrolls
function settle(mine, find) {
  const until = performance.now() + 3000, stop = new AbortController();
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(type, () => stop.abort(), { signal: stop.signal, passive: true });
  const step = () => {
    if (mine !== turn || stop.signal.aborted) return;
    if (find() || performance.now() > until) stop.abort(); else requestAnimationFrame(step);
  };
  step();
}
const toSpot = (y) => () => { scrollTo({ top: y, behavior: 'instant' }); return Math.abs(scrollY - y) < 2; };
const toHash = () => { const t = document.getElementById(decodeURIComponent(location.hash.slice(1))); t?.scrollIntoView({ block: 'start', behavior: 'instant' }); return !!t; };

/* ---------- ahead of time ---------- */
// The text of an article is asked for together with the code that shows it, and both already when the pointer rests on a
// link. Once the first page stands, the code of the other views arrives while nothing else is happening.
const articleIn = (url) => { const m = /^wiki\/(.+?)\/?$/.exec(url.split('?')[0]); try { return m && !/[?&](edit|new|suggest)\b/.test(url) ? decodeURIComponent(m[1]).replace(/\+/g, ' ') : ''; } catch { return ''; } };
function fetchAhead(path) {
  const name = articleIn(path + location.search);
  if (name) fetchSource(name).catch(() => {}); // the page itself reports what goes wrong
}
const quietly = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 1500));
function otherViews() {
  if (navigator.connection?.saveData) return;
  const left = Object.keys(VIEWS).filter((name) => name !== current);
  const next = () => { const name = left.shift(); if (name) VIEWS[name].load().catch(() => {}).then(() => quietly(next)); };
  next();
}
let resting;
addEventListener('pointerover', (e) => {
  clearTimeout(resting);
  const a = e.pointerType !== 'touch' && e.target.closest?.('a[href]'), path = a && inside(new URL(a.href, document.baseURI));
  if (path == null || path === false || isFile(path)) return;
  resting = setTimeout(() => {
    VIEWS[viewOf(path)].load().catch(() => {});
    const name = articleIn(path + new URL(a.href, document.baseURI).search);
    if (name) fetchSource(name).catch(() => {});
  }, 80);
}, { passive: true });

/* ---------- the change ---------- */
const fade = (from, to, duration, easing) => (calm.matches ? Promise.resolve()
  : Promise.all([box, footer].map((el) => { el.getAnimations().forEach((a) => a.cancel()); return el.animate({ opacity: [from, to] }, { duration, easing, fill: to ? 'none' : 'forwards' }).finished.catch(() => {}); })));

function frame(name, path) { // what the bar and the page itself show for this address
  const root = document.documentElement, tone = toneOf(path);
  if (tone) root.dataset.tone = tone; else delete root.dataset.tone;
  document.body.className = VIEWS[name].body;
  document.title = VIEWS[name].title;
  document.querySelector('#foot-source').textContent = VIEWS[name].source || NLAB;
  document.querySelectorAll('.nav-links a, .ns-links a').forEach((a) => {
    if (a.getAttribute('href').replace(/\/$/, '') === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

async function show(back = null) {
  const mine = ++turn, first = !current, path = inside(new URL(location.href)), name = viewOf(path), old = current && live[current];
  turning = true;
  clearStage();
  fetchAhead(path);
  old?.root.classList.add('is-leaving');
  const module = VIEWS[name].load();
  module.catch(() => {});
  // the same view with a new address changes at once, except where that is another page
  const quick = first || (current === name && name !== 'wiki' && name !== 'cqts');
  if (!quick) await fade(1, 0, 170, 'ease-in');
  let loaded;
  try { loaded = await module; } catch { location.reload(); return; } // a new version of the site has replaced this file
  if (mine !== turn) return;
  if (old) { await old.leave?.(); if (mine !== turn) return; }

  frame(name, path);
  if (current !== name) {
    css.textContent = loaded.css;
    let view = live[name];
    const root = view?.root || Object.assign(document.createElement('div'), { className: `view view-${name}`, innerHTML: loaded.html });
    box.replaceChildren(root);
    if (!view) { icons(); prepare(root); view = { root, ...loaded.init(root) }; live[name] = view; }
    current = name;
  }
  const { root, enter } = live[name];
  root.classList.remove('is-leaving');
  if (!back) scrollTo({ top: 0, behavior: 'instant' });
  try { enter?.(); } catch (error) { console.error(error); }
  turning = false;
  wayBack();
  stage(root);
  if (back) settle(mine, toSpot(back.y)); else if (location.hash) settle(mine, toHash);
  dispatchEvent(new Event('scroll'));
  document.documentElement.classList.add('ready');
  track('$pageview');
  if (first) quietly(otherViews);
  if (!quick) { document.activeElement?.blur?.(); fade(0, 1, 420, 'cubic-bezier(.2, .6, .2, 1)'); } else if (first) fade(0, 1, 300, 'ease-out');
  else [box, footer].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
}

/* ---------- links, buttons, back and forward ---------- */
function open(url, replace) {
  if (url.href === location.href && !replace) { scrollTo({ top: 0, behavior: calm.matches ? 'instant' : 'smooth' }); return; }
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  show();
}
addEventListener('navigate', (e) => { const { url, replace } = e.detail; if (inside(url) === null) location.href = url; else open(url, replace); });
// on window, so that whatever the page itself does with a click comes first
addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.hasAttribute('download') || (a.target && a.target !== '_self')) return;
  const url = new URL(a.href, document.baseURI), path = inside(url);
  if (path === null || isFile(path)) return;
  e.preventDefault();
  open(url);
});
const wayBack = () => { const url = new URL(location.href); if (live[current]) showBack(live[current].root, inside(url) + url.search, entry()); };
let shown, editing; // the address before, and whether it was the editor's own entry, opened over the Write page (pages/wiki/write.js)
const remember = () => { shown = location.pathname + location.search; editing = !!history.state?.workspaceEditor; };
remember();
addEventListener('popstate', (e) => {
  const name = viewOf(inside(new URL(location.href)) ?? ''), here = location.pathname + location.search, same = here === shown;
  if (document.body.classList.contains('write-page') && (editing || e.state?.workspaceEditor)) return;
  if (name === current && VIEWS[name].own) return;
  if (name === current && same) { if (location.hash) toHash(); else settle(turn, toSpot(spots.get(entry()) || 0)); return; }
  show({ y: spots.get(entry()) || 0 });
}, { capture: true });
for (const type of ['pushState', 'replaceState']) { const plain = history[type]; history[type] = function (...args) {
  const url = new URL(location.href), note = type === 'pushState' && step(inside(url) + url.search);
  plain.apply(this, args); note && note(entry()); remember();
  queueMicrotask(() => { if (!turning) wayBack(); }); // a view that changes its own address (forum); otherwise show() does it
}; }
addEventListener('popstate', () => { remember(); if (!turning) wayBack(); });

/* ---------- views are fetched before they are asked for ---------- */
const fetchView = (name) => VIEWS[name].load().catch(() => {});
document.addEventListener('pointerover', (e) => {
  const a = e.target.closest?.('a[href]'), path = a && inside(new URL(a.href, document.baseURI));
  if (path != null && !isFile(path)) fetchView(viewOf(path));
}, { passive: true });

show(spots.has(entry()) && !location.hash ? { y: spots.get(entry()) } : null).then(() => setTimeout(() => Object.keys(VIEWS).forEach(fetchView), 1500));
