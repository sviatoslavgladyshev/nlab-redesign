// The toolbar of what is selected in the page (a picture, a table, a chart, an equation…), in place of the text tools.
import { icons } from '../../ui/app.js';

// where it stands, drawn: the thing itself and the lines of text around it
const line = (x, y, w) => `<path d="M${x} ${y}h${w}"/>`;
const PLACE = {
  left: ['Text on its right', `<rect x="2.5" y="6.5" width="9" height="8" rx="2"/>${line(15, 7, 6.5)}${line(15, 10.5, 6.5)}${line(15, 14, 6.5)}${line(2.5, 18.5, 19)}`],
  '': ['On its own line', `<rect x="7" y="7.5" width="10" height="8.5" rx="2"/>${line(2.5, 3.5, 19)}${line(2.5, 20, 19)}`],
  right: ['Text on its left', `<rect x="12.5" y="6.5" width="9" height="8" rx="2"/>${line(2.5, 7, 6.5)}${line(2.5, 10.5, 6.5)}${line(2.5, 14, 6.5)}${line(2.5, 18.5, 19)}`],
  wide: ['As wide as the page', `<rect x="2.5" y="7" width="19" height="9.5" rx="2"/>${line(2.5, 3.5, 19)}${line(2.5, 20, 19)}`],
};
export const KINDS = [['column', 'Columns', 'chart-column'], ['bar', 'Bars', 'chart-bar'], ['line', 'Lines', 'chart-line'], ['points', 'Points', 'chart-scatter'], ['pie', 'Pie', 'chart-pie']];
const button = (act, icon, label, words = true) => `<button type="button" data-act="${act}"${words ? ' class="wide"' : ` title="${label}" aria-label="${label}"`}><i data-lucide="${icon}"></i>${words ? `<span>${label}</span>` : ''}</button>`;
const OWN = {
  Picture: () => button('edit', 'image', 'Replace') + button('edit', 'text-quote', 'Describe'),
  Table: () => button('row', 'plus', 'Row') + button('col', 'plus', 'Column') + button('-row', 'minus', 'Row') + button('-col', 'minus', 'Column') + button('source', 'code-xml', 'Edit LaTeX', false),
  Chart: (o) => KINDS.map(([k, label, icon]) => `<button type="button" data-kind="${k}" aria-pressed="${o.kind === k}" title="${label}" aria-label="${label}"><i data-lucide="${icon}"></i></button>`).join('') + button('edit', 'table', o.open ? 'Hide numbers' : 'Edit numbers') + button('data', 'file-spreadsheet', 'From a file', false),
  Block: () => button('source', 'code-xml', 'Edit LaTeX'),
};

export function drawObjectMenu(bar, object) {
  const places = object.type === 'Picture' ? ['left', '', 'right', 'wide'] : ['left', '', 'right'];
  bar.innerHTML = `<b class="ob-name">${object.label}</b>
    <div class="tg ob-place" role="group" aria-label="Where it stands">${places.map((p) => `<button type="button" data-place="${p}" aria-pressed="${object.place === p}" title="${PLACE[p][0]}" aria-label="${PLACE[p][0]}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">${PLACE[p][1]}</svg></button>`).join('')}</div>
    <div class="tg">${OWN[object.type](object)}</div>
    <div class="tg">${button('up', 'chevron-up', 'Move up', false)}${button('down', 'chevron-down', 'Move down', false)}${button('delete', 'trash-2', 'Delete', false)}</div>
    <div class="tg">${button('done', 'check', 'Back to the text', false)}</div>`;
  icons();
}
