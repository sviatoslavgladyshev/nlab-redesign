// Forum header: "from the correspondence". The latest words from the discussion channels, one at a
// time, set as a quotation with its author, thread and date; the next one fades in every few seconds.
// Hovering or focusing holds the current quotation; the arrows step through them by hand; the
// quotation links to its thread. With reduced motion nothing advances on its own.

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ago = (ts) => {
  const d = Date.now() / 1000 - ts;
  if (d < 3600) return `${Math.max(1, Math.round(d / 60))} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  if (d < 86400 * 14) return `${Math.round(d / 86400)} d ago`;
  return new Date(ts * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

export async function correspondence(host, { count = 18, every = 5500 } = {}) {
  if (!host) return;
  const idx = await fetch('snapshot/forum/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const items = (idx?.channels || [])
    .filter((c) => c.name !== 'Latest Changes')
    .flatMap((c) => c.topics.map((t) => ({ ...t, ch: c.id, channel: c.name })))
    .filter((t) => t.excerpt && t.excerpt.length > 40 && !/bot$/i.test(t.lastBy || '') && !/^(spam|apparent spam)/i.test(t.t))
    .sort((a, b) => b.last - a.last)
    .slice(0, count);
  if (!items.length) { host.remove(); return; }

  host.innerHTML = `
    <figure class="corr" aria-roledescription="carousel" aria-label="Latest from the discussion">
      <p class="corr-head"><span>From the discussion</span><span class="corr-count" aria-hidden="true"></span></p>
      <div class="corr-stage" aria-live="polite"></div>
      <div class="corr-foot">
        <span class="corr-progress" aria-hidden="true"><i></i></span>
        <button type="button" class="corr-btn" data-step="-1" aria-label="Previous quotation">‹</button>
        <button type="button" class="corr-btn" data-step="1" aria-label="Next quotation">›</button>
      </div>
    </figure>`;
  const fig = host.querySelector('.corr'), stage = fig.querySelector('.corr-stage');
  const count$ = fig.querySelector('.corr-count'), bar = fig.querySelector('.corr-progress i');

  const quote = (t) => {
    const raw = t.excerpt.replace(/^#\d+\s+/, ''); // forum replies start with their number (#2 …)
    const text = raw.length > 210 ? `${raw.slice(0, 200).replace(/\s+\S*$/, '')} …` : raw;
    return `<a class="corr-q" href="forum/?c=${t.ch}&t=${encodeURIComponent(t.t)}">
      <blockquote><p>${esc(text)}</p></blockquote>
      <p class="corr-by"><b>${esc(t.lastBy || 'anonymous')}</b> in <cite>${esc(t.t)}</cite><span>${esc(t.channel)} · ${esc(ago(t.last))}</span></p></a>`;
  };

  // One quotation on the stage at a time: the old one fades out first, then the new one fades in,
  // so two texts are never visible on top of each other (also when the arrows are pressed quickly).
  const slide = document.createElement('div');
  slide.className = 'corr-slide';
  stage.append(slide);
  let i = 0, timer = 0, held = false, swap = 0, token = 0;
  const OUT = reduce ? 0 : 280;
  const show = (n, first = false) => {
    i = (n + items.length) % items.length;
    count$.textContent = `${i + 1} / ${items.length}`;
    const my = ++token;
    clearTimeout(swap);
    slide.classList.remove('is-in');
    swap = setTimeout(() => {
      if (my !== token) return;
      slide.innerHTML = quote(items[i]);
      requestAnimationFrame(() => { if (my === token) slide.classList.add('is-in'); });
    }, first ? 0 : OUT);
    restart();
  };
  const restart = () => {
    clearTimeout(timer);
    bar.style.transition = 'none'; bar.style.transform = 'scaleX(0)';
    if (reduce || held || items.length < 2) return;
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = `transform ${every}ms linear`; bar.style.transform = 'scaleX(1)'; }));
    timer = setTimeout(() => show(i + 1), every);
  };
  const hold = (on) => { held = on; fig.classList.toggle('is-held', on); restart(); };

  fig.addEventListener('click', (e) => { const b = e.target.closest('[data-step]'); if (b) show(i + +b.dataset.step); });
  fig.addEventListener('pointerenter', () => hold(true));
  fig.addEventListener('pointerleave', () => hold(false));
  fig.addEventListener('focusin', () => hold(true));
  fig.addEventListener('focusout', (e) => { if (!fig.contains(e.relatedTarget)) hold(false); });
  document.addEventListener('visibilitychange', () => (document.hidden ? clearTimeout(timer) : restart()));
  show(0, true);
}
