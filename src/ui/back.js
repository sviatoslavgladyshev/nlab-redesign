// "← Library": on every page about one thing (an article, a person, a forum topic, a search) a way back, at the top left.
// It returns to the page you came from, at the place where you left it; someone who arrived from outside goes to the
// page above this one. The router says where each step came from.
import { icons } from './app.js';

const NAMES = [[/^$/, 'Home'], [/^library/, 'Library'], [/^forum\/?\?.*\bt=/, 'Topic'], [/^forum/, 'Forum'], [/^cqts\/people/, 'People'], [/^cqts\/talks/, 'Talks'], [/^cqts\/?$/, 'CQTS'], [/^search/, 'Search results'], [/^recent/, 'Recent changes'], [/^all/, 'All pages'], [/^write/, 'Your workspace'], [/^profile/, 'Profile']];
const ABOVE = [[/^wiki\//, 'library/', 'Library'], [/^cqts\/(?!people|talks)[^/?]+/, 'cqts/people/', 'People'], [/^forum\/?\?.*\bt=/, 'forum/', 'Forum'], [/^search/, './', 'Home'], [/^(recent|all)/, './', 'Home'], [/^(profile\/settings|suggestions)/, 'profile/', 'Profile']];
const nameOf = (path) => (/^(wiki|cqts)\//.test(path) && !/^cqts\/(people|talks)?\/?$/.test(path) ? document.title.replace(/ — .*$/, '') : NAMES.find(([re]) => re.test(path))?.[1] || 'Back');

const came = new Map((() => { try { return JSON.parse(sessionStorage.getItem('nlab-came')) || []; } catch { return []; } })()); // entry of the history → the name of the page before it
export function step(path) { const name = nameOf(path); return (entry) => { came.set(entry, name); try { sessionStorage.setItem('nlab-came', JSON.stringify([...came].slice(-60))); } catch { /* not remembered */ } }; }

const link = Object.assign(document.createElement('a'), { className: 'back' });
link.innerHTML = '<i data-lucide="arrow-left"></i><span></span>';
link.addEventListener('click', (e) => {
  if (link.dataset.history == null || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault(); history.back();
});
export function showBack(root, path, entry) {
  const above = ABOVE.find(([re]) => re.test(path)), from = came.get(entry);
  if (!above) { link.remove(); return; }
  link.href = above[1];
  link.lastElementChild.textContent = from || above[2];
  if (from) link.dataset.history = ''; else delete link.dataset.history;
  if (link.parentNode !== root) root.prepend(link);
  icons();
}
