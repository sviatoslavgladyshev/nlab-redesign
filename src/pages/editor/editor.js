// Editing workspace: full-screen, two ways of writing.
//   Visual — type into the page as normal text (formatting bar, formula box, symbol palette)
//   LaTeX  — the page source with highlighting, line numbers and autocomplete, beside a live preview
// Drafts save automatically in this browser; "Publish" walks through sending them to the nLab.
import { icons } from '../../ui/app.js';
import { esc, clean, ORIGIN, encodeName } from '../../core/nlab.js';
import { renderSource, diffLines, resolveRefs, titleFields, withoutTitleFields, nlabSource } from '../../core/markup.js';
import { createSourceEditor, setDoc, FORMAT, envSource, ENVS } from '../../ui/codemirror.js';
import { VisualDoc } from './visual.js';
import { drawObjectMenu } from './object-menu.js';
import { askPicture, pictureSource } from './picture.js';
import { askData } from './data.js';
import { isData } from '../../core/data-file.js';
import { keyText, onKeys, showKeys } from '../../ui/keys.js';
import { tour } from '../../ui/tour.js';
import { isPicture, keepImage, publishImages } from '../../core/images.js';
import { Notes } from './notes.js';
import { openBibliography } from './bibliography.js';
import { bibliographyBlock, bibliographySource, bibliographyText, citationSource, parseBibliography, withoutBibliography } from '../../core/bibliography.js';
import { loadNames } from '../../ui/suggest.js';
import { toast } from '../wiki/shell.js';
import { ask, keepCaret } from '../../ui/ask.js';
import { renderInto, headText } from '../wiki/render.js';
import katex from 'katex';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

import { drafts } from '../../core/drafts.js';
import { dbEnabled, currentUser, displayName, savePage, suggestEdit, nlabPublishEnabled, publishToNlab } from '../../core/db.js';
import { forgetPage, pageUrl, findExistingTitle } from '../../core/nlab.js';
import { openAccount } from '../../ui/account.js';
import { busy } from '../../ui/app.js';
export { drafts };
const MODE_KEY = 'nlab-editor-mode';
const ZOOM_KEY = 'nlab-editor-zoom';
const PAGE_WIDTH = { visual: 860, latex: 780 }; // .ws-paper: an article's column and its margins, narrower beside the source

const SYMBOLS = [
  ['\\to', '→'], ['\\hookrightarrow', '↪'], ['\\twoheadrightarrow', '↠'], ['\\Rightarrow', '⇒'], ['\\mapsto', '↦'], ['\\dashv', '⊣'],
  ['\\simeq', '≃'], ['\\cong', '≅'], ['\\coloneqq', '≔'], ['\\otimes', '⊗'], ['\\oplus', '⊕'], ['\\times', '×'], ['\\circ', '∘'],
  ['\\in', '∈'], ['\\subset', '⊂'], ['\\forall', '∀'], ['\\exists', '∃'], ['\\infty', '∞'], ['\\partial', '∂'], ['\\int', '∫'],
  ['\\sum', '∑'], ['\\prod', '∏'], ['\\coprod', '∐'], ['\\mathbb{N}', 'ℕ'], ['\\mathbb{Z}', 'ℤ'], ['\\mathbb{Q}', 'ℚ'], ['\\mathbb{R}', 'ℝ'],
  ['\\mathbb{C}', 'ℂ'], ['\\alpha', 'α'], ['\\beta', 'β'], ['\\gamma', 'γ'], ['\\delta', 'δ'], ['\\epsilon', 'ε'], ['\\lambda', 'λ'],
  ['\\pi', 'π'], ['\\sigma', 'σ'], ['\\phi', 'φ'], ['\\omega', 'ω'], ['\\Omega', 'Ω'], ['\\mathcal{C}', '𝒞'],
];

const BLOCKS = [['h1', 'Title', 'The largest heading', 'type'], ['h2', 'Section title', 'Listed in the outline', 'heading-2'], ['h3', 'Subsection title', 'Listed under its section', 'heading-3'],
  ['h4', 'Small heading', 'Not listed', 'heading-4'], ['p', 'Body text', 'Everything else', 'pilcrow']];
const ENV_MENU = [['defn|Definition', 'Definition', 'Introduce a notion', 'book-open'], ['prop|Proposition', 'Proposition', 'A statement with proof', 'sigma'],
  ['theorem|Theorem', 'Theorem', 'A main result', 'radical'], ['lemma|Lemma', 'Lemma', 'A helper result', 'git-compare'],
  ['cor|Corollary', 'Corollary', 'Follows from a result', 'arrow-right'], ['example|Example', 'Example', 'A worked instance', 'lightbulb'],
  ['remark|Remark', 'Remark', 'A side comment', 'info'], ['proof|Proof', 'Proof', 'Ends with ∎', 'check']];
const ALIGN_MENU = [['left', 'Align left', '', 'align-left'], ['center', 'Center', '', 'align-center'],
  ['right', 'Align right', '', 'align-right'], ['justify', 'Justify', '', 'align-justify']];
const ZOOM_MENU = [['width', 'Fit width', 'The page fills the width', 'move-horizontal'],
  ['.5', '50%', '', 'zoom-out'], ['.75', '75%', '', 'zoom-out'], ['1', '100%', 'Actual size', 'square'], ['1.25', '125%', '', 'zoom-in'],
  ['1.5', '150%', '', 'zoom-in'], ['2', '200%', '', 'zoom-in']];
const INSERT_MENU = [['table', 'Table', 'Choose its size, then type into it', 'table'], ['chart', 'Chart', 'Columns, bars, lines, points or a pie', 'chart-column'], ['data', 'From a file', 'Excel or CSV, as a table or a chart', 'file-spreadsheet'],
  ['square', 'Commutative square', 'Four objects and four arrows', 'square'], ['triangle', 'Commutative triangle', 'Three objects and three arrows', 'triangle'],
  ['arrows', 'Chain of arrows', 'A → B → C', 'move-right'], ['image', 'Picture', 'Drop one in, or choose a file', 'image'], ['rule', 'Divider', 'A horizontal line', 'minus'],
  ['line-break', 'Line break', 'Go on in the same paragraph', 'corner-down-left'], ['page-break', 'Page break', 'Start a new sheet', 'file-plus-2']];
// what each Insert item puts in the page (nLab Markdown + LaTeX; diagrams are drawn live by KaTeX)
const INSERTS = {
  table: ([cols, rows] = [3, 3]) => [`|${'  |'.repeat(cols)}`, `|${'---|'.repeat(cols)}`, ...Array(rows - 1).fill(`|${'  |'.repeat(cols)}`)].join('\n'),
  chart: () => '+-- {: .chart .column}\n|  |  |\n|---|---|\n|  |  |\n|  |  |\n|  |  |\n=--',
  square: () => '$$\n\\begin{CD}\nA @>{f}>> B \\\\\n@V{g}VV @VV{h}V \\\\\nC @>>{k}> D\n\\end{CD}\n$$',
  triangle: () => '$$\n\\begin{array}{ccc}\nA & \\xrightarrow{f} & B \\\\\n & {}_{h}\\searrow & \\downarrow{\\scriptstyle g} \\\\\n & & C\n\\end{array}\n$$',
  arrows: () => '$$\nA \\xrightarrow{f} B \\xrightarrow{g} C\n$$',
  rule: () => '***',
};
// the shortcuts: keys, what they do, the command and its argument
const KEYS = [
  ['Text', [['mod+b', 'Bold', 'bold'], ['mod+i', 'Italic', 'italic'], ['mod+e', 'Code', 'code'], ['mod+k', 'Link to a page', 'link']]],
  ['Lines', [['mod+alt+1', 'Title', 'block', 'h1'], ['mod+alt+2', 'Section title', 'block', 'h2'], ['mod+alt+3', 'Subsection title', 'block', 'h3'], ['mod+alt+0', 'Body text', 'block', 'p'],
    ['mod+shift+8', 'Bulleted list', 'list'], ['mod+shift+7', 'Numbered list', 'olist'], ['mod+shift+9', 'Quotation', 'quote']]],
  ['Insert', [['/', 'Anything, on an empty line'], ['mod+m', 'Formula', 'math'], ['mod+shift+m', 'Equation', 'display'], ['mod+alt+t', 'Table', 'insert', 'table'], ['mod+alt+g', 'Chart', 'insert', 'chart'], ['mod+alt+p', 'Picture', 'insert', 'image'], ['mod+alt+f', 'From a file', 'insert', 'data']]],
  ['Picture, table or chart', [['enter', 'Edit it'], ['alt+up alt+down', 'Move it'], ['delete', 'Remove it'], ['esc', 'Back to the text']]],
  ['The page', [['mod+s', 'Save now'], ['mod+alt+l', 'Text or LaTeX'], ['mod+alt+n', 'Add a note'], ['mod+z', 'Undo'], ['mod+shift+z', 'Redo'], ['mod+enter', 'Publish'], ['mod+/', 'These shortcuts']]],
];
const keyFor = (cmd, arg) => KEYS.flatMap(([, rows]) => rows).find((r) => r[2] === cmd && r[3] === arg)?.[0];
const TOUR_KEY = 'nlab-editor-tour';
// what “/” offers on an empty line: [command, argument, name, icon, other words for it]
const SLASH = [['block', 'h2', 'Section title', 'heading-2', 'heading'], ['list', undefined, 'Bulleted list', 'list', 'points'], ['display', undefined, 'Equation', 'square-function', 'formula math latex'], ['env', 'theorem|Theorem', 'Theorem', 'radical', ''],
  ['insert', 'table', 'Table', 'table', 'grid'], ['insert', 'chart', 'Chart', 'chart-column', 'graph plot diagram'], ['insert', 'image', 'Picture', 'image', 'image photo'],
  ['insert', 'data', 'From a file', 'file-spreadsheet', 'csv excel import data'], ['block', 'h3', 'Subsection title', 'heading-3', 'heading'], ['olist', undefined, 'Numbered list', 'list-ordered', ''], ['quote', undefined, 'Quotation', 'text-quote', ''],
  ...ENV_MENU.filter(([v]) => !v.startsWith('theorem')).map(([v, label, , icon]) => ['env', v, label, icon, '']), ...INSERT_MENU.filter(([v]) => ['square', 'triangle', 'arrows', 'rule', 'page-break'].includes(v)).map(([v, label, , icon]) => ['insert', v, label, icon, 'diagram'])];
