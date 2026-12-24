// The column right of the page: your own side notes, and what others say about it.
//   Notes are tied to words in the text, marked there, and kept in this browser beside the draft; they are never part
//   of the page. The marks are drawn over the text (CSS highlights), so the source stays as it is.
//   Comments come with edits others suggest to your page, and from its discussion on the nForum.
import { esc } from '../../core/nlab.js';
import { currentUser, dbEnabled, suggestionsInbox } from '../../core/db.js';
import { allTopics, thread } from '../../core/forum-data.js';
import { face } from '../../ui/face.js';
import { icons } from '../../ui/app.js';

const KEY = 'nlab-notes:';
const read = (name) => { try { return JSON.parse(localStorage.getItem(KEY + name)) || []; } catch { return []; } };
const write = (name, notes) => { try { if (notes.length) localStorage.setItem(KEY + name, JSON.stringify(notes)); else localStorage.removeItem(KEY + name); } catch { /* no room */ } };
const ago = (ms) => { const d = Math.floor((Date.now() - ms) / 864e5); return d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 30 ? `${d} days ago` : new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
const marks = globalThis.CSS?.highlights && globalThis.Highlight;

// the text of the page as one string, and where each of its characters stands
function textOf(root) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest('.v-tools, .v-table-tools, .v-chart-edit, .v-quiet, .katex-mathml, annotation, .nc-tip') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  const parts = [];
  let text = '';
  while (walk.nextNode()) { parts.push([text.length, walk.currentNode]); text += walk.currentNode.data; }
  return { text, parts };
}
const partAt = ({ parts }, i) => { let a = 0, z = parts.length - 1; while (a < z) { const m = (a + z + 1) >> 1; if (parts[m][0] <= i) a = m; else z = m - 1; } return parts[a]; };

