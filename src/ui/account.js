// Accounts.
//  • Site account (top bar): email + password in the site's database (core/db.js). Keeps your drafts
//    on every device. If the database isn't configured, the top bar falls back to the nForum account.
//  • nForum account (Forum page): signing in talks directly to nforum.ncatlab.org and keeps only an
//    API key in this browser; it is what lets you post in the forum.
import { auth as forumAuth, signIn as forumSignIn, signOut as forumSignOut } from '../core/forum-data.js';
import { dbEnabled, currentUser, displayName, initAuth, signUp, signIn, signOut, resetPassword } from '../core/db.js';
import { drafts } from '../core/drafts.js';
import { applyProfilePreferences, cachedProfile, loadProfile } from '../core/profile.js';
import { esc, FORUM, pageUrl, displayTitle } from '../core/nlab.js';
import { recentPages } from '../core/recent-pages.js';
import { face, initials } from './face.js';
import { icons, busy } from './app.js';

const changed = () => dispatchEvent(new CustomEvent('account-change'));

function makeDialog(html, onReady) {
  const d = document.createElement('dialog');
  d.className = 'modal acct-dlg';
  d.innerHTML = `<button type="button" class="acct-x" data-close aria-label="Close"><i data-lucide="x"></i></button>${html}`;
  document.body.append(d);
  const tab = (t) => {
    d.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== t; });
    d.querySelector(`[data-pane="${t}"] input`)?.focus();
  };
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-tab]')) tab(e.target.closest('[data-tab]').dataset.tab);
    if (e.target.closest('[data-close]') || e.target === d) d.close();
  });
  d.tab = tab;
  onReady(d);
  icons();
  return d;
}
// run a form submit with a busy button and an error line
const submitting = (form, fn) => form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = form.querySelector('.si-err'), btn = form.querySelector('[type="submit"]');
  if (err) err.textContent = '';
  const stop = busy(btn);
  try { await fn(form); } catch (ex) { if (err) err.textContent = ex.friendly || ex.message || String(ex); } finally { stop(); }
});

/* ---------- site account (database) ---------- */
let siteDlg;
const siteDialog = () => (siteDlg ??= makeDialog(`
  <form class="acct-pane" data-pane="in">
    <h2>Sign in</h2>
    <p>Your drafts and pages, on every device.</p>
    <label>Email<input name="email" type="email" autocomplete="username" required></label>
    <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
    <p class="si-err" role="alert"></p>
    <button class="tbtn primary" type="submit">Sign in</button>
    <p class="acct-else"><button type="button" data-tab="up">Create an account</button><button type="button" data-tab="reset">Forgot password?</button></p>
  </form>
  <form class="acct-pane" data-pane="up" hidden>
    <h2>Create an account</h2>
    <p>Your name appears on the pages you write.</p>
    <label>Name<input name="name" type="text" autocomplete="name" required maxlength="80"></label>
    <label>Email<input name="email" type="email" autocomplete="email" required></label>
    <label>Password<input name="password" type="password" autocomplete="new-password" required minlength="8"></label>
    <p class="si-err" role="alert"></p>
    <button class="tbtn primary" type="submit">Create account</button>
    <p class="acct-else"><button type="button" data-tab="in">I have an account</button></p>
  </form>
  <form class="acct-pane" data-pane="reset" hidden>
    <h2>Reset your password</h2>
    <p>We’ll email you a link to choose a new password.</p>
    <label>Email<input name="email" type="email" autocomplete="email" required></label>
    <p class="si-err" role="alert"></p>
    <button class="tbtn primary" type="submit">Send link</button>
    <p class="acct-else"><button type="button" data-tab="in">Back to sign in</button></p>
  </form>
  <form class="acct-pane acct-done" data-pane="sent" method="dialog" hidden>
    <h2>Check your email</h2>
    <p class="acct-sent"></p>
    <button class="tbtn primary" type="submit">Got it</button>
  </form>`, (d) => {
  const sent = (msg) => { d.querySelector('.acct-sent').textContent = msg; d.tab('sent'); icons(); };
  submitting(d.querySelector('[data-pane="in"]'), async (f) => {
    try { await signIn(f.email.value.trim(), f.password.value); } catch (ex) {
      ex.friendly = /confirm/i.test(ex.message) ? 'Please confirm your email address first (check your inbox).' : /invalid|credential/i.test(ex.message) ? 'Email or password is not correct.' : `Could not sign in (${ex.message}).`;
      throw ex;
    }
    f.password.value = ''; d.close();
  });
  submitting(d.querySelector('[data-pane="up"]'), async (f) => {
    const email = f.email.value.trim();
    const { needsConfirmation } = await signUp(email, f.password.value, f.name.value.trim());
    f.password.value = '';
    if (needsConfirmation) sent(`We sent a confirmation link to ${email}. Open it, then sign in.`); else d.close();
  });
  submitting(d.querySelector('[data-pane="reset"]'), async (f) => {
    await resetPassword(f.email.value.trim());
    sent(`If there is an account for ${f.email.value.trim()}, a link to reset the password is on its way.`);
  });
}));

