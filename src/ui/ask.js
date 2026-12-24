// Every small question, message and hint of the site, in its own style: nothing of the browser's shows.
//   ask({ title, text, yes, icon, danger, fields })  a dialog: true or null, or with fields { name: value } or null
//   fieldError(input, message)                       what is wrong with a field, beside the field
//   (by itself)                                      `title` hints on buttons, and the errors of any form
import { icons } from './app.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// a dialog takes the caret along: once it closes, writing goes on where it was
export function keepCaret(dialog) {
  const back = document.activeElement, sel = getSelection();
  const range = sel.rangeCount && back?.isContentEditable ? sel.getRangeAt(0).cloneRange() : null;
  dialog.addEventListener('close', () => {
    if (!back?.isConnected) return;
    back.focus?.({ preventScroll: true });
    if (range && back.contains(range.startContainer)) { sel.removeAllRanges(); sel.addRange(range); }
  }, { once: true });
}

export function ask({ title, text = '', yes = 'OK', no = 'Cancel', icon = 'check', danger = false, fields = [] }) {
  return new Promise((resolve) => {
    const box = document.createElement('dialog');
    keepCaret(box);
    box.className = `modal ask${danger ? ' is-danger' : ''}`;
    box.setAttribute('aria-labelledby', 'ask-title');
    box.innerHTML = `<form method="dialog"><h2 id="ask-title">${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
      ${fields.map((f) => `<label>${esc(f.label)}<input name="${f.name}" type="${f.type || 'text'}" placeholder="${esc(f.placeholder || '')}" autocomplete="off"${f.required ? ' required' : ''}${f.need ? ` data-need="${esc(f.need)}"` : ''}></label>`).join('')}
      <div class="modal-actions">${no ? `<button type="button" class="tbtn" data-no>${esc(no)}</button>` : ''}<button type="submit" class="tbtn primary"><i data-lucide="${icon}"></i><span>${esc(yes)}</span></button></div></form>`;
    document.body.append(box);
    icons();
    let answer = null;
    box.querySelector('form').addEventListener('submit', (e) => { answer = fields.length ? Object.fromEntries(new FormData(e.target)) : true; });
    box.querySelector('[data-no]')?.addEventListener('click', () => box.close());
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    box.addEventListener('close', () => { box.remove(); resolve(answer); });
    box.showModal();
    // nothing is deleted by a stray Enter
    box.querySelector(fields.length ? 'input' : danger ? '[data-no]' : '[type="submit"]')?.focus();
  });
}

/* ----- errors beside the field ----- */
const needs = (el) => {
  const v = el.validity;
  if (v.valueMissing) return el.dataset.need || { email: 'Your email goes here', password: 'Your password goes here' }[el.type] || (el.type === 'checkbox' ? 'Please tick this first' : 'Please fill this in');
  if (v.typeMismatch) return { email: 'That is not an email address yet', url: 'A web address starts with https://' }[el.type] || el.validationMessage;
  if (v.tooShort) return `At least ${el.minLength} characters`;
  return el.validationMessage;
};

let shown = null;
export function clearFieldError() {
  if (!shown) return;
  const { el, note, off } = shown;
  shown = null;
  off.abort();
  note.remove();
  el.removeAttribute('aria-invalid');
  if (el.getAttribute('aria-describedby') === 'field-err') el.removeAttribute('aria-describedby');
}
export function fieldError(el, message) {
  clearFieldError();
  const note = Object.assign(document.createElement('div'), { className: 'field-err', id: 'field-err', textContent: message });
  note.setAttribute('role', 'alert');
  (el.closest('dialog') || document.body).append(note); // a dialog lies above the page, so its message lies in it
  const off = new AbortController();
  shown = { el, note, off };
  el.setAttribute('aria-invalid', 'true');
  if (!el.hasAttribute('aria-describedby')) el.setAttribute('aria-describedby', 'field-err');
  const place = () => {
    const r = el.getBoundingClientRect();
    // on the lower edge of the field, so that it covers neither the field nor what stands below
    note.style.left = `${Math.max(12, Math.min(r.left + (r.width - note.offsetWidth) / 2, innerWidth - note.offsetWidth - 12))}px`;
    note.style.top = `${r.bottom - note.offsetHeight / 2}px`;
  };
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'center' });
  place();
  addEventListener('scroll', place, { capture: true, passive: true, signal: off.signal });
  addEventListener('resize', place, { signal: off.signal });
  for (const ev of ['input', 'change', 'blur']) el.addEventListener(ev, clearFieldError, { signal: off.signal });
  el.closest('dialog')?.addEventListener('close', clearFieldError, { signal: off.signal });
}
let first = null;
document.addEventListener('invalid', (e) => {
  e.preventDefault();
  if (first) return; // one at a time, from the top
  first = e.target;
  setTimeout(() => { const el = first; first = null; if (el.isConnected) fieldError(el, needs(el)); });
}, true);

/* ----- hints: the `title` of a button, shown under it a moment after the pointer rests there ----- */
let tip, timer, over;
const hide = () => { clearTimeout(timer); over = null; tip?.remove(); };
document.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return;
  const el = e.target.closest?.('button, [role="textbox"][title], [data-tip]');
  if (el === over) return;
  hide();
  if (!el) return;
  if (el.title) {
    el.dataset.tip = el.title;
    if (!el.textContent.trim() && !el.ariaLabel) el.ariaLabel = el.title;
    el.removeAttribute('title');
  }
  if (!el.dataset.tip) return;
  over = el;
  timer = setTimeout(() => {
    if (!el.isConnected || el.getAttribute('aria-expanded') === 'true') return;
    tip ??= Object.assign(document.createElement('div'), { className: 'tip' });
    tip.setAttribute('aria-hidden', 'true');
    tip.innerHTML = esc(el.dataset.tip).replace(/ \(([⌘⇧⌥]+\S+)\)$/, '<kbd>$1</kbd>');
    (el.closest('dialog') || document.body).append(tip);
    const r = el.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 8))}px`;
    tip.style.top = `${r.bottom + 10 + tip.offsetHeight > innerHeight ? r.top - tip.offsetHeight - 10 : r.bottom + 10}px`;
  }, 450);
});
for (const ev of ['pointerdown', 'keydown', 'scroll', 'blur']) addEventListener(ev, hide, { capture: true, passive: true });
