// Typesetting formulas written for the nLab's own renderer (itex) with KaTeX.
// The two differ in many small ways, and pages contain typing mistakes, so a formula that fails is repaired
// step by step. A reader never sees TeX source: what cannot be repaired is shown without its broken part.
import katex from 'katex';

// itex / nLab commands that KaTeX doesn't know (found by scanning all nLab formulas)
const MACROS = {
  '\\N': '\\mathbb{N}', '\\Z': '\\mathbb{Z}', '\\Q': '\\mathbb{Q}', '\\R': '\\mathbb{R}', '\\C': '\\mathbb{C}',
  '\\Set': '\\mathrm{Set}', '\\Grpd': '\\mathrm{Grpd}', '\\Cat': '\\mathrm{Cat}', '\\Top': '\\mathrm{Top}', '\\Vect': '\\mathrm{Vect}',
  '\\Simp': '\\mathrm{Simp}', '\\Sm': '\\mathrm{Sm}', '\\GL': '\\mathrm{GL}', '\\Hom': '\\mathrm{Hom}',
  '\\underoverset': '\\underset{#1}{\\overset{#2}{#3}}', '\\sslash': '\\mathbin{/\\mkern-6mu/}',
  '\\op': '\\mathrm{op}', '\\esh': '\\int', '\\parr': '\\mathbin{\\text{⅋}}', '\\invamp': '\\mathbin{\\text{⅋}}',
  '\\id': '\\mathrm{id}', '\\Id': '\\mathrm{Id}', '\\widebar': '\\overline{#1}', '\\im': '\\mathrm{im}',
  '\\colim': '\\operatorname*{colim}', '\\qed': '\\blacksquare', '\\ess': '\\mathrm{ess}', '\\dom': '\\mathrm{dom}',
  '\\infinity': '\\infty', '\\tr': '\\mathrm{tr}', '\\Vee': '\\bigvee', '\\bottom': '\\bot', '\\Del': '\\nabla',
  '\\root': '\\sqrt[#1]{#2}', '\\vol': '\\mathrm{vol}', '\\arrayopts': '', '\\cod': '\\mathrm{cod}', '\\Ker': '\\mathrm{Ker}',
  '\\coker': '\\mathrm{coker}', '\\Aut': '\\mathrm{Aut}', '\\End': '\\mathrm{End}', '\\Spec': '\\mathrm{Spec}',
};

const NAMED = { lt: '<', gt: '>', amp: '&', quot: '"', nbsp: ' ', solb: '\\backslash ', bsol: '\\backslash ', num: '\\#', lbrack: '[', rbrack: ']', lsqb: '[', rsqb: ']',
  lbrace: '\\{', rbrace: '\\}', lcub: '\\{', rcub: '\\}', dollar: '\\$', vert: '|', verbar: '|', ast: '*', lowbar: '\\_', Hat: '\\hat{}', prime: "'", eacute: 'é' };
const decodeEntities = (t) => t.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&([a-z]+);/gi, (m, n) => NAMED[n] ?? m);

// the end of the {…} that opens at i (after its closing brace), or -1
function groupEnd(t, i) {
  let depth = 0;
  for (let j = i; j < t.length; j++) {
    if (t[j] === '\\') j++;
    else if (t[j] === '{') depth++;
    else if (t[j] === '}' && --depth === 0) return j + 1;
  }
  return -1;
}
const columns = (body) => 'c'.repeat(Math.max(1, ...body.split(/\\\\/).map((row) => row.split('&').length)));

