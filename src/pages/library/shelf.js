// Library header: a shelf of volumes. Each spine is a subject heading of the current selection;
// its thickness follows how many pages it holds, its colour the field it belongs to, and its title
// runs up the spine as on a real book. Hovering draws a volume out a little (nothing else moves);
// picking one opens that subject, picking it again puts it back. The shelf is restocked when filters change.

const FIELD_COLOURS = ['#1d4f91', '#1f7a8c', '#2a7a3b', '#b7791f', '#7c5a2e', '#40608f', '#6b3fa0', '#8a3f6b', '#5a6b2f', '#a8253b', '#5d6169'];
const fmt = (n) => n.toLocaleString('en-US');
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967295; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function shelf(host, { onPick } = {}) {
  const fig = document.createElement('figure');
  fig.className = 'shelf';
  fig.innerHTML = `
    <div class="shelf-row" role="group" aria-label="Subjects in the current selection"></div>
    <div class="shelf-board" aria-hidden="true"></div>
    <figcaption>Subjects in the current selection, shelved A–Z; a thicker volume holds more pages.</figcaption>`;
  host.append(fig);
  const row = fig.querySelector('.shelf-row');
  let shown = '', selected = null, items = [];

  row.addEventListener('click', (e) => { const b = e.target.closest('.vol'); if (b && onPick) onPick(items[+b.dataset.i]); });

  // subjects: [{ id, name, field, n }], already filtered; sel: the selected subject id or null
  function update(subjects, sel) {
    selected = sel;
    const width = Math.max(240, row.clientWidth || host.clientWidth || 480);
    const max = Math.max(1, ...subjects.map((s) => s.n));
    const sorted = [...subjects].sort((a, b) => b.n - a.n);
    // fill the shelf: thickest first, until it is full; then put them in alphabetical order, as shelved
    const picked = [];
    let used = 0;
    for (const s of sorted) {
      const w = Math.round(15 + 21 * Math.sqrt(s.n / max));
      if (used + w + 3 > width) continue;
      picked.push({ ...s, w }); used += w + 3;
    }
    picked.sort((a, b) => a.name.localeCompare(b.name));
    items = picked;
    const key = picked.map((s) => s.id).join(',');
    const restock = key !== shown;
    shown = key;
    // a shelf with one or two volumes says nothing; say so in words instead
    fig.classList.toggle('is-sparse', picked.length < 3);
    if (restock && picked.length < 3) row.innerHTML = '<p class="shelf-empty">Few subject headings in this selection — the entries are listed below.</p>';
    else if (restock) {
      row.innerHTML = picked.map((s, i) => {
        const h = Math.round(96 + 34 * hash(s.name)), c = FIELD_COLOURS[s.field] || FIELD_COLOURS[10];
        return `<button type="button" class="vol" data-i="${i}" style="--w:${s.w}px;--h:${h}px;--c:${c};--d:${Math.min(i, 24) * 22}ms"
          aria-label="${esc(s.name)}: ${fmt(s.n)} pages"><span>${esc(s.name)}</span></button>`;
      }).join('');
    }
    row.querySelectorAll('.vol').forEach((b, i) => {
      const on = items[i]?.id === selected;
      b.classList.toggle('is-out', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }
  return { update };
}
