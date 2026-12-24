// Forum: a custom front end for the nForum (Zulip), in the site's own design.
import { icons } from '../../ui/app.js';
import { withPageLoading } from '../../ui/page-loading.js';
import { sky } from '../../ui/sky.js';
import 'katex/dist/katex.min.css';
import { FORUM, esc, clean, pageUrl } from '../../core/nlab.js';
import { phrase } from '../../core/tex.js';
import * as F from '../../core/forum-data.js';
import { createSourceEditor } from '../../ui/codemirror.js';
import { openForumSignIn } from '../../ui/account.js';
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

  const CH_NOTE = {
    'Latest Changes': 'Automatic announcements of every nLab edit, with the author’s summary.',
    nLab: 'Discussion of individual nLab pages.',
    'Mathematics, Physics & Philosophy': 'Questions and discussion beyond any single page.',
    'nLab General Discussions': 'The nLab as a project: policies, conventions, plans.',
    'nLab Technical Matters': 'Software, rendering, servers and bugs.',
    'n-Forum': 'About the forum itself.',
    'Preprints & Publications': 'New papers relevant to the nLab.',
  };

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
  const nameOf = (t) => t.replace(/^\s*✔\s*/, ''); // the mark of a resolved topic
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
    const snapCh = F.isLive() ? [] : CHANNELS;
    const count = (c) => (c.topics ? c.topics.length : '');
    const tab = (href, label, n, on) => `<a href="${href}"${on ? ' aria-current="page"' : ''}><span>${esc(label)}</span><em>${n}</em></a>`;
    $('#f-channels').innerHTML = tab('forum/', 'All discussions', '', activeId == null) + CHANNELS.map((c) => tab(`forum/?c=${c.id}`, c.name, count(c), activeId === c.id)).join('');
    const on = $('#f-channels [aria-current]'), row = $('#f-channels');
    if (on && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - row.offsetLeft - 20;
    return snapCh;
  }

  /* ---------- views ---------- */
  function topicRow(t, chId, chName) {
    const solved = nameOf(t.t) !== t.t;
    return `<li><a class="topic" href="forum/?c=${chId}&t=${encodeURIComponent(t.t)}">
      <h3>${phrase(nameOf(t.t))}</h3>
      <p>${esc(words(t.excerpt))}</p>
      <small>${[chName, `${t.n} message${t.n === 1 ? '' : 's'}`, `${t.lastBy}, ${rel(t.last)}`, solved ? 'Resolved' : ''].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')}</small>
    </a></li>`;
  }

  async function listView(chId, q) {
    let rows, title, note;
    if (q) {
      const all = await F.allTopics();
      const ql = q.toLowerCase();
      rows = all.filter((t) => t.t.toLowerCase().includes(ql) || (t.excerpt || '').toLowerCase().includes(ql)).slice(0, 80);
      title = `Topics matching “${q}”`;
      note = `${rows.length} found${rows.length === 80 ? ' (showing 80)' : ''}`;
      main.innerHTML = head(title, note) + (rows.length ? `<ul class="topics">${rows.map((t) => topicRow(t, t.channelId, t.channel)).join('')}</ul>`
        : `<div class="f-empty"><p>No topic matches “${esc(q)}”.</p><button class="tbtn" data-act="new" data-topic="${esc(q)}"><span>Start this topic</span></button></div>`);
    } else if (chId == null) {
      const all = F.isLive() ? [] : (await F.allTopics()).filter((t) => t.channel !== 'Latest Changes');
      all.sort((a, b) => b.last - a.last);
            if (F.isLive()) {
        const lists = await Promise.all(CHANNELS.filter((c) => c.name !== 'Latest Changes').map(async (c) => (await F.topics(c.id)).map((t) => ({ ...t, channel: c.name, channelId: c.id }))));
        all.push(...lists.flat().sort((a, b) => b.last - a.last));
      }
      main.innerHTML = `<ul class="topics">${all.slice(0, 60).map((t) => topicRow(t, t.channelId, t.channel)).join('')}</ul>`;
    } else {
      const c = CHANNELS.find((x) => x.id === chId);
      const list = await F.topics(chId);
      main.innerHTML = head(c?.name || 'Channel', CH_NOTE[c?.name] || c?.description || '')
        + `<ul class="topics">${list.slice(0, 150).map((t) => topicRow(t, chId)).join('')}</ul>`;
    }
    icons();
  }
  const head = (title, note) => `<header class="f-list-head"><h2>${esc(title)}</h2>${note ? `<p>${esc(note)}</p>` : ''}</header>`;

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
  function mountComposer(chId, topic, isNew) {
    const host = $('#c-editor');
    if (!host) return;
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
        alert(`Could not post: ${err.message}`);
        btn.disabled = false;
      }
    });
  }

  async function threadView(chId, topic) {
    const c = CHANNELS.find((x) => x.id === chId);
    const msgs = await F.thread(chId, topic);
    let prev = null;
    const body = msgs.map((m) => {
      const grouped = prev && prev.sender_id === m.sender_id && m.timestamp - prev.timestamp < 600;
      prev = m;
      const reacts = Object.values((m.reactions || []).reduce((acc, r) => {
        (acc[r.emoji_code] ??= { code: r.emoji_code, n: 0 }).n++;
        return acc;
      }, {})).map((r) => `<span class="react">${r.code.split('-').map((h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; } }).join('')} ${r.n}</span>`).join('');
      return `<article class="msg${grouped ? ' grouped' : ''}" id="m${m.id}">
        ${grouped ? '' : `<header><b>${esc(m.sender_full_name)}</b><time datetime="${new Date(m.timestamp * 1000).toISOString()}" title="${new Date(m.timestamp * 1000).toLocaleString()}">${rel(m.timestamp)}</time></header>`}
        <div class="msg-content">${messageHTML(m.content)}</div>
        ${reacts ? `<div class="reacts">${reacts}</div>` : ''}
      </article>`;
    }).join('');
    const isEdits = c?.name === 'Latest Changes';
    setHead(nameOf(topic), `${c?.name || 'Forum'}, ${msgs.length} message${msgs.length === 1 ? '' : 's'}`, isEdits || c?.name === 'nLab' ? pageUrl(topic) : '');
    main.innerHTML = `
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
    const q = p.get('q');
    $('#f-q').value = q || '';
    document.title = t ? `${nameOf(t)} — nLab Forum` : 'Forum — nLab';
    try {
      await withPageLoading(t ? 'Loading discussion…' : 'Loading the forum…', async () => {
        await renderChannels(c);
        if (p.has('new')) newTopicView(c, p.get('new'));
        else if (t && c != null) await threadView(c, t);
        else { setHead(); await listView(c, q); }
      });
    } catch (err) {
      main.innerHTML = `<div class="f-empty"><p>Could not load the forum (${esc(err.message)}).</p></div>`;
    }
    if (scroll && mine === asked && here()) scrollTo({ top: 0, behavior: 'instant' });
  }

  document.addEventListener('click', (e) => {
    if (!here()) return;
    const a = e.target.closest('a[href^="forum/"]');
    if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); history.pushState(null, '', a.getAttribute('href')); route(); return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'signin') openSignIn();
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
