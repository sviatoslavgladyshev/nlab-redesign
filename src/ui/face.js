// A person as a small disc with their initials, always in the same colour.
import { esc } from '../core/nlab.js';
const INKS = ['#1d4f91', '#226622', '#a3182c', '#53565e', '#5d3691', '#1f7a8c', '#8a4b12'];
export const initials = (name) => { const w = name.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[\s_.]+/).filter((x) => /\p{L}/u.test(x)); return ((w[0]?.match(/\p{L}/u)?.[0] || '?') + (w.length > 1 ? w.at(-1).match(/\p{L}/u)[0] : '')).toUpperCase(); };
export const inkOf = (name) => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return INKS[h % INKS.length]; };
export const face = (name) => `<span class="face" style="--f:${inkOf(name)}" title="${esc(name)}" aria-hidden="true">${esc(initials(name))}</span>`;
