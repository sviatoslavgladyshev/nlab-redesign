// Start a page and manage drafts and publications.
import { busy, icons } from '../../ui/app.js';
import { esc, pageUrl, findExistingTitle } from '../../core/nlab.js';
import { isExcludedPage } from '../../core/page-visibility.js';
import { $, params, here, setHero, toast } from './shell.js';
import { go } from '../../core/navigate.js';
import { currentUser, dbEnabled, myPublications } from '../../core/db.js';
import { drafts as draftStore, draftsSynced } from '../../core/drafts.js';
import { PAGE_STARTERS, starterSource } from './templates.js';
import { articleEditorOptions, loadArticle } from './article.js';
import { ask, clearFieldError } from '../../ui/ask.js';
import { withPageLoading } from '../../ui/page-loading.js';

const titleHint = 'The name of a concept, result or person, as in a dictionary';
const titleConflict = (name) => `<strong>“${esc(name)}” is already written.</strong> <a href="${esc(pageUrl(name))}">Read it</a>, <a href="${esc(pageUrl(name, 'suggest'))}">suggest an edit</a>, or choose another title.`;

function renderDrafts() {
  const list = $('#draft-list');
  if (!list) return;
  const sync = $('.w-sync');
  const drafts = draftStore.list();
  const syncMessage = !dbEnabled || draftsSynced() ? ''
    : `<button type="button" class="linkish" data-acct="in">Sign in</button> to keep your drafts on every device and to see the pages you published.`;
  if (sync.innerHTML !== syncMessage) sync.innerHTML = syncMessage;
  $('#drafts').hidden = !drafts.length && location.hash !== '#drafts';
  const html = drafts.length ? `<ul>${drafts.map((d) => {
        const excluded = isExcludedPage(d.name);
        const editUrl = esc(excluded ? `write?${new URLSearchParams({ 'from-draft': d.name })}` : pageUrl(d.name, 'edit'));
        const name = esc(d.name);
        const saved = new Date(d.savedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        return `<li class="w-draft-row">
          <a class="w-draft-main" href="${editUrl}"${excluded ? '' : ` data-open-editor="${name}"`}><b>${name}</b><span>${d.isNew ? 'New page' : 'Edit'}, ${saved}</span></a>
          <button type="button" class="w-remove" data-delete-draft="${name}" aria-label="Delete the draft ${name}" title="Delete this draft"><i data-lucide="trash-2"></i></button>
        </li>`;
      }).join('')}</ul>` : '<p class="w-none">No drafts yet.</p>';
  if (list.dataset.rendered !== html) {
    list.innerHTML = html;
    list.dataset.rendered = html;
    icons();
  }
}