// itex's `\array{ a & b \\ c & d }` → `\begin{array}{cc} … \end{array}` (KaTeX has no \array{})
function arrays(tex) {
  let out = tex, from = 0, m;
  while ((m = /\\array\s*(?=\{)/g.exec(out.slice(from)))) {
    const at = from + m.index, open = at + m[0].length;
    const end = groupEnd(out, open), body = end < 0 ? out.slice(open + 1) : out.slice(open + 1, end - 1);
    out = `${out.slice(0, at)}\\begin{array}{${columns(body)}}${body}\\end{array}${end < 0 ? '' : out.slice(end)}`;
    from = at + 1;
  }
  return out;
}
function itexToKatex(tex) {
  return arrays(tex.replace(/\\(begin|end)\s+\{/g, '\\$1{').replace(/'\s+(?=')/g, "'").replace(/\\arrayopts\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, ''))
    .replace(/\\label\{[^}]*\}/g, '')
    .replace(/\\coloneq(?!q)/g, '\\coloneqq')
    .replace(/\\tensor\b/g, '\\otimes')
    .replace(/\\mathbf\{\\(alpha|beta|gamma|delta|phi|psi|omega|Omega|Gamma|Delta|Phi|Psi)\}/g, '\\boldsymbol{\\$1}');
}

// itex lets a command be the argument of another without braces ("\tilde \mathcal{D}", "x^\underline{k}"); KaTeX does not
const ARGS = { frac: 2, tfrac: 2, dfrac: 2, binom: 2, overset: 2, underset: 2, stackrel: 2, underoverset: 3 };
for (const c of ('widetilde widehat widebar tilde hat bar overline underline vec dot ddot check breve acute grave overbrace underbrace sqrt '
  + 'mathbb mathcal mathbf mathrm mathfrak mathsf mathscr mathit mathtt mathop mathbin mathrel boldsymbol operatorname text mbox textbf textit '
  + 'mathrlap mathllap mathclap phantom hphantom vphantom boxed cancel').split(' ')) ARGS[c] = 1;
function braced(t) {
  let i = 0;
  const space = () => { while (/\s/.test(t[i] || '')) i++; };
  const name = () => t.slice(i).match(/^\\([a-zA-Z]+|[\s\S]|$)/)[1];
  const command = () => {
    const n = name(); i += n.length + 1;
    let out = `\\${n}`;
    if (/^(text|mbox|textbf|textit)$/.test(n) && t[i] === '{') { const e = groupEnd(t, i); if (e > 0) { out += t.slice(i, e); i = e; return out; } }
    if (n === 'sqrt' && t[i] === '[') { const e = t.indexOf(']', i); if (e > 0) { out += t.slice(i, e + 1); i = e + 1; } }
    for (let k = ARGS[n] || 0; k > 0; k--) out += argument();
    return ARGS[n] || !/[a-zA-Z]$/.test(n) ? out : `${out} `;
  };
  const argument = () => {
    space();
    if (i >= t.length || t[i] === '}' || t[i] === '&') return '{}';
    if (t[i] === '{') { const e = groupEnd(t, i), inner = e < 0 ? t.slice(i + 1) : t.slice(i + 1, e - 1); i = e < 0 ? t.length : e; return `{${braced(inner)}}`; }
    if (t[i] === '\\') return `{${/^\\\\|^\\(?:right|end|left|begin)\b/.test(t.slice(i)) ? '' : command()}}`;
    if (t[i] === '^' || t[i] === '_') return '{}';
    return `{${t[i++]}}`;
  };
  let out = '';
  while (i < t.length) {
    if (t[i] === '\\') {
      const env = t.slice(i).match(/^\\(?:begin|end)\{[^}]*\}(?:\{[clr|]*\})?/);
      if (env) { out += env[0]; i += env[0].length; } else out += command();
    } else if (t[i] === '^' || t[i] === '_') { out += t[i++]; out += argument(); } else out += t[i++];
  }
  return out;
}

