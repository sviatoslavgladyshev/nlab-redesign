// <nlab-chart kind="column"><table>…</table></nlab-chart>: a table drawn as a chart.
// The first column names the rows, every other column is a series. The table stays inside
// for search engines and screen readers, and the button in the corner shows it.
//
// With data-hold the chart stands empty until play(): then its columns rise, its line is drawn. An article plays it when
// it is scrolled into view (hold), a book when its page has landed (pages/library/book.js). Without it nothing moves.
import { esc } from '../core/nlab.js';

const LABEL = 13, GAP = 2;
const pen = document.createElement('canvas').getContext('2d');
const wide = (text) => { pen.font = `${LABEL}px "Geist Variable", Geist, sans-serif`; return pen.measureText(text).width; };
const fit = (text, room) => {
  if (wide(text) <= room) return text;
  let t = text;
  while (t.length > 1 && wide(`${t}…`) > room) t = t.slice(0, -1);
  return `${t.trim()}…`;
};
const color = (i) => `var(--chart-${(i % 8) + 1})`;

// "1,284", "3,5", "45 %", "−2" → a number, or null
export function number(text) {
  let t = String(text).replace(/[\s\u00a0%$€£]/g, '').replace(/[−–]/g, '-');
  t = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  return t && Number.isFinite(+t) ? +t : null;
}
const show = (n) => (Math.abs(n) >= 1e6 ? Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n) : n.toLocaleString('en', { maximumFractionDigits: Math.abs(n) < 1 ? 4 : 2 }));

function scale(values, zero, count = 4, whole = false) {
  let min = Math.min(...values), max = Math.max(...values);
  if (zero || (min > 0 && min < max / 2)) { min = Math.min(0, min); max = Math.max(0, max); }
  if (min === max) { if (max) min = Math.min(0, max), max = Math.max(0, max); else max = 1; }
  const rough = (max - min) / count, ten = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max([1, 2, 2.5, 5, 10].find((k) => k * ten >= rough) * ten, whole ? 1 : 0);
  const lo = Math.floor(min / step + 1e-9) * step, hi = Math.ceil(max / step - 1e-9) * step;
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => +(lo + i * step).toPrecision(12));
  return { lo, hi, ticks };
}

// a bar with its far end rounded and its foot square
function bar(x, y, w, h, side) {
  const r = Math.min(4, w / 2, h / 2);
  const d = {
    up: `M${x},${y + h}V${y + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${y + h}z`,
    down: `M${x},${y}V${y + h - r}q0,${r} ${r},${r}h${w - 2 * r}q${r},0 ${r},${-r}V${y}z`,
    right: `M${x},${y}H${x + w - r}q${r},0 ${r},${r}v${h - 2 * r}q0,${r} ${-r},${r}H${x}z`,
    left: `M${x + w},${y}H${x + r}q${-r},0 ${-r},${r}v${h - 2 * r}q0,${r} ${r},${r}H${x + w}z`,
  }[side];
  return d;
}
const text = (x, y, t, anchor = 'middle', cls = '') => `<text x="${x}" y="${y}" text-anchor="${anchor}"${cls ? ` class="${cls}"` : ''}>${esc(t)}</text>`;
const mark = (i, x, y, r = 4.5) => [
  `<circle cx="${x}" cy="${y}" r="${r}"`, `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" rx="1.5"`,
  `<path d="M${x},${y - r * 1.2}l${r * 1.2},${r * 2.1}h${-r * 2.4}z"`, `<path d="M${x},${y - r * 1.35}l${r * 1.35},${r * 1.35}l${-r * 1.35},${r * 1.35}l${-r * 1.35},${-r * 1.35}z"`,
][i % 4] + ` fill="${color(i)}" class="nc-dot"/>`;

