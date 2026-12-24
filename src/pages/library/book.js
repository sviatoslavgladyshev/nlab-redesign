// One subject as an open book: a title page with the pages most linked to, then all of them from A to Z, with the
// letters down the edge as in a dictionary. Choosing one turns to its article, set in the same book; "Full article"
// opens it as an ordinary page. Pages turn with the arrows, the arrow keys, a letter, or by hand: drag a page by its
// outer edge, or swipe. On a phone the book is one page wide.
//
// The book you click leaves its place: it slides out by its spine, turns its cover to you and opens (carry). The leaves
// (leaf.js) of the next and the last turn are made while nothing moves, so a turn starts at once. Articles are fetched
// as soon as their names are on the page, and set when the pointer comes near.
import { icons } from '../../ui/app.js';
import { esc, pageUrl, displayTitle, fetchSource } from '../../core/nlab.js';
import { renderInto } from '../wiki/render.js';
import { CLOTH, subjectName } from './shelves.js';
import { paintSide } from './solid.js';
import { makeLeaf } from './leaf.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const idle = (job) => (window.requestIdleCallback ? requestIdleCallback(job, { timeout: 400 }) : setTimeout(job, 60));
const letterOf = (n) => { const c = n.normalize('NFD').replace(/^[^\p{L}\p{N}]+/u, '')[0]?.toUpperCase() || '#'; return /[A-Z]/.test(c) ? c : '#'; };

