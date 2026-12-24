// Home page: the hero with its search field, the fields, and the latest posts. What moves as you scroll is in scroll.js.
import { sky } from '../../ui/sky.js';
import { esc } from '../../core/nlab.js';
import { attachSuggest, START } from '../../ui/suggest.js';
import { latestPosts } from '../../core/forum-data.js';
import { go } from '../../core/navigate.js';
import { fieldArt } from '../../ui/field-art.js';
import { scrollScenes } from './scroll.js';
export { default as html } from './view.html?raw';
export { default as css } from './home.css?inline';

export function init(view) {
  const $ = (s) => view.querySelector(s);

  // Old links pointed at CQTS anchors on the home page; those sections now live on cqts/.
  const cqtsAnchors = ['cqts', 'Symposium2026', 'CQTSSymposium2026Materials', 'GladyshevSymposium2026', 'GolubSymposium2026',
    'SchreiberSymposium2026', 'SingSymposium2026', 'colloquium', 'research', 'events'];
  /* ---------- Recent posts in the forum ---------- */
  const rel = (ts) => {
    const d = Date.now() / 1000 - ts;
    if (d < 3600) return `${Math.max(1, Math.round(d / 60))} min ago`;
    if (d < 86400) return `${Math.round(d / 3600)} h ago`;
    return new Date(ts * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  };
  const posts = $('#posts');
  latestPosts(5).then((list) => {
    posts.innerHTML = list.map((t) => `<li><a href="forum/?c=${t.channelId}&t=${encodeURIComponent(t.t)}"><b>${esc(t.t.replace(/^✔\s*|\*/g, ''))}</b><time>${esc(rel(t.last))}</time></a></li>`).join('');
  }).catch(() => { posts.innerHTML = '<li class="posts-loading">The discussions are in the <a href="forum/">forum</a>.</li>'; });

  /* ---------- Hero: the moving background, and the search field ---------- */
  const heroEl = $('.hero-v3');
  if (heroEl) sky(heroEl, { around: '.title, .big-search' });
  const search = $('.big-search');
  if (search) {
    attachSuggest(search, { start: START });
    // the empty field suggests something else every few seconds
    const field = search.querySelector('input'), ideas = ['adjoint functor', 'Yoneda lemma', 'string theory', 'topological space'];
    let k = 0;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setInterval(() => {
      if (document.hidden || !view.isConnected || field.value || document.activeElement === field) return;
      search.classList.add('is-turning');
      setTimeout(() => { field.placeholder = `Try ${ideas[k++ % ideas.length]}`; search.classList.remove('is-turning'); }, 260);
    }, 3800);
  }

  /* ---------- Fields: a turning model and the number of pages ---------- */
  // Both are heavy, so they start once the page is on the screen and quiet.
  const later = window.requestIdleCallback ? (fn) => requestIdleCallback(fn, { timeout: 1500 }) : (fn) => setTimeout(fn, 400);
  later(() => fieldArt(view));
  later(() => fetch('snapshot/library.json').then((r) => r.json()).then((lib) => {
    const counts = lib.fields.map(() => 0);
    lib.pages.forEach((p) => new Set(p[3].map((x) => lib.subs[x][1])).forEach((f) => { if (f >= 0) counts[f] += 1; }));
    view.querySelectorAll('.hf-n[data-field]').forEach((el) => { el.textContent = `${counts[+el.dataset.field].toLocaleString('en')} pages`; });
  }).catch(() => {}));

  const follow = scrollScenes(view);

  function enter() {
    follow();
    const hash = decodeURIComponent(location.hash.slice(1));
    if (cqtsAnchors.includes(hash)) go(`cqts/${location.search}${hash === 'cqts' ? '' : `#${hash}`}`, { replace: true });
  }
  return { enter };
}