/* ----- each kind returns its drawing, its height and what is said at a point ----- */
function upright({ kind, names, series, head }, W) {
  const line = kind === 'line';
  const all = series.flatMap((s) => s.values).filter((v) => v !== null);
  const { lo, hi, ticks } = scale(all, !line);
  const left = Math.ceil(Math.max(...ticks.map((t) => wide(show(t))))) + 12;
  const top = 26, H = Math.round(Math.max(200, Math.min(300, W * .46))), right = W - (line ? 8 : 0);
  const y = (v) => top + (hi - v) / (hi - lo) * H;
  const band = (right - left) / (line ? Math.max(1, names.length - 1) : names.length);
  const x = (i) => (line ? (names.length === 1 ? (left + right) / 2 : left + 4 + i * (right - left - 8) / (names.length - 1)) : left + band * (i + .5));
  let out = ticks.map((t) => `<line x1="${left}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="${t === 0 ? 'nc-base' : 'nc-grid'}"/>${text(left - 10, y(t) + 4, show(t), 'end', 'nc-soft')}`).join('');
  // names that do not fit side by side: every second, third… of many, or shortened
  const need = Math.max(...names.map(wide)) + 12;
  const every = need > band && (names.length > 12 || names.every((n) => number(n) !== null) || line) ? Math.ceil(need / band) : 1;
  names.forEach((n, i) => {
    if (i % every) return;
    const half = wide(n) / 2, at = line ? Math.min(Math.max(x(i), left + half - 8), W - half) : x(i);
    out += text(at, top + H + 22, every > 1 || line ? n : fit(n, band - 6));
  });
  if (head) out += text((left + right) / 2, top + H + 44, fit(head, right - left), 'middle', 'nc-soft');
  if (series.length === 1 && series[0].name) out += text(0, 11, fit(series[0].name, W - 40), 'start', 'nc-soft');
  if (line) {
    series.forEach((s, k) => {
      let d = '', on = false;
      s.values.forEach((v, i) => { if (v === null) { on = false; return; } d += `${on ? 'L' : 'M'}${x(i)},${y(v)}`; on = true; });
      out += `<path d="${d}" stroke="${color(k)}" class="nc-line" pathLength="1"/>`;
      s.values.forEach((v, i) => { if (v !== null && (names.length <= 12 || i === names.length - 1)) out += `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${color(k)}" class="nc-dot"/>`; });
    });
  } else {
    const w = Math.max(1, Math.min(series.length === 1 ? 40 : 24, (band * .72 - GAP * (series.length - 1)) / series.length));
    const whole = w * series.length + GAP * (series.length - 1);
    names.forEach((_, i) => series.forEach((s, k) => {
      const v = s.values[i];
      if (v === null) return;
      const bx = x(i) - whole / 2 + k * (w + GAP), y0 = y(0), y1 = y(v);
      out += `<path d="${bar(bx, Math.min(y0, y1), w, Math.abs(y1 - y0), v < 0 ? 'down' : 'up')}" fill="${color(k)}" data-i="${i}" class="nc-up" style="--i:${i};transform-origin:0 ${y0}px"/>`;
      if (series.length === 1 && wide(show(v)) < band - 4) out += text(bx + w / 2, v < 0 ? y1 + 16 : y1 - 7, show(v), 'middle', 'nc-value');
    }));
  }
  const at = (px, py) => {
    if (py < top - 20 || py > top + H + 30) return null;
    const i = line ? Math.round((px - left - 4) / Math.max(1, (right - left - 8) / Math.max(1, names.length - 1))) : Math.floor((px - left) / band);
    if (!names[i] && names[i] !== '') return null;
    return { key: i, x: x(i), y: Math.min(...series.map((s) => (s.values[i] === null ? top + H : y(s.values[i])))), title: names[i], rows: series.map((s, k) => [k, s.name, s.values[i]]),
      over: line ? `<line x1="${x(i)}" x2="${x(i)}" y1="${top}" y2="${top + H}" class="nc-cross"/>${series.map((s, k) => (s.values[i] === null ? '' : `<circle cx="${x(i)}" cy="${y(s.values[i])}" r="5" fill="${color(k)}" class="nc-dot"/>`)).join('')}` : '' };
  };
  return { out, height: top + H + (head ? 52 : 30), at };
}

