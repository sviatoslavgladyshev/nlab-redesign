// Visual editing of nLab source.
// The page is one contenteditable document: paragraphs, headings and lists are edited as
// normal text; complex blocks (theorem environments, displayed equations, tables, HTML, the
// context sidebar…) are embedded cards that open a LaTeX editor in place. Blocks that are not
// touched keep their exact original source, so visual editing never rewrites unrelated text.
import katex from 'katex';
import { citationChip, renderSource, resolveRefs } from '../../core/markup.js';
import { diagramFallback, numberEnvs } from '../wiki/render.js';
import { chartSource, isTable, parseChart, parseTable, tableSource } from '../../core/table.js';
import { bibliographyBlock, citationSource, withoutBibliography } from '../../core/bibliography.js';
import { clean, esc, pageUrl, decodeName } from '../../core/nlab.js';
import { createSourceEditor } from '../../ui/codemirror.js';
import { icons } from '../../ui/app.js';
import { KINDS } from './object-menu.js';
import { askPicture, parsePicture, pictureSource } from './picture.js';
import { isPicture } from '../../core/images.js';
import { isData } from '../../core/data-file.js';

/* ---------- Splitting source into blocks ---------- */
const LIST_ITEM = /^(?:[*+-]|(\d+\.))\s/;
const pageBreak = /^\\(?:newpage|clearpage)$/;
export function splitBlocks(src) {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let cur = [], depth = 0, inMath = false, gap = '';
  // a whole LaTeX document: everything up to \begin{document} (and \maketitle) is one setup block
  let preamble = /\\documentclass/.test(src) && /\\begin\{document\}/.test(src) ? 'head' : '';
  const flush = () => { if (cur.length) { blocks.push({ src: cur.join('\n'), sep: '' }); cur = []; } };
  for (const line of lines) {
    if (preamble === 'head') {
      cur.push(line);
      if (/^\s*\\begin\{document\}/.test(line)) preamble = 'title';
      continue;
    }
    if (preamble === 'title') {
      preamble = '';
      if (/^\s*\\maketitle\s*$/.test(line)) { cur.push(line); flush(); gap = ''; continue; }
      flush();
    }
    if (depth === 0 && !inMath && pageBreak.test(line.trim())) {
      flush();
      blocks.push({ src: line, sep: '\n' });
      gap = '';
      continue;
    }
    if (!line.trim() && depth === 0 && !inMath) {
      // (with the spaces it may hold: what is not edited stays as it was)
      if (cur.length) { flush(); gap = `${line}\n`; } else gap += `${line}\n`;
      if (blocks.length) blocks[blocks.length - 1].sep = `\n${gap}`;
      continue;
    }
    // indented continuation (e.g. a list item's second paragraph) stays with the previous block
    if (!cur.length && blocks.length && /^ {2,}\S/.test(line) && /^\s*([*+-]|\d+\.)\s/m.test(blocks[blocks.length - 1].src)) {
      const prev = blocks.pop();
      cur = [prev.src + prev.sep.replace(/\n$/, '')];
    }
    // items with empty lines between them are one list, and count on
    const item = !cur.length && depth === 0 && !inMath && line.match(LIST_ITEM);
    if (item && blocks.length && blocks[blocks.length - 1].src.match(LIST_ITEM)?.[1] === undefined === (item[1] === undefined) && LIST_ITEM.test(blocks[blocks.length - 1].src)) {
      const prev = blocks.pop();
      cur = [prev.src + prev.sep.replace(/\n$/, '')];
    }
    // a lone {#anchor} line belongs to the block before it
    if (!cur.length && blocks.length && /^\s*\{#[\w-]+\}\s*$/.test(line)) {
      const prev = blocks.pop();
      cur = [prev.src + prev.sep.replace(/\n$/, '')];
    }
    cur.push(line);
    gap = '';
    if (/^\s*\+--/.test(line)) depth++;
    else if (/^\s*=--\s*$/.test(line)) depth = Math.max(0, depth - 1);
    // LaTeX environments (other than inline math ones) keep their blank lines inside one block
    for (const m of line.matchAll(/\\(begin|end)\{(\w+\*?)\}/g)) {
      if (/^(aligned|array|matrix|pmatrix|bmatrix|cases|split|gathered|document)$/.test(m[2])) continue;
      depth = m[1] === 'begin' ? depth + 1 : Math.max(0, depth - 1);
    }
    if (((line.match(/\$\$/g) || []).length % 2) === 1) inMath = !inMath;
  }
  flush();
  if (blocks.length) blocks[blocks.length - 1].sep = '\n';
  return blocks;
}
export const joinBlocks = (blocks) => blocks.map((b, i) => b.src + (i < blocks.length - 1 ? (b.sep && b.sep.length >= 2 ? b.sep : '\n\n') : (b.sep || '\n'))).join('');

// a definition, theorem, proof…: [, its first lines, its text, its last line], as the nLab writes it or as LaTeX does
const ENV = /^(\+-- \{: \.(?:num_\w+|un_\w+|proof)\b[^}\n]*\}[ \t]*(?:\n\s*#{2,6} [^\n]*)?|\\begin\{(?:definition|defn|proposition|prop|theorem|thm|lemma|corollary|cor|example|remark|proof)\}[^\n]*)\n([\s\S]*?)\n?(=--|\\end\{\w+\})[ \t]*$/;

// Which blocks can be edited as plain text
const COMPLEX = /^\s*\+--|^\s*=--|\$\$|\\\[|\\begin\{|^\s*\||<\/?[a-zA-Z]|^ {4}|^\t|\[\[!|^\s*\{:|^\s*```|^\s*\*\s*table of contents|^#+\s*Contents\s*#*\s*$|^ {2,}[*+-]\s|^\s*\[\^|\{:/m;
const isText = (src) => !COMPLEX.test(src);

function metaLabel(src) {
  if (/\.rightHandSide/.test(src)) return ['panel-right', 'Context sidebar', 'The navigation shown beside the page.'];
  if (/^\s*\\(title|author|date)\{/m.test(src) && !src.replace(/^[ \t]*\\(title|author|date|maketitle)(\{(?:[^{}]|\{[^{}]*\})*\})?[ \t]*$/gm, '').trim()) {
    const t = src.match(/\\title\{([^}]*)\}/)?.[1];
    return ['type', 'PDF title page', t ? `“${t}”, with author and date` : 'Title, author and date for the PDF'];
  }
  if (/table of contents|^#+\s*Contents/im.test(src)) return ['list-tree', 'Table of contents', 'Generated automatically.'];
  const r = [...src.matchAll(/\[\[!redirects\s+([^\]]+)\]\]/g)].map((m) => m[1].trim());
  if (r.length && r.join('').length >= src.replace(/\s|\[\[!redirects[^\]]*\]\]/g, '').length) return ['link', 'Other names for this page', r.join(' · ')];
  return null;
}

/* ---------- HTML → source ---------- */
function inline(node) {
  let out = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { out += n.nodeValue.replace(/ /g, ' ').replace(/​/g, ''); continue; }
    if (n.nodeType !== 1) continue;
    const tag = n.tagName;
    if (n.classList.contains('bib-cite-chip') && n.dataset.citation) { out += citationSource(n.dataset.citation.split(',')); continue; }
    if (n.classList.contains('m')) { out += `$${n.dataset.tex || ''}$`; continue; }
    if (n.classList.contains('katex')) continue;
    if (tag === 'IMG') { out += `![${n.alt}](${n.dataset.src || n.getAttribute('src')})`; continue; }
    if (tag === 'BR') { if (n.nextSibling) out += '<br>'; continue; }
    const inner = inline(n);
    if (tag === 'B' || tag === 'STRONG') out += inner.trim() ? `**${inner}**` : inner;
    else if (tag === 'I' || tag === 'EM') out += inner.trim() ? `_${inner}_` : inner;
    else if (tag === 'CODE') out += `\`${n.textContent}\``;
    else if (tag === 'A') {
      const href = n.getAttribute('href') || '';
      if (n.dataset.ref) { out += n.classList.contains('eqref') ? `(eq:${n.dataset.ref})` : `\\ref{${n.dataset.ref}}`; continue; }
      if (!href && n.id) { out += `{#${n.id}}`; continue; }
      // a link written as [text](url) keeps its url exactly as written (clean() saved it in data-src-href)
      if (!n.dataset.wiki && n.dataset.srcHref) { out += `[${inner}](${n.dataset.srcHref})`; continue; }
      const wiki = n.dataset.wiki || (href.startsWith('wiki/') ? decodeName(href.slice(5).split(/[#?]/)[0].replace(/\/$/, '')) : null);
      if (wiki) out += inner.trim() === wiki ? `[[${wiki}]]` : `[[${wiki}|${inner.trim()}]]`;
      else out += `[${inner}](${href})`;
    } else if (tag === 'SUP' || tag === 'SUB') out += `<${tag.toLowerCase()}>${inner}</${tag.toLowerCase()}>`;
    else out += inner;
  }
  return out;
}
function listToSource(list, indent = '') {
  let k = 0;
  const loose = !!list.querySelector(':scope > li > p');
  return [...list.children].filter((li) => li.tagName === 'LI').map((li) => {
    k += 1;
    const sub = [...li.children].filter((c) => c.tagName === 'UL' || c.tagName === 'OL');
    const clone = li.cloneNode(true);
    clone.querySelectorAll(':scope > ul, :scope > ol').forEach((x) => x.remove());
    const paras = clone.querySelectorAll(':scope > p');
    const text = paras.length ? [...paras].map((p) => inline(p).trim()).join(`\n\n${indent}    `) : inline(clone);
    const bullet = list.tagName === 'OL' ? `${k}. ` : '* ';
    return `${indent}${bullet}${text.trim()}${sub.map((s) => `\n${listToSource(s, `${indent}    `)}`).join('')}`;
  }).join(loose ? '\n\n' : '\n');
}
function blockToSource(el) {
  const tag = el.tagName;
  if (/^H[1-6]$/.test(tag)) {
    const text = inline(el).trim();
    return `${'#'.repeat(+tag[1])} ${text}${el.dataset.anchor ? `\n {#${el.dataset.anchor}}` : ''}`;
  }
  if (tag === 'UL' || tag === 'OL') return listToSource(el);
  if (tag === 'BLOCKQUOTE') return [...el.children].map(elementToSource).join('\n\n').split('\n').map((l) => `> ${l}`).join('\n');
  if (tag === 'HR') return '* * *';
  return inline(el).trim();
}

const alignments = ['left', 'center', 'right', 'justify'];
const blockAlignment = (el) => el.style.textAlign || el.getAttribute('align');
const alignmentBlock = /^\+-- \{: \.align-(left|center|right|justify)\}\n([\s\S]*?)\n=--$/;
function elementToSource(el) {
  const source = blockToSource(el);
  const alignment = blockAlignment(el);
  return source && alignments.includes(alignment) ? `+-- {: .align-${alignment}}\n${source}\n=--` : source;
}

// what a block's elements say, whatever else happens to them (numbers filled in, pictures replaced)
const fp = (els) => els.map((el) => (el.classList.contains('v-island') ? '' : elementToSource(el))).join('\n\n');

/* ---------- The visual document ---------- */
// what to write under each heading of a new page
const HINTS = {
  idea: 'Say what it is in a sentence or two', definition: 'State it precisely. $x$ becomes a formula', examples: 'One or two that make it clear',
  references: 'Books and papers, one on each line', statement: 'What exactly is claimed?', proof: 'Why is it true?', consequences: 'What follows from it?',
  overview: 'Who they are and what they work on', 'selected writings': 'Their books and papers, one on each line', 'related entries': 'Link other pages, like [[monad]]',
};
const hintFor = (heading) => HINTS[heading.toLowerCase()] || 'Write here';

// Something that text runs around: in a box floated to a side. ncatlab.org goes by the style, this site by the class.
const BESIDE = /^\+-- \{: \.wrap-(left|right)\b[^}\n]*\}[ \t]*\n([\s\S]*)\n=--[ \t]*$/;
const beside = (side, src) => `+-- {: .wrap-${side} style="float: ${side}; max-width: 50%; margin: 6px ${side === 'left' ? '28px 14px 0' : '0 14px 28px'}"}\n${src}\n=--`;
// a block as its card edits it: what it is, and the side it stands on
function partOf(b) {
  const m = b.src.match(BESIDE);
  let side = m?.[1] || '', src = m ? m[2] : b.src;
  const join = () => { b.src = side ? beside(side, src) : src; };
  return { get src() { return src; }, set src(v) { src = v; join(); }, get side() { return side; }, set side(v) { side = v; join(); } };
}

export class VisualDoc {
  constructor(root, { hints = () => false, onPictures, onCard, onChange, onActive, onInput, signal, parent = null, placeholder = 'Start writing, or type / to add something' } = {}) {
    this.root = root;
    this.onCard = onCard; // a card is selected, or none (null)
    this.past = []; // the text before each thing done to a card, for undo
    this.hints = hints; // on a new page, empty sections say what goes there
    this.onChange = onChange;
    this.onActive = onActive;
    this.onInput = onInput;
    this.blocks = [];
    this.timer = 0;
    this.signal = signal;
    this.parent = parent; // the document whose theorem this one is the text of
    this.inner = new Set();
    root.classList.add('vdoc', ...(parent ? [] : ['a-body']));
    root.contentEditable = 'true';
    root.dataset.placeholder = placeholder;
    root.spellcheck = true;
    document.execCommand?.('defaultParagraphSeparator', false, 'p');
    root.addEventListener('input', (e) => this.handleInput(e), { signal });
    root.addEventListener('paste', (e) => {
      if (this.inCard(e.target)) return;
      e.preventDefault();
      const pictures = [...e.clipboardData.files].filter((f) => isPicture(f) || isData(f));
      if (pictures.length && onPictures) { onPictures(pictures, this.topOf(getSelection().anchorNode)); return; }
      document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
    }, { signal });
    root.addEventListener('click', (e) => this.handleClick(e), { signal });
    // a card is dragged as a whole; its picture alone would be copied into the text
    root.addEventListener('dragstart', (e) => {
      const card = e.target.nodeType === 1 && e.target.closest('.v-island');
      if (!card || card.parentElement !== root) return;
      if (parent || card.matches('.v-table-island, .v-env, .editing, .is-open')) { e.preventDefault(); return; }
      this.dragged = card;
      e.dataTransfer.setData('text/x-card', '1'); e.dataTransfer.effectAllowed = 'move';
    }, { signal });
    root.addEventListener('dragend', () => { this.dragged = null; }, { signal });
    root.addEventListener('keydown', (e) => {
      // "select all" stays in the cell, caption or theorem being written: the browser would take the whole page
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && !parent && e.target !== root && e.target.isContentEditable && !e.target.closest('.cm-editor')) { e.preventDefault(); getSelection().selectAllChildren(e.target); }
    }, { signal, capture: true });
    root.addEventListener('keydown', (e) => this.handleKey(e), { signal });
    document.addEventListener('selectionchange', () => {
      if (!this.root.contains(document.activeElement)) return;
      const sel = getSelection();
      const at = sel.anchorNode;
      if (at && at !== this.root && this.root.contains(at) && !this.inCard(at)) this.last = sel.getRangeAt(0).cloneRange();
      this.onActive?.(this.currentBlockType());
    }, { signal });
  }

  // in one of this document's cards (not: in the card this document is the text of)
  inCard(node) {
    const el = node?.nodeType === 1 ? node : node?.parentElement;
    const card = el?.closest('.v-island');
    return !!card && this.root.contains(card);
  }

  // the innermost document being written in: a theorem has one of its own
  current() {
    for (const doc of this.inner) if (doc.root.contains(document.activeElement)) return doc.current();
    return this;
  }

  load(source) {
    this.bibliography = bibliographyBlock(source);
    this.trail = (source.match(/\s*$/) || [''])[0];
    source = withoutBibliography(source);
    this.lead = (source.match(/^\s*\n/) || [''])[0];
    this.blocks = splitBlocks(source);
    this.render();
  }

  render() {
    this.innerOff?.abort();
    this.innerOff = new AbortController();
    this.signal?.addEventListener('abort', () => this.innerOff.abort(), { once: true, signal: this.innerOff.signal });
    this.inner.clear();
    // Each block is parsed on its own, so unbalanced HTML in one block can't swallow the next
    const frag = document.createDocumentFragment();
    // a heading with nothing under it gets an empty line, saying what goes there
    let bare = '';
    const hints = this.hints();
    this.blocks.forEach((b, i) => {
      const heading = b.src.match(/^\s*#{2,4}\s+(.+?)\s*#*\s*$/)?.[1];
      const nodes = this.blockNodes(b, i);
      if (bare && nodes.some((n) => /^H[1-6]$/.test(n.tagName) || n.classList.contains('v-quiet'))) frag.append(this.emptyLine(bare));
      bare = hints && (heading || (b.src.trim() ? '' : bare));
      frag.append(...nodes);
    });
    const tail = document.createElement('p');
    tail.className = 'v-tail';
    tail.innerHTML = '<br>';
    if (bare) tail.dataset.hint = hintFor(bare);
    frag.append(tail);
    this.root.replaceChildren(frag);
    this.updatePlaceholder();
    clean(this.root);
    this.root.querySelectorAll('.v-pic-island img').forEach((i) => { i.loading = 'eager'; }); // each takes its place at once
    if (!this.parent) { numberEnvs(this.root); resolveRefs(this.root); this.inner.forEach((doc) => doc.stamp()); }
    diagramFallback(this.root);
    this.root.querySelectorAll('.m').forEach((m) => { m.contentEditable = 'false'; });
    icons();
    this.stamp();
  }

  // how every block looks untouched
  stamp() {
    this.fingerprints = new Map();
    this.groups().forEach((els, i) => this.fingerprints.set(i, fp(els)));
    this.inner.forEach((doc) => doc.stamp());
  }

  emptyLine(heading) {
    const p = document.createElement('p');
    p.innerHTML = '<br>';
    p.dataset.hint = hintFor(heading);
    return p;
  }

  // DOM nodes for one block. Rendered HTML is parsed inside its own container,
  // so unbalanced markup can never leak into the surrounding document.
  blockNodes(b, i) {
    if (pageBreak.test(b.src.trim())) {
      const marker = this.pageBreakNode(b.src);
      marker.dataset.b = String(i);
      return [marker];
    }
    const island = (cls, inner, button) => {
      const el = document.createElement('div');
      el.className = `v-island ${cls}`.trim();
      el.contentEditable = 'false';
      el.dataset.b = String(i);
      if (/pic|chart/.test(cls) || !cls) el.draggable = true;
      el.append(inner);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'v-edit';
      btn.textContent = button;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'v-del';
      del.title = 'Remove (or select it and press Delete)';
      del.setAttribute('aria-label', 'Remove this block');
      del.innerHTML = '<i data-lucide="trash-2"></i>';
      const tools = document.createElement('div');
      tools.className = 'v-tools';
      tools.append(btn, del);
      el.append(tools);
      return [el];
    };
    if (/\\documentclass/.test(b.src) || /^\s*\\end\{document\}\s*$/.test(b.src)) return island('v-quiet', document.createTextNode(''), ''); // kept, not shown
    const env = b.src.match(ENV);
    if (env) return [this.envIsland(b, env, island)];
    // tables are edited cell by cell, charts by their numbers, pictures as they are
    const part = partOf(b), picture = parsePicture(part.src), chart = !picture && parseChart(part.src);
    const own = isTable(part.src) ? this.tableIsland(part, island) : picture ? this.pictureIsland(part, picture, island) : chart ? this.chartIsland(part, chart, island) : null;
    const place = (el) => { el.piece = part; el.classList.toggle('wrap-left', part.side === 'left'); el.classList.toggle('wrap-right', part.side === 'right'); return el; };
    if (own) return [place(own)];
    if (part.side) {
      const inside = document.createElement('div');
      inside.className = 'v-render';
      inside.innerHTML = renderSource(part.src, { editableCitations: true });
      return island('', inside, 'Edit LaTeX').map(place);
    }
    const aligned = b.src.match(alignmentBlock);
    const source = aligned?.[2] ?? b.src;
    const meta = metaLabel(source);
    const html = meta ? '' : renderSource(source, { editableCitations: true });
    const visible = html.replace(/<[^>]*>/g, '').trim() || /<(img|svg|span class="m"|div class="eq")/.test(html);
    if (meta || !visible) {
      const [icon, label, note] = meta || ['code', 'Hidden source', b.src.trim().split('\n')[0].slice(0, 80)];
      const row = document.createElement('div');
      row.className = 'v-meta-row';
      row.innerHTML = `<i data-lucide="${icon}"></i><b>${esc(label)}</b><span>${esc(note)}</span>`;
      return island('v-meta v-quiet', row, 'Edit source'); // readers do not see it, so neither does the writer; it is in the LaTeX
    }
    const box = document.createElement('div');
    box.innerHTML = html;
    if (!isText(source.replaceAll('<br>', ''))) {
      box.className = 'v-render';
      return island('', box, 'Edit LaTeX').map(place);
    }
    const nodes = [...box.childNodes].filter((n) => n.nodeType === 1);
    nodes.forEach((c) => {
      c.dataset.b = String(i);
      if (aligned) c.style.textAlign = aligned[1];
    });
    return nodes;
  }

  // Top-level elements grouped by the block they came from
  groups() {
    const g = new Map();
    for (const el of this.root.children) {
      if (el.dataset.b == null) continue;
      const i = +el.dataset.b;
      if (!g.has(i)) g.set(i, []);
      g.get(i).push(el);
    }
    return g;
  }

  getSource() {
    this.inner.forEach((doc) => doc.flushChange());
    const out = [];
    const done = new Set();
    const kids = [...this.root.children];
    for (const el of kids) {
      if (el.classList.contains('v-tail') && !el.textContent.replace(/\u200b/g, '').trim()) continue;
      if (el.classList.contains('ws-page-break')) { out.push({ src: el.dataset.src, sep: '\n\n' }); continue; }
      if (el.dataset.newIsland != null) { out.push({ src: el.dataset.src, sep: '\n\n' }); continue; }
      const b = el.dataset.b != null ? +el.dataset.b : null;
      if (b != null && this.blocks[b]) {
        if (done.has(b)) continue;
        const els = kids.filter((x) => x.dataset.b === String(b));
        if (el.classList.contains('v-island') || fp(els) === this.fingerprints.get(b)) {
          done.add(b);
          if (this.blocks[b].src.trim()) out.push({ ...this.blocks[b] });
          continue;
        }
      }
      const src = elementToSource(el); // edited or new text
      if (src.replace(/\u200b/g, '').trim()) out.push({ src, sep: '\n\n' });
    }
    // \end{document} always closes the document, whatever was typed below it
    const endAt = out.findIndex((x) => /^\s*\\end\{document\}\s*$/.test(x.src));
    if (endAt >= 0 && endAt < out.length - 1) out.push(...out.splice(endAt, 1));
    const source = (this.lead || '') + joinBlocks(out).replace(/\s*$/, '');
    return [source, this.bibliography].filter(Boolean).join('\n\n') + (this.trail ?? '\n');
  }

  updatePlaceholder() {
    const empty = this.root.childElementCount <= 1
      && !this.root.textContent.replace(/\u200b/g, '').trim()
      && !this.root.querySelector('img, svg, math, .m, .v-island, hr');
    this.root.classList.toggle('is-empty', empty);
  }

  remember() { this.past.push(this.getSource()); if (this.past.length > 30) this.past.shift(); }
  undoCard() {
    if (!this.past.length) return false;
    this.unselectCard();
    this.steady(() => this.load(this.past.pop()));
    this.changed();
    return true;
  }

  // the caret goes to the first line waiting for text
  focusStart() {
    const line = this.root.querySelector(':scope > p[data-hint]') || (this.root.classList.contains('is-empty') && this.root.firstElementChild);
    if (!line) return;
    this.root.focus({ preventScroll: true });
    getSelection().collapse(line, 0);
  }

  // back to where the caret last was, after a menu, a dialog or a click elsewhere
  restore() {
    const sel = getSelection();
    if (sel.rangeCount && sel.anchorNode !== this.root && this.root.contains(sel.anchorNode) && !this.inCard(sel.anchorNode)) { this.root.focus({ preventScroll: true }); return; }
    this.root.focus({ preventScroll: true });
    if (this.last && this.root.contains(this.last.startContainer) && this.last.startContainer !== this.root) {
      sel.removeAllRanges();
      sel.addRange(this.last);
    } else sel.collapse(this.root.querySelector(':scope > p[data-hint]') || this.root.querySelector(':scope > .v-tail') || this.root.lastElementChild || this.root, 0);
  }

  changed() {
    this.updatePlaceholder();
    this.onInput?.();
    this.root.querySelectorAll(':scope > [data-hint]').forEach((p) => { if (p.textContent.replace(/\u200b/g, '').trim() || p.children.length > 1) p.removeAttribute('data-hint'); });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flushChange(), 250);
  }

  flushChange() {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = 0;
    this.onChange?.(this.getSource());
  }

  /* ----- typing helpers: markdown shortcuts, $math$ and [[links]] ----- */
  handleInput(e) {
    this.past = [];
    if (this.inCard(e.target) || this.inCard(getSelection().anchorNode)) { this.changed(); return; }
    this.steady(() => this.shortcuts(e));
    this.changed();
  }

  // the browser likes to scroll a changed line away: the page stays where it is
  steady(change) {
    const view = this.root.closest('.ws-visual');
    const top = view.scrollTop;
    change();
    view.scrollTop = top;
  }

  shortcuts(e) {
    const sel = getSelection();
    const node = sel.anchorNode;
    if (node?.nodeType === 3 && (e.data === '$' || e.data === ']' || e.data === ' ')) {
      const text = node.nodeValue.slice(0, sel.anchorOffset);
      let m;
      if (e.data === '$' && (m = text.match(/(^|[^$\\])\$([^$\s][^$]*?)\$$/))) {
        this.replaceBefore(node, sel.anchorOffset, m[2].length + 2, this.mathChip(m[2]));
      } else if (e.data === ']' && (m = text.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/))) {
        const a = document.createElement('a');
        a.href = pageUrl(m[1].trim());
        a.dataset.wiki = m[1].trim();
        a.textContent = (m[2] || m[1]).trim();
        this.replaceBefore(node, sel.anchorOffset, m[0].length, a);
      } else if (e.data === ' ') {
        const blockEl = this.topOf(node);
        const before = blockEl && blockEl.tagName === 'P' ? blockEl.textContent : '';
        const sc = { '#': 'h1', '##': 'h2', '###': 'h3', '####': 'h4', '*': 'ul', '-': 'ul', '1.': 'ol', '>': 'blockquote' }[before.trim()];
        if (sc && before.replace(/ /g, ' ').trimStart() === `${before.trim()} ` && sel.anchorOffset === node.nodeValue.length) {
          node.nodeValue = '';
          if (sc === 'ul') this.makeList('insertUnorderedList');
          else if (sc === 'ol') this.makeList('insertOrderedList');
          else document.execCommand('formatBlock', false, sc);
        }
      }
    }
  }

  replaceBefore(textNode, offset, len, el) {
    const r = document.createRange();
    r.setStart(textNode, offset - len);
    r.setEnd(textNode, offset);
    r.deleteContents();
    r.insertNode(el);
    const space = document.createTextNode('​');
    el.after(space);
    const s = getSelection();
    s.collapse(space, 1);
  }

  mathChip(tex) {
    const span = document.createElement('span');
    span.className = 'm';
    span.dataset.tex = tex;
    span.contentEditable = 'false';
    span.innerHTML = katex.renderToString(tex || '\\square', { throwOnError: false, strict: 'ignore' });
    return span;
  }

  topOf(node) {
    let n = node;
    while (n && n.parentNode !== this.root) n = n.parentNode;
    return n;
  }

  currentBlockType() {
    const n = this.topOf(getSelection().anchorNode);
    if (!n || n.nodeType !== 1) return 'p';
    return n.classList.contains('v-island') ? 'island' : n.tagName.toLowerCase();
  }

  pageBreakNode(source = '\\newpage') {
    const marker = document.createElement('div');
    marker.className = 'ws-page-break';
    marker.contentEditable = 'false';
    marker.dataset.src = source;
    marker.textContent = 'Page break';
    return marker;
  }

  /* ----- definitions, theorems, proofs…: their text is written in place, by a document of its own ----- */
  envIsland(b, [, head, text, foot], island) {
    const box = document.createElement('div');
    box.className = 'v-render';
    box.innerHTML = renderSource(`${head}\nx\n${foot}`);
    const env = box.firstElementChild;
    const name = env.querySelector(':scope > h6');
    env.replaceChildren(...(name ? [name] : []));
    const body = document.createElement('div');
    body.className = 'v-env-body';
    env.append(body);
    const [el] = island('v-env', box, 'Edit LaTeX');
    const doc = new VisualDoc(body, { parent: this, signal: this.innerOff.signal, onActive: this.onActive, onInput: () => this.onInput?.(),
      onCard: this.onCard, placeholder: { Proof: 'Write the proof…' }[name?.textContent.trim()] || 'Write it here…',
      onChange: (src) => { b.src = `${head}\n${before}${src.trim()}${after}\n${foot}`; this.changed(); } });
    const before = text.match(/^\s*/)[0].slice(0, 1), after = before;
    this.inner.add(doc);
    doc.load(text.trim());
    return el;
  }

  docIn(island) { return [...this.inner].find((doc) => island.contains(doc.root)); }

  focusEnd() {
    this.root.focus({ preventScroll: true });
    const last = [...this.root.children].filter((el) => el.matches('p, ul, ol, blockquote') && (!el.classList.contains('v-tail') || this.root.childElementCount === 1)).pop();
    const r = document.createRange();
    r.selectNodeContents(last || this.root);
    r.collapse(!last?.textContent);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  }

  // Enter on an empty last line goes on below the theorem; Backspace in an empty theorem removes it
  leaveCard(e) {
    const line = this.topOf(getSelection().anchorNode);
    const bare = (el) => !el?.textContent.replace(/\u200b/g, '').trim() && !el?.querySelector?.('.m, img');
    if (!['Enter', 'Backspace'].includes(e.key) || e.shiftKey || !bare(line || this.root)) return false;
    const card = this.root.closest('.v-island');
    if (e.key === 'Backspace') {
      if (!bare(this.root)) return false;
      e.preventDefault();
      this.parent.removeCard(card);
      this.parent.root.focus({ preventScroll: true });
      return true;
    }
    if (!line || bare(this.root) || [...this.root.children].slice([...this.root.children].indexOf(line) + 1).some((el) => !bare(el))) return false;
    e.preventDefault();
    line.remove();
    this.changed();
    let next = card.nextElementSibling;
    if (!next?.matches('p') || !bare(next)) {
      next = Object.assign(document.createElement('p'), { innerHTML: '<br>' });
      card.after(next);
    }
    this.parent.root.focus({ preventScroll: true });
    getSelection().collapse(next, 0);
    return true;
  }

  /* ----- tables: type into cells; add or remove rows and columns ----- */
  tableIsland(b, island) {
    const rows = parseTable(b.src);
    const [el] = island('v-table-island', this.grid(rows, () => { b.src = tableSource(rows); this.changed(); }, { examples: [rows[0].map(() => 'Heading')] }), 'Edit LaTeX');
    el.addEventListener('focusin', () => { if (!el.classList.contains('v-selected')) this.selectCard(el, false); });
    return el;
  }

  // the cells of `rows`. A cell shows its formulas and links as the article does, and their source while it is written in
  grid(rows, onEdit, { plain = false, examples = [] } = {}) {
    const box = document.createElement('div');
    box.className = 'v-table-wrap';
    const table = document.createElement('table');
    table.className = 'v-table';
    const looks = (c) => (plain || !/[$\[*_`\\<{]/.test(c) ? esc(c) : renderSource(c).replace(/^\s*<p>|<\/p>\s*$/g, ''));
    const tag = (r) => (r ? 'td' : 'th');
    const draw = () => {
      table.innerHTML = rows.map((r, ri) => `<tr>${r.map((c, ci) => `<${tag(ri)} contenteditable="true" spellcheck="true" data-ph="${esc(examples[ri]?.[ci] || '')}">${looks(c)}</${tag(ri)}>`).join('')}</tr>`).join('');
      clean(table);
    };
    draw();
    const sheet = document.createElement('div');
    sheet.className = 'v-grid';
    sheet.append(table);
    for (const [t, tip] of [['row', 'Add a row'], ['col', 'Add a column']]) sheet.insertAdjacentHTML('beforeend', `<button type="button" class="v-more v-more-${t}" data-t="${t}" title="${tip}" aria-label="${tip}"><i data-lucide="plus"></i></button>`);
    box.append(sheet);
    let at = [1, 0]; // the cell with the cursor
    const here = (c) => [c.parentElement.rowIndex, c.cellIndex];
    const focus = ([r, c]) => {
      const t = table.rows[r]?.cells[c];
      if (!t) return;
      t.focus({ preventScroll: true });
      const range = document.createRange();
      range.selectNodeContents(t);
      range.collapse(false);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      t.scrollIntoView({ block: 'nearest' });
    };
    const wider = (n) => { while (rows[0].length < n) { rows.forEach((r) => r.push('')); rows.align?.push('---'); } };
    table.addEventListener('focusin', (e) => {
      const c = e.target.closest('th, td');
      if (!c) return;
      at = here(c);
      const src = rows[at[0]][at[1]];
      if (c.textContent !== src) { c.textContent = src; requestAnimationFrame(() => { if (document.activeElement === c) getSelection().collapse(c, c.childNodes.length); }); }
    });
    table.addEventListener('focusout', (e) => { const c = e.target.closest('th, td'); if (!c?.isConnected) return; const [r, k] = here(c); c.innerHTML = looks(rows[r][k]); clean(c); });
    table.addEventListener('input', (e) => {
      const c = e.target.closest('th, td');
      if (!c) return;
      const [r, k] = here(c);
      rows[r][k] = c.textContent.replace(/\s+/g, ' ').trim();
      if (!c.textContent) c.replaceChildren(); // no stray line break: an empty cell is empty
      onEdit();
    });
    // cells copied from a spreadsheet fill the grid from here on
    table.addEventListener('paste', (e) => {
      const c = e.target.closest('th, td');
      if (!c) return;
      e.preventDefault();
      e.stopPropagation();
      const pasted = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n').replace(/\n$/, '');
      if (!/[\t\n]/.test(pasted)) { document.execCommand('insertText', false, pasted); return; }
      const [r, k] = here(c);
      const cells = pasted.split('\n').map((l) => l.split('\t'));
      wider(k + Math.max(...cells.map((x) => x.length)));
      cells.forEach((line, i) => {
        while (rows.length <= r + i) rows.push(rows[0].map(() => ''));
        line.forEach((v, j) => { rows[r + i][k + j] = v.replace(/\s+/g, ' ').trim(); });
      });
      draw(); onEdit();
      focus([r + cells.length - 1, k + cells[cells.length - 1].length - 1]);
    });
    table.addEventListener('keydown', (e) => {
      const c = e.target.closest('th, td');
      if (!c) return;
      if (e.key === 'Escape') return;
      e.stopPropagation(); // keys in a cell stay in the cell
      const [r, k] = here(c), last = rows[0].length - 1;
      if (e.key === 'Tab') {
        e.preventDefault();
        if (e.shiftKey) { focus(k ? [r, k - 1] : [r - 1, last]); return; }
        if (r === rows.length - 1 && k === last) { rows.push(rows[0].map(() => '')); draw(); onEdit(); }
        focus(k === last ? [r + 1, 0] : [r, k + 1]);
      } else if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); focus([r + 1, k]); } else if (e.key === 'ArrowUp') { e.preventDefault(); focus([r - 1, k]); }
    });
    box.addEventListener('mousedown', (e) => { if (e.target.closest('[data-t]')) e.preventDefault(); }); // keep the cursor in its cell
    box.addEventListener('click', (e) => { const t = e.target.closest('[data-t]')?.dataset.t; if (t) { e.stopPropagation(); box.act(t, true); } });
    // add or take away; at the edge, or by the cell with the cursor
    box.act = (t, edge = false) => {
      let [r, c] = at;
      if (edge) [r, c] = [rows.length - 1, rows[0].length - 1];
      if (t === 'row') { rows.splice(r + 1, 0, rows[0].map(() => '')); at = [r + 1, c]; }
      else if (t === 'col') { rows.forEach((row) => row.splice(c + 1, 0, '')); rows.align?.splice(c + 1, 0, '---'); at = [r, c + 1]; }
      else if (t === '-row' && rows.length > 2 && r > 0) { rows.splice(r, 1); at = [Math.min(r, rows.length - 1), c]; }
      else if (t === '-col' && rows[0].length > (plain ? 2 : 1)) { rows.forEach((row) => row.splice(c, 1)); rows.align?.splice(c, 1); at = [r, Math.max(0, c - 1)]; }
      else return;
      draw(); onEdit(); focus(at);
    };
    return box;
  }

  /* ----- pictures: as in the article; the corner sets their width ----- */
  pictureIsland(b, picture, island) {
    const box = document.createElement('div');
    box.className = 'v-pic';
    box.innerHTML = renderSource(b.src);
    const img = box.querySelector('img');
    if (picture.width) img.style.width = `${picture.width}px`;
    const frame = document.createElement('div');
    frame.className = 'v-pic-frame';
    frame.innerHTML = '<span class="v-pic-size" title="Drag to change its size"></span>';
    img.before(frame); frame.prepend(img);
    const [el] = island('v-pic-island', box, 'Edit');
    const grip = frame.querySelector('.v-pic-size');
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      this.remember();
      const from = e.clientX, start = img.offsetWidth, zoom = img.getBoundingClientRect().width / start, most = this.root.clientWidth * (b.side ? 0.5 : 1), pull = b.side === 'right' ? -1 : b.side ? 1 : 2;
      grip.setPointerCapture(e.pointerId);
      // in the middle both of its sides move, at a side only the free one
      const move = (ev) => { picture.width = Math.round(Math.max(80, Math.min(most, start + pull * (ev.clientX - from) / zoom))); if (picture.width > most - 8) picture.width = most; img.style.width = `${picture.width}px`; };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('lostpointercapture', () => { grip.removeEventListener('pointermove', move); b.src = pictureSource(picture); this.changed(); }, { once: true });
    });
    el.wide = () => { picture.width = this.root.clientWidth; img.style.width = `${picture.width}px`; b.src = pictureSource(picture); };
    el.isWide = () => picture.width >= this.root.clientWidth - 2;
    el.narrow = () => { picture.width = 0; img.style.width = ''; b.src = pictureSource(picture); };
    el.addEventListener('edit', async () => {
      const next = await askPicture(picture);
      if (!next) return;
      this.remember();
      b.src = pictureSource({ ...picture, ...next });
      this.replaceBlock();
    });
    return el;
  }

  // a block of its own after `line` (or first in the page)
  insertAfter(line, src) {
    this.remember();
    const marker = document.createElement('div');
    marker.dataset.newIsland = ''; marker.dataset.src = src;
    if (line) line.after(marker); else this.root.prepend(marker);
    this.load(this.getSource());
    this.changed();
    const card = this.root.querySelector(`[data-b="${this.blocks.findIndex((b) => b.src === src)}"]`);
    if (card) this.caretBelow(card);
    return card;
  }

  moveCard(card, line) {
    if (line === card) return;
    this.remember();
    if (line) line.after(card); else this.root.prepend(card);
    this.changed();
    this.selectCard(card);
  }

  // the line of the page over which a dragged file would land: it goes below
  lineAt(y) {
    let line = null;
    for (const el of this.root.children) { const r = el.getBoundingClientRect(); if (r.height && (!el.classList.contains('v-tail') || el.textContent.replace(/\u200b/g, '').trim()) && y > r.top + r.height / 2) line = el; }
    return line;
  }

  /* ----- charts: the picture as in the article; a click opens its numbers under it ----- */
  chartIsland(b, chart, island) {
    const box = document.createElement('div');
    box.innerHTML = `<figure class="nchart"><nlab-chart kind="${chart.kind}"><table></table></nlab-chart><p class="v-chart-none">Your chart appears here</p><figcaption contenteditable="plaintext-only" data-ph="Add a caption"></figcaption></figure>
      <div class="v-chart-edit"><p class="v-chart-note"></p></div>`;
    const picture = box.querySelector('nlab-chart'), caption = box.querySelector('figcaption'), note = box.querySelector('.v-chart-note');
    const { rows } = chart;
    picture.rows = rows;
    caption.textContent = chart.caption;
    const [el] = island('v-chart-island', box, 'Edit numbers');
    const say = () => {
      note.textContent = { points: 'The first column says how far along, the others how high.', pie: 'Each row is a slice, as large as its number.' }[chart.kind] || 'The first column names each row, the others are its numbers.';
    };
    const edit = () => { b.src = chartSource(chart); picture.set(chart.kind, rows); this.changed(); };
    note.after(this.grid(rows, edit, { plain: true, examples: [['Year', 'Pages', 'Authors'], ['2024', '12', '3'], ['2025', '19', '5'], ['2026', '31', '8']] }));
    el.kind = (k) => { if (k) { chart.kind = k; say(); edit(); } return chart.kind; };
    caption.addEventListener('input', () => { chart.caption = caption.textContent.replace(/\s+/g, ' ').trim(); if (!caption.textContent.trim()) caption.replaceChildren(); edit(); });
    caption.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); if (e.key !== 'Escape') e.stopPropagation(); });
    const shut = () => { if (el.classList.contains('is-open')) { el.classList.remove('is-open'); if (el.classList.contains('v-selected')) this.onCard?.(el); } };
    // other numbers, from a file
    el.numbers = (src) => { this.remember(); b.src = chartSource({ ...parseChart(src), caption: chart.caption }); this.replaceBlock(); };
    el.addEventListener('focusin', () => { if (!el.classList.contains('v-selected')) this.selectCard(el, false); });
    document.addEventListener('mousedown', (e) => { if (!el.contains(e.target) && el.closest('.ws-visual')?.contains(e.target)) shut(); }, { signal: this.innerOff.signal });
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { shut(); this.caretBelow(el); } });
    say();
    return el;
  }

  openChart(island) {
    island.classList.add('is-open');
    this.selectCard(island, false);
    island.querySelector('.v-table th')?.focus({ preventScroll: true });
    island.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /* ----- what the toolbar does with the selected card (object-menu.js) ----- */
  cardInfo(card) {
    const has = (c) => card.classList.contains(c), type = has('v-pic-island') ? 'Picture' : has('v-table-island') ? 'Table' : has('v-chart-island') ? 'Chart' : 'Block';
    const label = type !== 'Block' ? type : card.querySelector('.diagram, .no-render, [data-diagram]') ? 'Diagram' : card.querySelector('.eq') ? 'Equation' : 'Block';
    return { type, label, place: card.piece?.side || (card.isWide?.() ? 'wide' : ''), kind: card.kind?.(), open: has('is-open') };
  }

  openCard(card) {
    if (card.classList.contains('v-pic-island')) card.dispatchEvent(new Event('edit'));
    else if (card.classList.contains('v-chart-island')) this.openChart(card);
    else if (card.classList.contains('v-table-island')) card.querySelector('th').focus();
    else if (card.classList.contains('v-env')) this.docIn(card)?.focusEnd();
    else if (!card.matches('.ws-page-break')) this.editIsland(card);
  }

  act(card, what, value) {
    if (what === 'done') { this.unselectCard(); this.caretBelow(card); return; }
    if (what === 'edit' && card.classList.contains('is-open')) { card.classList.remove('is-open'); this.onCard?.(card); return; }
    if (what === 'edit') { this.openCard(card); return; }
    if (what === 'source') { this.unselectCard(); this.editIsland(card); return; }
    this.remember();
    if (what === 'delete') { this.removeCard(card); return; }
    if (what === 'kind') card.kind(value);
    else if (what === 'place') {
      if (value === 'wide') card.wide(); else if (card.isWide?.()) card.narrow();
      card.piece.side = value === 'wide' ? '' : value;
      card.classList.toggle('wrap-left', value === 'left'); card.classList.toggle('wrap-right', value === 'right');
      this.steady(() => {});
    } else if (what === 'up' || what === 'down') {
      const step = what === 'up' ? 'previousElementSibling' : 'nextElementSibling';
      let to = card[step];
      while (to?.classList.contains('v-quiet')) to = to[step];
      if (!to || to.classList.contains('v-tail')) { this.past.pop(); return; }
      if (what === 'up') to.before(card); else to.after(card);
      card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else card.querySelector('.v-table-wrap')?.act(what);
    this.changed();
    this.onCard?.(card);
  }

  // writing goes on under a card
  caretBelow(card) {
    let next = card.nextElementSibling;
    if (!next?.matches('p, ul, ol')) { next = Object.assign(document.createElement('p'), { innerHTML: '<br>' }); card.after(next); }
    this.caretAt(next, 0);
  }

  handleKey(e) {
    if (this.inCard(e.target)) { if (e.key === 'Escape' && !e.defaultPrevented) this.unselectCard(); return; }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && this.undoCard()) { e.preventDefault(); return; }
    const chosen = this.root.querySelector(':scope > .v-selected');
    if (chosen && e.key === 'Enter') { e.preventDefault(); this.openCard(chosen); return; }
    if (chosen && e.key === 'Escape') { e.preventDefault(); this.unselectCard(); return; }
    if (chosen && e.altKey && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); this.act(chosen, e.key === 'ArrowUp' ? 'up' : 'down'); return; }
    if (this.parent && this.leaveCard(e)) return;
    if (e.key === 'Enter') this.topOf(getSelection().anchorNode)?.classList?.remove('v-tail');
    if (e.key === 'Enter') this.topOf(getSelection().anchorNode)?.removeAttribute?.('data-hint'); // the next line would say it again
    // Leave a trailing empty paragraph so there is always somewhere to type after a card
    if (e.key === 'Enter' && !this.root.querySelector(':scope > p.v-tail')) {
      this.root.insertAdjacentHTML('beforeend', '<p class="v-tail"><br></p>');
    }
    if (e.key === 'Backspace' || e.key === 'Delete') this.deleteAround(e);
    else if (!['Shift', 'Meta', 'Control', 'Alt'].includes(e.key)) this.unselectCard();
  }

  /* ----- removing cards (equations, theorems, tables…) and formulas with the keyboard -----
     Backspace at the start of a line after a card (or Delete at the end of a line before one) selects
     the card first; pressing again removes it. Formulas next to the caret are removed at once. */
  deleteAround(e) {
    if (this.inCard(getSelection().anchorNode) || this.inCard(e.target)) return; // typing inside a card
    const selected = this.root.querySelector(':scope > .v-selected');
    if (selected) { e.preventDefault(); this.remember(); this.removeCard(selected); return; }
    const sel = getSelection();
    if (!sel.rangeCount || !sel.isCollapsed) return;
    const back = e.key === 'Backspace';
    const { startContainer: node, startOffset: offset } = sel.getRangeAt(0);
    // a formula right next to the caret
    const sibling = (n, o) => {
      if (n.nodeType === 3) {
        if (back ? o > 0 : o < n.length) return null;
        return back ? n.previousSibling : n.nextSibling;
      }
      return back ? n.childNodes[o - 1] : n.childNodes[o];
    };
    let near = sibling(node, offset);
    while (near && near.nodeType === 3 && !near.textContent.replace(/\u200b/g, '')) near = back ? near.previousSibling : near.nextSibling;
    if (near?.nodeType === 1 && near.classList.contains('m')) { e.preventDefault(); near.remove(); this.changed(); return; }
    // a card before/after the current line
    const top = this.topOf(node === this.root ? this.root.childNodes[offset] || this.root.lastChild : node);
    if (!top || top.parentNode !== this.root) return;
    const range = document.createRange();
    range.selectNodeContents(top);
    if (back) range.setEnd(node, offset); else range.setStart(node, offset);
    if (range.toString().replace(/\u200b/g, '') || range.cloneContents().querySelector('.m, img')) return; // not at the edge of the line
    const card = back ? top.previousElementSibling : top.nextElementSibling;
    if (!card || !card.matches('.v-island, .ws-page-break')) return;
    e.preventDefault();
    if (card.matches('.v-quiet')) return; // nothing unseen is deleted
    if (!top.textContent.replace(/\u200b/g, '').trim() && !top.querySelector('img, .m') && top.matches('p') && !top.classList.contains('v-tail')) {
      top.remove(); // an empty line next to a card just disappears
      this.changed();
    }
    this.selectCard(card);
  }

  selectCard(card, scroll = true) {
    this.root.querySelectorAll(':scope > .v-selected').forEach((c) => { if (c !== card) { c.classList.remove('v-selected'); c.removeAttribute('aria-selected'); } });
    card.classList.add('v-selected');
    card.setAttribute('aria-selected', 'true');
    if (scroll) { this.root.focus({ preventScroll: true }); card.scrollIntoView({ block: 'nearest' }); }
    this.onCard?.(card);
  }

  unselectCard() {
    const cards = this.root.querySelectorAll(':scope > .v-selected');
    cards.forEach((c) => { c.classList.remove('v-selected'); c.removeAttribute('aria-selected'); });
    if (cards.length) this.onCard?.(null);
  }

  removeCard(card) {
    const after = card.nextElementSibling;
    card.remove();
    this.onCard?.(null);
    if (!this.root.querySelector(':scope > p, :scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > ul, :scope > ol')) {
      this.root.insertAdjacentHTML('beforeend', '<p class="v-tail"><br></p>');
    }
    // put the caret where the card was
    const target = after && after.isContentEditable !== false && after.matches('p, h1, h2, h3, h4, li') ? after : this.root.querySelector(':scope > .v-tail');
    if (target) {
      const r = document.createRange();
      r.selectNodeContents(target);
      r.collapse(true);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    }
    this.changed();
  }

  handleClick(e) {
    if (e.target.closest('.vdoc') !== this.root) return; // a theorem's text answers for itself
    const chip = e.target.closest('.m');
    if (chip && this.root.contains(chip)) { e.preventDefault(); this.editMath(chip); return; }
    const a = e.target.closest('a[href]');
    if (a && this.root.contains(a)) { e.preventDefault(); if (e.metaKey || e.ctrlKey) window.open(a.href, '_blank'); return; }
    const island = this.inCard(e.target) ? e.target.closest('.v-island') : null;
    if (island && e.target.closest('.v-del')) { e.preventDefault(); this.remember(); this.removeCard(island); return; }
    if (e.target.closest('.v-table th, .v-table td, .v-more, .v-chart-edit, .nc-flip, .nchart figcaption')) return; // edited in place
    const pageBreakCard = e.target.closest('.ws-page-break');
    if (pageBreakCard && this.root.contains(pageBreakCard)) { this.selectCard(pageBreakCard); return; }
    this.unselectCard();
    if (island?.classList.contains('v-env') && !e.target.closest('.v-edit')) { this.docIn(island)?.focusEnd(); return; }
    if (!island || island.classList.contains('editing') || island.querySelector('.cm-editor')) return;
    if (e.target.closest('.v-edit') || e.detail === 2) this.openCard(island); else this.selectCard(island);
  }

  /* ----- islands: complex blocks edited as LaTeX in place ----- */
  editIsland(island) {
    if (island.classList.contains('editing')) return;
    island.classList.add('editing');
    const i = +island.dataset.b;
    const block = this.blocks[i];
    island.innerHTML = `<div class="v-isl-head"><span>LaTeX</span><span class="v-isl-actions"><button type="button" class="tbtn sm v-remove"><i data-lucide="trash-2"></i>Remove</button><button type="button" class="tbtn sm primary v-done">Done</button></span></div><div class="v-cm"></div><div class="v-live a-body"></div>`;
    icons();
    const live = island.querySelector('.v-live');
    const show = (src) => { live.innerHTML = renderSource(src); clean(live); };
    show(block.src);
    const view = createSourceEditor({ parent: island.querySelector('.v-cm'), doc: block.src, compact: true,
      onChange: (src) => { block.src = src; show(src); this.changed(); } });
    view.focus();
    const done = () => {
      const at = [...this.root.children].indexOf(island);
      view.destroy();
      this.replaceBlock();
      if (this.root.children[at]) this.caretBelow(this.root.children[at]);
    };
    island.querySelector('.v-done').addEventListener('click', (ev) => { ev.stopPropagation(); done(); });
    island.querySelector('.v-remove').addEventListener('click', (ev) => {
      ev.stopPropagation();
      view.destroy();
      this.removeCard(island);
      this.load(this.getSource());
    });
    view.dom.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); done(); } });
  }

  // Re-split everything after an embedded block was edited
  replaceBlock() {
    this.onCard?.(null);
    this.load(this.getSource());
    this.changed();
  }

  // Insert a complex block after the caret's block and open it for editing
  insertIsland(src) {
    this.remember();
    const at = getSelection().anchorNode;
    if (!at || at === this.root || !this.root.contains(at)) this.restore();
    const marker = document.createElement('div');
    marker.dataset.newIsland = '';
    marker.dataset.src = src;
    const top = this.topOf(getSelection().anchorNode);
    if (top && top.parentNode === this.root) top.after(marker); else this.root.append(marker);
    this.load(this.getSource());
    const idx = this.blocks.map((b) => b.src).lastIndexOf(src);
    const island = this.root.querySelector(`.v-island[data-b="${idx}"]`);
    if (island) {
      island.scrollIntoView({ block: 'nearest' });
      if (island.classList.contains('v-env')) this.docIn(island).focusEnd();
      else if (island.classList.contains('v-pic-island')) this.caretBelow(island);
      else if (island.classList.contains('v-chart-island')) this.openChart(island);
      else if (island.classList.contains('v-table-island')) { const cell = island.querySelector('th'); cell.focus(); getSelection().selectAllChildren(cell); }
      else this.editIsland(island);
    }
    this.changed();
  }

  // writing goes on here
  caretAt(node, offset = 0) {
    this.root.focus({ preventScroll: true });
    getSelection().collapse(node, offset);
  }

  /* ----- inline formulas ----- */
  insertMath(tex = '') {
    this.restore();
    const chip = this.mathChip(tex);
    const sel = getSelection();
    if (!sel.rangeCount || !this.root.contains(sel.anchorNode)) {
      (this.root.querySelector(':scope > p:last-of-type') || this.root).append(chip);
    } else {
      const r = sel.getRangeAt(0);
      r.deleteContents();
      // bold just switched off: the formula stands after the bold words, not in them
      const style = r.startContainer.parentElement?.closest('b, strong, i, em');
      if (style && this.root.contains(style) && !document.queryCommandState(/^[BS]/.test(style.tagName) ? 'bold' : 'italic')) r.setStartAfter(style);
      r.collapse(true);
      r.insertNode(chip);
      const space = document.createTextNode('​');
      chip.after(space);
      sel.collapse(space, 1);
    }
    if (!tex) this.editMath(chip, true);
    this.changed();
  }

  editMath(chip, isNew = false) {
    document.querySelector('.math-pop')?.remove();
    const pop = document.createElement('div');
    pop.className = 'math-pop';
    pop.innerHTML = `<div class="mp-head"><b>Formula</b><span>LaTeX · type <kbd>\\</kbd> for suggestions</span></div><div class="mp-cm"></div>
      <div class="mp-prev"></div><div class="mp-actions"><button type="button" class="tbtn sm mp-del">Remove</button><button type="button" class="tbtn sm primary mp-ok">Done</button></div>`;
    document.body.append(pop);
    // under the formula, or over it where there is no room
    const place = () => {
      const r = chip.getBoundingClientRect();
      const under = r.bottom + 10 + pop.offsetHeight < innerHeight - 8;
      pop.style.left = `${Math.max(8, Math.min(r.left - 18, innerWidth - pop.offsetWidth - 8)) + scrollX}px`;
      pop.style.top = `${Math.max(8, under ? r.bottom + 10 : Math.min(r.top - pop.offsetHeight - 10, innerHeight - pop.offsetHeight - 8)) + scrollY}px`;
    };
    chip.scrollIntoView({ block: 'nearest' });
    const prev = pop.querySelector('.mp-prev');
    const show = (tex) => { prev.innerHTML = katex.renderToString(tex || '\\square', { throwOnError: false, displayMode: true, strict: 'ignore' }); };
    show(chip.dataset.tex);
    requestAnimationFrame(place);
    const view = createSourceEditor({ parent: pop.querySelector('.mp-cm'), doc: chip.dataset.tex || '', compact: true, placeholder: 'e.g. \\pi_3(S^2) \\simeq \\mathbb{Z}',
      onChange: (tex) => show(tex), onSave: () => close(true) });
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    view.focus();
    let closed = false;
    const close = (apply) => {
      if (closed) return;
      closed = true;
      const tex = view.state.doc.toString().trim();
      view.destroy();
      pop.remove();
      document.removeEventListener('mousedown', outside, true);
      if (apply && tex) {
        chip.dataset.tex = tex;
        chip.innerHTML = katex.renderToString(tex, { throwOnError: false, strict: 'ignore' });
        const space = chip.nextSibling?.nodeType === 3 ? chip.nextSibling : document.createTextNode('\u200b');
        if (!space.isConnected) chip.after(space);
        this.caretAt(space, space.data.startsWith('\u200b') ? 1 : 0);
      } else {
        const near = document.createTextNode('\u200b');
        chip.replaceWith(near);
        this.caretAt(near, 1);
      }
      this.changed();
    };
    const outside = (ev) => { if (!pop.contains(ev.target) && !ev.target.closest('.cm-tooltip')) close(true); };
    setTimeout(() => document.addEventListener('mousedown', outside, true));
    pop.querySelector('.mp-ok').addEventListener('click', () => close(true));
    pop.querySelector('.mp-del').addEventListener('click', () => close(false));
    view.dom.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.shiftKey && !document.querySelector('.cm-tooltip-autocomplete')) { ev.preventDefault(); close(true); }
      if (ev.key === 'Escape' && !document.querySelector('.cm-tooltip-autocomplete')) close(true);
    });
  }

  /* ----- toolbar commands ----- */
  exec(cmd, arg) {
    this.steady(() => { this.restore(); this.apply(cmd, arg); });
    this.changed();
  }

  // A list from the chosen lines, back to lines, or the other kind of list. By hand: Chrome puts the list into the paragraph
  // it was made of, and loses the caret.
  makeList(command) {
    const tag = command === 'insertOrderedList' ? 'ol' : 'ul', s = getSelection(), at = [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset];
    const now = at[0]?.nodeType === 3 ? at[0].parentElement : at[0], list = now?.closest?.('ul, ol');
    this.remember();
    if (list && this.root.contains(list)) {
      if (list.matches(tag)) list.replaceWith(...[...list.children].map((li) => { const p = document.createElement('p'); p.append(...li.childNodes); return p; }));
      else { const next = document.createElement(tag); next.append(...list.childNodes); list.replaceWith(next); }
    } else {
      const all = [...this.root.children], ends = [this.topOf(at[0]), this.topOf(at[2])].map((el) => all.indexOf(el)).sort((x, y) => x - y);
      const lines = ends[0] < 0 ? [] : all.slice(ends[0], ends[1] + 1).filter((el) => /^(P|DIV|H[1-6]|BLOCKQUOTE)$/.test(el.tagName) && !el.classList.contains('v-island'));
      if (!lines.length) { this.past.pop(); document.execCommand(command); return; }
      const next = document.createElement(tag);
      lines[0].before(next);
      for (const line of lines) { const li = document.createElement('li'); li.append(...line.childNodes); if (!li.childNodes.length) li.append(document.createElement('br')); next.append(li); line.remove(); }
      if (at[0]?.nodeType !== 3) { this.caretAt(next.lastChild, 0); this.changed(); return; }
    }
    if (at[0]?.isConnected && at[2]?.isConnected) s.setBaseAndExtent(...at);
    this.changed();
  }

  apply(cmd, arg) {
    switch (cmd) {
      case 'bold': document.execCommand('bold'); break;
      case 'italic': document.execCommand('italic'); break;
      case 'code': { const t = getSelection().toString() || 'code'; document.execCommand('insertHTML', false, `<code>${esc(t)}</code>&#8203;`); break; }
      case 'block': document.execCommand('formatBlock', false, arg); this.onActive?.(this.currentBlockType()); break;
      case 'list': this.makeList('insertUnorderedList'); break;
      case 'olist': this.makeList('insertOrderedList'); break;
      case 'quote': document.execCommand('formatBlock', false, 'blockquote'); break;
      case 'align': {
        const command = { left: 'justifyLeft', center: 'justifyCenter', right: 'justifyRight', justify: 'justifyFull' }[arg];
        if (command) document.execCommand(command);
        break;
      }
      case 'line-break': document.execCommand('insertLineBreak'); break;
      case 'cite': document.execCommand('insertHTML', false, citationChip([arg]) + '&#8203;'); break;
      case 'page-break': {
        const marker = this.pageBreakNode();
        document.execCommand('insertHTML', false, `</p>${marker.outerHTML}<p><br></p>`);
        break;
      }
      case 'undo': if (this.undoCard()) break; document.execCommand('undo'); break;
      case 'redo': document.execCommand('redo'); break;
      case 'link': {
        const text = getSelection().toString() || arg;
        document.execCommand('insertHTML', false, `<a href="${esc(pageUrl(arg))}" data-wiki="${esc(arg)}">${esc(text)}</a>&#8203;`);
        break;
      }
      default: break;
    }
  }
}
