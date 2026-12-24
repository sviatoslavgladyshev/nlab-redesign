// Keyboard shortcuts, the same way on every page: onKeys() listens, showKeys() lists them in a window.
//   A shortcut is written 'mod+alt+1', 'mod+/', 'j', '?'. mod is ⌘ on a Mac and Ctrl elsewhere.
import { esc } from '../core/nlab.js';
import { icons } from './app.js';

export const MAC = /Mac|iP(hone|ad|od)/.test(navigator.platform || navigator.userAgent);
const SIGN = MAC ? { mod: '⌘', alt: '⌥', shift: '⇧', enter: '↩', esc: 'esc', up: '↑', down: '↓', left: '←', right: '→', delete: '⌫', space: 'space' }
  : { mod: 'Ctrl', alt: 'Alt', shift: 'Shift', enter: 'Enter', esc: 'Esc', up: '↑', down: '↓', left: '←', right: '→', delete: 'Delete', space: 'Space' };
const ORDER = ['shift', 'alt', 'mod'];
export const keySigns = (combo) => combo.split('+').sort((a, b) => (MAC ? ORDER.indexOf(a) + 1 || 9 : 0) - (MAC ? ORDER.indexOf(b) + 1 || 9 : 0)).map((k) => SIGN[k] || k.toUpperCase());
export const keyText = (combo) => keySigns(combo).join(MAC ? '' : '+');
export const keyHTML = (combo) => combo.split(' ').map((c) => `<span class="keys">${keySigns(c).map((k) => `<kbd>${esc(k)}</kbd>`).join('')}</span>`).join('');

const NAMED = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'enter', Escape: 'esc', Backspace: 'delete', Delete: 'delete', ' ': 'space' };
// the key as printed, also when Option turns it into another sign
function comboOf(e) {
  const code = e.code.match(/^(?:Key([A-Z])|Digit(\d))$/), plain = !e.altKey && !e.metaKey && !e.ctrlKey;
  const key = NAMED[e.key] || (plain || !code ? e.key : code[1] || code[2]).toLowerCase();
  return [(MAC ? e.metaKey : e.ctrlKey) && 'mod', e.altKey && 'alt', e.shiftKey && (!plain || NAMED[e.key]) && 'shift', key].filter(Boolean).join('+');
}
const norm = (c) => { const p = c.split('+'), key = p.pop() || '+'; return [...['mod', 'alt', 'shift'].filter((m) => p.includes(m)), key].join('+'); };

// map: { 'mod+b': fn }. Single letters stay out of the way of who is typing. A handler that returns false did nothing.
export function onKeys(map, { when = () => true, signal, target = document, capture = false } = {}) {
  const m = new Map(Object.entries(map).flatMap(([k, fn]) => k.split(' ').map((c) => [norm(c), fn])));
  target.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing || !when(e)) return;
    const c = comboOf(e), fn = m.get(c);
    if (!fn) return;
    if (!/mod|alt/.test(c) && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || document.querySelector('dialog[open]'))) return;
    if (c.includes('mod') && document.querySelector('dialog[open]')) return;
    if (fn(e) !== false) e.preventDefault();
  }, { signal, capture });
}

// groups: [['Text', [['mod+b', 'Bold'], …]], …]
export function showKeys(title, groups, { more } = {}) {
  if (document.querySelector('dialog.keys-sheet')) return;
  const box = document.createElement('dialog');
  box.className = 'modal ask keys-sheet';
  box.setAttribute('aria-labelledby', 'keys-title');
  box.innerHTML = `<header><h2 id="keys-title">${esc(title)}</h2><button type="button" class="keys-shut" aria-label="Close"><i data-lucide="x"></i></button></header>
    <div class="keys-groups">${groups.map(([name, rows]) => `<section><h3>${esc(name)}</h3><dl>${rows.map(([k, what]) => `<div><dt>${esc(what)}</dt><dd>${keyHTML(k)}</dd></div>`).join('')}</dl></section>`).join('')}</div>
    ${more ? `<div class="modal-actions"><button type="button" class="tbtn primary" data-more><i data-lucide="${more.icon}"></i><span>${esc(more.label)}</span></button></div>` : ''}`;
  document.body.append(box);
  icons();
  box.querySelector('.keys-shut').addEventListener('click', () => box.close());
  box.querySelector('[data-more]')?.addEventListener('click', () => { box.close(); more.run(); });
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  box.addEventListener('close', () => box.remove());
  box.showModal();
  box.querySelector('.keys-shut').blur();
}
