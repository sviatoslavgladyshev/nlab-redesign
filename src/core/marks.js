// What someone marks for themselves: pages and books of the library, topics of the forum. A sign, and whether it is kept.
// Only in this browser.
const KEY = 'nlab-marks';
let all;
const read = () => { if (!all) try { all = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { all = {}; } return all; };
addEventListener('storage', (e) => { if (e.key === KEY) all = null; });

export const markOf = (kind, name) => read()[`${kind}:${name}`] || {};
export const marked = (kind) => Object.entries(read()).filter(([k]) => k.startsWith(`${kind}:`)).sort((a, b) => b[1].at - a[1].at).map(([k, v]) => [k.slice(kind.length + 1), v]);
export function mark(kind, name, change) {
  const k = `${kind}:${name}`, next = { ...read()[k], ...change, at: Date.now() };
  if (next.sign || next.kept) all[k] = next; else delete all[k];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private browsing: until the page is closed */ }
  return next;
}
export const SIGNS = [['❤️', 'Love it'], ['💡', 'It helped'], ['🤯', 'Astonishing'], ['🤔', 'Hard to follow'], ['✅', 'Read']];
