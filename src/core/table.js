// Tables and charts in nLab source.
//   A table is Markdown:  | Year | Papers |  /  |---|---|  /  | 2025 | 12 |
//   A chart is a table in a marked block, with its caption under it:
//     +-- {: .chart .column}
//     | Year | Papers | …
//
//     Caption
//     =--
//   On ncatlab.org it reads as that table; here ui/chart.js draws it.
export const CHART_KINDS = ['column', 'bar', 'line', 'points', 'pie'];
export const CHART_RE = new RegExp(String.raw`^\+-- \{: \.chart \.(${CHART_KINDS.join('|')})\}[ \t]*\n([\s\S]*?)\n=--[ \t]*$`, 'gm');

export const isTable = (src) => {
  const lines = src.trim().split('\n');
  return lines.length >= 2 && lines.every((l) => /^\s*\|.*\|\s*$/.test(l)) && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[1]);
};
const splitRow = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

// the rows, and how each column is aligned (rows.align, kept as written)
export function parseTable(src) {
  const lines = src.trim().split('\n');
  const rows = [lines[0], ...lines.slice(2)].map(splitRow);
  const width = Math.max(...rows.map((r) => r.length));
  const full = rows.map((r) => [...r, ...Array(width - r.length).fill('')]);
  const align = splitRow(lines[1]);
  full.align = Array.from({ length: width }, (_, i) => align[i] || '---');
  return full;
}

export const tableSource = (rows) => {
  const cell = (c) => ` ${c.replace(/\|/g, '\\|') || ' '} `.replace(/^ {2,}| {2,}$/g, ' ');
  const line = (r) => `|${r.map(cell).join('|')}|`;
  return [line(rows[0]), `|${rows[0].map((_, i) => rows.align?.[i] || '---').join('|')}|`, ...rows.slice(1).map(line)].join('\n');
};

export function parseChart(src) {
  const [, kind, body] = [...src.trim().matchAll(CHART_RE)][0] || [];
  if (!kind) return null;
  const lines = body.split('\n');
  const table = lines.filter((l) => /^\s*\|/.test(l)).join('\n');
  if (!isTable(table)) return null;
  return { kind, rows: parseTable(table), caption: lines.filter((l) => l.trim() && !/^\s*\|/.test(l)).join(' ').trim() };
}
export const chartSource = ({ kind, rows, caption }) => `+-- {: .chart .${kind}}\n${tableSource(rows)}\n${caption ? `\n${caption}\n` : ''}=--`;
