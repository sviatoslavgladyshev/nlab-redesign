// The Center for Quantum and Topological Systems: an overview, its people, and its talks with slides, videos and papers.
import { icons } from '../../ui/app.js';
import { sky } from '../../ui/sky.js';
import { fieldArt } from '../../ui/field-art.js';
import { cryostat } from './cryostat.js';
import { drift } from '../../ui/drift.js';
import { esc } from '../../core/nlab.js';
import { typeset } from '../../core/tex.js';
import { PEOPLE, NLAB, PORTRAITS, GROUPS, ALUMNI } from './people.js';
export { default as html } from './view.html?raw';
export { default as css } from './cqts.css?inline';

const BASE = new URL(document.baseURI).pathname;
const PAGES = { '': ['Center for Quantum and Topological Systems', 'Quantum systems, stabilized by topology'], people: ['Mathematicians, physicists, chemists and engineers', 'People'], talks: ['Slides, videos and papers', 'Talks'] };
// addresses the site used before
const MOVED = { research: '', materials: 'talks', activities: 'talks', archive: 'talks', colloquium: 'talks', events: 'talks', 'symposium-2026': 'talks', 'get-involved': '' };
// what the nLab's record of the 2026 symposium does not list yet
const EXTRA = [
  { series: 'Conferences & workshops', date: '16 Nov 2026', sort: '2026-11-16', year: '2026', title: 'New Pathways to Topological Order', speakers: ['Urs Schreiber'], links: [{ type: 'Paper', url: 'https://ncatlab.org/schreiber/show/FQAH+Anyons' }] },
  { series: 'Conferences & workshops', date: '16 Nov 2026', sort: '2026-11-16', year: '2026', title: 'The Hidden Geometry of Excitons', speakers: ['Sviatoslav Gladyshev'], links: [{ type: 'Slides', url: 'https://ncatlab.org/nlab/files/Gladyshev_CQTS-Symposium-2026.pdf' }, { type: 'Animated slides', url: 'https://sviatoslavgladyshev.github.io/cqts-exciton-talk/' }] },
  { series: 'Conferences & workshops', date: '16 Nov 2026', sort: '2026-11-16', year: '2026', title: 'M-theory and Geometry of Loops on the Four Sphere', speakers: ['Nikita Golub'], links: [{ type: 'Slides', url: 'https://ncatlab.org/nlab/files/Golub_CQTS-Symposium-2026.pdf' }, { type: 'Paper', url: 'https://ncatlab.org/schreiber/show/K+from+M' }] },
  { series: 'Conferences & workshops', date: '16 Nov 2026', sort: '2026-11-16', year: '2026', title: 'Topological Inspired Entanglement Signals and Quiver Decomposition', speakers: ['Vivek Singh'], links: [{ type: 'Slides', url: 'https://ncatlab.org/nlab/files/VSingh_CQTS-Symposium-2026.pdf' }] },
];

const plain = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const withFormulas = (t) => String(t).split(/\$([^$]+)\$/).map((part, k) => (k % 2 ? typeset(part).html : esc(part))).join('');
const position = (slug) => (slug === 'hisham-sati' ? 'Director, Professor of Mathematics' : PEOPLE[slug].role.split(' · ').at(-1));

function card(slug) {
  const p = PEOPLE[slug], initials = p.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2);
  return `<a class="c-card" href="cqts/${slug}/">${portrait(slug, initials)}<b>${esc(p.name)}</b><span>${esc(position(slug))}</span></a>`;
}
const portrait = (slug, initials) => (PORTRAITS.has(slug) ? `<img src="img/people/${slug}.jpg" alt="" width="132" height="132" loading="lazy">` : `<i aria-hidden="true">${esc(initials)}</i>`);