function sideways({ names, series }, W) {
  const { lo, hi } = scale(series.flatMap((s) => s.values).filter((v) => v !== null), true);
  const left = Math.min(W * .4, Math.ceil(Math.max(...names.map(wide))) + 14);
  const over = Math.max(...series.flatMap((s) => s.values.map((v) => (v === null ? 0 : wide(show(v)))))) + 10;
  const start = left + (lo < 0 ? over : 0), x = (v) => start + (v - lo) / (hi - lo) * (W - over - start);
  const w = series.length === 1 ? 24 : 16, group = w * series.length + GAP * (series.length - 1), step = group + (series.length === 1 ? 16 : 22);
  const top = series.length === 1 && series[0].name ? 30 : 6;
  let out = series.length === 1 && series[0].name ? text(0, 11, fit(series[0].name, W - 40), 'start', 'nc-soft') : '';
  names.forEach((n, i) => {
    const y0 = top + i * step;
    out += text(left - 14, y0 + group / 2 + 4.5, fit(n, left - 14), 'end');
    series.forEach((s, k) => {
      const v = s.values[i];
      if (v === null) return;
      const a = Math.min(x(0), x(v)), b = Math.max(x(0), x(v));
      out += `<path d="${bar(a, y0 + k * (w + GAP), b - a, w, v < 0 ? 'left' : 'right')}" fill="${color(k)}" data-i="${i}" class="nc-out" style="--i:${i};transform-origin:${x(0)}px 0"/>${text(v < 0 ? a - 7 : b + 7, y0 + k * (w + GAP) + w / 2 + 4.5, show(v), v < 0 ? 'end' : 'start', 'nc-value')}`;
    });
  });
  const height = top + names.length * step - (step - group) + 6;
  out += `<line x1="${x(0)}" x2="${x(0)}" y1="${top - 5}" y2="${height - 1}" class="nc-base"/>`;
  const at = (px, py) => {
    const i = Math.floor((py - top + (step - group) / 2) / step);
    return names[i] === undefined ? null : { key: i, x: Math.max(...series.map((s) => x(s.values[i] ?? 0))) / 2 + left / 2, y: top + i * step, title: names[i], rows: series.map((s, k) => [k, s.name, s.values[i]]) };
  };
  return { out, height, at };
}

function points({ names, series, head }, W) {
  const dots = series.flatMap((s, k) => s.values.map((v, i) => ({ k, i, a: number(names[i]), v }))).filter((d) => d.v !== null && d.a !== null);
  if (!dots.length) return null;
  const years = dots.every((d) => Number.isInteger(d.a) && d.a > 1000 && d.a < 2200);
  const X = scale(dots.map((d) => d.a), false, W < 480 ? 3 : 6, dots.every((d) => Number.isInteger(d.a))), Y = scale(dots.map((d) => d.v), false);
  const left = Math.ceil(Math.max(...Y.ticks.map((t) => wide(show(t))))) + 12, top = 26, H = Math.round(Math.max(220, Math.min(340, W * .52))), right = W - 14;
  const x = (v) => left + 6 + (v - X.lo) / (X.hi - X.lo) * (right - left - 6), y = (v) => top + (Y.hi - v) / (Y.hi - Y.lo) * H;
  let out = Y.ticks.map((t) => `<line x1="${left}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="${t === Y.lo ? 'nc-base' : 'nc-grid'}"/>${text(left - 10, y(t) + 4, show(t), 'end', 'nc-soft')}`).join('')
    + X.ticks.map((t) => text(x(t), top + H + 22, years ? String(t) : show(t), 'middle', 'nc-soft')).join('');
  if (head) out += text((left + right) / 2, top + H + 44, fit(head, right - left), 'middle', 'nc-soft');
  if (series.length === 1 && series[0].name) out += text(0, 11, fit(series[0].name, W - 40), 'start', 'nc-soft');
  out += dots.map((d) => mark(d.k, x(d.a), y(d.v))).join('');
  const at = (px, py) => {
    const near = dots.map((d) => [Math.hypot(x(d.a) - px, y(d.v) - py), d]).sort((p, q) => p[0] - q[0])[0];
    if (near[0] > 36) return null;
    const d = near[1];
    return { key: `${d.k}/${d.i}`, x: x(d.a), y: y(d.v), title: [head, names[d.i]].filter(Boolean).join(' '), rows: [[d.k, series[d.k].name, d.v]], over: mark(d.k, x(d.a), y(d.v), 6.5) };
  };
  return { out, height: top + H + (head ? 52 : 30), at };
}