export class Notes {
  constructor(el, { name, page, signal }) {
    Object.assign(this, { el, name, page, notes: read(name), comments: [] });
    this.list = el.querySelector('.ws-notes-list');
    this.said = el.querySelector('.ws-comments');
    el.querySelector('[data-note="add"]').addEventListener('mousedown', (e) => e.preventDefault(), { signal }); // the selection stays
    el.addEventListener('click', (e) => this.click(e), { signal });
    el.addEventListener('focusout', (e) => { if (e.target.matches('.ws-note-text')) this.leave(e.target); }, { signal });
    el.addEventListener('input', (e) => { const n = this.of(e.target); if (n) { n.text = e.target.textContent.trim(); write(this.name, this.notes.filter((x) => x.text)); } }, { signal });
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && e.target.matches('.ws-note-text'))) { e.preventDefault(); e.stopPropagation(); e.target.blur(); } }, { signal });
    signal.addEventListener('abort', () => { marks && ['note', 'note-now'].forEach((k) => CSS.highlights.delete(k)); clearTimeout(this.wait); });
    this.draw();
    this.hear();
  }

  of(node) { return this.notes.find((n) => String(n.id) === node.closest?.('[data-id]')?.dataset.id); }

  // the words a note belongs to, wherever they stand now
  find(note, map) {
    const { text } = map;
    let i = -1;
    for (let k = 0; k <= note.nth; k += 1) { const next = text.indexOf(note.quote, i + 1); if (next < 0) break; i = next; }
    if (i < 0) return null;
    const end = i + note.quote.length - 1, a = partAt(map, i), z = partAt(map, end), r = document.createRange();
    r.setStart(a[1], i - a[0]); r.setEnd(z[1], end - z[0] + 1);
    return { at: i, range: r };
  }

  // the text changed: the marks follow their words
  refresh() { clearTimeout(this.wait); this.wait = setTimeout(() => this.mark(), 150); }
  mark() {
    const map = textOf(this.page()), ranges = [];
    this.notes.forEach((n) => { const f = this.find(n, map); n.range = f?.range; n.at = f ? f.at : Infinity; if (f) ranges.push(f.range); });
    if (marks) CSS.highlights.set('note', new Highlight(...ranges));
    this.list.querySelectorAll('[data-id]').forEach((el) => el.classList.toggle('is-lost', !this.of(el)?.range));
  }

  draw() {
    this.mark();
    this.notes.sort((a, b) => a.at - b.at);
    this.list.innerHTML = this.notes.map((n) => `<li data-id="${n.id}"><button type="button" class="ws-quote" data-note="go" title="Show it in the page">${esc(n.quote.length > 70 ? `${n.quote.slice(0, 68).trim()}…` : n.quote)}</button>
      <div class="ws-note-text" contenteditable="plaintext-only" role="textbox" aria-label="Your note" data-ph="Write a note">${esc(n.text)}</div><button type="button" class="ws-note-x" data-note="remove" title="Remove this note" aria-label="Remove this note"><i data-lucide="x"></i></button></li>`).join('')
      || '<li class="ws-empty">Select some words in the page, then add a note to them. Only you see it.</li>';
    this.mark();
    icons();
  }

  // to the words selected in the page, or to the line with the caret
  add() {
    const root = this.page(), sel = getSelection(), map = textOf(root);
    if (!sel.rangeCount || !root.contains(sel.anchorNode)) { this.hint('Select some words in the page first.'); return; }
    let r = sel.getRangeAt(0);
    if (r.collapsed) {
      const line = sel.anchorNode.parentElement.closest('p, li, h1, h2, h3, h4, td, th, blockquote');
      if (!line || !root.contains(line)) { this.hint('Select some words in the page first.'); return; }
      r = document.createRange(); r.selectNodeContents(line);
    }
    // from its first character to its last, counted through the text
    const inside = map.parts.filter(([, n]) => r.intersectsNode(n));
    if (!inside.length) { this.hint('Select some words in the page first.'); return; }
    const [a, first] = inside[0], [z, last] = inside.at(-1);
    let from = a + (r.startContainer === first ? r.startOffset : 0), to = z + (r.endContainer === last ? r.endOffset : last.length);
    while (from < to && /[\s\u200b]/.test(map.text[from])) from += 1;
    while (to > from && /[\s\u200b]/.test(map.text[to - 1])) to -= 1;
    to = Math.min(to, from + 400);
    const quote = map.text.slice(from, to);
    if (!quote) { this.hint('Select some words in the page first.'); return; }
    let nth = 0;
    for (let i = map.text.indexOf(quote); i >= 0 && i < from; i = map.text.indexOf(quote, i + 1)) nth += 1;
    this.el.querySelector('.ws-notes-hint').hidden = true;
    const note = { id: Date.now(), quote, nth, text: '' };
    this.notes.push(note);
    this.draw();
    const box = this.list.querySelector(`[data-id="${note.id}"] .ws-note-text`);
    box.focus({ preventScroll: true });
    box.scrollIntoView({ block: 'nearest' });
    this.point(note);
  }

  hint(text) {
    const p = this.el.querySelector('.ws-notes-hint');
    p.textContent = text; p.hidden = false;
    clearTimeout(this.hintOff); this.hintOff = setTimeout(() => { p.hidden = true; }, 3500);
  }

  leave(box) {
    const n = this.of(box);
    if (marks) CSS.highlights.delete('note-now');
    if (n && !n.text) { this.notes = this.notes.filter((x) => x !== n); this.save(); this.draw(); }
  }

  save() { write(this.name, this.notes.filter((n) => n.text).map(({ id, quote, nth, text }) => ({ id, quote, nth, text }))); }
  rename(name) { write(this.name, []); this.name = name; this.save(); }

  // the words of this note stand out for a moment
  point(n) {
    if (!marks || !n.range) return;
    CSS.highlights.set('note-now', new Highlight(n.range));
  }

  click(e) {
    const what = e.target.closest('[data-note]')?.dataset.note, n = this.of(e.target);
    if (what === 'add') this.add();
    else if (what === 'remove' && n) { this.notes = this.notes.filter((x) => x !== n); this.save(); this.draw(); if (marks) CSS.highlights.delete('note-now'); }
    else if (what === 'go' && n?.range) {
      n.range.startContainer.parentElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
      this.point(n);
      clearTimeout(this.nowOff); this.nowOff = setTimeout(() => CSS.highlights?.delete('note-now'), 2200);
    }
  }

  /* ----- what others say ----- */
  async hear() {
    const name = this.name, [edits, talk] = await Promise.all([
      dbEnabled && currentUser() ? suggestionsInbox().catch(() => []) : [],
      allTopics().then(async (all) => {
        const topics = all.filter((t) => t.t.toLowerCase() === name.toLowerCase()).slice(0, 2);
        return (await Promise.all(topics.map(async (t) => (await thread(t.channelId, t.t).catch(() => [])).map((m) => ({ ...m, href: `forum/?c=${t.channelId}&t=${encodeURIComponent(t.t)}` }))))).flat();
      }).catch(() => []),
    ]);
    const words = (html) => new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
    this.comments = [
      ...edits.filter((s) => s.name === name && s.status === 'open').map((s) => ({ who: s.author_name || 'A reader', when: Date.parse(s.created_at), text: s.note || 'Suggested an edit, without a comment.', href: 'suggestions/', to: 'Review the edit' })),
      ...talk.map((m) => ({ who: m.sender_full_name, when: m.timestamp * 1000, text: words(m.content), href: m.href, to: 'Open the discussion' })).filter((c) => c.text).sort((a, b) => b.when - a.when).slice(0, 5),
    ];
    this.said.innerHTML = this.comments.length ? `<p class="ws-label">Comments</p><ul>${this.comments.map((c) => `<li><div>${face(c.who)}<span><b>${esc(c.who)}</b><small>${ago(c.when)}</small></span></div><p>${esc(c.text)}</p><a href="${esc(c.href)}" target="_blank">${c.to}</a></li>`).join('')}</ul>` : '';
  }
}