const TOOL_MENUS = { block: BLOCKS, env: ENV_MENU, align: ALIGN_MENU, zoom: ZOOM_MENU, insert: INSERT_MENU };

// headings and the document's setup alone are not yet a page
const isBare = (source) => !withoutBibliography(source).replace(/\\documentclass[\s\S]*?\\begin\{document\}/, '')
  .replace(/\\(end\{document\}|maketitle|(title|author|date)\{.*\})/g, '').replace(/^#{1,6}.*$/gm, '').trim();

let ws; // the single workspace instance
// another page is opened while writing: keep the text as a draft and put the editor away
export function leaveWorkspace() { ws?.saveNow(); ws?.destroy(); }

export function openWorkspace({ name, original, start, starter = '', isNew = false, suggestion = false, nlabPage = false, onExit }) {
  ws?.destroy();
  ws = new Workspace({ name, original, start, starter, isNew, suggestion, nlabPage, onExit });
  return ws;
}

class Workspace {
  constructor({ name, original, start, starter, isNew, suggestion, nlabPage, onExit }) {
    original = original.replace(/\r\n?/g, '\n'); start = start.replace(/\r\n?/g, '\n'); // as the editor writes them: a page opened is not a page changed
    Object.assign(this, { name, original, starter, isNew, suggestion, nlabPage, onExit });
    // drafts of new pages once began with a LaTeX document's setup; a page is only its text
    if (isNew) start = withoutTitleFields(start).replace(/^\n+/, '');
    this.source = start;
    this.modeScroll = {};
    this.el = $('#ws');
    this.el.hidden = false;
    document.body.classList.add('ws-open');
    this.el.classList.toggle('ws-suggestion', suggestion);
    $('#ws-name').textContent = this.name;
    this.setupTitle();
    $('[data-ws="publish"]').innerHTML = suggestion ? '<i data-lucide="send"></i><span>Send suggestion</span>' : '<i data-lucide="globe"></i><span>Publish</span>';
    icons();
    $('[data-ws="changes"]').hidden = isNew; // nothing to compare a new page with
    this.mode = localStorage.getItem(MODE_KEY) === 'latex' ? 'latex' : 'visual';
    this.ac = new AbortController();
    const on = (target, ev, fn, opts = {}) => target.addEventListener(ev, fn, { ...opts, signal: this.ac.signal });

    // Visual
    this.visual = new VisualDoc($('#ws-visual-doc'), {
      signal: this.ac.signal,
      hints: () => this.isNew,
      onCard: (card) => this.objectMenu(card),
      onPictures: (files, line) => this.addPictures(files, line),
      onChange: (src) => this.update(src, 'visual'),
      onInput: () => { cancelAnimationFrame(this.of); this.of = requestAnimationFrame(() => { if (!this.ac.signal.aborted) this.renderOutline(); }); },
      onActive: (type) => this.showBlock(type),
    });
    // LaTeX
    $('#ws-cm').replaceChildren();
    $('#ws-prev').replaceChildren();
    this.cm = createSourceEditor({ parent: $('#ws-cm'), doc: start, placeholder: 'Start writing…', onChange: (src) => this.update(src, 'latex'), onCaret: (line) => this.showBlock(({ 1: 'h1', 2: 'h2', 3: 'h3', 4: 'h4' })[line.match(/^(#{1,4})\s/)?.[1].length] || (/^\\section/.test(line) ? 'h2' : /^\\subsection/.test(line) ? 'h3' : 'p')), onSave: () => this.saveNow(true) });
    on($('#ws-cm'), 'scroll', () => this.syncScroll(), { capture: true, passive: true });

    // Toolbar
    on($('#ws-tools'), 'mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); }); // keep the caret
    on($('#ws-tools'), 'click', (e) => { const b = e.target.closest('[data-cmd]'); if (b) this.command(b.dataset.cmd, b); });
    on($('#ws-tools'), 'click', (e) => { const b = e.target.closest('[data-menu]'); if (b) this.openMenu(b); });
    on(this.el, 'click', (e) => {
      const b = e.target.closest('[data-ws]');
      if (!b) return;
      const a = b.dataset.ws;
      if (a === 'mode') this.setMode(b.dataset.mode);
      else if (a === 'close') this.close();
      else if (a === 'changes') this.toggleDrawer();
      else if (a === 'publish') this.openPublish();
      else if (a === 'bibliography') this.bibliographyDialog();
      else if (a === 'discard') this.discard();
      else if (a === 'pdf') this.printPdf();
      else if (a === 'notes') { const on = $('#ws-notes').classList.toggle('is-open'); $('.ws-notes-btn').setAttribute('aria-pressed', String(on)); if (on) this.toggleDrawer(false); }
      else if (a === 'help') this.showKeys();
      else if (a === 'outline') this.goTo(+b.dataset.at);
    });
    on(document, 'keydown', (e) => {
      if (e.key === 'Escape' && !document.querySelector('.math-pop, .cm-tooltip-autocomplete, .link-pop, dialog[open]') && !$('#ws-drawer').hidden) this.toggleDrawer(false);
    });
    const own = { 'mod+s': () => this.saveNow(true), 'mod+/': () => this.showKeys(), 'mod+alt+l': () => { this.setMode(this.mode === 'visual' ? 'latex' : 'visual'); (this.mode === 'visual' ? this.visual.root : this.cm).focus(); },
      'mod+enter': () => this.openPublish(), 'mod+alt+n': () => $('[data-note="add"]').click(), 'mod+shift+z': () => (this.mode === 'visual' ? this.command('redo') : false) };
    onKeys(own, { signal: this.ac.signal, target: window, capture: true, when: () => !$('.ws-menu') }); // wherever the caret is, in a cell of a table too
    const text = {};
    for (const [, rows] of KEYS) for (const [combo, , cmd, arg] of rows) if (cmd) text[combo] = () => this.command(cmd, null, arg);
    // before the text gets the key; the small windows over the page keep theirs
    addEventListener('keydown', this.keyGate = (e) => { if (e.target.closest?.('.math-pop, .link-pop, .v-isl-body, .ws-notes, #ws-name')) e.pageKeys = false; }, { capture: true, signal: this.ac.signal });
    onKeys(text, { signal: this.ac.signal, target: window, when: (e) => e.pageKeys !== false && !$('.ws-menu') });
    for (const b of $$('#ws-tools [data-cmd]')) { const k = keyFor(b.dataset.cmd); if (k) b.title = `${(b.title || b.textContent.trim()).replace(/ \(.*\)$/, '')} (${keyText(k)})`; }
    this.setupSlash(on);
    on(window, 'beforeunload', () => this.saveNow());
    this.setupDrops(on);
    on($('#ws-object'), 'mousedown', (e) => e.preventDefault()); // the cell or the page keeps the caret
    on($('#ws-object'), 'click', (e) => {
      const b = e.target.closest('button'), card = this.card;
      if (!b || !card?.isConnected) return;
      const doc = [this.visual, ...this.visual.inner].find((d) => d.root === card.parentElement);
      if (b.dataset.act === 'data') { askData({ chart: true }).then((src) => { if (src && card.isConnected) card.numbers(src); }); return; }
      if (b.dataset.place !== undefined) doc.act(card, 'place', b.dataset.place); else if (b.dataset.kind) doc.act(card, 'kind', b.dataset.kind); else doc.act(card, b.dataset.act);
    });
    const zoom = $('#ws-zoom');
    const savedZoom = localStorage.getItem(ZOOM_KEY);
    if (savedZoom && !Number.isNaN(Number(savedZoom)) && ![...zoom.options].some((option) => option.value === savedZoom)) {
      const custom = document.createElement('option'); custom.dataset.custom = ''; custom.value = savedZoom; custom.textContent = `${Math.round(Number(savedZoom) * 100)}%`; zoom.append(custom);
    }
    zoom.value = [...zoom.options].some((option) => option.value === savedZoom) ? savedZoom : 'width';
    $('#ws-zoom-label').textContent = zoom.selectedOptions[0]?.textContent.trim() || 'Fit width';
    on(zoom, 'change', () => {
      localStorage.setItem(ZOOM_KEY, zoom.value);
      this.fitPages();
    });
    on($('#ws-visual'), 'wheel', (e) => this.pinchZoom(e), { passive: false });
    on($('#ws-prev'), 'wheel', (e) => this.pinchZoom(e), { passive: false });
    this.resizeObserver = new ResizeObserver(() => this.fitPages());
    this.resizeObserver.observe($('#ws-visual'));
    this.resizeObserver.observe($('#ws-prev'));

    this.setMode(this.mode, true);
    this.notes = new Notes($('#ws-notes'), { name, signal: this.ac.signal, page: () => (this.mode === 'visual' ? $('#ws-visual-doc') : $('#ws-prev')) });
    this.update(start, null);
    this.saveState('idle');
    icons();
    if (!localStorage.getItem(TOUR_KEY)) setTimeout(() => { if (!this.ac.signal.aborted && !document.querySelector('dialog[open]')) this.tour(); }, 900);
  }

  // the tools of the selected picture, table, chart… take the place of the text tools
  objectMenu(card) {
    this.card = card;
    const bar = $('#ws-object'), was = bar.hidden;
    if (card && !card.matches('.v-env, .ws-page-break')) drawObjectMenu(bar, this.visual.cardInfo(card)); else card = null;
    bar.hidden = !card || this.mode !== 'visual'; $('#ws-tools').hidden = !bar.hidden;
    if (was && !bar.hidden) bar.animate({ opacity: [0, 1], scale: ['.97', '1'] }, { duration: 200, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  }

  showBlock(type) { const m = BLOCKS.find((x) => x[0] === type); if (m) $('#ws-block-label').textContent = m[1]; }

  /* ----- modes ----- */
  setMode(mode, first = false) {
    if (!first && mode === this.mode) return;
    const visualView = $('#ws-visual');
    const preview = $('#ws-prev');
    if (!first) {
      clearTimeout(this.pt);
      const leavingVisual = this.mode === 'visual';
      const view = leavingVisual ? visualView : preview;
      this.modeScroll[this.mode] = [view.scrollLeft, view.scrollTop];
      if (leavingVisual) {
        const selection = getSelection();
        this.visualRange = selection.rangeCount && this.visual.root.contains(selection.getRangeAt(0).commonAncestorContainer)
          ? selection.getRangeAt(0).cloneRange() : null;
        this.visual.flushChange();
        this.visualSource = this.source;
      } else this.source = this.cm.state.doc.toString();
    }
    this.mode = mode;
    if (!first) this.visual.unselectCard();
    this.objectMenu(null);
    localStorage.setItem(MODE_KEY, mode);
    $$('[data-ws="mode"]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === mode)));
    this.el.dataset.mode = mode;
    visualView.hidden = mode !== 'visual';
    $('#ws-latex').hidden = mode !== 'latex';
    this.fitPages();
    if (mode === 'visual') {
      if (this.visualSource !== this.source) {
        this.visual.load(this.source);
        this.visualSource = this.source;
        this.visualRange = null;
        if (this.isNew) this.visual.focusStart();
      } else if (this.visualRange) {
        this.visual.root.focus({ preventScroll: true });
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(this.visualRange);
      }
      visualView.scrollTo(...(this.modeScroll.visual || [0, 0]));
    } else {
      if (this.cm.state.doc.toString() !== this.source) { setDoc(this.cm, this.source); this.update(this.source); }
      this.renderPreview();
      requestAnimationFrame(() => {
        if (this.mode !== 'latex' || this.ac.signal.aborted) return;
        this.cm.focus();
        preview.scrollTo(...(this.modeScroll.latex || [0, 0]));
      });
    }
    $('#ws-hint').innerHTML = mode === 'visual'
      ? '<kbd>$x$</kbd> becomes a formula · <kbd>[[page]]</kbd> a link · <kbd>##</kbd>␣ a section · <kbd>⌘M</kbd> formula'
      : 'Type <kbd>\\</kbd> for LaTeX commands · <kbd>[[</kbd> for pages · <kbd>\\begin{</kbd> for environments · <kbd>⌘F</kbd> search';
    this.renderOutline();
  }

  update(src, from) {
    this.source = src;
    if (from === 'latex') { clearTimeout(this.pt); this.pt = setTimeout(() => this.renderPreview(), 350); }
    clearTimeout(this.ot); this.ot = setTimeout(() => { this.renderOutline(); this.renderStats(); if (!$('#ws-drawer').hidden) this.renderDiff(); }, 300);
    if (from) { this.saveState('saving'); clearTimeout(this.st); this.st = setTimeout(() => this.saveNow(), 700); }
  }

  // LaTeX mode: beside the source stands the article, drawn exactly as the wiki draws it
  async renderPreview() {
    if (this.mode !== 'latex' || this.previewSource === this.source) return;
    const source = this.source;
    const paper = document.createElement('article');
    paper.className = 'ws-paper';
    paper.innerHTML = '<div class="a-body as-article"></div>';
    await renderInto(paper.firstChild, source, { preview: true });
    if (this.mode !== 'latex' || this.source !== source || this.previewSource === source || this.ac.signal.aborted) return;
    paper.querySelectorAll('a[href]:not([href^="#"])').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
    const prev = $('#ws-prev');
    const keep = prev.scrollTop;
    prev.replaceChildren(paper);
    prev.scrollTop = keep;
    this.previewSource = source;
    this.fitPages();
    this.renderOutline();
  }

  // the PDF: typeset by LaTeX's rules on A4 pages, in a box of its own that only the printer sees
  async printPages(prev) {
    const source = this.mode === 'visual' ? this.visual.getSource() : this.source;
    const bib = bibliographyText(source);
    const bibliography = bib ? (await parseBibliography(bib).catch(() => ({ entries: [] }))).entries : undefined;
    const flow = document.createElement('div');
    // title page: \title, \author and \date from the source, or the page name, your name and today
    const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const fields = titleFields(source);
    const tex = (t) => esc(t).replace(/\\today/g, today).replace(/\\\\/g, '<br>').replace(/\\and\b/g, '<span class="pdf-and">and</span>')
      .replace(/\\(textbf|emph|textit)\{([^{}]*)\}/g, (_, c, x) => (c === 'textbf' ? `<b>${x}</b>` : `<i>${x}</i>`)).replace(/[{}]/g, '');
    const title = fields.title ?? this.name;
    const author = fields.author ?? displayName(currentUser());
    const date = fields.date;
    flow.innerHTML = `<div class="pdf-title">${title ? `<h1>${tex(title)}</h1>` : ''}${author ? `<p>${tex(author)}</p>` : ''}${date ? `<p>${tex(date)}</p>` : ''}</div>${renderSource(source, { bibliography })}`;
    const references = flow.querySelector('.bib-references');
    if (references) {
      references.replaceWith(...Array.from(references.children, (item, index) => {
        const entry = document.createElement('p');
        entry.className = 'bib-reference';
        entry.id = item.id;
        entry.append((index + 1) + '. ', ...item.childNodes);
        return entry;
      }));
    }
    clean(flow);
    let n = 0, s2 = 0, s3 = 0;
    flow.querySelectorAll('[class*="num_"] > h6').forEach((x) => { n += 1; if (!/\d/.test(x.textContent)) x.append(` ${n}`); });
    flow.querySelectorAll('h2, h3').forEach((x) => {
      if (x.tagName === 'H2') { s2 += 1; s3 = 0; x.dataset.no = s2; } else { s3 += 1; x.dataset.no = `${s2}.${s3}`; }
    });
    flow.querySelectorAll('a[href]:not([href^="#"])').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
    resolveRefs(flow);
    // with their pictures, so that each block has its height
    await Promise.all([...flow.querySelectorAll('img')].map((img) => { img.loading = 'eager'; return img.decode().catch(() => {}); }));
    // Paginate: move top-level blocks onto A4 pages, starting a new page when one is full
    let page, body, count = 0;
    const newPage = () => {
      count += 1;
      page = document.createElement('section');
      page.className = 'pdf-page';
      page.innerHTML = `<div class="pdf-body"></div><div class="pdf-no">${count}</div>`;
      body = page.firstChild;
      prev.append(page);
    };
    newPage();
    for (const el of [...flow.childNodes]) {
      if (el.nodeType === 3 && !el.nodeValue.trim()) continue;
      if (el.classList?.contains('page-break')) { newPage(); continue; }
      body.append(el);
      if (body.scrollHeight > body.clientHeight + 1 && body.childNodes.length > 1) {
        el.remove();
        const lastHead = body.lastElementChild;
        newPage();
        // keep a heading together with what follows it
        if (lastHead && /^H[1-6]$/.test(lastHead.tagName)) body.append(lastHead);
        body.append(el);
      }
    }
  }
  fitPages() {
    const view = this.mode === 'visual' ? $('#ws-visual') : $('#ws-prev');
    if (!view.clientWidth || !view.clientHeight) return;
    const style = getComputedStyle(view);
    const width = view.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const value = $('#ws-zoom').value;
    const phone = innerWidth <= 760; // there the page is as wide as the screen, with its text at full size
    const scale = phone ? 1 : value === 'width' ? Math.min(1, width / PAGE_WIDTH[this.mode]) : Number(value);
    view.style.setProperty('--paper-zoom', String(Math.max(.05, scale)));
  }
  async printPdf() {
    const pages = Object.assign(document.createElement('div'), { id: 'ws-print' });
    document.body.append(pages);
    await this.printPages(pages);
    const title = document.title;
    document.title = this.name; // the name of the file
    addEventListener('afterprint', () => { pages.remove(); document.title = title; }, { once: true });
    window.print();
  }
  syncScroll() {
    const sc = $('#ws-cm .cm-scroller');
    const prev = $('#ws-prev');
    if (!sc) return;
    const r = sc.scrollTop / Math.max(1, sc.scrollHeight - sc.clientHeight);
    prev.scrollTop = r * (prev.scrollHeight - prev.clientHeight);
  }

  // the outline follows the page: whatever is made a section title is in it at once
  headings() {
    return [...(this.mode === 'visual' ? $('#ws-visual-doc') : $('#ws-prev')).querySelectorAll('h1, h2, h3')].filter((h) => !h.closest('.v-island') && h.textContent.replace(/\u200b/g, '').trim());
  }

  goTo(at) {
    const head = this.headings()[at];
    if (this.mode === 'latex' && head) { // the source moves to the line that made this heading
      const words = headText(head).toLowerCase(), doc = this.cm.state.doc;
      const nth = this.headings().slice(0, at).filter((h) => headText(h).toLowerCase() === words).length;
      const lines = Array.from({ length: doc.lines }, (_, i) => doc.line(i + 1)).filter((l) => /^(#{1,3}\s|\\(sub)?section\*?\{)/.test(l.text) && l.text.toLowerCase().includes(words));
      const line = lines[nth] || lines[0];
      if (line) { this.cm.dispatch({ selection: { anchor: line.to }, scrollIntoView: true }); this.cm.focus(); }
      requestAnimationFrame(() => head.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    head?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  renderOutline() {
    const html = this.headings().map((h, i) => `<button type="button" data-ws="outline" data-at="${i}" class="lvl-${h.tagName[1]}">${esc(headText(h))}</button>`).join('')
      || '<p class="ws-empty">Make a line a section title and it shows up here.</p>';
    if (this.outline !== html) { this.outline = html; $('#ws-outline').innerHTML = html; }
    this.notes?.refresh();
  }

  renderStats() {
    const source = withoutBibliography(this.source);
    const words = source.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$|\+--.*|=--|\[\[!.*?\]\]|[#*_>`]/g, ' ').split(/\s+/).filter(Boolean).length;
    $('#ws-words').textContent = words ? `${words.toLocaleString('en')} ${words === 1 ? 'word' : 'words'}, ${Math.max(1, Math.round(words / 200))} min read` : '';
    const { added, removed } = diffLines(this.original, this.source);
    $('#ws-count').textContent = [added && `+${added}`, removed && `−${removed}`].filter(Boolean).join(' ');
  }

  /* ----- saving ----- */
  saveState(s, at) {
    const el = $('#ws-save');
    if (s === 'saving' && el.dataset.state === 'saved') return; // no flicker on every word
    el.dataset.state = s;
    el.textContent = s === 'saving' ? 'Saving…'
      : s === 'saved' ? `Draft saved at ${at}${innerWidth > 760 ? ', only you can see it' : ''}`
      : s === 'error' ? 'This browser has no room left to save the draft'
      : this.isNew ? 'New draft, only you can see it' : 'No changes yet';
  }
  saveNow(flash = false) {
    clearTimeout(this.st);
    if (this.mode === 'visual') this.source = this.visual.getSource();
    const draft = drafts.get(this.name);
    if (this.isNew && !draft && (!this.source.trim() || this.source.trim() === this.starter.trim())) {
      this.saveState('clean');
      return;
    }
    if (this.source === this.original && !this.isNew) { if (draft) drafts.clear(this.name); this.saveState('clean'); return; }
    const unchanged = draft?.source === this.source && draft.isNew === this.isNew;
    const savedAt = unchanged ? draft.savedAt : Date.now();
    const ok = unchanged || drafts.set(this.name, { source: this.source, savedAt, isNew: this.isNew });
    this.saveState(ok ? 'saved' : 'error', new Date(savedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
    if (flash) $('#ws-save').animate([{ background: 'var(--tonal)' }, { background: 'transparent' }], 700);
  }
  async discard() {
    if (!await ask({ title: 'Undo all your changes?', text: 'The page goes back to how it is published. This cannot be reversed.', yes: 'Undo all', icon: 'rotate-ccw', danger: true }) || this.ac.signal.aborted) return;
    drafts.clear(this.name);
    this.source = this.original;
    if (this.mode === 'visual') this.visual.load(this.source); else setDoc(this.cm, this.source);
    this.update(this.source, null);
    this.saveState('clean');
    this.renderDiff();
  }
  close() {
    this.saveNow();
    this.destroy();
    this.onExit?.();
  }
  destroy() {
    this.ac.abort();
    clearTimeout(this.pt);
    clearTimeout(this.ot);
    clearTimeout(this.st);
    clearTimeout(this.visual.timer);
    this.resizeObserver.disconnect();
    this.cm.destroy();
    document.querySelector('.math-pop')?.remove();
    document.querySelector('.link-pop')?.remove();
    this.el.hidden = true;
    document.body.classList.remove('ws-open');
    ws = null;
  }

  /* ----- changes ----- */
  toggleDrawer(force) {
    const d = $('#ws-drawer');
    d.hidden = force === undefined ? !d.hidden : !force;
    if (!d.hidden) { $('#ws-notes').classList.remove('is-open'); $('.ws-notes-btn').setAttribute('aria-pressed', 'false'); }
    $('[data-ws="changes"]').setAttribute('aria-pressed', String(!d.hidden));
    if (!d.hidden) { if (this.mode === 'visual') this.source = this.visual.getSource(); this.renderDiff(); }
  }
  renderDiff() {
    const { ops, offset, added, removed } = diffLines(this.original, this.source);
    const box = $('#ws-diff');
    $('#ws-diff-sum').textContent = added || removed ? `${added} line${added === 1 ? '' : 's'} added, ${removed} removed` : 'No changes yet.';
    if (!added && !removed) { box.innerHTML = ''; return; }
    const keep = ops.map((o, i) => ops.slice(Math.max(0, i - 2), i + 3).some((x) => x[0] !== ' '));
    let html = '', ln = offset, gap = 0;
    ops.forEach(([op, line], i) => {
      if (op !== '+') ln += 1;
      if (!keep[i]) { gap += 1; return; }
      if (gap) { html += `<div class="d-gap">${gap} unchanged line${gap === 1 ? '' : 's'}</div>`; gap = 0; }
      html += `<div class="d-${op === '+' ? 'add' : op === '-' ? 'del' : 'ctx'}"><span class="d-ln">${op === '+' ? '' : ln}</span><code>${esc(line) || ' '}</code></div>`;
    });
    if (gap) html += `<div class="d-gap">${gap} unchanged line${gap === 1 ? '' : 's'}</div>`;
    box.innerHTML = html;
  }

  /* ----- commands ----- */
  bibliographyDialog() {
    const visual = this.mode === 'visual';
    const source = () => visual ? this.visual.getSource() : this.cm.state.doc.toString();
    const selection = getSelection();
    const range = visual && selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    openBibliography({
      text: bibliographyText(source()),
      signal: this.ac.signal,
      onChange: (text) => {
        const current = source();
        const old = bibliographyBlock(current);
        const block = text ? bibliographySource(text) : '';
        const from = old ? current.indexOf(old) : current.length;
        const insert = block && !old && current.trim() ? '\n\n' + block : block;
        const updated = current.slice(0, from) + insert + current.slice(from + old.length);
        if (text && updated.length > 1_000_000 && [...updated].length > 1_000_000) {
          throw new Error('This bibliography would make the draft too large to save.');
        }
        if (visual) {
          this.visual.bibliography = block;
          this.update(this.visual.getSource(), 'visual');
        } else {
          this.cm.dispatch({ changes: { from, to: from + old.length, insert } });
        }
        this.saveNow();
      },
      onCite: (key) => {
        if (!visual) {
          this.cm.dispatch(this.cm.state.replaceSelection(citationSource([key])));
          this.cm.focus();
          return;
        }
        const root = this.visual.root;
        root.focus({ preventScroll: true });
        if (range && root.contains(range.commonAncestorContainer) && !range.startContainer.parentElement?.closest('.v-island')) {
          selection.removeAllRanges();
          selection.addRange(range);
        } else {
          selection.collapse(root.lastElementChild, 0);
        }
        this.visual.exec('cite', key);
      },
    });
  }

  async command(cmd, btn, arg) {
    if (this.mode === 'latex') {
      const v = this.cm;
      if (cmd === 'undo' || cmd === 'redo') { import('@codemirror/commands').then((m) => (cmd === 'undo' ? m.undo : m.redo)(v)); return; }
      if (cmd === 'block' || cmd === 'align') { FORMAT[cmd](v, arg); return; }
      if (cmd === 'symbols') { this.symbolPop(btn, (tex) => { v.dispatch(v.state.replaceSelection(tex)); v.focus(); }); return; }
      if (cmd === 'env') { const [cls, label] = arg.split('|'); FORMAT.env(v, cls, label); return; }
      if (cmd === 'insert' && FORMAT[arg]) { FORMAT[arg](v); return; }
      if (cmd === 'insert') {
        // in the source an example shows how a chart is written
        const src = arg === 'chart' ? '+-- {: .chart .column}\n| Year | Pages |\n|---|---|\n| 2024 | 12 |\n| 2025 | 19 |\n| 2026 | 31 |\n\nCaption\n=--' : await this.insertSource(arg);
        if (src) { const at = v.state.selection.main.from; const pre = at && v.state.doc.sliceString(at - 1, at) !== '\n' ? '\n\n' : ''; v.dispatch(v.state.replaceSelection(`${pre}${src}\n\n`)); v.focus(); }
        return;
      }
      FORMAT[cmd]?.(v);
      return;
    }
    const d = this.visual.current(); // a theorem being written, or the page
    if (cmd === 'math') d.insertMath();
    else if (cmd === 'display') d.insertIsland('$$\n  \n$$');
    else if (cmd === 'env') { const [cls, label] = arg.split('|'); this.visual.insertIsland(envSource(cls, label)); /* theorems follow one another, never one in another */ }
    else if (cmd === 'link') this.linkPrompt(btn);
    else if (cmd === 'symbols') this.symbolPop(btn, (tex) => d.insertMath(tex));
    else if (cmd === 'insert' && !INSERTS[arg] && !['image', 'data'].includes(arg)) d.exec(arg);
    else if (cmd === 'insert') { const src = await this.insertSource(arg); if (src) d.insertIsland(src); }
    else d.exec(cmd, arg);
  }

  // Styled dropdown menus (paragraph style, environments)
  /* ----- the title: click to rename a new page, like a document title (published pages keep theirs) ----- */
  setupTitle() {
    const title = $('#ws-name');
    const editable = this.isNew && !this.suggestion;
    title.contentEditable = editable ? 'plaintext-only' : 'false';
    title.classList.toggle('ws-name-edit', editable);
    title.spellcheck = false;
    title.dataset.tip = editable ? 'Click to rename' : '';
    if (editable) { title.setAttribute('role', 'textbox'); title.setAttribute('aria-label', 'Page title'); }
    else { title.removeAttribute('role'); title.removeAttribute('aria-label'); }
    if (!editable || title.dataset.wired) return;
    title.dataset.wired = '1';
    title.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); title.blur(); if (ws?.mode === 'visual') ws.visual.focusStart(); }
      else if (e.key === 'Escape') { title.textContent = ws?.name || ''; title.blur(); }
    });
    title.addEventListener('focus', () => getSelection().selectAllChildren(title));
    title.addEventListener('blur', () => { if (title.isContentEditable) ws?.rename(title.textContent); });
  }

  async rename(raw) {
    const title = $('#ws-name');
    const name = raw.replace(/\s+/g, ' ').trim();
    const revert = (message) => {
      $('#ws-name').textContent = this.name;
      if (message) this.titleNote(message);
    };
    if (!name) return revert('A page needs a title.');
    if (name === this.name) return revert();
    if (name.length > 300) return revert('That title is too long.');
    if (/[[\]|#]/.test(name)) return revert('Titles can’t contain [ ] | or #.');
    title.classList.add('ws-name-busy');
    try {
      const existing = name.toLowerCase() === this.name.toLowerCase() ? null : await findExistingTitle(name).catch(() => null);
      if (existing) return revert(`“${existing.name || name}” already exists. Choose another title.`);
      this.saveNow();
      const from = this.name;
      const draft = drafts.get(from);
      if (draft) drafts.set(name, draft);
      drafts.clear(from);
      this.name = name;
      this.notes.rename(name);
      $('#ws-name').textContent = this.name;
      document.title = `${name} — nLab`;
      const u = new URL(location.href);
      u.pathname = new URL(pageUrl(name), document.baseURI).pathname;
      history.replaceState(history.state, '', u);
      dispatchEvent(new CustomEvent('ws-rename', { detail: { from, to: name } }));
      this.titleNote('Renamed.', true);
    } finally {
      title.classList.remove('ws-name-busy');
    }
  }

  titleNote(message, ok = false) {
    let note = $('.ws-title-note');
    if (!note) {
      note = document.createElement('span');
      note.className = 'ws-title-note';
      note.setAttribute('role', 'status');
      $('.ws-title').append(note);
    }
    note.textContent = message;
    note.classList.toggle('ok', ok);
    note.hidden = false;
    clearTimeout(this.noteTimer);
    this.noteTimer = setTimeout(() => { note.hidden = true; }, ok ? 1600 : 4000);
  }

  async insertSource(kind) {
    if (kind === 'table') { const size = await this.askSize(); return size && INSERTS.table(size); }
    if (kind === 'data') return askData();
    if (kind !== 'image') return INSERTS[kind]?.();
    const picture = await askPicture();
    return picture && pictureSource(picture);
  }

  // how large a table: point at its last cell
  askSize() {
    return new Promise((ok) => {
      const pop = document.createElement('div'), btn = $('[data-menu="insert"]'), W = 8, H = 7;
      pop.className = 'ws-menu ws-size';
      pop.innerHTML = `<div role="grid" tabindex="0" aria-label="Size of the table">${'<i></i>'.repeat(W * H)}</div><p aria-live="polite"></p>`;
      document.body.append(pop);
      const r = btn.getBoundingClientRect(), grid = pop.firstChild;
      pop.style.left = `${Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + scrollX}px`;
      pop.style.top = `${r.bottom + 6 + scrollY}px`;
      let size = [3, 3];
      const show = () => { [...grid.children].forEach((c, k) => c.classList.toggle('on', k % W < size[0] && Math.floor(k / W) < size[1])); pop.lastChild.textContent = `${size[0]} column${size[0] === 1 ? '' : 's'}, ${size[1]} rows`; };
      const at = (e) => { const k = [...grid.children].indexOf(e.target); if (k >= 0) { size = [k % W + 1, Math.max(2, Math.floor(k / W) + 1)]; show(); } return k >= 0; };
      const caret = getSelection().rangeCount ? getSelection().getRangeAt(0).cloneRange() : null, from = document.activeElement;
      const end = (answer) => { document.removeEventListener('mousedown', off, true); pop.remove(); if (!answer && caret) { from.focus({ preventScroll: true }); getSelection().removeAllRanges(); getSelection().addRange(caret); } ok(answer); };
      const off = (e) => { if (!pop.contains(e.target)) end(null); };
      document.addEventListener('mousedown', off, true);
      pop.addEventListener('mousedown', (e) => e.preventDefault());
      grid.addEventListener('pointermove', at);
      grid.addEventListener('click', (e) => { if (at(e)) end(size); });
      grid.addEventListener('keydown', (e) => {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (d) { size = [Math.max(1, Math.min(W, size[0] + d[0])), Math.max(2, Math.min(H, size[1] + d[1]))]; show(); } else if (e.key === 'Enter') end(size); else if (e.key === 'Escape') end(null); else return;
        e.preventDefault(); e.stopPropagation();
      });
      show();
      grid.focus({ preventScroll: true });
    });
  }

  /* ----- files dropped on the page, or pasted into it: pictures, and tables ----- */
  async addPictures(files, line) {
    const good = files.filter((f) => isPicture(f) || isData(f));
    if (!good.length) { toast('Drop a picture, or an Excel or CSV file.'); return; }
    for (const file of good) {
      try {
        const src = isPicture(file) ? pictureSource({ src: await keepImage(file) }) : await askData({ file });
        if (this.ac.signal.aborted) return;
        if (!src) continue;
        if (this.mode === 'visual') line = this.visual.insertAfter(line?.isConnected ? line : null, src);
        else { const v = this.cm, p = v.state.doc.lineAt(line ?? v.state.selection.main.head).to; v.dispatch({ changes: { from: p, insert: `${p ? '\n\n' : ''}${src}\n` } }); }
      } catch (e) { toast(e.message); }
    }
  }
  setupDrops(on) {
    const mark = Object.assign(document.createElement('div'), { className: 'v-drop' }), view = $('.ws-stage');
    const files = (e) => { const t = [...e.dataTransfer?.types || []]; return t.includes('Files') || t.includes('text/x-card'); };
    let line = null;
    on(this.el, 'dragover', (e) => {
      if (!files(e)) return;
      e.preventDefault(); e.stopPropagation();
      if (this.mode !== 'visual') return;
      line = this.visual.lineAt(e.clientY);
      const paper = $('#ws-visual .ws-paper'), p = paper.getBoundingClientRect(), k = p.width / paper.offsetWidth, r = (line || this.visual.root).getBoundingClientRect();
      if (!mark.isConnected) paper.append(mark);
      mark.style.top = `${((line ? r.bottom + 8 : r.top - 8) - p.top) / k}px`;
    }, { capture: true });
    on(this.el, 'dragleave', (e) => { if (!this.el.contains(e.relatedTarget)) mark.remove(); });
    on(this.el, 'drop', (e) => {
      if (!files(e)) return;
      e.preventDefault(); e.stopPropagation();
      mark.remove();
      if (!view.contains(e.target)) return;
      if (this.visual.dragged) { this.visual.moveCard(this.visual.dragged, line); this.visual.dragged = null; return; }
      this.addPictures([...e.dataTransfer.files], this.mode === 'visual' ? line : this.cm.posAtCoords({ x: e.clientX, y: e.clientY }));
    }, { capture: true });
    on($('#ws-cm'), 'paste', (e) => { const pics = [...e.clipboardData.files].filter((f) => isPicture(f) || isData(f)); if (pics.length) { e.preventDefault(); e.stopPropagation(); this.addPictures(pics); } }, { capture: true });
  }

  // pinch on a trackpad (a wheel event with Ctrl) zooms the page smoothly, like in a document app
  pinchZoom(e) {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const view = e.currentTarget;
    const current = parseFloat(getComputedStyle(view).getPropertyValue('--paper-zoom')) || 1;
    const next = Math.min(3, Math.max(0.25, current * Math.exp(-e.deltaY * 0.006)));
    this.pendingZoom = Math.round(next * 100) / 100;
    if (this.zoomFrame) return;
    this.zoomFrame = requestAnimationFrame(() => {
      this.zoomFrame = 0;
      this.setZoom(String(this.pendingZoom));
    });
  }

  // the paper zoom, chosen from the Fit width menu (or set by pinching)
  setZoom(value) {
    const zoom = $('#ws-zoom');
    if (![...zoom.options].some((o) => o.value === value)) {
      // a pinched zoom like 137%: one extra option holds it
      let custom = zoom.querySelector('option[data-custom]');
      if (!custom) { custom = document.createElement('option'); custom.dataset.custom = ''; zoom.append(custom); }
      custom.value = value;
      custom.textContent = `${Math.round(Number(value) * 100)}%`;
    }
    zoom.value = value;
    $('#ws-zoom-label').textContent = zoom.selectedOptions[0]?.textContent.trim() || 'Fit width';
    zoom.dispatchEvent(new Event('change'));
  }

  openMenu(btn) {
    document.querySelector('.ws-menu')?.remove();
    const kind = btn.dataset.menu;
    const items = TOOL_MENUS[kind];
    const menu = document.createElement('div');
    menu.className = 'ws-menu';
    menu.setAttribute('role', 'menu');
    const current = kind === 'zoom' ? $('#ws-zoom').value : null;
    menu.classList.toggle('ws-menu-compact', kind === 'zoom');
    menu.innerHTML = items.map(([v, label, note, icon], i) => `<button type="button" role="${current ? 'menuitemradio' : 'menuitem'}"${current ? ` aria-checked="${v === current}"` : ''} data-v="${v}" tabindex="${i ? -1 : 0}"><i data-lucide="${icon}"></i><span><b>${label}</b>${note ? `<small>${note}</small>` : ''}</span>${v === current ? '<i data-lucide="check" class="ws-menu-check"></i>' : ''}</button>`).join('');
    document.body.append(menu);
    icons();
    const r = btn.getBoundingClientRect();
    // open under the button; near the right edge, line up with the button's right side instead
    const left = r.left + menu.offsetWidth > innerWidth - 8 ? r.right - menu.offsetWidth : r.left;
    menu.style.left = `${Math.max(8, left) + scrollX}px`;
    menu.style.top = `${r.bottom + 6 + scrollY}px`;
    btn.setAttribute('aria-expanded', 'true');
    const btns = [...menu.querySelectorAll('button')];
    const close = () => { menu.remove(); btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('mousedown', off, true); };
    const off = (ev) => { if (!menu.contains(ev.target) && ev.target !== btn) close(); };
    setTimeout(() => document.addEventListener('mousedown', off, true));
    menu.addEventListener('mousedown', (ev) => ev.preventDefault());
    menu.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-v]');
      if (!b) return;
      close();
      if (kind === 'zoom') { this.setZoom(b.dataset.v); btn.focus(); return; }
      this.command(kind, null, b.dataset.v);
    });
    menu.addEventListener('keydown', (ev) => {
      const i = btns.indexOf(document.activeElement);
      if (ev.key === 'ArrowDown') { ev.preventDefault(); btns[(i + 1) % btns.length].focus(); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
      else if (ev.key === 'Escape') { close(); btn.focus(); }
    });
    if (document.activeElement === btn) btns[0].focus();
  }

  symbolPop(btn, onPick) {
    document.querySelector('.sym-pop')?.remove();
    const pop = document.createElement('div');
    pop.className = 'sym-pop';
    pop.innerHTML = SYMBOLS.map(([tex, glyph]) => `<button type="button" data-tex="${esc(tex)}" title="${esc(tex)}">${glyph}</button>`).join('');
    document.body.append(pop);
    const r = (btn || $('#ws-tools')).getBoundingClientRect();
    pop.style.left = `${Math.min(r.left, innerWidth - 330) + scrollX}px`;
    pop.style.top = `${r.bottom + 6 + scrollY}px`;
    pop.addEventListener('mousedown', (e) => e.preventDefault());
    pop.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pop.remove(); onPick(b.dataset.tex); } });
    setTimeout(() => document.addEventListener('mousedown', function off(ev) { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener('mousedown', off); } }));
  }

  showKeys() {
    showKeys('Shortcuts', KEYS.map(([name, rows]) => [name, rows]), { more: { label: 'Show me around', icon: 'compass', run: () => this.tour() } });
  }

  // the first time someone writes here: what is where, in five steps
  tour() {
    localStorage.setItem(TOUR_KEY, '1');
    if (this.mode !== 'visual') this.setMode('visual');
    this.visual.unselectCard();
    $('#ws-tools').scrollLeft = 0;
    return tour([
      { at: '#ws-visual .ws-paper', title: 'This is your page', text: 'Click and write. It looks here as it will look on the nLab.', inside: true, round: 28, leave: 0 },
      { at: '#ws-tools', title: 'Everything you need is above it', text: 'Choose what a line is, a section title or body text. Section titles make the outline on their own.', pad: 4 },
      { at: innerWidth > 1240 ? '[data-menu="insert"]' : '#ws-tools', title: 'Add formulas, charts, pictures', text: 'Press Insert, or type <kbd>/</kbd> on an empty line. Pictures and Excel or CSV files can be dropped on the page. Click one later to move it or put text beside it.', pad: 4 },
      { at: '.ws-modes', title: 'Do you prefer LaTeX?', text: 'Switch whenever you like. It is the same page, written as source.', pad: 5 },
      { at: '.ws-publish', title: this.suggestion ? 'Send it when you are ready' : 'Publish when you are ready', text: `Until then only you see it, and it saves itself as you write. ${matchMedia('(hover: hover)').matches ? `All shortcuts are under <kbd>${keyText('mod+/')}</kbd>.` : ''}`, pad: 5 },
    ]).then(() => { if (!this.ac.signal.aborted && this.isNew) this.visual.focusStart(); });
  }

  /* ----- “/” on an empty line: a list to choose from, narrowed by typing on ----- */
  setupSlash(on) {
    let menu = null, line = null, items = [], at = 0;
    const word = () => line?.textContent.match(/^\/([\p{L} ]{0,20})$/u)?.[1];
    const shut = () => { menu?.remove(); menu = line = null; };
    const draw = () => {
      const q = word().trim().toLowerCase();
      items = SLASH.filter(([, , name, , more]) => !q || `${name} ${more}`.toLowerCase().split(' ').some((w) => w.startsWith(q)) || name.toLowerCase().startsWith(q)).slice(0, 7);
      if (!items.length) { shut(); return; }
      at = 0;
      menu.innerHTML = items.map(([, , name, icon], k) => `<button type="button" role="option" aria-selected="${!k}" data-k="${k}"><i data-lucide="${icon}"></i><span><b>${name}</b></span></button>`).join('');
      icons();
    };
    const take = (k) => {
      const [cmd, arg] = items[k], p = line;
      shut();
      const r = document.createRange(); r.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(r);
      document.execCommand('delete');
      this.command(cmd, null, arg);
    };
    on(this.visual.root, 'input', () => {
      const n = getSelection().anchorNode, p = (n?.nodeType === 3 ? n.parentElement : n)?.closest?.('p, div');
      if (menu && p !== line) shut();
      if (!p || p.parentElement !== this.visual.root) return;
      line = p;
      if (word() === undefined) { shut(); return; }
      if (!menu) {
        menu = document.createElement('div'); menu.className = 'ws-menu ws-slash'; menu.setAttribute('role', 'listbox');
        document.body.append(menu);
        menu.addEventListener('mousedown', (e) => e.preventDefault());
        menu.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) take(+b.dataset.k); });
      }
      draw();
      if (!menu) return;
      const r = p.getBoundingClientRect(), h = menu.offsetHeight;
      menu.style.left = `${Math.max(8, Math.min(r.left - 14, innerWidth - menu.offsetWidth - 8)) + scrollX}px`;
      menu.style.top = `${(r.bottom + 8 + h < innerHeight ? r.bottom + 8 : r.top - h - 8) + scrollY}px`;
    });
    on(window, 'keydown', (e) => {
      if (!menu) return;
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) { at = (at + step + items.length) % items.length; [...menu.children].forEach((b, k) => b.setAttribute('aria-selected', String(k === at))); }
      else if (e.key === 'Enter' || e.key === 'Tab') take(at);
      else if (e.key === 'Escape') shut();
      else return;
      e.preventDefault(); e.stopPropagation();
    }, { capture: true });
    on(document, 'mousedown', (e) => { if (menu && !menu.contains(e.target)) shut(); });
    this.ac.signal.addEventListener('abort', shut);
  }

  linkPrompt(btn) {
    document.querySelector('.link-pop')?.remove();
    const sel = getSelection();
    const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    const doc = this.visual.current();
    const pop = document.createElement('div');
    pop.className = 'link-pop';
    pop.innerHTML = `<label>Link to an nLab page<input type="text" placeholder="Page name" autocomplete="off"></label><div class="lp-list" role="listbox"></div>`;
    document.body.append(pop);
    const r = (btn || $('#ws-tools')).getBoundingClientRect();
    pop.style.left = `${Math.min(r.left, innerWidth - 360) + scrollX}px`;
    pop.style.top = `${r.bottom + 6 + scrollY}px`;
    const input = $('input', pop);
    const list = $('.lp-list', pop);
    input.value = range?.toString() || '';
    let items = [], act = 0;
    const draw = async () => {
      const q = input.value.trim().toLowerCase();
      const names = await loadNames();
      items = q ? names.filter((n) => n.toLowerCase().includes(q)).sort((a, b) => (b.toLowerCase().startsWith(q) - a.toLowerCase().startsWith(q)) || a.length - b.length).slice(0, 7) : [];
      if (q && !items.some((n) => n.toLowerCase() === q)) items.push(input.value.trim());
      act = 0;
      list.innerHTML = items.map((n, i) => `<div role="option" data-i="${i}" aria-selected="${i === 0}">${esc(n)}${i === items.length - 1 && !names.some((x) => x.toLowerCase() === n.toLowerCase()) ? ' <em>new page</em>' : ''}</div>`).join('');
    };
    const pick = (i) => {
      const name = items[i];
      pop.remove();
      if (!name) return;
      doc.root.focus({ preventScroll: true });
      if (range && doc.root.contains(range.startContainer)) { sel.removeAllRanges(); sel.addRange(range); }
      doc.exec('link', name);
    };
    input.addEventListener('input', draw);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        act = (act + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(1, items.length);
        $$('[role="option"]', list).forEach((o, i) => o.setAttribute('aria-selected', String(i === act)));
      } else if (e.key === 'Enter') { e.preventDefault(); pick(act); } else if (e.key === 'Escape') pop.remove();
    });
    list.addEventListener('mousedown', (e) => { e.preventDefault(); const o = e.target.closest('[data-i]'); if (o) pick(+o.dataset.i); });
    setTimeout(() => document.addEventListener('mousedown', function off(ev) { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener('mousedown', off); } }));
    input.focus();
    draw();
  }

  /* ----- publishing ----- */
  openPublish() {
    this.saveNow();
    if (isBare(this.source)) {
      toast(this.isNew ? 'This page is still empty. Write a few words first.' : 'There is no text left on this page.');
      if (this.mode === 'visual') this.visual.focusStart();
      return;
    }
    const dlg = $('#pub-dlg');
    const { added, removed } = diffLines(this.original, this.source);
    $('#pub-title').textContent = this.suggestion ? 'Suggest an edit' : this.isNew ? 'Publish new page' : 'Publish to the nLab';
    $('#pub-intro').textContent = this.suggestion
      ? 'Share your proposed source with the page authors. Suggestions are reviewed before they become part of the article.'
      : 'The nLab stores every page on ncatlab.org. Publishing takes three short steps:';
    $('#pub-step-paste').textContent = this.suggestion ? 'Share the proposed source with the page author.' : 'Paste it into the nLab editor and press “Submit”.';
    $('#pub-step-forum').textContent = this.suggestion
      ? 'Explain what you would change and why in the forum.'
      : this.isNew ? 'Introduce your new page in the forum.' : 'For anything beyond a typo, say what you changed in the forum.';
    $('#pub-open').hidden = this.suggestion;
    $('#pub-sum').textContent = this.suggestion ? `${added} line${added === 1 ? '' : 's'} added, ${removed} removed · suggestion only` : (this.isNew ? `“${this.name}”` : `${added} line${added === 1 ? '' : 's'} added, ${removed} removed`);
    $('#pub-open').href = `${ORIGIN}/nlab/${this.isNew ? 'new' : 'edit'}/${encodeName(this.name)}`;
    $('#pub-forum').href = `forum/?new=${encodeURIComponent(this.name)}`;
    $('#pub-copy').onclick = async () => {
      let text;
      try { text = nlabSource(await publishImages(this.source)); } catch (e) { $('#pub-err').textContent = e.message; return; }
      try { await navigator.clipboard.writeText(text); $('#pub-copy span').textContent = 'Copied'; } catch { $('#pub-copy span').textContent = 'Copy failed: select the source in LaTeX mode'; }
    };
    $('#pub-copy span').textContent = 'Copy page source';
    const done = (how) => { drafts.clear(this.name); dlg.close(); this.destroy(); this.onExit?.(how); };

    // With the site's database: publish (or suggest) right here, live at once for everyone.
    // Sending the page to ncatlab.org as well stays available, folded away.
    const viaDb = dbEnabled;
    const signedIn = !!currentUser();
    $('#pub-db').hidden = !viaDb;
    $('#pub-nlab').open = !viaDb;
    $('#pub-nlab').classList.toggle('plain', !viaDb);
    $('#pub-err').textContent = '';
    $('#pub-note').value = '';
    // An nLab page, with publishing to ncatlab.org switched on: saved there directly, under the author's name.
    // Agreed with the nLab team: only pages whose name starts with “Sandbox”; all others stay suggestions here.
    const toNlab = viaDb && this.nlabPage && nlabPublishEnabled && /^Sandbox/.test(this.name);
    const noteLabel = $('#pub-note').closest('label');
    noteLabel.firstChild.textContent = toNlab ? 'Comment for the nForum ' : 'What did you change? ';
    if (viaDb) {
      $('#pub-title').textContent = this.suggestion ? 'Suggest an edit' : this.isNew ? 'Publish new page' : 'Publish changes';
      $('#pub-db-intro').textContent = !signedIn
        ? `Sign in to ${this.suggestion ? 'send your suggestion' : 'publish'}: your name goes with your contribution.`
        : this.suggestion ? 'Your suggestion is saved with the page, where its authors can review it.' : 'Your page goes live on this site straight away, with your name in its history.';
      $('#pub-note').closest('label').hidden = !signedIn || (this.isNew && !this.suggestion);
      $('#pub-nlab-sum').textContent = this.suggestion ? 'Or send it to the nLab yourself' : 'Also send it to ncatlab.org';
    }
    if (toNlab) {
      $('#pub-title').textContent = 'Publish to ncatlab.org';
      $('#pub-db-intro').textContent = !signedIn
        ? 'Sign in to publish: your name goes into the nLab page history.'
        : `Your edit is saved on ncatlab.org as “${displayName()} (via nlab-redesign)”, like any other edit, and appears on both sites.`;
      $('#pub-note').closest('label').hidden = !signedIn;
      $('#pub-nlab-sum').textContent = 'Or send it to the nLab yourself';
    }
    const primary = $('#pub-done');
    const label = !viaDb ? (this.suggestion ? 'I’ve sent the suggestion' : 'I’ve published it')
      : !signedIn ? 'Sign in' : toNlab ? 'Publish to ncatlab.org' : this.suggestion ? 'Send suggestion' : this.isNew ? 'Publish page' : 'Publish changes';
    primary.innerHTML = `<i data-lucide="${!viaDb ? 'check' : !signedIn ? 'log-in' : this.suggestion && !toNlab ? 'send' : 'globe'}"></i><span>${label}</span>`;
    icons();
    primary.onclick = async () => {
      if (!viaDb) return done(this.suggestion ? 'suggested' : 'published');
      if (!currentUser()) { dlg.close(); openAccount('in'); return; }
      const stop = busy(primary);
      $('#pub-err').textContent = '';
      try {
        const note = $('#pub-note').value.trim();
        if (toNlab) {
          if (this.mode === 'visual') this.source = this.visual.getSource();
          const content = nlabSource(await publishImages(this.source));
          // one id per edit: a retry after a lost answer is recognised and never saved twice
          this.nlabRequest ??= crypto.randomUUID();
          const r = await publishToNlab({ name: this.name, content, original: this.original, announcement: note, note, requestId: this.nlabRequest });
          if (r.status === 'saved') { forgetPage(this.name); done('published-nlab'); return; }
          this.nlabRequest = null; // a definite answer: the next attempt is a new edit
          if (r.status === 'conflict' && r.current) {
            // their version becomes the base: the changes view now shows how this text differs from it
            this.original = r.current.content.replace(/\r\n?/g, '\n');
            this.renderStats();
            this.renderDiff?.();
          }
          $('#pub-err').textContent = nlabMessage(r);
          stop();
          return;
        }
        const source = await publishImages(this.source); // the pictures first, then the page that shows them
        if (this.suggestion) await suggestEdit(this.name, source, note, this.original);
        else await savePage(this.name, source, { summary: pageSummary(source), links: pageLinks(source), note });
        forgetPage(this.name);
        done(this.suggestion ? 'suggested-db' : 'published-db');
      } catch (ex) {
        $('#pub-err').textContent = ex.message || String(ex);
        stop();
      }
    };
    keepCaret(dlg);
    dlg.showModal();
    if ($('#pub-note').closest('label').hidden || !viaDb) primary.focus({ focusVisible: false }); else $('#pub-note').focus();
  }
}

// What to tell the author when ncatlab.org did not take the edit (see supabase/functions/nlab-publish)
function nlabMessage(r) {
  if (r.status === 'conflict') return 'Someone changed this page on ncatlab.org since you opened it. Their version is now the starting point: “Changes” shows how your text differs from it. Make sure you keep their edit, then publish again.';
  if (r.status === 'locked') return `${r.lockedBy || 'Someone'} is editing this page on ncatlab.org right now${r.minutes ? ` (for ${r.minutes} min)` : ''}. Your text is kept here: try again in a few minutes.`;
  if (r.status === 'rejected') return `ncatlab.org did not accept the edit: ${r.error}`;
  if (r.status === 'missing') return 'This page is no longer on ncatlab.org under this name (it may have been renamed or deleted).';
  if (r.status === 'sandbox-only') return 'For now, only pages whose name starts with “Sandbox” can be published to ncatlab.org from here.';
  if (r.status === 'off') return 'Publishing to ncatlab.org is switched off right now. You can send a suggestion, or publish on ncatlab.org yourself (below).';
  return r.error || 'Could not publish to ncatlab.org. Please try again.';
}

// small helper so the formula preview in the symbol palette isn't empty in LaTeX mode
export const texToHtml = (tex) => katex.renderToString(tex, { throwOnError: false });
export { ENVS };

// For the database: a page's summary (its first real paragraph) and the pages it links to
export function pageSummary(source) {
  const box = document.createElement('div');
  box.innerHTML = renderSource(source);
  const p = [...box.querySelectorAll('p')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()).find((t) => t.length > 40) || '';
  return p.length > 230 ? `${p.slice(0, 230).replace(/\s+\S*$/, '')}…` : p;
}
export const pageLinks = (source) => [...new Set([...withoutBibliography(source).replace(/\[\[!include[^\]]*\]\]/g, '').matchAll(/\[\[([^\]|#!][^\]|#]*)/g)]
  .map((m) => m[1].trim().toLowerCase()).filter(Boolean))].slice(0, 2000);