function pie({ names, series }, W) {
  let parts = names.map((n, i) => ({ name: n, v: series[0].values[i] })).filter((p) => p.v > 0);
  if (!parts.length) return null;
  if (parts.length > 8) { // small parts share one slice: colours are never used twice
    const big = new Set([...parts].sort((a, b) => b.v - a.v).slice(0, 7));
    parts = [...parts.filter((p) => big.has(p)), { name: 'Other', v: parts.filter((p) => !big.has(p)).reduce((n, p) => n + p.v, 0) }];
  }
  const sum = parts.reduce((n, p) => n + p.v, 0);
  const R = Math.min(120, W * .3), cx = W / 2, cy = R + 6;
  const point = (a, r = R) => `${cx + Math.sin(a) * r},${cy - Math.cos(a) * r}`;
  let a = 0;
  parts.forEach((p) => { p.from = a; a += p.v / sum * 2 * Math.PI; p.to = a; });
  const slice = (p, k, r = R) => (parts.length === 1 ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color(k)}"/>`
    : `<path d="M${cx},${cy}L${point(p.from, r)}A${r},${r} 0 ${p.to - p.from > Math.PI ? 1 : 0} 1 ${point(p.to, r)}z" fill="${color(k)}" class="nc-slice"/>`);
  const share = (p) => `${show(Math.round(p.v / sum * 1000) / 10)}%`;
  const at = (px, py) => {
    const d = Math.hypot(px - cx, py - cy);
    if (d > R) return null;
    const angle = (Math.atan2(px - cx, cy - py) + 2 * Math.PI) % (2 * Math.PI), k = parts.findIndex((p) => angle <= p.to), p = parts[k], mid = (p.from + p.to) / 2;
    return { key: k, x: cx + Math.sin(mid) * R * .6, y: cy - Math.cos(mid) * R * .6, title: p.name, rows: [[k, share(p), p.v]] };
  };
  return { out: parts.map((p, k) => slice(p, k)).join(''), height: 2 * R + 12, at, legend: parts.map((p) => [p.name, share(p)]) };
}

class NlabChart extends HTMLElement {
  connectedCallback() {
    if (!this.plot) {
      // copied with its drawing (a book copies its pages): only the table counts
      this.querySelectorAll(':scope > :is(.nc-key, .nc-plot, .nc-tip, .nc-flip)').forEach((x) => x.remove());
      this.table = this.querySelector('table') || document.createElement('table');
      this.table.classList.add('nc-data');
      this.plot = Object.assign(document.createElement('div'), { className: 'nc-plot' });
      this.key = Object.assign(document.createElement('div'), { className: 'nc-key' });
      this.tip = Object.assign(document.createElement('div'), { className: 'nc-tip', hidden: true });
      this.flip = Object.assign(document.createElement('button'), { type: 'button', className: 'nc-flip', textContent: 'Numbers' });
      this.flip.setAttribute('aria-pressed', 'false');
      this.flip.addEventListener('click', () => {
        if (!this.classList.contains('is-table')) this.style.minHeight = `${this.offsetHeight}px`; // nothing below moves
        const on = this.classList.toggle('is-table');
        this.flip.textContent = on ? 'Chart' : 'Numbers';
        this.flip.setAttribute('aria-pressed', String(on));
      });
      this.prepend(this.key, this.plot, this.tip, this.flip);
      this.plot.addEventListener('pointermove', (e) => this.point(e));
      this.plot.addEventListener('pointerleave', () => this.point(null));
      if (!this.rows) this.rows = [...this.table.rows].map((r) => [...r.cells].map((c) => c.textContent.trim()));
    }
    this.sizes ??= new ResizeObserver(() => { if (this.plot.clientWidth && this.plot.clientWidth !== this.drawn) this.draw(); });
    this.sizes.observe(this.plot);
    this.draw();
  }

