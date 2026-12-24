// A file with numbers in it becomes rows of text: CSV and its relatives (commas, semicolons, tabs), Excel, and lists of
// objects in JSON. Nothing leaves the browser.
//   readData(file) → [['Year', 'Pages'], ['2024', '12'], …]
const TYPES = /\.(csv|tsv|tab|txt|xlsx|xlsm|json)$/i;
export const isData = (file) => TYPES.test(file?.name || '') || /^text\/(csv|tab-separated-values)$/.test(file?.type || '');

export async function readData(file) {
  if (file.size > 20e6) throw new Error('This file is over 20 MB. Save the part you need as its own file.');
  if (/\.xls$/i.test(file.name)) throw new Error('This is an old Excel file. Save it as .xlsx or .csv first.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let rows;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) rows = await sheet(bytes);
  else if (/\.json$/i.test(file.name)) rows = objects(text(bytes));
  else rows = separated(text(bytes));
  rows = rows.map((r) => r.map((c) => String(c ?? '').replace(/\s+/g, ' ').trim())).filter((r) => r.some(Boolean));
  const width = Math.max(0, ...rows.map((r) => r.length)), used = Array.from({ length: width }, (_, i) => rows.some((r) => r[i]));
  rows = rows.map((r) => used.map((_, i) => r[i] || '').filter((_, i) => used[i]));
  if (rows.length < 2) throw new Error('There is no table in this file.');
  return rows;
}

const text = (bytes) => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes); // “Unicode text” of Excel
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
};

export function separated(source) {
  const src = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  // the sign between the values is the one found equally often in the first lines
  const bare = src.replace(/"(?:[^"]|"")*"/g, '').split('\n').filter((l) => l.trim()).slice(0, 12);
  const score = (d) => { const n = bare.map((l) => l.split(d).length - 1), low = Math.min(...n); return low ? low + (n.every((k) => k === n[0]) ? 100 : 0) : 0; };
  const sep = ['\t', ';', ',', '|'].map((d) => [score(d), d]).sort((a, b) => b[0] - a[0])[0];
  if (!sep[0]) return bare.map((l) => [l]);
  const rows = [[]]; let cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) { if (c !== '"') cell += c; else if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === sep[1]) { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); rows.push([]); cell = ''; }
    else cell += c;
  }
  rows.at(-1).push(cell);
  if (sep[1] === ';') continental(rows);
  return rows;
}
// with semicolons between them numbers are written 1.204,5: here 1204.5
function continental(rows) {
  const form = /^\s*-?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?\s*%?\s*$/;
  for (let i = 0; i < rows[0].length; i++) {
    const cells = rows.slice(1).filter((r) => r[i]?.trim());
    if (cells.length && cells.every((r) => form.test(r[i]))) cells.forEach((r) => { r[i] = r[i].replace(/\./g, '').replace(',', '.'); });
  }
}

function objects(source) {
  let v;
  try { v = JSON.parse(source); } catch { throw new Error('This JSON file could not be read.'); }
  if (!Array.isArray(v)) v = Object.values(v || {}).find(Array.isArray) || Object.entries(v || {}).map(([name, value]) => ({ name, value }));
  if (v.every(Array.isArray)) return v;
  const keys = [...new Set(v.flatMap((o) => Object.keys(Object(o))))], plain = (x) => (x && typeof x === 'object' ? JSON.stringify(x) : x);
  return [keys, ...v.map((o) => keys.map((k) => plain(o?.[k])))];
}

/* ----- Excel: a zip of XML files ----- */
async function unzip(bytes) {
  const d = new DataView(bytes.buffer), files = new Map();
  let end = bytes.length - 22;
  while (end >= 0 && d.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This Excel file could not be read.');
  let at = d.getUint32(end + 16, true);
  for (let n = d.getUint16(end + 10, true); n > 0; n--) {
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + d.getUint16(at + 28, true)));
    files.set(name, { method: d.getUint16(at + 10, true), size: d.getUint32(at + 20, true), start: d.getUint32(at + 42, true) });
    at += 46 + d.getUint16(at + 28, true) + d.getUint16(at + 30, true) + d.getUint16(at + 32, true);
  }
  return async (name) => {
    const f = files.get(name);
    if (!f) return null;
    const from = f.start + 30 + d.getUint16(f.start + 26, true) + d.getUint16(f.start + 28, true), raw = bytes.subarray(from, from + f.size);
    const out = f.method ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(raw);
    return new DOMParser().parseFromString(out, 'application/xml');
  };
}
async function sheet(bytes) {
  const open = await unzip(bytes), all = (n, t) => [...(n?.getElementsByTagNameNS('*', t) || [])];
  const book = await open('xl/workbook.xml'), links = await open('xl/_rels/workbook.xml.rels');
  if (!book) throw new Error('This file is not an Excel workbook.');
  const words = all(await open('xl/sharedStrings.xml'), 'si').map((si) => all(si, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join(''));
  // which cells are dates: Excel keeps a number of days and says so in the style of the cell
  const styles = await open('xl/styles.xml'), own = new Map(all(styles, 'numFmt').map((f) => [f.getAttribute('numFmtId'), f.getAttribute('formatCode')]));
  const formats = all(all(styles, 'cellXfs')[0], 'xf').map((x) => { const id = x.getAttribute('numFmtId'), code = (own.get(id) || '').replace(/"[^"]*"|\[[^\]]*\]/g, ''); return own.has(id) ? (/[yd]/i.test(code) ? 'date' : /%/.test(code) ? 'percent' : '') : +id >= 14 && +id <= 17 || +id === 22 ? 'date' : +id === 9 || +id === 10 ? 'percent' : ''; });
  const early = all(book, 'workbookPr')[0]?.getAttribute('date1904') === '1';
  const value = (c) => {
    const type = c.getAttribute('t'), v = all(c, 'v')[0]?.textContent ?? '', style = formats[+c.getAttribute('s')] || '';
    if (type === 's') return words[+v] || '';
    if (type === 'inlineStr') return all(c, 't').map((t) => t.textContent).join('');
    if (type === 'b') return v === '1' ? 'Yes' : 'No';
    if (type === 'str' || type === 'e' || !v) return v;
    if (style === 'date') return new Date(Math.round((+v - (early ? 24107 : 25569)) * 864e5)).toISOString().slice(0, 10);
    return style === 'percent' ? `${+(+v * 100).toPrecision(10)}%` : String(+(+v).toPrecision(12));
  };
  for (const s of all(book, 'sheet')) { // the first sheet with something on it
    const id = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || s.getAttribute('r:id');
    const to = all(links, 'Relationship').find((l) => l.getAttribute('Id') === id)?.getAttribute('Target') || '';
    const page = await open(to.startsWith('/') ? to.slice(1) : `xl/${to}`), rows = [];
    for (const r of all(page, 'row')) {
      const row = [];
      for (const c of all(r, 'c')) {
        const letters = (c.getAttribute('r') || '').replace(/\d+/g, '');
        const i = letters ? [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : row.length;
        if (i < 200) row[i] = value(c);
      }
      rows.push(Array.from(row, (c) => c ?? ''));
    }
    if (rows.some((r) => r.some(Boolean))) return rows;
  }
  return [];
}
