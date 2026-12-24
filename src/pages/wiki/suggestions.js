import { currentUser, dbEnabled, deleteReviewedSuggestion, embedPage, reviewSuggestion, suggestionsInbox } from '../../core/db.js';
import { esc, forgetPage, pageUrl } from '../../core/nlab.js';
import { $, setHero } from './shell.js';
import { ask } from '../../ui/ask.js';
import { withPageLoading } from '../../ui/page-loading.js';

const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

// What an edit changes, as readers would see it: the paragraphs that go, struck through, and those that come
async function showChange(box, before, after) {
  const [{ splitBlocks }, { diffLines }, { renderInto }] = await Promise.all([import('../editor/visual.js'), import('../../core/markup.js'), import('./render.js')]);
  const texts = [before, after].map((s) => splitBlocks(s).map((b) => b.src.trim()).filter(Boolean));
  const ids = new Map(), key = (t) => { if (!ids.has(t)) ids.set(t, String(ids.size)); return ids.get(t); }; // each paragraph as one line for the comparison
  const ops = diffLines(texts[0].map(key).join('\n'), texts[1].map(key).join('\n')).ops.filter(([o]) => o !== ' ');
  const all = [...ids.keys()], shown = document.createElement('div');
  shown.className = 'review-change';
  for (const [o, k] of ops) {
    if (k === '') continue;
    const part = document.createElement('div');
    part.className = o === '+' ? 'is-new' : 'is-old';
    part.setAttribute('aria-label', o === '+' ? 'Added' : 'Removed');
    const text = document.createElement('div'); text.className = 'as-article';
    part.append(text); shown.append(part);
    await renderInto(text, all[+k], { preview: true }).catch(() => { text.textContent = all[+k]; });
  }
  if (!shown.childElementCount) shown.textContent = 'Only spaces and line breaks change.';
  box.prepend(shown);
}

export function showSuggestions() {
  const body = $('#a-body');
  body.classList.add('loaded', 'is-search');
  setHero({ title: 'Suggestions', meta: 'Edits others propose to your pages' });
  body.innerHTML = `
    <p role="status" id="review-status"></p>
    <div id="review-list"></div>`;
  const status = $('#review-status');
  const list = $('#review-list');
  let generation = 0;

  async function load(message = '') {
    const request = ++generation;
    list.replaceChildren();
    if (!dbEnabled) {
      status.textContent = 'Suggestion tracking requires a connected database.';
      return;
    }
    if (!currentUser()) {
      status.innerHTML = '<button type="button" class="linkish" data-acct="in">Sign in</button> to review suggestions.';
      return;
    }
    status.textContent = message;
    try {
      const rows = await withPageLoading('Loading suggestions…', suggestionsInbox);
      if (request !== generation) return;
      status.textContent = message || (rows.length ? '' : 'No suggestions for your pages yet.');
      for (const row of rows) {
        const open = row.status === 'open';
        const label = { open: 'Pending', accepted: 'Accepted', declined: 'Rejected' }[row.status];
        const card = document.createElement('article');
        card.className = 'review-card';
        card.innerHTML = `
          <div class="review-heading"><a href="${esc(pageUrl(row.name))}">${esc(row.name)}</a><span>${label}</span></div>
          <p>From ${esc(row.author_name || 'a contributor')} · ${day(row.created_at)}${row.reviewed_at ? ` · reviewed ${day(row.reviewed_at)}` : ''}</p>
          ${row.note ? `<p>${esc(row.note)}</p>` : ''}
          <div class="review-page">
            ${open ? `<div class="review-actions">
              <button type="button" class="tbtn primary" data-review="accept" ${row.stale ? 'disabled' : ''}>Accept and publish</button>
              <button type="button" class="tbtn" data-review="reject">Reject</button>
            </div>` : '<button type="button" class="tbtn danger" data-review="delete">Delete suggestion</button>'}
            ${open && row.stale ? '<p>The published page changed after this suggestion. Ask for an updated suggestion before accepting.</p>' : ''}
            <p role="status" class="review-feedback"></p>
          </div>`;
        list.append(card);
        if (open) showChange(card.querySelector('.review-page'), row.current_source ?? '', row.source);
        const buttons = [...card.querySelectorAll('[data-review]')];
        for (const button of buttons) {
          button.addEventListener('click', async () => {
            const accept = button.dataset.review === 'accept';
            const remove = button.dataset.review === 'delete';
            if (remove && !await ask({ title: 'Delete this suggestion?', text: 'It disappears from the review history for good. The published page stays as it is.', yes: 'Delete', icon: 'trash-2', danger: true })) return;
            for (const action of buttons) action.disabled = true;
            try {
              let summary = '', links = [];
              if (accept) {
                const { pageSummary, pageLinks } = await import('../editor/editor.js');
                summary = pageSummary(row.source);
                links = pageLinks(row.source);
              }
              if (remove) await deleteReviewedSuggestion(row.id);
              else await reviewSuggestion(row.id, accept, row.current_source, summary, links);
              if (accept) {
                forgetPage(row.name);
                embedPage(row.name);
              }
              if (request === generation) await load(remove ? 'Suggestion deleted.' : accept ? 'Suggestion accepted and published.' : 'Suggestion rejected.');
            } catch (error) {
              card.querySelector('.review-feedback').textContent = error.message || 'Could not review this suggestion.';
              for (const action of buttons) action.disabled = row.stale && action.dataset.review === 'accept';
            }
          });
        }
      }
    } catch (error) {
      if (request === generation) status.textContent = error.message || 'Could not load suggestions.';
    }
  }

  addEventListener('account-change', () => load());
  load();
}
