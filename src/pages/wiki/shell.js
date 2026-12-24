// Shared pieces of the wiki app: DOM helpers, the page header (title, meta, actions), buttons and toasts.
import { icons } from '../../ui/app.js';
import { esc } from '../../core/nlab.js';
import { sky } from '../../ui/sky.js';

let view = document; // the wiki's own element, once it exists
export const $ = (sel, root = view) => root.querySelector(sel);
export const $$ = (sel, root = view) => [...root.querySelectorAll(sel)];
export const setView = (root) => { view = root; };
export const here = () => view !== document && view.isConnected && !view.classList.contains('is-leaving'); // on screen, and staying
export let params = new URLSearchParams(location.search);

// Every address is a visit of its own: work started for an earlier one asks `still()` before it touches the page
let visits = 0;
export const visit = () => { const mine = visits; return () => mine === visits && here(); };
export function newVisit() {
  visits += 1;
  params = new URLSearchParams(location.search);
  const body = $('#a-body').cloneNode(false); // a fresh one, without the last page's text and listeners
  body.className = 'a-body';
  $('#a-body').replaceWith(body);
  $('#a-side').hidden = true; $('#a-tools').hidden = true; $('#a-side').classList.remove('open');
  $('#ctx-tab').hidden = true;
  $('#draft-bar').hidden = true;
  $('.a-hero').hidden = true;
}

let refreshSky = null; // the light behind the header
export function setHero({ title, crumb, meta = '', actions = '' }) {
  document.title = `${title} — nLab`;
  $('#a-title').textContent = title;
  $('#crumb-current').textContent = crumb ?? title;
  const metaLine = $('#a-meta');
  metaLine.innerHTML = meta;
  metaLine.hidden = !meta;
  $('#a-actions').innerHTML = actions;
  $('.a-hero').hidden = false;
  icons();
  if (refreshSky) refreshSky(); else refreshSky = sky($('.a-hero'), { around: '.title, .a-meta, .a-actions', size: 0.75 });
}
// The title is known before the page has loaded; the line above it and the buttons keep their place
export const announce = (title) => setHero({ title, meta: '&nbsp;' });
export const btn = (label, icon, attrs) => `<button type="button" class="tbtn" ${attrs}><i data-lucide="${icon}"></i><span>${esc(label)}</span></button>`;
export const link = (label, icon, href, primary = false) => `<a class="tbtn${primary ? ' primary' : ''}" href="${esc(href)}"><i data-lucide="${icon}"></i><span>${esc(label)}</span></a>`;
export const rel = (ts) => {
  const d = Date.now() / 1000 - ts;
  if (d < 3600) return `${Math.max(1, Math.round(d / 60))} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  if (d < 86400 * 7) return `${Math.round(d / 86400)} d ago`;
  return new Date(ts * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
export const toast = (msg) => {
  const t = Object.assign(document.createElement('div'), { className: 'toast', role: 'status', textContent: msg });
  document.body.append(t);
  setTimeout(() => t.classList.add('out'), 3800);
  setTimeout(() => t.remove(), 4400);
};
