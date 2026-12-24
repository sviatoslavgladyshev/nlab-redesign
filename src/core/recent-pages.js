// The articles read last, for the menu in the top bar. They stay in this browser.
const KEY = 'nlab-read', MAX = 12;
export function recentPages() { try { const l = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : []; } catch { return []; } }
export function rememberPage(name) { try { localStorage.setItem(KEY, JSON.stringify([name, ...recentPages().filter((x) => x !== name)].slice(0, MAX))); } catch { /* not remembered */ } }
