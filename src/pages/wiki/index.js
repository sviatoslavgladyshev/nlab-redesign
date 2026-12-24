// The wiki app: articles, search, recent changes, all pages and the Write page, all at clean URLs
// (wiki/<Name>/, search?q=…, recent, all, write). It is also the site's 404 page, so it handles every
// unknown path and old .html links.
import { show as showSymbols } from '../../ui/sky.js';
import { symbolsIn } from '../../ui/symbols.js';
import { icons } from '../../ui/app.js';
import { withPageLoading } from '../../ui/page-loading.js';
import { esc, pageUrl, displayTitle } from '../../core/nlab.js';
import { isExcludedPage } from '../../core/page-visibility.js';
import { go } from '../../core/navigate.js';
import { $, params, setView, newVisit, visit, setHero, announce, link } from './shell.js';
import { bindSide } from './render.js';
import { renderArticle } from './article.js';
import { renderSearch } from './search.js';
import { renderRecent } from './recent.js';
import { renderAll } from './all-pages.js';
import { renderWrite, forgetEditor } from './write.js';
import article from './article.css?inline';
import editor from '../editor/editor.css?inline';
import profile from './profile.css?inline';
export { default as html } from './view.html?raw';
export const css = article + editor + profile;

function showError(name, err) {
  showSymbols(symbolsIn(''));
  setHero({ title: name || 'Something went wrong', meta: 'This page could not be loaded.' });
  $('#a-body').innerHTML = `<div class="a-empty"><p class="lead">${esc(err.message || String(err))}</p><p class="mt-s">${link('Back to the home page', 'arrow-left', './')}</p></div>`;
  icons();
}
const BASE = new URL(document.baseURI).pathname;
const redirect = (to) => go(`${new URL(to, document.baseURI).href}${location.hash}`, { replace: true });

function enter() {
  newVisit();
  const path = decodeURIComponent((location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : location.pathname.replace(/^\//, '')).replace(/\+/g, ' '));
  const still = visit(), fail = (name) => (e) => { if (still()) showError(name, e); };
  const legacy = path.match(/^(page|library|forum|cqts|index)\.html$/);
  if (legacy) {
    const p = new URLSearchParams(location.search);
    if (legacy[1] === 'page') {
      if (p.get('p')) redirect(pageUrl(p.get('p'), ['edit', 'new'].filter((k) => p.has(k)).join('&')));
      else if (p.get('search')) go(`search?q=${encodeURIComponent(p.get('search'))}`);
      else redirect(['recent', 'all', 'write'].find((k) => p.has(k)) || './');
    } else redirect(legacy[1] === 'index' ? './' : `${legacy[1]}/${location.search}`);
  } else {
    const page = path.match(/^wiki\/(.+?)\/?$/);
    const view = path.replace(/\/$/, '');
    if (page && !isExcludedPage(page[1])) {
      const editing = ['new', 'edit', 'suggest'].some((key) => params.has(key));
      if (!editing) announce(displayTitle(page[1]));
      withPageLoading(editing ? 'Opening the editor…' : 'Loading page…', () => renderArticle(page[1]))
        .catch(fail(page[1]));
    }
    else if (view === 'search') {
      announce(params.get('q') ? `“${params.get('q')}”` : 'Search');
      renderSearch(params.get('q') || '').catch(fail('Search'));
    }
    else if (view === 'recent') withPageLoading('Loading recent changes…', renderRecent).catch(fail('Recent changes'));
    else if (view === 'all') {
      announce('All pages');
      withPageLoading('Loading pages…', renderAll).catch(fail('All pages'));
    }
    else if (view === 'write') renderWrite();
    else if (view === 'suggestions') import('./suggestions.js').then(({ showSuggestions }) => showSuggestions()).catch(fail('Suggestions'));
    else if (view === 'profile' || view === 'profile/settings') {
      import('./profile.js').then(({ showProfile }) => showProfile(view.endsWith('/settings'))).catch(fail('Profile'));
    }
    else if (view === 'wiki' || view === '') redirect('./');
    else {
      setHero({ title: 'Page not found', meta: 'There is nothing at this address.' });
      $('#a-body').innerHTML = `<div class="a-empty"><p class="lead">Try the search above, or ${link('open the library', 'library', 'library/')}</p></div>`;
      icons();
    }
  }
}
async function leave() {
  if (document.body.classList.contains('ws-open')) (await import('../editor/editor.js')).leaveWorkspace();
  forgetEditor();
}
export function init(root) {
  setView(root);
  bindSide(root);
  icons();
  return { enter, leave };
}