export function renderWrite() {
  document.body.classList.add('write-page');
  const copyFrom = params.get('from-draft');
  const copyDraft = copyFrom && draftStore.get(copyFrom);
  const section = ['#drafts', '#publications'].includes(location.hash) ? location.hash : null;
  setHero({ title: copyDraft ? 'Copy a draft' : 'Write a page', crumb: 'Write', meta: copyDraft ? '' : 'In plain text or LaTeX, and publish when it’s ready' });
  const body = $('#a-body');
  body.classList.add('loaded', 'is-search');
  body.innerHTML = `
    <form class="w-form" id="w-form" aria-label="New page">
      <input id="w-name" type="text" placeholder="Title of your page" aria-label="Title" autocomplete="off" aria-describedby="w-hint" maxlength="300" data-need="Give your page a title first" required>
      <p class="w-hint" id="w-hint" role="status">${copyDraft ? `Choose a new title for a copy of your “${esc(copyFrom)}” draft.` : titleHint}</p>
      ${copyDraft ? '' : `<div class="w-gallery" role="group" aria-label="Start from">${PAGE_STARTERS.map(({ id, title, sections }, i) => `
        <button class="w-starter" type="button" data-starter="${id}" aria-pressed="${!i}">
          <span class="w-sheet" aria-hidden="true"><strong></strong>${sections.map((heading) => `<b>${heading}</b><i></i>`).join('') || '<em></em>'}</span>
          <span class="w-starter-title">${title}</span>
        </button>`).join('')}</div>`}
      <p class="w-go"><button class="solid" type="submit"><i data-lucide="pen-line"></i>Start writing</button><a class="go" href="library/?kind=s"><i data-lucide="flask-conical"></i>Practise in the sandbox</a></p>
    </form>
    <div class="w-drafts" id="mine">
      <section id="drafts" hidden>
        <h2>Your drafts</h2>
        <p role="status" class="w-draft-status" hidden></p>
        <div id="draft-list"></div>
      </section>
      <section class="w-publications" id="publications" hidden>
        <h2>Your publications</h2>
        <div id="publication-list" aria-live="polite"></div>
      </section>
      <p class="w-sync"></p>
    </div>`;
  icons();
  const draftSection = $('#mine');
  renderDrafts();
  loadPublications($('#publication-list'));
  // load the editor in the background, so opening a draft is instant
  (window.requestIdleCallback || setTimeout)(() => import('../editor/editor.js').catch(() => {}));
  if (section) requestAnimationFrame(() => $(section)?.scrollIntoView({ block: 'start', behavior: 'instant' }));
  const draftStatus = $('.w-draft-status', draftSection);
  draftSection.addEventListener('click', async (event) => {
    const edit = event.target.closest('[data-open-editor]');
    if (edit && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      resumeEditor(edit.dataset.openEditor, edit.closest('#publications') ? '#publications' : '#drafts');
      return;
    }
    const button = event.target.closest('[data-delete-draft]');
    if (!button) return;
    const name = button.dataset.deleteDraft;
    const where = draftsSynced() ? 'from this browser and your account' : 'from this browser';
    if (!await ask({ title: `Delete “${name}”?`, text: `The draft is removed ${where} for good.`, yes: 'Delete', no: 'Keep it', icon: 'trash-2', danger: true })) return;
    button.disabled = true;
    draftStatus.hidden = false;
    draftStatus.textContent = 'Deleting draft…';
    try {
      await draftStore.remove(name);
      renderDrafts();
      draftStatus.hidden = true;
      toast('Draft deleted.');
    } catch (error) {
      draftStatus.textContent = error.message || 'Could not delete this draft.';
      button.disabled = false;
    }
  });
  const input = $('#w-name');
  const hint = $('#w-hint');
  const form = $('#w-form');
  const starters = [...body.querySelectorAll('[data-starter]')];
  let selectedStarter = starters[0]?.dataset.starter || '';
  for (const tile of starters) {
    tile.addEventListener('click', () => {
      selectedStarter = tile.dataset.starter;
      for (const option of starters) option.setAttribute('aria-pressed', String(option === tile));
      input.focus();
    });
  }
  const showTitleMatch = (hit) => {
    hint.innerHTML = hit ? titleConflict(hit.name) : copyDraft ? 'Choose an unused title for your draft copy.' : titleHint;
    hint.classList.toggle('w-conflict', !!hit);
    if (hit) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  };
  if (copyDraft && !section) input.focus();
  let t;
  // the sheets carry the title as it is typed
  const names = [...body.querySelectorAll('.w-sheet strong')];
  const showName = () => { for (const el of names) el.textContent = input.value.trim() || 'Title'; };
  showName();
  input.addEventListener('input', () => {
    showName();
    clearTimeout(t);
    showTitleMatch(null);
    t = setTimeout(async () => {
      const q = input.value.trim();
      if (isExcludedPage(q)) {
        showUnavailableTitle();
        return;
      }
      const hit = q && await findExistingTitle(q);
      if (input.value.trim() === q) showTitleMatch(hit);
    }, 200);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    if (submit.disabled) return;
    const q = input.value.trim();
    if (!q) return;
    if (isExcludedPage(q)) {
      showUnavailableTitle();
      input.focus();
      return;
    }
    const stop = busy(submit);
    const starter = starterSource(selectedStarter);
    try {
      const hit = await findExistingTitle(q);
      if (input.value.trim() !== q) return;
      if (hit) {
        showTitleMatch(hit);
        input.focus();
        return;
      }
      const { openWorkspace } = await import('../editor/editor.js');
      if (input.value.trim() !== q) return;
      const existing = draftStore.list().find((d) => d.name.toLowerCase() === q.toLowerCase());
      if (existing) {
        hint.innerHTML = `You already have a draft with this title. <a href="${esc(pageUrl(existing.name, 'edit'))}" data-open-editor="${esc(existing.name)}">Keep editing that draft</a> or choose another title.`;
        hint.classList.add('w-conflict');
        input.focus();
        return;
      }
      const source = copyDraft?.source ?? starter;
      if (!draftStore.set(q, { source, savedAt: Date.now(), isNew: true })) {
        throw new Error('Could not save the draft in this browser.');
      }
      input.value = '';
      showName();
      clearFieldError();
      showTitleMatch(null);
      openWorkspaceEditor(openWorkspace, { name: q, original: '', start: source, isNew: true }, '#drafts');
    } catch (error) {
      hint.textContent = error.message || 'Could not open the editor.';
      hint.classList.add('w-conflict');
    } finally {
      stop();
    }
  });
  hint.addEventListener('click', (event) => {
    const edit = event.target.closest('[data-open-editor]');
    if (!edit || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    resumeEditor(edit.dataset.openEditor, '#drafts');
  });
  function showUnavailableTitle() {
    hint.textContent = 'This title is unavailable. Choose a different title.';
    hint.classList.add('w-conflict');
    input.setAttribute('aria-invalid', 'true');
  }
}

let activeEditor, pendingReturn, openingEditor = false;

async function resumeEditor(name, section, push = true) {
  if (activeEditor || openingEditor) return;
  openingEditor = true;
  const entry = location.href;
  try {
    await withPageLoading('Opening the editor…', async () => {
      // the draft is already here: open at once from the saved copy of the published page (refreshed in the background)
      const [{ openWorkspace }, article] = await Promise.all([import('../editor/editor.js'), loadArticle(name)]);
      if (location.href === entry) openWorkspaceEditor(openWorkspace, articleEditorOptions(article), section, push);
    });
  } catch (error) {
    toast(error.message || 'Could not open the editor.');
    if (!push) finishReturn(section);
  } finally {
    openingEditor = false;
  }
}

function openWorkspaceEditor(openWorkspace, options, section, push = true) {
  const { name, isNew, suggestion } = options;
  const editorUrl = new URL(pageUrl(name, isNew ? 'new=' : suggestion ? 'suggest=' : 'edit='), document.baseURI);
  activeEditor = openWorkspace({
    ...options,
    onExit: (how) => {
      activeEditor = null;
      if (how) {
        go(pageUrl(name), { replace: true });
      } else if (history.state?.workspaceEditor) {
        pendingReturn = section;
        history.back();
      } else {
        finishReturn(section);
      }
    },
  });
  const entry = { workspaceEditor: { name, section } };
  if (push) history.pushState(entry, '', editorUrl);
  else history.replaceState(entry, '', editorUrl);
  document.title = `${name} — nLab editor`;
}

function finishReturn(section) {
  history.replaceState(null, '', new URL(`write${section}`, document.baseURI));
  document.title = 'Write a page — nLab';
  renderDrafts();
  loadPublications($('#publication-list'));
  $(section)?.scrollIntoView({ block: 'center', behavior: 'instant' });
}

addEventListener('popstate', (event) => {
  if (!here() || !document.body.classList.contains('write-page')) return;
  const entry = event.state?.workspaceEditor;
  if (!entry && activeEditor) activeEditor.close();
  else if (!entry && pendingReturn) {
    finishReturn(pendingReturn);
    pendingReturn = null;
  } else if (entry && !activeEditor) resumeEditor(entry.name, entry.section, false);
});

// the page is left with the editor open: the text is kept as a draft
export const forgetEditor = () => { activeEditor = null; pendingReturn = null; };

const publicationRequests = new Map();

function fetchPublications(userId, cacheKey) {
  if (!publicationRequests.has(userId)) {
    const request = myPublications().then((pages) => {
      const visible = pages.filter((page) => !isExcludedPage(page.name));
      if (currentUser()?.id === userId) {
        try { localStorage.setItem(cacheKey, JSON.stringify(visible)); } catch { /* storage unavailable */ }
      }
      return visible;
    }).finally(() => publicationRequests.delete(userId));
    publicationRequests.set(userId, request);
  }
  return publicationRequests.get(userId);
}

function renderPublications(list, pages) {
  const html = pages.length ? `<ul>${pages.map((page) => `<li class="w-draft-row">
    <a class="w-draft-main" href="${esc(pageUrl(page.name))}"><b>${esc(page.name)}</b><span>${new Date(page.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</span></a>
    <a class="tbtn" href="${esc(pageUrl(page.name, 'edit'))}" data-open-editor="${esc(page.name)}">Edit</a>
  </li>`).join('')}</ul>` : '<p class="w-none">No published pages yet.</p>';
  if (list.dataset.rendered !== html) {
    list.innerHTML = html;
    list.dataset.rendered = html;
  }
}

async function loadPublications(list) {
  if (!list) return;
  const user = currentUser();
  const wanted = location.hash === '#publications';
  const section = $('#publications');
  section.hidden = !wanted;
  if (!dbEnabled || !user) {
    delete list.dataset.rendered;
    list.innerHTML = `<p class="w-none">${dbEnabled ? '<button type="button" class="linkish" data-acct="in">Sign in</button> to see the pages you published.' : 'Not available right now.'}</p>`;
    return;
  }
  const key = `nlab-publications:${user.id}`;
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(key) || sessionStorage.getItem(key)); } catch { /* storage unavailable */ }
  const show = (pages) => { renderPublications(list, pages); section.hidden = !wanted && !pages.length; };
  if (Array.isArray(cached)) show(cached);
  else {
    delete list.dataset.rendered;
    list.innerHTML = `<div class="w-skel" aria-label="Loading your publications">${'<span></span>'.repeat(3)}</div>`;
  }
  try {
    const pages = await fetchPublications(user.id, key);
    if (!list.isConnected || currentUser()?.id !== user.id) return;
    show(pages);
  } catch {
    if (!Array.isArray(cached) && list.isConnected && currentUser()?.id === user.id) list.textContent = 'Could not load your publications.';
  }
}
addEventListener('account-change', () => {
  renderDrafts();
  loadPublications($('#publication-list'));
});
addEventListener('drafts-synced', renderDrafts);