export function reader(LIB, view, { solid, onPage, onClose }) {
  const box = document.createElement('dialog');
  box.className = 'op';
  box.innerHTML = `<div class="op-measure op-page" aria-hidden="true" inert></div>
    <div class="op-book"><div class="op-edge"></div><div class="op-spine" aria-hidden="true"><canvas></canvas></div><div class="op-top"></div><div class="op-right" data-side="right"></div><div class="op-cover"><div class="op-front" aria-hidden="true"><canvas></canvas></div><div class="op-left" data-side="left"></div></div><div class="op-turn" aria-hidden="true" inert></div><nav class="op-letters" aria-label="Letters"></nav></div>
    <div class="op-bar"><button type="button" data-turn="-1" aria-label="Previous page"><i data-lucide="arrow-left"></i></button><span aria-live="polite"></span><button type="button" data-turn="1" aria-label="Next page"><i data-lucide="arrow-right"></i></button></div>
    <button type="button" class="op-close"><i data-lucide="arrow-left"></i><span></span></button><a class="tbtn op-full" hidden>Full article</a>`;
  box.tabIndex = -1; view.append(box);
  const $ = (s) => box.querySelector(s), book = $('.op-book'), left = $('.op-left'), right = $('.op-right'), sheet = $('.op-measure'), stack = $('.op-turn');
  // a text: { count, draw(page element, number) }; the contents of the book, or an article
  let contents = null, text = null, letters = new Map(), at = 0, busy = null, next = 0, from = null, open = false, subject = null, reading = null, asked = 0, single = false, contentsAt = 0;
  const span = () => (single ? 1 : 2);

  const list = (items) => `<ol>${items.map((p) => `<li><a href="${esc(pageUrl(p.name))}" data-page="${esc(p.name)}">${esc(displayTitle(p.name, p.kind === 'p'))}</a></li>`).join('')}</ol>`;
  function compose(id) {
    const [name, field] = LIB.subs[id], title = subjectName(name), all = LIB.pages.filter((p) => p.kind !== 's' && p.subs.includes(id));
    const size = Math.max(6, Math.floor((sheet.clientHeight - 118) / 33));
    const top = [...all].sort((a, b) => b.inbound - a.inbound).slice(0, size - 1);
    const az = all.map((p) => [letterOf(p.name), p]).sort(([a, p], [b, q]) => (a === b ? p.name.localeCompare(q.name, 'en', { sensitivity: 'base' }) : a === '#' ? -1 : b === '#' ? 1 : a < b ? -1 : 1));
    const pages = [`<header><small>${esc(LIB.fields[field])}</small><h2>${esc(title)}</h2><p>${all.length.toLocaleString('en')} page${all.length === 1 ? '' : 's'}</p></header>`, `<h3>Most linked</h3>${list(top)}`];
    letters = new Map();
    for (let k = 0; k < az.length;) {
      let room = size, out = '', group = [];
      const flush = () => { if (group.length) out += list(group); group = []; };
      while (k < az.length && room > 0) {
        const [l, p] = az[k];
        if (k === 0 || az[k - 1][0] !== l) { if (room < 3) break; flush(); out += `<h3>${l}</h3>`; room -= 1.5; letters.set(l, pages.length); }
        group.push(p); k += 1; room -= 1;
      }
      flush(); pages.push(out);
    }
    contents = { count: pages.length, draw: (el, k) => { el.innerHTML = pages[k] || ''; } };
    box.style.setProperty('--c', CLOTH[field] || CLOTH[10]);
    ahead(top.slice(0, 10).map((p) => p.name));
    $('.op-letters').innerHTML = letters.size > 3 ? [...letters.keys()].map((l) => `<button type="button" data-letter="${l}" aria-label="Letter ${l}">${l}</button>`).join('') : '';
    box.setAttribute('aria-label', title);
    subject = title;
  }

  /* ---------- articles ---------- */
  // sources, a few at a time, so that opening one does not wait for the network
  const queue = []; let running = 0;
  function ahead(names) { queue.unshift(...names); while (running < 3 && queue.length) { running += 1; fetchSource(queue.shift()).catch(() => {}).finally(() => { running -= 1; ahead([]); }); } }
  const ready = new Map(); // articles set in this size, or being set
  function prepare(name) {
    if (!ready.has(name)) { ready.set(name, article(name)); ready.get(name).catch(() => ready.delete(name)); if (ready.size > 8) ready.delete(ready.keys().next().value); }
    return ready.get(name);
  }
  // The article runs through columns of one page each. Each page of the book then gets a copy of only the blocks that
  // reach into its column, so that long articles turn as lightly as short ones.
  async function article(name) {
    const { name: real, source } = await fetchSource(name), flow = document.createElement('div'), frame = document.createElement('div');
    flow.className = 'a-body op-flow'; frame.className = 'op-window'; frame.append(flow);
    sheet.append(frame);
    flow.style.setProperty('--cw', `${frame.clientWidth}px`);
    await renderInto(flow, source, { book: real });
    const title = document.createElement('h1');
    title.textContent = displayTitle(real, LIB.pages.find((p) => p.name === real)?.kind === 'p'); flow.prepend(title);
    for (const n of [...flow.childNodes]) if (n.nodeType === 3) { if (n.data.trim()) { const d = document.createElement('div'); n.replaceWith(d); d.append(n); } else n.remove(); }
    await Promise.race([Promise.all([...flow.querySelectorAll('img')].map((i) => { i.loading = 'eager'; return i.complete || i.decode().catch(() => {}); })), wait(150)]);
    let blocks = [], step = 0;
    const result = { name: real, count: 1, spots: new Map(),
      drawn(no) { flow.querySelector(`nlab-chart[data-no="${no}"]`)?.removeAttribute('data-hold'); },
      draw(el, k) {
        el.replaceChildren();
        if (k >= this.count) return;
        const a = blocks.findIndex((b) => b.last >= k), part = a < 0 ? [] : blocks.slice(a).filter((b) => b.first <= k);
        if (!part.length) return;
        const w = frame.cloneNode(false), f = flow.cloneNode(false), first = part[0];
        w.append(f); f.style.transform = `translateX(${-(k - first.first) * step}px)`;
        f.append(...part.map((b) => b.el.cloneNode(true)));
        if (first.el !== title) { const gap = document.createElement('div'); gap.style.height = `${first.y}px`; f.firstChild.style.marginTop = '0'; f.prepend(gap); }
        el.append(w);
      } };
    function lay() {
      sheet.append(frame);
      const o = frame.getBoundingClientRect(), col = (x) => Math.max(0, Math.floor((x - o.left + 2) / step));
      step = frame.clientWidth + parseFloat(getComputedStyle(flow).columnGap);
      result.count = Math.max(1, Math.round((flow.scrollWidth + step - frame.clientWidth) / step));
      blocks = [...flow.children].map((el) => { const r = [...el.getClientRects()]; return r.length ? { el, first: col(r[0].left), last: col(r.at(-1).left), y: Math.max(0, r[0].top - o.top) } : null; }).filter(Boolean);
      flow.querySelectorAll('[id]').forEach((el) => result.spots.set(el.id, col(el.getBoundingClientRect().left)));
      frame.remove();
    }
    lay();
    flow.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    let late = 0;
    const again = (measured) => { clearTimeout(late); late = setTimeout(async () => { while (busy) await busy; if (measured) lay(); if (text === result && open) { at = Math.min(at, result.count - 1); at -= at % span(); clear(); land(); label(); } }, 60); };
    flow.addEventListener('links', () => again(false)); // links to pages not written yet are marked a little later
    flow.addEventListener('load', () => again(true), true); // a picture that came late
    return result;
  }

  /* ---------- the pages on the table ---------- */
  // drawn pages, kept with their text and number; on each side one is on top, and the one beneath it waits
  let pages = [], leaves = new Map(), calls = 0;
  function pageOf(t, k) {
    let p = pages.find((x) => x.t === t && x.k === k);
    if (!p) {
      const el = document.createElement('section'), side = single || k % 2 ? right : left;
      el.className = 'op-page'; t.draw(el, k); side.append(el); p = { t, k, el, side }; pages.push(p);
    }
    return p;
  }
  const top = (t, k) => { const p = pageOf(t, k); pages.forEach((x) => { if (x.side === p.side) x.el.classList.toggle('is-top', x === p); }); return p; };
  function clear() { pages.forEach((p) => p.el.remove()); pages = []; leaves.forEach((l) => l.el.remove()); leaves.clear(); }
  const draw = (t, k) => (el) => { if (k != null && k >= 0) t.draw(el, k); };
  // the leaf between spread k and the next one
  const leafAt = (k, turned) => {
    if (!leaves.has(k)) { const l = makeLeaf(stack, right, draw(text, single ? k : k + 1), draw(text, single ? null : k + 2), { turned, fast: calm.matches }); l.text = text; leaves.set(k, l); }
    return leaves.get(k);
  };
  function land() { // everything is still: the pages in view, and then what the next turn will need
    const s = span(), mine = ++calls, keep = [];
    if (!single) keep.push(top(text, at)); keep.push(top(text, single ? at : at + 1));
    // a chart is drawn once its page lies still; from then on every copy of it is
    keep.forEach((p) => p.el.querySelectorAll('nlab-chart[data-hold]').forEach((c) => { c.play(); text.drawn?.(c.dataset.no); box.querySelectorAll(`.op-page nlab-chart[data-hold][data-no="${c.dataset.no}"], .op-turn nlab-chart[data-hold][data-no="${c.dataset.no}"]`).forEach((x) => x.removeAttribute('data-hold')); }));
    pages = pages.filter((p) => { const k = keep.includes(p) || (p.t === text && Math.abs(p.k - at) <= 3); if (!k) p.el.remove(); return k; });
    leaves.forEach((l, k) => { if (l.text !== text || (k !== at && k !== at - s)) { l.el.remove(); leaves.delete(k); } });
    const jobs = [];
    if (at + s < text.count) jobs.push(() => pageOf(text, single ? at + 1 : at + 3), () => leafAt(at, false));
    if (at - s >= 0) jobs.push(() => { if (!single) pageOf(text, at - 2); }, () => leafAt(at - s, true));
    const work = () => { if (mine !== calls || busy || !open) return; jobs.shift()?.(); if (jobs.length) idle(work); };
    idle(work);
  }
  function label() {
    const total = Math.ceil(text.count / span()), now = at / span() + 1;
    box.classList.toggle('is-article', !!reading);
    $('.op-bar span').textContent = text.waiting ? 'Opening…' : `${now} of ${total}`;
    $('[data-turn="-1"]').disabled = at === 0; $('[data-turn="1"]').disabled = now >= total;
    $('.op-close span').textContent = reading ? subject : 'Shelves';
    $('.op-full').hidden = !reading;
    if (reading) $('.op-full').href = pageUrl(reading);
    const here = [...letters].filter(([, p]) => p < at + span()).at(-1)?.[0];
    box.querySelectorAll('[data-letter]').forEach((b) => b.setAttribute('aria-pressed', String(at > 0 && b.dataset.letter === here)));
  }

  /* ---------- turning ---------- */
  // what lies under the leaf when it lifts
  function lift(t, to, forward) { if (forward) top(t, single ? to : to + 1); else if (!single) top(t, to); }
  // turn to page `to` of a text, this one or another
  async function turn(to, t = text, forward = to > at) {
    to = Math.max(0, Math.min(to, t.count - 1)); to -= to % span();
    if (t === text && to === at) return;
    if (busy) { if (t === text) { next = forward ? 1 : -1; busy.leaf.hurry(); } return; }
    calls += 1;
    const old = text, was = at, near = t === old && Math.abs(to - was) === span();
    const leaf = near ? leafAt(forward ? was : to, !forward)
      : makeLeaf(stack, right, forward ? draw(old, single ? was : was + 1) : draw(t, single ? to : to + 1), single ? () => {} : forward ? draw(t, to) : draw(old, was), { turned: !forward, fast: calm.matches });
    lift(t, to, forward);
    text = t; at = to; label();
    await fly(leaf, forward);
    land();
    if (!near) leaf.el.remove();
    if (next) { const n = next; next = 0; turn(at + n * span()); }
  }
  async function fly(leaf, forward) {
    busy = leaf.play(forward); busy.leaf = leaf;
    await busy; busy = null;
  }
  async function read(name) { // an article, or the contents again (null)
    const mine = ++asked;
    if ((name || null) === reading) return;
    box.focus({ preventScroll: true }); // the link pressed goes with its page; the arrow keys stay with the book
    next = 0;
    while (busy) await busy;
    if (mine !== asked || !open) return;
    if (!name) { reading = null; await turn(contentsAt, contents, false); return; }
    const coming = prepare(name).catch(() => null), cover = displayTitle(name, LIB.pages.find((p) => p.name === name)?.kind === 'p');
    const blank = { count: 1, waiting: true, draw(el, k) { el.innerHTML = k ? '' : `<div class="op-window"><div class="a-body op-flow"><h1>${esc(cover)}</h1><div class="op-wait">${'<i></i>'.repeat(7)}</div></div></div>`; } };
    let t = await Promise.race([coming, wait(40).then(() => blank)]); // the page turns at once, and its text follows
    if (mine !== asked || !open) return;
    if (!reading) contentsAt = at;
    reading = name;
    if (t) await turn(0, t, true);
    if (t === blank) {
      t = await coming;
      while (busy) await busy;
      if (mine !== asked || !open) return;
      if (t) { text = t; land(); label(); box.querySelectorAll('.op-page.is-top .op-window').forEach((w) => w.animate({ opacity: [0, 1] }, 260)); }
    }
    if (!t) location.href = new URL(pageUrl(name), document.baseURI);
  }

  /* ---------- from the shelf and back ---------- */
  // Where the book stands on the shelf, as seen by the book on the table: its spine is the axis everything turns about.
  function carry(el, back) {
    const W = right.clientWidth, H = right.clientHeight, r = el?.getBoundingClientRect(), mid = single ? '0px 0px' : `${-W / 2}px 0px`;
    const near = r && r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth, ease = 'cubic-bezier(.5, 0, .15, 1)', out = 'cubic-bezier(.2, .7, .3, 1)';
    let frames, duration = 900;
    if (!near) { duration = 420; frames = { translate: [single ? '0px 70px' : `${-W / 2}px 70px`, mid], scale: ['.9', '1'], opacity: [0, 1], easing: 'ease-out' }; } else {
      const facing = el.classList.contains('is-facing'), s = r.height / (H + 12), y = r.top + r.height / 2 - (innerHeight / 2 - 14), axis = single ? innerWidth / 2 - W / 2 - 9 : innerWidth / 2, x = (facing ? r.left : r.right) - axis;
      box.style.setProperty('--spine', `${((facing ? 44 : r.width) / s).toFixed(1)}px`);
      const a = facing ? 24 : 90, wide = facing ? r.width / (W + 8) : s, big = 1.16;
      frames = [ // in its place; drawn out towards you, clear of its neighbours; on the table
        { translate: `${x}px ${y}px`, rotate: `y ${a}deg`, scale: `${wide} ${s} ${s}`, easing: out },
        { translate: `${x + (facing ? -6 : 10)}px ${y - 26}px`, rotate: `y ${facing ? 30 : 74}deg`, scale: `${wide * big} ${s * big} ${s * big}`, offset: 0.34, easing: ease },
        { translate: mid, rotate: 'y 0deg', scale: '1 1 1' }];
      el.classList.add('is-out');
    }
    book.getAnimations().forEach((x) => x.cancel());
    return book.animate(frames, { duration: calm.matches ? 1 : back ? duration * 0.85 : duration, fill: 'both', direction: back ? 'reverse' : 'normal' });
  }
  const settled = (el) => Promise.all(el.getAnimations({ subtree: false }).map((a) => a.finished.catch(() => {})));
  async function start(id, el, page = null) {
    if (open) { read(page); return; }
    open = true; from = el; single = innerWidth < 820;
    document.documentElement.classList.add('has-book');
    box.className = `op${single ? ' is-single' : ''}`; box.showModal(); box.focus();
    at = contentsAt = 0; next = 0; reading = null; ready.clear(); clear(); compose(id); text = contents;
    const o = solid(id), unit = (right.clientWidth + 8) / 192, high = right.clientHeight + 12;
    box.style.setProperty('--cloth', o.cloth);
    paintSide($('.op-front canvas'), { ...o, facing: true, w: 44, d: 192, h: high / unit }, unit);
    if (!o.facing) paintSide($('.op-spine canvas'), o, high / o.h); else paintSide($('.op-spine canvas'), { ...o, facing: false, title: '' }, high / o.h);
    const coming = page ? prepare(page).catch(() => null) : null;
    if (!single) top(text, 0); top(text, single ? 0 : 1); label(); icons();
    const flight = carry(el, false);
    box.classList.add('is-here');
    await Promise.race([flight.finished.catch(() => {}), wait(calm.matches ? 1 : flight.effect.getTiming().duration - 130)]);
    if (coming) { const t = await coming; if (!open) return; if (t) { text = t; reading = page; if (!single) top(text, 0); top(text, single ? 0 : 1); label(); } }
    if (!open) return;
    box.classList.add('is-open'); // the cover opens, and the book moves to the middle
    book.animate({ translate: [single ? '0px 0px' : `${-right.clientWidth / 2}px 0px`, '0px 0px'] }, { duration: calm.matches ? 1 : 760, easing: 'cubic-bezier(.45, .05, .2, 1)', fill: 'both' });
    await flight.finished.catch(() => {});
    await settled($('.op-cover')); await settled(book);
    if (!open) return;
    book.getAnimations().forEach((a) => a.cancel());
    box.classList.add('is-still'); land();
  }
  async function stop(quiet = false) {
    if (!open) return;
    open = false; asked += 1; calls += 1; queue.length = 0;
    const el = from;
    if (!quiet) {
      while (busy) { busy.leaf.hurry(); await busy; }
      leaves.forEach((l) => l.el.remove()); leaves.clear();
      box.classList.remove('is-still'); void box.offsetWidth; box.classList.remove('is-open');
      const mid = book.animate({ translate: ['0px 0px', single ? '0px 0px' : `${-right.clientWidth / 2}px 0px`] }, { duration: calm.matches ? 1 : 520, easing: 'cubic-bezier(.45, .05, .2, 1)', fill: 'both' });
      await mid.finished.catch(() => {});
      const flight = carry(el, true);
      box.classList.remove('is-here');
      await flight.finished.catch(() => {});
    }
    el?.classList.remove('is-out');
    box.close(); book.getAnimations().forEach((a) => a.cancel()); clear(); document.documentElement.classList.remove('has-book');
    if (!quiet) { onClose(); from?.focus({ preventScroll: true }); }
  }
  const up = () => { if (reading) { onPage(null); read(null); } else stop(); };
  box.addEventListener('cancel', (e) => { e.preventDefault(); up(); });
  let dragged = false;
  box.addEventListener('click', (e) => {
    if (dragged) { dragged = false; e.preventDefault(); return; }
    const b = e.target.closest('button'), a = e.target.closest('.op-page a[href]');
    if (a && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button)) {
      const href = a.getAttribute('href'), hash = /^#(.+)/.exec(href), name = nameOf(a);
      if (hash) { e.preventDefault(); const k = text.spots?.get(decodeURIComponent(hash[1])); if (k != null) turn(k); } else if (name) { e.preventDefault(); onPage(name); read(name); }
      return;
    }
    if (b?.dataset.turn) turn(at + b.dataset.turn * span());
    else if (b?.dataset.letter) turn(letters.get(b.dataset.letter));
    else if (b?.classList.contains('op-close')) up();
    else if (e.target === box) stop();
  });
  const nameOf = (a) => a.dataset.page || (a.dataset.wiki && !a.classList.contains('missing') ? a.dataset.wiki.split('#')[0] : '');
  // the pointer rests on a name: its article is set before the click
  let near = 0;
  box.addEventListener('pointerover', (e) => { const a = e.target.closest?.('.op-page a[href]'), name = a && nameOf(a); clearTimeout(near); if (name && !busy) near = setTimeout(() => { if (!busy && open) prepare(name).catch(() => {}); }, 70); });
  box.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') turn(at + span()); if (e.key === 'ArrowLeft') turn(at - span()); });

  /* ---------- by hand: a page follows the pointer from its outer edge; with a finger, from anywhere ---------- */
  let grip = null;
  box.addEventListener('pointerdown', (e) => {
    grip = null; dragged = false;
    if (e.button || busy || !box.classList.contains('is-still') || e.target.closest('button')) return;
    const r = book.getBoundingClientRect(), x = e.clientX, touch = e.pointerType !== 'mouse';
    if (e.clientY < r.top || e.clientY > r.bottom || (!touch && x > r.left + 46 && x < r.right - 46) || x < r.left - 12 || x > r.right + 12) return;
    grip = { x, y: e.clientY, way: 0, t: performance.now(), wide: r.width, touch };
    if (!touch) e.preventDefault();
  });
  box.addEventListener('pointermove', (e) => {
    if (!grip) return;
    const d = e.clientX - grip.x;
    if (!grip.way) {
      if (Math.abs(d) < 7) return;
      const way = d < 0 ? 1 : -1, to = at + way * span();
      if (Math.abs(e.clientY - grip.y) > Math.abs(d) || to < 0 || to >= text.count || busy) { grip = null; return; }
      grip.way = way; dragged = true; box.setPointerCapture(e.pointerId); calls += 1;
      grip.leaf = leafAt(way > 0 ? at : to, way < 0); lift(text, to, way > 0);
    }
    grip.at = Math.max(0, Math.min(1, (-d * grip.way) / (grip.wide * (single ? 1.1 : 0.95))));
    grip.leaf.seek(grip.way > 0 ? grip.at : 1 - grip.at);
  });
  const drop = async () => {
    const g = grip; grip = null;
    if (!g?.way) return;
    setTimeout(() => { dragged = false; }, 0);
    const over = g.at > 0.3 || (g.at > 0.04 && performance.now() - g.t < 350);
    if (over) { at += g.way * span(); label(); }
    await fly(g.leaf, over ? g.way > 0 : g.way < 0);
    land();
  };
  box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop);
  let width = innerWidth; // the pages are set for one width
  addEventListener('resize', () => { if (innerWidth === width) return; width = innerWidth; if (open) { stop(true); onClose(); } });
  return { start, stop };
}
