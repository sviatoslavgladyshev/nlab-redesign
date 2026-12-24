// One subject as an open book: a title page with the pages most linked to, then all of them from A to Z, with the
// letters down the edge as in a dictionary. Choosing one turns to its article, set in the same book; "Full article"
// opens it as an ordinary page. Pages turn with the arrows, the arrow keys, a letter or a swipe. On a phone the book
// is one page wide.
import { icons } from '../../ui/app.js';
import { esc, pageUrl, displayTitle, fetchSource } from '../../core/nlab.js';
import { renderInto } from '../wiki/render.js';
import { CLOTH, subjectName } from './shelves.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((ok) => setTimeout(ok, calm.matches ? 0 : ms));
const letterOf = (n) => { const c = n.normalize('NFD').replace(/^[^\p{L}\p{N}]+/u, '')[0]?.toUpperCase() || '#'; return /[A-Z]/.test(c) ? c : '#'; };

export function reader(LIB, view, { onPage, onClose }) {
  const box = document.createElement('dialog');
  box.className = 'op';
  box.innerHTML = `<div class="op-book"><div class="op-edge"></div><section class="op-page op-measure op-right" aria-hidden="true" inert></section><section class="op-page op-right" data-side="right"></section><div class="op-cover"><div class="op-front"></div><section class="op-page op-left" data-side="left"></section></div><nav class="op-letters" aria-label="Letters"></nav></div>
    <div class="op-bar"><button type="button" data-turn="-1" aria-label="Previous page"><i data-lucide="arrow-left"></i></button><span aria-live="polite"></span><button type="button" data-turn="1" aria-label="Next page"><i data-lucide="arrow-right"></i></button></div>
    <button type="button" class="op-close"><i data-lucide="arrow-left"></i><span></span></button><a class="tbtn op-full" hidden>Full article</a>`;
  view.append(box);
  const $ = (s) => box.querySelector(s), book = $('.op-book'), left = $('[data-side="left"]'), right = $('[data-side="right"]'), measure = $('.op-measure');
  // a text: { count, draw(page element, number) }; the contents of the book, or an article
  let contents = null, text = null, letters = new Map(), at = 0, busy = false, from = null, open = false, subject = null, reading = null, asked = 0, single = false, contentsAt = 0;
  const span = () => (single ? 1 : 2);

  const list = (items) => `<ol>${items.map((p) => `<li><a href="${esc(pageUrl(p.name))}" data-page="${esc(p.name)}">${esc(displayTitle(p.name, p.kind === 'p'))}</a></li>`).join('')}</ol>`;
  function compose(id) {
    const [name, field] = LIB.subs[id], title = subjectName(name), all = LIB.pages.filter((p) => p.kind !== 's' && p.subs.includes(id));
    const size = Math.max(6, Math.floor((right.clientHeight - 118) / 33));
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
    $('.op-front').innerHTML = `<b>${esc(title)}</b><span>${esc(LIB.fields[field])}</span>`;
    box.style.setProperty('--c', CLOTH[field] || CLOTH[10]);
    $('.op-letters').innerHTML = letters.size > 3 ? [...letters.keys()].map((l) => `<button type="button" data-letter="${l}" aria-label="Letter ${l}">${l}</button>`).join('') : '';
    box.setAttribute('aria-label', title);
    subject = title;
  }

  // the article runs through columns of one page each; a page of the book is a window on its column
  async function article(name) {
    const { name: real, source } = await fetchSource(name), flow = document.createElement('div');
    flow.className = 'a-body op-flow';
    const frame = document.createElement('div');
    frame.className = 'op-window'; frame.append(flow); measure.replaceChildren(frame);
    flow.style.setProperty('--cw', `${frame.clientWidth}px`);
    await renderInto(flow, source, { book: real });
    const title = document.createElement('h1');
    title.textContent = displayTitle(real, LIB.pages.find((p) => p.name === real)?.kind === 'p'); flow.prepend(title);
    await Promise.race([Promise.all([...flow.querySelectorAll('img')].map((i) => { i.loading = 'eager'; return i.complete || i.decode().catch(() => {}); })), wait(700)]);
    const count = () => Math.max(1, Math.round((flow.scrollWidth + step - frame.clientWidth) / step));
    const step = frame.clientWidth + parseFloat(getComputedStyle(flow).columnGap), heavy = flow.querySelectorAll('*').length > 9000;
    const spots = new Map([...flow.querySelectorAll('[id]')].map((el) => [el.id, Math.max(0, Math.floor((el.getBoundingClientRect().left - frame.getBoundingClientRect().left + 2) / step))]));
    flow.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    flow.addEventListener('links', () => { if (text === result && !busy) fill(); }); // links to pages not written yet are marked a little later
    const result = { name: real, heavy, spots, count: count(),
      draw(el, k) { const copy = frame.cloneNode(true); copy.firstChild.style.transform = `translateX(${-k * step}px)`; if (k < this.count) el.replaceChildren(copy); else el.replaceChildren(); } };
    flow.addEventListener('load', () => { if (!frame.isConnected) return; result.count = count(); if (text === result && !busy) { fill(); label(); } }, true); // a picture that came late
    return result;
  }

  function fill(t = text, k = at) { if (single) t.draw(right, k); else { t.draw(left, k); t.draw(right, k + 1); } }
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
  // turn to page `to` of a text, this one or another
  async function turn(to, next = text, ahead = to > at) {
    to = Math.max(0, Math.min(to, next.count - 1)); to -= to % span();
    if (busy || (next === text && to === at)) return;
    busy = true;
    const old = text, was = at, leaf = document.createElement('div'), front = document.createElement('section'), back = document.createElement('section');
    leaf.className = `op-leaf${ahead ? '' : ' is-back'}`; front.className = back.className = 'op-page'; leaf.append(front, back);
    if (single) { if (ahead) old.draw(front, was); else next.draw(front, to); }
    else { if (ahead) { if (!old.heavy) old.draw(front, was + 1); if (!next.heavy) next.draw(back, to); } else { if (!next.heavy) next.draw(front, to + 1); if (!old.heavy) old.draw(back, was); } }
    book.append(leaf);
    if (single) { if (ahead) next.draw(right, to); } else if (ahead) next.draw(right, to + 1); else next.draw(left, to);
    void leaf.offsetWidth; leaf.classList.add('is-turned');
    text = next; at = to; label();
    await wait(620);
    if (single) { if (!ahead) next.draw(right, to); } else if (ahead) next.draw(left, to); else next.draw(right, to + 1);
    leaf.remove(); busy = false;
  }
  async function read(name) { // an article, or the contents again (null)
    const mine = ++asked;
    if ((name || null) === reading) return;
    if (!name) { reading = null; await turn(contentsAt, contents, false); return; }
    const from = reading, coming = article(name).catch(() => null), cover = displayTitle(name, LIB.pages.find((p) => p.name === name)?.kind === 'p');
    const blank = { count: 1, waiting: true, draw(el, k) { el.innerHTML = k ? '' : `<div class="op-window"><div class="a-body op-flow"><h1>${esc(cover)}</h1></div></div>`; } };
    let next = await Promise.race([coming, wait(200).then(() => blank)]); // the page turns at once, and its text follows
    while (busy) await new Promise((ok) => setTimeout(ok, 40));
    if (mine !== asked || !open) return;
    if (!from) contentsAt = at;
    reading = name;
    if (next) await turn(0, next, true);
    if (next === blank) {
      next = await coming;
      while (busy) await new Promise((ok) => setTimeout(ok, 40));
      if (mine !== asked || !open) return;
      if (next) { text = next; fill(); label(); }
    }
    if (!next) location.href = new URL(pageUrl(name), document.baseURI);
  }

  async function start(id, el, page = null) {
    if (open) { read(page); return; }
    open = true; from = el; single = innerWidth < 820;
    document.documentElement.classList.add('has-book');
    box.className = 'op'; box.showModal();
    at = contentsAt = 0; reading = null; compose(id); text = contents;
    if (page) { try { text = await article(page); reading = page; } catch { /* the contents, then */ } if (!open) return; }
    fill(); label(); icons();
    // it comes from its place on the shelf, closed, and opens in the middle
    const r = el?.getBoundingClientRect(), b = book.getBoundingClientRect(), side = single ? b.left + b.width / 2 : b.left + b.width * 0.75, near = r && r.width && r.bottom > 0 && r.top < innerHeight;
    box.style.setProperty('--x', near ? `${(r.left + r.width / 2 - side).toFixed()}px` : '0px'); box.style.setProperty('--y', near ? `${(r.top + r.height / 2 - b.top - b.height / 2).toFixed()}px` : '60px');
    void box.offsetWidth;
    box.classList.add('is-here');
    await wait(420);
    if (open) box.classList.add('is-open');
  }
  async function stop(quiet = false) {
    if (!open) return;
    open = false; asked += 1;
    if (!quiet) { box.classList.remove('is-open'); await wait(380); box.classList.remove('is-here'); await wait(320); }
    box.close(); document.documentElement.classList.remove('has-book');
    if (!quiet) { onClose(); from?.focus({ preventScroll: true }); }
  }
  const up = () => { if (reading) { onPage(null); read(null); } else stop(); };
  box.addEventListener('cancel', (e) => { e.preventDefault(); up(); });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button'), a = e.target.closest('.op-page a[href]');
    if (a && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button)) {
      const href = a.getAttribute('href'), hash = /^#(.+)/.exec(href), name = a.dataset.page || (a.dataset.wiki && !a.classList.contains('missing') ? a.dataset.wiki.split('#')[0] : '');
      if (hash) { e.preventDefault(); const k = text.spots?.get(decodeURIComponent(hash[1])); if (k != null) turn(k); } else if (name) { e.preventDefault(); onPage(name); read(name); }
      return;
    }
    if (b?.dataset.turn) turn(at + b.dataset.turn * span());
    else if (b?.dataset.letter) turn(letters.get(b.dataset.letter));
    else if (b?.classList.contains('op-close')) up();
    else if (e.target === box) stop();
  });
  box.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') turn(at + span()); if (e.key === 'ArrowLeft') turn(at - span()); });
  let x0 = null;
  box.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
  box.addEventListener('pointerup', (e) => { const d = x0 == null ? 0 : e.clientX - x0; x0 = null; if (e.pointerType === 'touch' && Math.abs(d) > 50) turn(at + (d < 0 ? 1 : -1) * span()); });
  return { start, stop };
}
