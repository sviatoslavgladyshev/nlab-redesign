// A file with numbers becomes a table or a chart: choose or drop it, see it, pick its columns.
//   askData({ file, chart })  →  the source to put in the page, or null
import { esc } from '../../core/nlab.js';
import { chartSource, tableSource } from '../../core/table.js';
import { isData, readData } from '../../core/data-file.js';
import { number } from '../../ui/chart.js';
import { icons } from '../../ui/app.js';
import { keepCaret } from '../../ui/ask.js';
import { KINDS } from './object-menu.js';

const ROWS = { table: 60, pie: 8, column: 40, bar: 30, line: 400, points: 400 }; // more than this is not a table to read

export function askData({ file = null, chart = false } = {}) {
  return new Promise((resolve) => {
    const box = document.createElement('dialog');
    keepCaret(box);
    box.className = 'modal ask pic-ask data-ask';
    box.setAttribute('aria-labelledby', 'data-title');
    box.innerHTML = `<form method="dialog"><h2 id="data-title">Table or chart from a file</h2>
      <button type="button" class="pic-drop"><i data-lucide="file-spreadsheet"></i><b>Drop a file here</b><span>Excel, CSV or JSON, or choose one from your computer</span></button>
      <input type="file" accept=".csv,.tsv,.tab,.txt,.xlsx,.xlsm,.json,text/csv" hidden>
      <p class="data-err" role="alert" hidden></p>
      <div class="data-view" hidden>
        <div class="data-kinds" role="group" aria-label="Show it as">${[['table', 'Table', 'table'], ...KINDS].filter(([k]) => !chart || k !== 'table').map(([k, label, icon]) => `<button type="button" data-as="${k}"><i data-lucide="${icon}"></i><span>${label}</span></button>`).join('')}</div>
        <div class="data-show"></div>
        <div class="data-cols" role="group" aria-label="Columns"></div>
        <p class="data-note"></p>
      </div>
      <div class="modal-actions"><button type="button" class="tbtn" data-other hidden>Other file</button><button type="button" class="tbtn" data-no>Cancel</button><button type="submit" class="tbtn primary" disabled><i data-lucide="check"></i><span>Add</span></button></div></form>`;
    document.body.append(box);
    icons();
    const $ = (s) => box.querySelector(s), drop = $('.pic-drop'), pick = $('[type=file]'), view = $('.data-view');
    let rows = null, kind = '', on = [], answer = null;

    const numeric = (i) => { const v = rows.slice(1).map((r) => r[i]).filter(Boolean); return v.length > 0 && v.filter((x) => number(x) !== null).length >= v.length * 0.8; };
    const yearly = (i) => rows.slice(1).every((r) => !r[i] || /^(1[5-9]|20|21)\d\d([-/.]\d\d?){0,2}$/.test(r[i]));
    const chosen = () => { const cols = rows[0].map((_, i) => i).filter((i) => on[i]), most = ROWS[kind]; return rows.slice(0, most + 1).map((r) => cols.map((i) => r[i])); };
    const source = () => (kind === 'table' ? tableSource(chosen()) : chartSource({ kind, rows: chosen(), caption: '' }));
    // to start with: a chart when there are numbers to draw, a line for years, its names first
    function suit(as) {
      const n = rows[0].map((_, i) => numeric(i)), head = rows[0].findIndex((_, i) => !n[i] || yearly(i));
      kind = as || (chart || (n.some((x, i) => x && i !== head) && rows.length <= 60) ? (head >= 0 && yearly(head) && rows.length > 6 ? 'line' : 'column') : 'table');
      let left = kind === 'pie' ? 1 : 4, tall = 0;
      const top = (i) => Math.max(...rows.slice(1).map((r) => Math.abs(number(r[i]) ?? 0)));
      const alike = (i) => { const t = top(i); if (!tall) tall = t; return t <= tall * 20 && t >= tall / 20; }; // shares would vanish beside thousands
      on = kind === 'table' ? n.map((_, i) => i < 8) : n.map((x, i) => i === (head < 0 ? 0 : head) || (x && !(yearly(i) && i !== head) && alike(i) && left-- > 0));
      draw();
    }
    function draw() {
      view.querySelectorAll('[data-as]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.as === kind)));
      $('.data-cols').innerHTML = rows[0].map((h, i) => `<button type="button" data-col="${i}" aria-pressed="${!!on[i]}">${on[i] ? '<i data-lucide="check"></i>' : ''}${esc(h || `Column ${i + 1}`)}</button>`).slice(0, 24).join('');
      const now = chosen(), show = $('.data-show'), enough = kind === 'table' || (now[0].length > 1 && now[0].some((_, c) => c && now.slice(1).some((r) => number(r[c]) !== null)));
      if (!enough) show.innerHTML = '<p>Pick a column with numbers.</p>';
      else if (kind === 'table') show.innerHTML = `<table><thead><tr>${now[0].map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${now.slice(1, 6).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      else { show.innerHTML = `<nlab-chart kind="${kind}"><table></table></nlab-chart>`; show.firstChild.set(kind, now); }
      const n = rows.length - 1, most = ROWS[kind];
      $('.data-note').textContent = n > most ? `The first ${most} of ${n.toLocaleString('en')} rows` : kind === 'table' && n > 5 ? `All ${n} rows are added` : '';
      const add = $('.primary'); add.disabled = !enough || !on.some(Boolean); add.querySelector('span').textContent = kind === 'table' ? 'Add table' : 'Add chart';
      icons();
    }
    async function take(f) {
      const err = $('.data-err'); err.hidden = true;
      drop.classList.add('is-busy');
      try {
        if (!isData(f) && !/\.xls$/i.test(f.name)) throw new Error('Choose an Excel, CSV or JSON file.');
        rows = await readData(f);
        drop.hidden = true; view.hidden = false; $('[data-other]').hidden = false; $('#data-title').textContent = f.name;
        suit();
        $('.primary').focus({ focusVisible: false });
      } catch (e) { err.textContent = e.message; err.hidden = false; }
      drop.classList.remove('is-busy');
    }
    drop.addEventListener('click', () => pick.click());
    $('[data-other]').addEventListener('click', () => pick.click());
    pick.addEventListener('change', () => { if (pick.files[0]) take(pick.files[0]); pick.value = ''; });
    view.addEventListener('click', (e) => {
      const as = e.target.closest('[data-as]'), col = e.target.closest('[data-col]');
      if (as && (kind === 'table') !== (as.dataset.as === 'table')) suit(as.dataset.as); // a table and a chart want other columns
      else if (as) { kind = as.dataset.as; draw(); } else if (col) { on[+col.dataset.col] = !on[+col.dataset.col]; draw(); $(`[data-col="${col.dataset.col}"]`).focus({ focusVisible: false }); }
    });
    box.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
    box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) drop.classList.remove('is-over'); });
    box.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('is-over'); if (e.dataTransfer.files[0]) take(e.dataTransfer.files[0]); });
    $('form').addEventListener('submit', () => { answer = source(); });
    $('[data-no]').addEventListener('click', () => box.close());
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    box.addEventListener('close', () => { box.remove(); resolve(answer); });
    box.showModal();
    drop.focus({ focusVisible: false });
    if (file) take(file);
  });
}