/* ---------- nForum account ---------- */
let forumDlg;
const forumDialog = () => (forumDlg ??= makeDialog(`
  <form class="acct-pane" data-pane="in">
    <h2>Sign in to the nForum</h2>
    <p>The forum has its own accounts. Your password goes only to nforum.ncatlab.org and is not stored.</p>
    <label>Email<input name="email" type="email" autocomplete="username" required></label>
    <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
    <p class="si-err" role="alert"></p>
    <button class="tbtn primary" type="submit">Sign in</button>
    <p class="acct-else"><button type="button" data-tab="up">New to the nForum?</button></p>
  </form>
  <form class="acct-pane" data-pane="up" hidden>
    <h2>Join the nForum</h2>
    <p>Its own page opens to confirm your email address. Then sign in here.</p>
    <label>Email<input name="email" type="email" autocomplete="email" required></label>
    <p class="si-err" role="alert"></p>
    <button class="tbtn primary" type="submit">Continue</button>
    <p class="acct-else"><button type="button" data-tab="in">I have an account</button></p>
  </form>`, (d) => {
  submitting(d.querySelector('[data-pane="in"]'), async (f) => {
    try { await forumSignIn(f.email.value.trim(), f.password.value); } catch (ex) {
      ex.friendly = /password|credential|invalid|disabled/i.test(ex.message) ? 'Email or password is not correct.' : `Could not sign in (${ex.message}).`;
      throw ex;
    }
    f.password.value = ''; d.close(); changed();
  });
  submitting(d.querySelector('[data-pane="up"]'), async (f) => {
    window.open(`${FORUM}/register/`, '_blank', 'noopener');
    d.tab('in');
    d.querySelector('[data-pane="in"] input[name="email"]').value = f.email.value;
  });
}));

export function openForumSignIn(which = 'in') { const d = forumDialog(); d.showModal(); d.tab(which); }
export function openAccount(which = 'in') {
  if (!dbEnabled) return openForumSignIn(which);
  const d = siteDialog(); d.showModal(); d.tab(which);
}