  play() {
    if (!this.hasAttribute('data-hold')) return;
    this.removeAttribute('data-hold');
    this.classList.add('is-playing');
    setTimeout(() => this.classList.remove('is-playing'), 2200);
  }

  disconnectedCallback() { this.sizes?.disconnect(); }

  // the editor's live chart
  set(kind, rows) {
    this.setAttribute('kind', kind);
    this.rows = rows;
    this.table.innerHTML = rows.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join('')}</tr>`).join('');
    this.draw();
  }

  draw() {
    const W = this.plot.clientWidth;
    if (!W) return;
    this.drawn = W;
    this.point(null);
    const kind = this.getAttribute('kind') || 'column';
    const [head = [], ...body] = this.rows;
    const rows = body.filter((r) => r.some((c) => c.trim()));
    const names = rows.map((r) => r[0] || '');
    const series = head.slice(1).map((name, i) => ({ name, values: rows.map((r) => number(r[i + 1] ?? '')) })).filter((s) => s.values.some((v) => v !== null));
    const data = { kind, names, series, head: head[0] || '' };
    const picture = series.length ? { bar: sideways, points, pie }[kind]?.(data, W) ?? (kind === 'points' || kind === 'pie' ? null : upright(data, W)) : null;
    this.picture = picture;
    this.classList.toggle('is-empty', !picture);
    this.dataset.drawn = kind;
    if (!picture) { this.plot.innerHTML = ''; this.key.innerHTML = ''; return; }
    const legend = picture.legend || (series.length > 1 ? series.map((s) => [s.name]) : []);
    this.key.innerHTML = legend.map(([n, note], i) => `<span><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">${kind === 'points' ? mark(i, 6, 6, 4) : `<rect width="12" height="12" rx="4" fill="${color(i)}"/>`}</svg>${esc(n)}${note ? `<b>${esc(note)}</b>` : ''}</span>`).join('');
    this.plot.innerHTML = `<svg width="${W}" height="${Math.ceil(picture.height)}" viewBox="0 0 ${W} ${Math.ceil(picture.height)}" aria-hidden="true">${picture.out}<g class="nc-over"></g></svg>`;
  }

  point(e) {
    const svg = this.plot.firstElementChild;
    let hit = null;
    if (e && svg && this.picture) {
      const box = svg.getBoundingClientRect(), k = this.drawn / box.width; // the page may be zoomed
      hit = this.picture.at((e.clientX - box.left) * k, (e.clientY - box.top) * k);
    }
    if (hit?.key === this.hit) return;
    this.hit = hit?.key;
    this.tip.hidden = !hit;
    if (!svg) return;
    svg.querySelector('.nc-over').innerHTML = hit?.over || '';
    svg.classList.toggle('has-hit', !!hit && !!svg.querySelector('[data-i]'));
    svg.querySelectorAll('[data-i]').forEach((b) => b.classList.toggle('is-hit', !!hit && +b.dataset.i === hit.key));
    if (!hit) return;
    this.tip.innerHTML = `${hit.title ? `<b>${esc(hit.title)}</b>` : ''}${hit.rows.map(([i, name, v]) => `<span><i style="background:${color(i)}"></i>${esc(name)}<em>${v === null ? 'no value' : show(v)}</em></span>`).join('')}`;
    const half = this.tip.offsetWidth / 2, up = this.plot.offsetTop + hit.y - this.tip.offsetHeight - 14;
    this.tip.style.left = `${Math.max(half, Math.min(this.clientWidth - half, hit.x))}px`;
    this.tip.style.top = `${up}px`;
  }
}
// the charts of an article are drawn as they come into view
const seen = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { seen.unobserve(e.target); e.target.play(); } }), { threshold: 0.4 });
export function hold(root) {
  root.querySelectorAll('nlab-chart').forEach((c) => { c.dataset.hold = ''; seen.observe(c); });
}
if (!customElements.get('nlab-chart')) customElements.define('nlab-chart', NlabChart);