// Repairs, tried one after another on a formula that failed
const REPAIRS = [
  (t) => t.replace(/<\/?[a-z][^<>]*>/gi, '').replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '\\text{$1}'), // HTML and page links inside a formula
  (t) => t.replace(/^\$+|\$+$/g, '').replace(/([^\\])\$([^$]*)\$/g, (_, a, words) => `${a}\\text{${words}}`).replace(/([^\\])\$/g, '$1'),
  (t) => t.replace(/(^|[^\\])#/g, '$1\\#').replace(/(\\text\s*\{[^{}&]*|\{)&(?=[^{}]*\})(?=\}|[^{}\\]*\})/g, (m, a) => (/text/.test(a) || a === '{' ? `${a}\\&` : m)).replace(/(^|[^\\])%/g, '$1\\%'),
  (t) => t.replace(/\\multiscripts\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}/g, (_, a, b, c) => `{}${a.replace(/_(?=\^)/, '')}${b}${c.replace(/_(?=\^)/, '')}`),
  (t) => t.replace(/\^\s*('+)/g, '$1').replace(/\\char\b/g, '\\operatorname{char}').replace(/\\red\b/g, '\\mathrm{red}').replace(/\\([curvHkbdt])(?![a-zA-Z])/g, '$1'),
  (t) => t.replace(/\\begin\{array\}(?!\s*(?:\[[a-z]\])?\s*\{)([\s\S]*?)(?=\\end\{array\})/g, (_, body) => `\\begin{array}{${columns(body)}}${body}`).replace(/(\\begin\{array\}\{)([^}]*)\}/g, (_, a, cols) => `${a}${cols.toLowerCase().replace(/[^clr|]/g, '')}}`).replace(/\\(begin|end)\{split\}/g, '\\$1{aligned}'),
  braced,
  (t) => t.replace(/((?:\^|_)\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})(?=\s*[\^_])/g, (m, a, at, all) => (all.slice(at + m.length).trim()[0] === m[0] ? `${a}{}` : a)), // two superscripts
  (t) => t.replace(/[_^]\{\}/g, ''),
];

const words = (t) => t.replace(/\\(?:begin|end)\{[^}]*\}(?:\{[clr|]*\})?/g, ' ').replace(/\\[a-zA-Z]+|\\./g, ' ').replace(/[{}$&^_\\#~]/g, ' ').replace(/\s+/g, ' ').trim();
const escape = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// → { html, exact }: exact is false when part of the formula had to be left out
export function typeset(tex, displayMode = false) {
  if (!tex.replace(/\\label\{[^}]*\}/g, '').trim()) return { html: '', exact: true };
  let t = decodeEntities(itexToKatex(tex.trim())), step = 0, cuts = 0;
  const macros = { ...MACROS };
  for (let attempt = 0; attempt < 90 && t.trim(); attempt++) {
    try {
      return { html: katex.renderToString(t, { displayMode, throwOnError: true, strict: 'ignore', trust: false, macros }), exact: cuts === 0 };
    } catch (e) {
      const msg = String(e.message || e), at = Number.isInteger(e.position) ? e.position : -1;
      const unknown = msg.match(/Undefined control sequence: \\([A-Za-z]+)/);
      if (unknown && !macros[`\\${unknown[1]}`] && unknown[1] !== 'array') { macros[`\\${unknown[1]}`] = `\\operatorname{${unknown[1]}}`; continue; }
      if (step < REPAIRS.length) { t = REPAIRS[step++](t); continue; }
      const again = /Double (super|sub)script/.test(msg) && at > 0 && Math.max(t.lastIndexOf('^', at), t.lastIndexOf('_', at));
      if (again > 0 && t.slice(again - 2, again) !== '{}') { t = `${t.slice(0, again)}{}${t.slice(again)}`; continue; }
      if (/got '&'/.test(msg)) {
        if (/Expected 'EOF'/.test(msg) && !/^\\begin\{aligned\}/.test(t)) { t = `\\begin{aligned}${t}\\end{aligned}`; continue; }
      }
      if (/\\right|\\left/.test(msg) && /\\(left|right)\b/.test(t)) { t = t.replace(/\\(?:left|right)\s*\.|\\(?:left|right|middle)\b/g, ''); continue; }
      // leave out what cannot be read, and go on with the rest
      cuts++;
      if (at < 0 || at >= t.length) {
        const open = [...t.matchAll(/\\(begin|end)\{([^}]*)\}/g)].reduce((s, m) => { if (m[1] === 'begin') s.push(m[2]); else s.pop(); return s; }, []);
        let depth = 0;
        for (let i = 0; i < t.length; i++) { if (t[i] === '\\') i++; else if (t[i] === '{') depth++; else if (t[i] === '}') depth--; }
        const close = depth > 0 ? '}'.repeat(depth) : open.length ? `\\end{${open.at(-1)}}` : '';
        if (close && cuts < 5) t += close; else t = t.replace(/(?:\\[a-zA-Z]+|[\s\S])\s*$/, '');
        continue;
      }
      const bad = t.slice(at).match(/^\s*(?:\\(?:begin|end)\{[^}]*\}|\\[a-zA-Z]+|\\[\s\S]?|[\s\S])/);
      t = t.slice(0, at) + t.slice(at + (bad ? bad[0].length : 1));
    }
  }
  return { html: `<span class="math-words">${escape(words(tex))}</span>`, exact: false };
}