/* ---------- top bar ---------- */
let known = '';
const refreshed = () => { const now = JSON.stringify([recentPages().slice(0, 3), drafts.list().length]); if (now !== known) render(); };
function render() {
  const slot = document.querySelector('.nav-account');
  if (!slot) return;
  const site = dbEnabled ? currentUser() : null;
  const who = site ? { name: cachedProfile(site)?.display_name || displayName(site), email: site.email } : !dbEnabled ? forumAuth.get() : null;
  const dark = document.documentElement.dataset.mode === 'dark', n = drafts.list().length, read = recentPages().slice(0, 3);
  known = JSON.stringify([read, n]);
  const icon = (name) => `<i data-lucide="${name}"></i>`;
  const row = (href, sign, label, note, extra = '') => `<a class="ap-row" href="${href}">${icon(sign)}<span><b>${label}</b><small>${note}</small></span>${extra}</a>`;
  const write = row('write#drafts', 'pencil', site ? 'Drafts & pages' : 'Drafts', n ? `${n} unfinished` : 'What you start is kept here', '');
  const last = read.length ? `<p class="ap-head">Read last</p>${read.map((p) => `<a class="ap-page" href="${esc(pageUrl(p))}">${icon('clock')}<span>${esc(displayTitle(p))}</span></a>`).join('')}` : '';
  const mode = `<div class="ap-mode" role="group" aria-label="Appearance"><button type="button" ${dark ? 'data-mode-switch' : ''} aria-pressed="${!dark}">${icon('sun')}Light</button><button type="button" ${dark ? '' : 'data-mode-switch'} aria-pressed="${dark}">${icon('moon')}Dark</button></div>`;
  const open = !!slot.querySelector('.acct-menu[open]');
  const places = [...document.querySelectorAll('.nav-links a')].map((a) => a.outerHTML).join(''); // on a phone the sections are in here
  slot.innerHTML = `<details class="acct-menu"${open ? ' open' : ''}>
      ${who ? `<summary aria-label="Your account" title="Your account"><span class="av" style="--s:34px">${esc(initials(who.name))}</span></summary>`
    : `<summary aria-label="Menu: sign in, drafts, appearance" title="Menu"><span class="av is-guest"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg><svg class="is-lines" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 8.5h16M4 15.5h16"/></svg></span></summary>`}
      <div class="acct-pop">
        <nav class="ap-nav" aria-label="Sections">${places}</nav>
        ${who ? `<div class="ap-who">${face(who.name)}<p><b>${esc(who.name)}</b><span>${esc(who.email)}</span></p></div>`
    : `<div class="ap-guest"><b>Your nLab</b><p>Sign in to keep drafts on every device and publish under your name.</p><div><button type="button" class="ap-in" data-acct="in">Sign in</button><button type="button" class="ap-up" data-acct="up">Create account</button></div></div>`}
        ${site ? row('profile/', 'user', 'Profile', 'Your name and your pages') : ''}
        ${write}
        ${site ? row('suggestions/', 'inbox', 'Suggestions', 'Changes others propose to you') : ''}
        ${last}
        ${mode}
        ${who ? `<button type="button" class="ap-out" data-acct="out">${icon('log-out')}Sign out</button>` : ''}
      </div>
    </details>`;
  icons();
}

// the menu closes when something in it is chosen, on a click elsewhere, and on Esc
const closeMenu = () => document.querySelector('.acct-menu[open]')?.removeAttribute('open');
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-mode-switch]')) document.querySelector('.nav-mode')?.click(); // light/dark itself lives in ui/app.js
  if (e.pointerType === 'touch' && !e.target.closest('.nav') && document.querySelector('.acct-menu[open]')) e.preventDefault(); // a tap beside the menu only closes it
  if (!e.target.closest('.acct-menu') || e.target.closest('.acct-pop a, .acct-pop button:not(.ap-mode button)')) closeMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !document.querySelector('.acct-menu[open]')) return;
  closeMenu(); document.querySelector('.acct-menu summary')?.focus();
});
addEventListener('modechange', render);
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-acct]');
  if (!b) return;
  if (b.dataset.acct === 'out') {
    if (dbEnabled) await signOut(); else { forumSignOut(); changed(); }
  } else openAccount(b.dataset.acct);
});
addEventListener('account-change', render);
addEventListener('profile-change', render);
addEventListener('account-change', async () => {
  const user = currentUser();
  if (!user) return;
  try {
    const profile = await loadProfile(user);
    if (currentUser()?.id !== user.id) return;
    applyProfilePreferences(profile, user.id);
    render();
  } catch { /* The menu can use the sign-in name until profiles are available. */ }
});
addEventListener('drafts-synced', render);
// what was read and written since the last time is there when the menu opens
document.addEventListener('pointerdown', (e) => { if (e.target.closest('.acct-menu:not([open]) summary')) refreshed(); });
queueMicrotask(render); // app.js, which draws the icons, is evaluated right after this file
initAuth().catch(() => {});
