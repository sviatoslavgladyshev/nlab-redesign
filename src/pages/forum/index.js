// Forum: a custom front end for the nForum (Zulip), in the site's own design.
import { icons } from '../../ui/app.js';
import { ask } from '../../ui/ask.js';
import { withPageLoading } from '../../ui/page-loading.js';
import { sky } from '../../ui/sky.js';
import 'katex/dist/katex.min.css';
import { FORUM, esc, clean, pageUrl } from '../../core/nlab.js';
import { go as leave } from '../../core/navigate.js';
import { phrase } from '../../core/tex.js';
import { face } from '../../ui/face.js';
import * as F from '../../core/forum-data.js';
import { openForumSignIn } from '../../ui/account.js';
import { onHold, sheet } from '../../ui/hold.js';
import { onKeys, showKeys } from '../../ui/keys.js';
import { mark, marked, markOf } from '../../core/marks.js';
import { toast } from '../wiki/shell.js';
export { default as html } from './view.html?raw';
export { default as css } from './forum.css?inline';

export function init(view) {
  const here = () => view.isConnected && !view.classList.contains('is-leaving'); // on screen, and staying

  const refreshSky = sky(view.querySelector('.f-head'), { around: '.title, .f-sub, .f-tools', size: 0.75 });

  const $ = (s, r = view) => r.querySelector(s);
  const main = $('#f-main');
  const params = () => new URLSearchParams(location.search);
  const go = (q, push = true) => {
    const url = `forum/${q ? `?${new URLSearchParams(q)}` : ''}`;
    if (push) history.pushState(null, '', url); else history.replaceState(null, '', url);
    route();
  };

  // the channels of the nForum: what each is called here, its sign, and what it is for
  const ROOMS = {
    nLab: ['Pages', 'book-open', 'Questions about a page and corrections to it'],
    'Mathematics, Physics & Philosophy': ['Mathematics & physics', 'sigma', 'Anything beyond a single page'],
    'Preprints & Publications': ['New papers', 'file-text', 'Preprints and publications'],
    'nLab General Discussions': ['About the nLab', 'users', 'Plans, policies and conventions'],
    'nLab Technical Matters': ['Technical', 'server', 'Bugs, rendering and servers'],
    'n-Forum': ['About the forum', 'messages-square', 'How this forum works'],
    'Latest Changes': ['Edits', 'history', 'Every change to a page, as it happens'],
  };
  const room = (c) => ROOMS[c?.name] || [c?.name || 'Forum', 'hash', c?.description || ''];
  const isEdit = (c) => c?.name === 'Latest Changes';

  /* ---------- helpers ---------- */
  const rel = (ts) => {
    const d = (Date.now() / 1000 - ts);
    if (d < 3600) return `${Math.max(1, Math.round(d / 60))} min ago`;
    if (d < 86400) return `${Math.round(d / 3600)} h ago`;
    if (d < 86400 * 7) return `${Math.round(d / 86400)} d ago`;
    return new Date(ts * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: d > 86400 * 300 ? 'numeric' : undefined });
  };
  // the first words of a message, without its number and without the code of its formulas
  const words = (t) => String(t || '').replace(/^#\d+\s*/, '').replace(/\S*\\[a-zA-Z]+\S*/g, ' ').replace(/\s+/g, ' ').trim();
  const nameOf = (t) => t.replace(/^\s*✔\s*|\*/g, ''); // the mark of a resolved topic
  const isDone = (t) => /^\s*✔/.test(t.t);
  const icon = (name) => `<i data-lucide="${name}"></i>`;

  function messageHTML(html) {
    const d = document.createElement('div');
    d.innerHTML = html;
    clean(d, FORUM);
    d.querySelectorAll('span.emoji').forEach((e) => {
      const code = [...e.classList].find((c) => /^emoji-[0-9a-f-]+$/.test(c));
      if (code) e.textContent = code.slice(6).split('-').map((h) => String.fromCodePoint(parseInt(h, 16))).join('');
    });
    d.querySelectorAll('.message_inline_image, .message_embed').forEach((e) => e.remove());
    return d.innerHTML;
  }

  /* ---------- account ---------- */
  function renderAccount() {
    const a = F.auth.get();
    $('#f-status').innerHTML = a ? `${esc(a.name)} on the nForum. <button type="button" class="linkish" data-act="signout">Sign out</button>` : '';
    F.forumInfo().then(({ fetchedAt, live }) => {
      if (!live && fetchedAt) $('#f-status').innerHTML = `As of ${new Date(fetchedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}. <button type="button" class="linkish" data-act="signin">Sign in</button> to post and to follow it live.`;
    });
    icons();
  }

  const openSignIn = () => openForumSignIn('in');
  addEventListener('account-change', () => { if (here()) enter(); });

  /* ---------- channels ---------- */
  let CHANNELS = [];
  async function renderChannels(activeId) {
    CHANNELS = await F.channels();
    const tab = (href, label, sign, note, on) => `<a href="${href}"${on ? ' aria-current="page"' : ''}><i class="f-sign">${icon(sign)}</i><span><b>${esc(label)}</b><small>${esc(note)}</small></span></a>`;
    const order = Object.keys(ROOMS), sorted = [...CHANNELS].sort((a, b) => (order.indexOf(a.name) + 1 || 99) - (order.indexOf(b.name) + 1 || 99));
    $('#f-channels').innerHTML = tab('forum/', 'Everything', 'inbox', 'All rooms, newest first', activeId == null) + sorted.map((c) => tab(`forum/?c=${c.id}`, ...room(c), activeId === c.id)).join('');
    const on = $('#f-channels [aria-current]'), row = $('#f-channels');
    if (on && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - row.offsetLeft - 20;
  }

  /* ---------- views ---------- */
  const SORTS = { new: 'Latest', most: 'Popular', open: 'Unanswered', kept: 'Kept' };
  // when: today, this week, this month, then by month, and older ones by year
  function period(ts) {
    const now = new Date(), d = new Date(ts * 1000), days = (now - d) / 864e5;
    if (days < 1) return 'Today';
    if (days < 7) return 'This week';
    if (d.getFullYear() === now.getFullYear() || days < 200) return d.getMonth() === now.getMonth() && days < 40 ? 'This month' : d.toLocaleDateString('en-GB', { month: 'long' });
    return String(d.getFullYear());
  }
  const inPeriods = (rows, row, list) => {
    const parts = [];
    for (const t of rows) { const p = period(t.last); if (parts.at(-1)?.[0] !== p) parts.push([p, []]); parts.at(-1)[1].push(t); }
    return parts.map(([p, ts]) => `<section class="f-when"><h2>${p}</h2>${list(ts.map(row).join(''))}</section>`).join('');
  };
  // a topic: who wrote last, what it is about, who else takes part
  function topicRow(t, shown) {
    const solved = isDone(t), others = (t.people || []).map((p) => p.name).filter((n) => n !== t.lastBy).slice(0, 3), n = t.n - 1;
    return `<li><a class="topic" href="forum/?c=${t.channelId}&t=${encodeURIComponent(t.t)}">
      ${face(t.lastBy)}
      <div class="t-say"><h3>${phrase(nameOf(t.t))}</h3><p>${esc(words(t.excerpt))}</p></div>
      <small><span>${esc(t.lastBy)}, ${rel(t.last)}</span>${shown ? '' : `<span>${esc(room(t.chan)[0])}</span>`}${solved ? `<span class="t-done">${icon('circle-check')}Resolved</span>` : ''}
        <span class="t-n">${others.map(face).join('')}${n ? `${n} repl${n === 1 ? 'y' : 'ies'}` : 'No reply yet'}</span></small>
    </a></li>`;
  }
  const author = (a) => (a && a.length < 40 && !/^#|[.:]$/.test(a) ? a.replace(/\\/g, '') : ''); // the announcements don't always name one
  // an edit: the page, what was done, and by whom; its discussion, if there is one
  const editRow = (t) => `<li class="f-edit"><a href="${esc(pageUrl(t.t))}"><b>${phrase(nameOf(t.t))}</b></a><p>${esc(words(t.edit?.summary || t.excerpt))}</p>
      <small><span>${esc([author(t.edit?.author), rel(t.last)].filter(Boolean).join(', '))}</span>${t.n > 1 ? `<a href="forum/?c=${t.channelId}&t=${encodeURIComponent(t.t)}">${icon('messages-square')}${t.n} messages</a>` : ''}</small></li>`;

  let shown = 40;
  async function listView(chId, q, sort) {
    const c = CHANNELS.find((x) => x.id === chId), byId = new Map(CHANNELS.map((x) => [x.id, x]));
    const from = c ? [c] : q ? CHANNELS : CHANNELS.filter((x) => !isEdit(x));
    let rows = (await Promise.all(from.map(async (x) => (await F.topics(x.id)).map((t) => ({ ...t, channelId: x.id, chan: byId.get(x.id) }))))).flat();
    const edits = isEdit(c), ql = q?.toLowerCase();
    if (q) rows = rows.filter((t) => t.t.toLowerCase().includes(ql) || (t.excerpt || '').toLowerCase().includes(ql));
    if (sort === 'open') rows = rows.filter((t) => t.n === 1 && !isDone(t));
    if (sort === 'kept') rows = rows.filter((t) => markOf('topic', `${t.channelId}/${t.t}`).kept);
    rows.sort(sort === 'most' ? (a, b) => b.n - a.n || b.last - a.last : (a, b) => b.last - a.last);
    const now = rows.slice(0, shown), all = (html) => `<ul class="topics">${html}</ul>`, log = (html) => `<ul class="f-edits">${html}</ul>`;
    const link = (k) => { const p = new URLSearchParams({ ...(c && { c: chId }), ...(q && { q }), ...(k !== 'new' && { sort: k }) }); return `forum/${p.size ? `?${p}` : ''}`; };
    main.innerHTML = `<header class="f-list-head"><h2>${esc(q ? `“${q}”` : c ? room(c)[0] : 'Everything')}</h2>
        ${edits ? '' : `<nav class="f-sort" aria-label="Order">${Object.entries(SORTS).filter(([k]) => k !== 'kept' || k === sort || marked('topic').some(([, m]) => m.kept)).map(([k, label]) => `<a href="${esc(link(k))}"${k === sort ? ' aria-current="true"' : ''}>${label}</a>`).join('')}</nav>`}</header>`
      + (!rows.length ? `<div class="f-empty"><p>${q ? `No topic matches “${esc(q)}”.` : sort === 'kept' ? 'Press and hold a topic, then choose Keep.' : 'Nothing here. Every question has an answer.'}</p>${q ? `<button class="tbtn" data-act="new" data-topic="${esc(q)}"><span>Start this topic</span></button>` : ''}</div>`
        : edits ? inPeriods(now, editRow, log) : sort === 'most' ? all(now.map((t) => topicRow(t, c)).join('')) : inPeriods(now, (t) => topicRow(t, c), all))
      + (rows.length > shown ? '<p class="f-more"><button class="tbtn" type="button" data-act="more"><span>Show more</span></button></p>' : '');
    icons();
  }
  let composer;
  function composerHTML(chId, topic, isNew) {
    if (!F.auth.get()) {
      return `<div class="f-join"><p>${isNew ? 'Sign in with your nForum account to start a topic.' : 'Sign in with your nForum account to reply.'}</p><button class="tbtn primary" type="button" data-act="signin"><span>Sign in</span></button></div>`;
    }
    const chOpts = CHANNELS.filter((c) => c.name !== 'Latest Changes').map((c) => `<option value="${c.id}" ${c.id === chId ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    return `<form class="compose" id="compose">
      ${isNew ? `<div class="c-row"><select id="c-ch" aria-label="Channel">${chOpts}</select><input id="c-topic" placeholder="Topic title" value="${esc(topic || '')}" required></div>` : ''}
      <div class="c-editor" id="c-editor"></div>
      <div class="c-foot"><span class="c-hint">Markdown. Math: <code>$$x^2$$</code> inline, <code>\`\`\`math</code> blocks. Link pages with <code>[[name]]</code>.</span>
        <button class="tbtn primary" type="submit"><span>${isNew ? 'Post topic' : 'Reply'}</span></button></div>
    </form>`;
  }
  async function mountComposer(chId, topic, isNew) {
    const host = $('#c-editor');
    if (!host) return;
    const { createSourceEditor } = await import('../../ui/codemirror.js'); // the editor is large: only for who writes
    if (!host.isConnected) return;
    composer = createSourceEditor({ parent: host, compact: true, placeholder: isNew ? 'What would you like to discuss?' : 'Write a reply…', onSave: () => $('#compose').requestSubmit() });
    $('#compose').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = composer.state.doc.toString().trim()
        .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, n, t) => `[${t || n}](https://ncatlab.org/nlab/show/${encodeURIComponent(n.trim()).replace(/%20/g, '+')})`);
      const ch = isNew ? +$('#c-ch').value : chId;
      const tp = isNew ? $('#c-topic').value.trim() : topic;
      if (!text || !tp) return;
      const btn = e.submitter;
      btn.disabled = true;
      try {
        await F.post(ch, tp, text);
        go({ c: ch, t: tp }, !isNew);
      } catch (err) {
        ask({ title: 'Your message was not posted', text: `${err.message}. It is still in the box, so you can try again.`, yes: 'All right', no: '' });
        btn.disabled = false;
      }
    });
  }

  /* ---------- reactions, and what else can be done with a message or a topic ---------- */
  let MSGS = new Map();
  const glyph = (code) => code.split('-').map((h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; } }).join('') + (code === '2764' ? '\ufe0f' : '');
  const isMine = (r) => { const id = F.auth.get()?.id; return id != null && (r.user_id ?? r.user?.id) === id; };
  function reactsHTML(m) {
    const by = new Map();
    for (const r of m.reactions || []) { const x = by.get(r.emoji_code) || { code: r.emoji_code, name: r.emoji_name, n: 0 }; x.n += 1; x.mine ||= isMine(r); by.set(r.emoji_code, x); }
    return [...by.values()].map((r) => `<button type="button" class="react hold-no" data-act="react" data-code="${esc(r.code)}" data-name="${esc(r.name)}" aria-pressed="${!!r.mine}">${glyph(r.code)}<span>${r.n}</span></button>`).join('');
  }
  async function react(m, code, name) {
    if (!F.auth.get()) { openSignIn(); return; }
    const id = F.auth.get().id, was = (m.reactions || []).some((r) => r.emoji_code === code && isMine(r)), before = m.reactions || [];
    const draw = () => { const el = $(`#m${m.id} .reacts`); if (el) el.innerHTML = reactsHTML(m); };
    m.reactions = was ? before.filter((r) => !(r.emoji_code === code && isMine(r))) : [...before, { emoji_code: code, emoji_name: name, user_id: id }];
    draw();
    if (!was) $(`#m${m.id} .react[data-code="${code}"]`)?.animate({ scale: ['.4', '1.25', '1'] }, { duration: 420, easing: 'cubic-bezier(.2, 1.2, .3, 1)' });
    try { await F.react(m.id, code, name, !was); } catch (err) { m.reactions = before; draw(); toast(`The forum did not take it: ${err.message}`); }
  }
  const copy = (text) => navigator.clipboard.writeText(text).then(() => toast('Link copied'), () => toast('The link could not be copied'));
  function reply(m) {
    if (!composer || !$('#compose')) { openSignIn(); return; }
    if (m) {
      const d = document.createElement('div'); d.innerHTML = m.content; d.querySelectorAll('blockquote').forEach((q) => q.remove());
      const said = d.textContent.replace(/\s+/g, ' ').trim(), quote = `> **${m.sender_full_name}**: ${said.length > 280 ? `${said.slice(0, 280)}…` : said}\n\n`, end = composer.state.doc.length;
      composer.dispatch({ changes: { from: end, insert: (end ? '\n\n' : '') + quote } });
      composer.dispatch({ selection: { anchor: composer.state.doc.length } });
    }
    $('#compose').scrollIntoView({ block: 'center', behavior: 'smooth' });
    composer.focus();
  }
  function msgSheet(el, at) {
    const m = MSGS.get(+el.dataset.id);
    if (!m) return;
    const url = new URL(`${location.pathname}${location.search}#m${m.id}`, location.href).href;
    sheet(at, { emoji: F.REACTIONS.map(([sign, code, name, label]) => [sign, () => react(m, code, name), (m.reactions || []).some((r) => r.emoji_code === code && isMine(r)), label]),
      actions: [...(isEdit(CHANNELS.find((c) => c.id === +params().get('c'))) ? [] : [['reply', 'Reply', () => reply(m)]]), ['link', 'Copy link', () => copy(url)]] });
  }
  const topicOf = (el) => { const p = new URL(el.href).searchParams; return { c: p.get('c'), t: p.get('t') }; };
  function keep(el) {
    const { c, t } = topicOf(el), key = `${c}/${t}`, kept = !markOf('topic', key).kept;
    mark('topic', key, { kept });
    toast(kept ? 'Kept. You find it above the list.' : 'No longer kept');
    route({ scroll: false });
  }
  function topicSheet(el, at) {
    const { c, t } = topicOf(el), kept = markOf('topic', `${c}/${t}`).kept, about = CHANNELS.find((x) => x.id === +c)?.name === 'nLab';
    sheet(at, { label: 'This topic', actions: [['bookmark', kept ? 'No longer keep' : 'Keep', () => keep(el)], ...(about ? [['book-open', 'Open the nLab page', () => leave(pageUrl(t))]] : []), ['link', 'Copy link', () => copy(el.href)]] });
  }
  onHold(main, '.topic', topicSheet);
  onHold(main, '.msg', msgSheet);

  /* ---------- the keyboard ---------- */
  const things = () => [...main.querySelectorAll('.topic, .msg, .f-edit > a')], current = () => document.activeElement?.closest?.('.topic, .msg, .f-edit > a');
  const move = (by) => {
    const all = things(), now = all.indexOf(current());
    const next = now >= 0 ? all[now + by] : all.find((el) => el.getBoundingClientRect().top > 80);
    if (!next) return false;
    next.focus({ preventScroll: true, focusVisible: true });
    next.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  const beside = (el) => { const r = (el.querySelector('.msg-content, .t-say') || el).getBoundingClientRect(); return { x: r.left + 60, y: Math.max(120, r.top + 24) }; };
  const back = () => { if (!params().has('t') && !params().has('new')) return false; const c = params().get('c'); go(c ? { c } : null); };
  const FORUM_KEYS = [['Moving', [['j', 'Next'], ['k', 'Previous'], ['enter', 'Open it'], ['u', 'Back to the list'], ['/', 'Search']]],
    ['Talking', [['e', 'React'], ['r', 'Reply'], ['s', 'Keep a topic'], ['n', 'New topic'], ['?', 'These shortcuts']]]];
  const listKeys = () => showKeys('Shortcuts', FORUM_KEYS);
  onKeys({ j: () => move(1), k: () => move(-1), '/': () => { $('#f-q').focus(); }, n: () => $('#f-new').click(), u: back, '?': listKeys,
    e: () => { const el = current(); if (!el) return false; if (el.matches('.msg')) msgSheet(el, beside(el)); else if (el.matches('.topic')) topicSheet(el, beside(el)); },
    r: () => (params().has('t') ? reply(MSGS.get(+current()?.dataset.id)) : false), s: () => { const el = current(); if (!el?.matches('.topic')) return false; keep(el); } }, { when: here });

  async function threadView(chId, topic) {
    const c = CHANNELS.find((x) => x.id === chId);
    const msgs = await F.thread(chId, topic);
    MSGS = new Map(msgs.map((m) => [m.id, m]));
    let prev = null;
    const body = msgs.map((m) => {
      const grouped = prev && prev.sender_id === m.sender_id && m.timestamp - prev.timestamp < 600;
      prev = m;
      return `<article class="msg${grouped ? ' grouped' : ''}" id="m${m.id}" data-id="${m.id}" tabindex="-1">
        ${grouped ? '' : `${face(m.sender_full_name)}<header><b>${esc(m.sender_full_name)}</b><time datetime="${new Date(m.timestamp * 1000).toISOString()}" title="${new Date(m.timestamp * 1000).toLocaleString()}">${rel(m.timestamp)}</time></header>`}
        <div class="msg-content">${messageHTML(m.content)}</div>
        <button type="button" class="msg-more hold-no" data-act="sheet" aria-label="React or reply"><i data-lucide="smile-plus"></i></button>
        <div class="reacts">${reactsHTML(m)}</div>
      </article>`;
    }).join('');
    const isEdits = isEdit(c), voices = new Map();
    msgs.forEach((m) => voices.set(m.sender_full_name, (voices.get(m.sender_full_name) || 0) + 1));
    setHead(nameOf(topic), room(c)[0], isEdits || c?.name === 'nLab' ? pageUrl(topic) : '');
    main.innerHTML = `${msgs.length > 1 ? `<aside class="f-about"><h2>${msgs.length} messages</h2>
        <ul>${[...voices].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, k]) => `<li>${face(n)}<span>${esc(n)}</span><em>${k}</em></li>`).join('')}</ul>
        <p>Started ${rel(msgs[0].timestamp)}<br>Last message ${rel(msgs.at(-1).timestamp)}</p>
        ${msgs.length > 3 ? `<button class="tbtn" type="button" data-act="last">${icon('corner-down-right')}<span>Newest message</span></button>` : ''}</aside>` : ''}
      <div class="msgs">${body || '<p class="f-empty">No messages in this snapshot.</p>'}</div>
      ${isEdits ? '' : composerHTML(chId, topic, false)}`;
    icons();
    mountComposer(chId, topic, false);
    const h = location.hash && document.getElementById(location.hash.slice(1));
    if (h) h.scrollIntoView({ block: 'center' });
  }

  function newTopicView(chId, topic) {
    setHead('New topic', 'Start a discussion');
    main.innerHTML = `${composerHTML(chId ?? CHANNELS.find((c) => c.name === 'nLab')?.id, topic, true)}`;
    icons();
    mountComposer(chId, topic, true);
  }

  // the header: the forum itself with its search, or one topic
  function setHead(title = 'Forum', note = 'Questions, corrections and new results', page = '') {
    $('.f-head .title').innerHTML = phrase(title); $('.f-head .f-sub').textContent = note;
    const one = title !== 'Forum';
    view.classList.toggle('is-topic', one);
    $('#f-page').hidden = !page; if (page) $('#f-page').href = page;
    refreshSky?.();
  }

  /* ---------- router ---------- */
  let asked = 0;
  async function route({ scroll = true } = {}) {
    const mine = ++asked;
    const p = params();
    const c = p.has('c') ? +p.get('c') : null;
    const t = p.get('t');
    const q = p.get('q'), sort = SORTS[p.get('sort')] ? p.get('sort') : 'new';
    $('#f-q').value = q || '';
    document.title = t ? `${nameOf(t)} — nLab Forum` : 'Forum — nLab';
    try {
      await withPageLoading(t ? 'Loading discussion…' : 'Loading the forum…', async () => {
        await renderChannels(c);
        if (p.has('new')) newTopicView(c, p.get('new'));
        else if (t && c != null) await threadView(c, t);
        else { setHead(); await listView(c, q, sort); }
      });
    } catch (err) {
      main.innerHTML = `<div class="f-empty"><p>Could not load the forum (${esc(err.message)}).</p></div>`;
    }
    // choosing another room or order keeps the list where it is, under the header
    const top = $('.f-layout').getBoundingClientRect().top + scrollY - 90;
    if (scroll && mine === asked && here()) scrollTo({ top: t || p.has('new') ? 0 : Math.min(scrollY, top), behavior: 'instant' });
  }

  document.addEventListener('click', (e) => {
    if (!here()) return;
    const a = e.target.closest('a[href^="forum/"]');
    if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); shown = 40; history.pushState(null, '', a.getAttribute('href')); route(); return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'signin') openSignIn();
    else if (b.dataset.act === 'keys') listKeys();
    else if (b.dataset.act === 'sheet') { const r = b.getBoundingClientRect(); msgSheet(b.closest('.msg'), { x: r.left, y: r.top }); }
    else if (b.dataset.act === 'react') { const m = MSGS.get(+b.closest('.msg').dataset.id); react(m, b.dataset.code, b.dataset.name); }
    else if (b.dataset.act === 'more') { shown += 40; route({ scroll: false }); }
    else if (b.dataset.act === 'last') [...main.querySelectorAll('.msg')].at(-1)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    else if (b.dataset.act === 'signout') { F.signOut(); dispatchEvent(new CustomEvent('account-change')); }
    else if (b.dataset.act === 'new') {
      const q = { new: b.dataset.topic || '' };
      if (b.dataset.ch) q.c = b.dataset.ch;
      go(q);
    }
  });
  $('#f-new').addEventListener('click', () => { const c = params().get('c'); go({ new: '', ...(c && { c }) }); });
  let qt;
  $('#f-q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => go(e.target.value.trim() ? { q: e.target.value.trim() } : null, false), 250); });
  addEventListener('popstate', () => { if (here()) route(); });

  function enter() { renderAccount(); route({ scroll: false }); }
  return { enter };
}