function talkRow(x, when = short(x)) {
  const kinds = {};
  x.links.forEach((l) => { (kinds[l.type] ||= []).push(l); });
  const links = Object.entries(kinds).flatMap(([type, list]) => list.map((l, k) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(type)}${list.length > 1 ? ` ${k + 1}` : ''}</a>`));
  return `<li><div><b>${withFormulas(x.title)}</b><p>${x.speakers.length ? `<span>${esc(x.speakers.join(', '))}</span>` : ''}${links.join('')}</p></div>${when ? `<time>${esc(when)}</time>` : ''}</li>`;
}
const short = (x) => x.date.replace(/ ?\d{4}$/, '');

export function init(view) {
  const $ = (s) => view.querySelector(s);
  const refresh = sky($('.a-hero'), { around: '.title, .a-meta, .c-tabs', size: 0.8 });
  const later = window.requestIdleCallback ? (fn) => requestIdleCallback(fn, { timeout: 1500 }) : (fn) => setTimeout(fn, 400);
  later(() => fieldArt(view));
  cryostat($('#c-labs'));
  drift(view);

  $('#c-leads').innerHTML = GROUPS[0][1].map(card).join('');
  $('#c-everyone').innerHTML = GROUPS.map(([title, slugs]) => `<section class="hm"><h2>${title}</h2><div class="c-people">${slugs.map(card).join('')}</div></section>`).join('')
    + `<section class="hm"><h2>Alumni</h2><p class="c-alumni">${ALUMNI.map(([name, page]) => (page ? `<a href="wiki/${page}/">${esc(name)}</a>` : `<span>${esc(name)}</span>`)).join('')}</p></section>`;

  /* ---------- talks ---------- */
  // a calendar of one month and its talks; the bars under it are the months of the year; searching looks through all years
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const state = { q: '', month: '', day: 0, shown: 40 };
  let talks = [], months = new Map(); // 'yyyy-mm' → its talks, newest month first
  const key = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
  const dayOf = (x) => (/^\d/.test(x.date) ? +x.date.match(/^\d+/)[0] : 0); // for some talks only the month is known
  function calendar() {
    const [y, m] = state.month.split('-').map(Number), here = months.get(state.month) || [], years = [...new Set(talks.map((x) => +x.year))];
    const busy = new Map();
    here.forEach((x) => { const d = dayOf(x); if (d) busy.set(d, (busy.get(d) || 0) + 1); });
    $('#cal-title').textContent = `${MONTHS[m - 1]} ${y}`;
    const first = (new Date(y, m - 1, 1).getDay() + 6) % 7, total = new Date(y, m, 0).getDate();
    $('#cal-days').innerHTML = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<i aria-hidden="true">${d}</i>`).join('')
      + Array.from({ length: total }, (_, k) => k + 1).map((d) => {
        const style = d === 1 ? ` style="grid-column:${first + 1}"` : '', n = busy.get(d);
        return n ? `<button type="button" data-day="${d}"${style} aria-pressed="${state.day === d}" aria-label="${d} ${MONTHS[m - 1]}, ${n} talk${n > 1 ? 's' : ''}">${d}</button>` : `<span${style}>${d}</span>`;
      }).join('');
    const most = Math.max(...[...months.values()].map((l) => l.length));
    $('#cal-year').innerHTML = `<div class="cal-bars">${MONTHS.map((name, k) => {
      const n = (months.get(key(y, k + 1)) || []).length;
      return `<button type="button" data-month="${key(y, k + 1)}" aria-pressed="${k + 1 === m}" ${n ? '' : 'disabled'} aria-label="${name}, ${n} talks"><b style="--n:${(n / most).toFixed(2)}"></b>${name[0]}</button>`;
    }).join('')}</div><p>${years.sort().map((v) => `<button type="button" data-year="${v}" aria-pressed="${v === y}">${v}</button>`).join('')}</p>`;
    const order = [...months.keys()], at = order.indexOf(state.month);
    view.querySelector('[data-step="-1"]').disabled = at >= order.length - 1;
    view.querySelector('[data-step="1"]').disabled = at <= 0;
  }
  function draw() {
    const words = plain(state.q).split(/\s+/).filter(Boolean), searching = words.length > 0;
    let hits, out = '', head = '';
    if (searching) {
      hits = talks.filter((x) => words.every((w) => x.text.includes(w)));
      for (const x of hits.slice(0, state.shown)) {
        if (x.year !== head) { out += `${head ? '</ol>' : ''}<h3>${esc(x.year)}</h3><ol class="c-talks">`; head = x.year; }
        out += talkRow(x);
      }
      out &&= `${out}</ol>`;
    } else {
      const [y, m] = state.month.split('-').map(Number), days = new Map();
      hits = (months.get(state.month) || []).filter((x) => !state.day || dayOf(x) === state.day);
      [...hits].sort((a, b) => (dayOf(a) || 99) - (dayOf(b) || 99)).forEach((x) => { const d = dayOf(x); days.set(d, [...(days.get(d) || []), x]); });
      for (const [d, list] of days) {
        const name = d ? new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long' }) : '';
        out += `<div class="cal-day"><h3>${d ? `<b>${d}</b>${name}` : `<span>Later in ${MONTHS[m - 1]}</span>`}</h3><ol class="c-talks">${list.map((x) => talkRow(x, '')).join('')}</ol></div>`;
      }
      if (days.size === 1 && days.has(0)) out = out.replace('Later in', 'In');
    }
    $('#c-all').innerHTML = out || '<p class="c-none">No talk matches. Try a surname.</p>';
    $('#c-more').hidden = !searching || hits.length <= state.shown;
  }
  const open = (month) => { Object.assign(state, { month, day: 0, q: '', shown: 40 }); $('#c-q').value = ''; calendar(); draw(); };
  view.querySelector('.c-cal').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const { step, month, year, day } = b.dataset, order = [...months.keys()];
    if (step) open(order[order.indexOf(state.month) - step]);
    else if (month) open(month);
    else if (year) open(order.find((k) => k.startsWith(year)));
    else { const d = state.day === +day ? 0 : +day; open(state.month); state.day = d; calendar(); draw(); }
    const again = step ? `[data-step="${step}"]` : month ? `[data-month="${month}"]` : year ? `[data-year="${year}"]` : `[data-day="${day}"]`;
    view.querySelector(`.c-cal ${again}`)?.focus({ preventScroll: true });
  });
  $('#c-q').addEventListener('input', (e) => { state.q = e.target.value; state.shown = 40; draw(); });
  $('#c-more').addEventListener('click', () => { state.shown += 60; draw(); });
  fetch('snapshot/cqts-materials.json').then((r) => r.json()).then(({ items }) => {
    talks = items.map((x) => ({ ...x, links: [...x.links] }));
    for (const x of EXTRA) {
      const known = talks.find((t) => t.title === x.title && t.year === x.year);
      if (!known) talks.push(x);
      else { known.date = x.date; known.sort = x.sort; x.links.forEach((l) => { if (!known.links.some((k) => k.url === l.url)) known.links.push(l); }); }
    }
    talks.sort((a, b) => b.sort.localeCompare(a.sort));
    talks.forEach((x) => { x.text = plain(`${x.title} ${x.speakers.join(' ')} ${x.year} ${x.series}`); });
    $('#c-latest').innerHTML = talks.slice(0, 5).map((x) => talkRow(x)).join('');
    talks.forEach((x) => { const k = x.sort.slice(0, 7); months.set(k, [...(months.get(k) || []), x]); });
    open([...months.keys()][0]);
  }).catch(() => { $('#c-all').innerHTML = '<p class="c-none">The talks could not be loaded. Please try again.</p>'; });

  /* ---------- one person ---------- */
  function person(slug) {
    const p = PEOPLE[slug], fact = (label, text) => (text ? `<div><dt>${label}</dt><dd>${esc(text)}</dd></div>` : '');
    const link = (href, label) => (href ? `<a href="${esc(href)}"${/^http/.test(href) ? ' target="_blank" rel="noopener"' : ''}>${label}</a>` : '');
    $('#c-person').innerHTML = `${portrait(slug, p.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2)).replace('loading="lazy"', '')}
      ${p.bio ? `<p class="c-bio">${esc(p.bio)}</p>` : ''}
      <dl>${fact('Research', p.research)}${fact('Education', p.education)}</dl>
      <p class="c-links">${p.email ? `<a href="mailto:${esc(p.email)}"><i><u data-lucide="mail"></u></i>Email</a>` : ''}${link(NLAB[slug], '<i class="is-nlab"></i>nLab')}${link(p.source, `${/nyu\.edu/.test(p.source || '') ? '<i>NYU</i>' : '<i><u data-lucide="user-round"></u></i>'}${esc((p.sourceLabel || 'Profile').replace(/^NYU /, '').replace(/^./, (c) => c.toUpperCase()))}`)}${link(p.website, '<i><u data-lucide="globe"></u></i>Website')}</p>`;
  }

  function enter() {
    const path = location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : location.pathname;
    let page = (path.match(/^cqts\/([^/?#]+)/) || [])[1] || '';
    const old = decodeURIComponent(location.hash.slice(1));
    if (page in MOVED || (!PAGES[page] && !PEOPLE[page])) page = MOVED[page] ?? '';
    if (!page && /Symposium2026|^(activities|colloquium|events|archive|materials)$/.test(old)) page = 'talks';
    if (!page && old === 'people') page = 'people';
    const address = `${BASE}cqts/${page ? `${page}/` : ''}`;
    if (location.pathname !== address || old) history.replaceState(history.state, '', address);

    const who = PEOPLE[page];
    const [lead, title] = who ? [`${position(page)}, ${who.affiliation}`, who.name] : PAGES[page];
    $('#c-lead').textContent = lead;
    $('#c-title').textContent = title;
    if (who) { person(page); const mark = document.querySelector('.brand svg, .brand img')?.cloneNode(true); if (mark) $('.is-nlab')?.append(mark); }
    view.querySelectorAll('.c-page').forEach((el) => { el.hidden = el.dataset.page !== (who ? 'person' : page); });
    view.querySelectorAll('.c-tabs a').forEach((a) => {
      if (a.getAttribute('href') === `cqts/${who ? 'people/' : page ? `${page}/` : ''}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = page ? `${title} — CQTS, NYU Abu Dhabi` : 'Center for Quantum and Topological Systems (CQTS) — NYU Abu Dhabi';
    icons();
    refresh();
  }
  return { enter };
}