/* ---------- finding the formulas in a page ---------- */
const STRUCTURE = /^[ \t]*(?:#{1,6}[ \t]|\+--|=--|\[\[!)/m;
const DISPLAY_ENV = /^\\begin\{((?:equation|align|gather|multline|eqnarray|alignat)\*?|aligned|gathered|array|cases|[pbvBV]?matrix|split)\}/;
const TAG = /<\/?[a-zA-Z][^<>]*>/y, BLANK = /\n[ \t]*\n/g;
const looksLikeTex = (t) => /\\[a-zA-Z]|[_^=]/.test(t);
const looksLikeProse = (t) => /(?:^|\s)(?:[a-z]{2,}[ ,]+){3}[a-z]{2,}/.test(t.replace(/\\(?:text|mbox|textrm|operatorname)\s*\{[^{}]*\}/g, '').replace(/\\[a-zA-Z]+/g, ''));

// the next $ that ends a formula: not \$, and not one inside \text{… $x$ …}
function closing(s, from, to) {
  for (let i = from; i < to; i++) {
    if (s[i] === '\\') {
      const words = s.slice(i, i + 12).match(/^\\(?:text|mbox|textrm)\{/);
      if (words) { const end = groupEnd(s, i + words[0].length - 1); const inner = end > 0 && end <= to ? s.slice(i, end) : ''; if (inner && (inner.match(/\$/g) || []).length % 2 === 0) { i = end - 1; continue; } }
      i++;
    } else if (s[i] === '$') return i;
  }
  return -1;
}

// Replace every formula in s: display(tex) for those on their own, inline(tex) for those in a sentence.
// Reads from left to right, so "$a$$b$" is two formulas, and a formula may run over several lines.
export function eachFormula(s, display, inline) {
  let out = '', i = 0, para = -1; // para: where the paragraph around i ends
  while (i < s.length) {
    const c = s[i];
    if (c === '<') { TAG.lastIndex = i; const tag = TAG.exec(s); if (tag) { out += tag[0]; i += tag[0].length; continue; } }
    if (c === '\\') {
      const env = s.slice(i, i + 30).match(DISPLAY_ENV);
      if (env) {
        const endTag = `\\end{${env[1]}}`, end = s.indexOf(endTag, i);
        if (end > 0) {
          const body = s.slice(i + env[0].length, end), whole = s.slice(i, end + endTag.length);
          out += display(/^(equation|multline)/.test(env[1]) ? body : /^(align|eqnarray)\*?$/.test(env[1]) ? `\\begin{aligned}${body}\\end{aligned}` : /^gather\*?$/.test(env[1]) ? `\\begin{gathered}${body}\\end{gathered}` : whole);
          i = end + endTag.length; continue;
        }
      }
      if (s[i + 1] === '[') { // \[ … \], unless it is Markdown for a plain bracket
        const end = s.indexOf('\\]', i), t = end > 0 ? s.slice(i + 2, end) : '';
        if (t && looksLikeTex(t) && !/\]\(|\[\[|<a\s/.test(t) && !(/\n\s*\n/.test(t) && (STRUCTURE.test(t) || looksLikeProse(t)))) { out += display(t); i = end + 2; continue; }
      }
      if (s[i + 1] === '$') { // \$n$, a slip for $n$
        const slip = s.slice(i, i + 20).match(/^\\\$([a-z])\$/);
        if (slip) { out += inline(slip[1]); i += slip[0].length; continue; }
      }
      const command = s.slice(i, i + 40).match(/^\\(?:[a-zA-Z]+|[\s\S])/);
      out += command ? command[0] : c; i += command ? command[0].length : 1; continue;
    }
    if (c !== '$') { out += c; i++; continue; }
    if (s[i + 1] === '$') {
      const end = s.indexOf('$$', i + 2), t = end > 0 ? s.slice(i + 2, end) : '';
      if (end > 0 && !STRUCTURE.test(t) && !(looksLikeProse(t) && /\n\s*\n/.test(t))) { if (t.trim()) out += display(t); i = end + 2; continue; }
      i += 2; continue; // no partner: not a formula
    }
    if (para < i) { BLANK.lastIndex = i; para = BLANK.exec(s)?.index ?? s.length; }
    let end = closing(s, i + 1, para), t = end > 0 ? s.slice(i + 1, end) : '';
    if (end > 0 && looksLikeProse(t) && !/\\[a-zA-Z]/.test(t)) end = -1;
    else if (end < 0) { // blank lines inside a formula
      end = closing(s, i + 1, Math.min(s.length, i + 4000)); t = end > 0 ? s.slice(i + 1, end) : '';
      if (end > 0 && (!/\\[a-zA-Z]/.test(t) || STRUCTURE.test(t) || looksLikeProse(t))) end = -1;
    }
    if (end > 0) { if (t.trim()) out += inline(t); i = end + 1; continue; }
    if (/\d/.test(s[i + 1] || '')) out += '$'; // a price
    i++;
  }
  return out;
}

// Commands left in a sentence, outside any formula ("\infty-operads"): typeset where they stand
const LEFT = /\\(?!\\)([a-zA-Z]{2,})\*?(?:\[[^\]\n]*\])?(?:\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|[_^](?:\{[^{}]*\}|\\[a-zA-Z]+|\w))*|\b[A-Za-z]\w*(?:[_^]\{[^{}\n]*\})+/g;
const LAYOUT = /^(?:begin|end|linbreak|includegraphics|usepackage|documentclass|item|cite|clearpage|newpage|large|small|tiny|huge|bf|it|rm|ref|eqref|label|footnotesize|scriptsize|normalsize|displaystyle|textstyle|label|left|right|big|bigg|def|newcommand|href|mkern|relax)$/i;
export const looseCommands = (s, inline) => s.split(/(`[^`]*`|<(pre|code)\b[\s\S]*?<\/\2>|<[^<>]*>|\]\([^)\s]*\)|https?:\/\/\S+)/g)
  .filter((_, k) => k % 3 !== 2).map((part, k) => (k % 2 ? part : part.replace(LEFT, (m, name) => (name && LAYOUT.test(name) ? '' : inline(name ? m : m.replace(/^[a-z]{2,}/, '\\mathrm{$&}')))))).join('');

// A title or a short line of plain text, with its formulas typeset. A formula cut off at the end ("$\\mathcal…") is left out.
export function phrase(text) {
  const store = [], keep = (tex) => `\u0001${store.push(typeset(tex).html) - 1}\u0002`;
  let s = String(text || '');
  if ((s.match(/(?<!\\)\$/g) || []).length % 2 && /\\|…$/.test(s.slice(s.lastIndexOf('$')))) s = `${s.slice(0, s.lastIndexOf('$')).trimEnd()}…`;
  s = looseCommands(eachFormula(s, keep, keep), keep).replace(/`([^`]*)`/g, '$1');
  return escape(s).replace(/\u0001(\d+)\u0002/g, (_, i) => store[i]);
}
