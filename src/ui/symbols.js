// What drifts in the light behind the headers (sky.js). Every page has its own: books in the library, speech in the
// forum, qubits at CQTS, marks of the editor on Write, letters on All pages, plus and minus on Recent changes. An
// article shows the symbols its own text uses; the home page, all of mathematics.
//   [sign, font, name shown, address (without one: the nLab page of that name)]
// A sign that starts with "<" is a drawing on a field of 24 by 24, in one colour.
import { pageUrl } from '../core/nlab.js';

const M = 'KaTeX_Main', I = 'KaTeX_Math', A = 'KaTeX_AMS', S = 'KaTeX_Size2', T = 'Geist', F = 'KaTeX_Fraktur', C = 'KaTeX_Caligraphic';
const MATHS = [
  ['∫', S, 'integral', /\\o?int\b/g], ['∞', M, '(infinity,1)-category', /\\infty\b|∞/g], ['∂', M, 'derivative', /\\partial\b/g], ['⊗', M, 'tensor product', /\\otimes\b/g],
  ['∇', M, 'covariant derivative', /\\nabla\b/g], ['π', I, 'homotopy group', /\\pi\b/g], ['ψ', I, 'quantum state', /\\psi\b|\\Psi\b/g], ['∑', S, 'dependent sum', /\\sum\b/g],
  ['⊣', M, 'adjunction', /\\dashv\b/g], ['λ', I, 'lambda-calculus', /\\lambda\b/g], ['≃', M, 'homotopy equivalence', /\\simeq\b/g], ['ℏ', A, "Planck's constant", /\\hbar\b/g],
  ['Ω', M, 'loop space', /\\Omega\b/g], ['∀', M, 'universal quantifier', /\\forall\b/g], ['∮', S, 'holonomy', /\\oint\b|\\hol\b/g], ['↪', M, 'monomorphism', /\\hookrightarrow\b/g],
  ['ω', I, 'symplectic manifold', /\\omega\b/g], ['∃', M, 'existential quantifier', /\\exists\b/g], ['⊢', M, 'judgment', /\\vdash\b/g], ['∏', S, 'dependent product', /\\prod\b/g],
  ['φ', I, 'scalar field', /\\(?:var)?phi\b/g], ['⊕', M, 'direct sum', /\\oplus\b/g], ['Γ', M, 'global section', /\\Gamma\b/g], ['ℵ', M, 'cardinal number', /\\aleph\b|\\kappa\b/g],
  ['∘', M, 'composition', /\\circ\b/g], ['Δ', M, 'simplex category', /\\Delta\b/g], ['⋊', A, 'semidirect product', /\\rtimes\b/g], ['θ', I, 'theta function', /\\theta\b/g],
];
const MORE = [ // only for articles that use them
  ['→', M, 'morphism', /\\(?:to|rightarrow|longrightarrow|overset)\b/g], ['×', M, 'product', /\\times\b/g], ['∈', M, 'set', /\\in\b/g], ['⊂', M, 'subset', /\\sub(?:set)?(?:eq)?\b/g], ['⇒', M, 'natural transformation', /\\Rightarrow\b/g],
  ['∧', M, 'smash product', /\\wedge\b/g], ['∨', M, 'wedge sum', /\\vee\b/g], ['∪', M, 'union', /\\cup\b/g], ['∩', M, 'intersection', /\\cap\b/g], ['∐', S, 'coproduct', /\\coprod\b|\\sqcup\b/g], ['≅', M, 'isomorphism', /\\cong\b/g],
  ['∅', A, 'empty set', /\\empty(?:set)?\b/g], ['ℤ', A, 'integers', /\\mathbb\{?Z|\\mathbb Z/g], ['ℝ', A, 'real numbers', /\\mathbb\{?R/g], ['ℂ', A, 'complex numbers', /\\mathbb\{?C/g], ['ℕ', A, 'natural numbers', /\\mathbb\{?N/g],
  ['ζ', I, 'zeta function', /\\zeta\b/g], ['η', I, 'unit of an adjunction', /\\eta\b/g], ['ε', I, 'counit of an adjunction', /\\(?:var)?epsilon\b/g], ['σ', I, 'spin', /\\sigma\b/g], ['Σ', M, 'suspension', /\\Sigma\b/g], ['γ', I, 'braid group', /\\gamma\b/g], ['¬', M, 'negation', /\\neg\b/g], ['□', A, 'necessity', /\\Box\b|\\square\b/g], ['∗', M, 'terminal object', /\\ast\b/g], ['√', S, 'square root', /\\sqrt\b/g],
];
const BLACKBOARD = { ℤ: 'Z', ℝ: 'R', ℂ: 'C', ℕ: 'N' }; // KaTeX keeps these under the plain letter

const draw = (inner) => `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor">${inner}</svg>`;
const BOOK = draw('<path d="M8.2 1.5h10.3a2 2 0 0 1 2 2v12.7H8.3c-.9 0-1.7.2-2.4.6V3.8a2.3 2.3 0 0 1 2.3-2.3z"/><path d="M8.3 17.7h12.2v3.3a1.5 1.5 0 0 1-1.5 1.5H8.3a2.4 2.4 0 0 1 0-4.8z" opacity=".62"/>');
const OPEN = draw('<path d="M11.3 5.3C8.7 3.6 5.3 3.2 2 4a.9.9 0 0 0-.7.9v12.9c0 .6.5 1 1.1.9 3.2-.6 6.3-.2 8.9 1.5z"/><path d="M12.7 5.3C15.3 3.6 18.7 3.2 22 4c.4.1.7.5.7.9v12.9c0 .6-.5 1-1.1.9-3.2-.6-6.3-.2-8.9 1.5z" opacity=".72"/>');
const ROW = draw('<rect x="2.5" y="4" width="5" height="17" rx="1.3"/><rect x="8.5" y="2" width="4.2" height="19" rx="1.3" opacity=".7"/><rect x="14.6" y="4.3" width="4.6" height="17" rx="1.3" transform="rotate(-13 17 13)"/>');
const MARK = draw('<path d="M8 1.8h8a2.2 2.2 0 0 1 2.2 2.2v17.3a.9.9 0 0 1-1.4.7L12 18.3 7.2 22a.9.9 0 0 1-1.4-.7V4A2.2 2.2 0 0 1 8 1.8z"/>');
const SAY = draw('<path d="M12 3c5.6 0 10.2 3.7 10.2 8.3s-4.6 8.3-10.2 8.3c-1.1 0-2.2-.1-3.2-.4l-4.3 2.2a.6.6 0 0 1-.9-.7l.9-3.9c-1.7-1.5-2.7-3.4-2.7-5.5C1.8 6.7 6.4 3 12 3z"/>');
const TALK = draw('<path d="M9.2 2.5c4.3 0 7.7 2.8 7.7 6.3s-3.4 6.3-7.7 6.3c-.8 0-1.6-.1-2.3-.3l-3.1 1.6a.5.5 0 0 1-.7-.6l.6-2.9A5.7 5.7 0 0 1 1.5 8.8c0-3.5 3.4-6.3 7.7-6.3z"/><path d="M18.5 8.9c2.3.9 4 2.9 4 5.2 0 1.5-.7 2.9-1.9 4l.6 2.6a.5.5 0 0 1-.7.6l-2.8-1.5c-.7.2-1.4.3-2.1.3-2.7 0-5-1.3-6-3.2 4.8-.2 8.9-3.4 8.9-8z" opacity=".65"/>');
const PEN = draw('<path d="M15.2 3.9 4.7 14.4a2 2 0 0 0-.5.9L3 20.2a.7.7 0 0 0 .8.8l4.9-1.2a2 2 0 0 0 .9-.5L20.1 8.8z"/><path d="m16.3 2.8 4.9 4.9.6-.6a2.5 2.5 0 0 0 0-3.5l-1.4-1.4a2.5 2.5 0 0 0-3.5 0z" opacity=".65"/>');
const CARET = draw('<path d="M8 2.5h8v2h-3v15h3v2H8v-2h3v-15H8z"/>');
const CLOCK = draw('<path fill-rule="evenodd" d="M12 1.8a10.2 10.2 0 1 0 0 20.4 10.2 10.2 0 0 0 0-20.4zm1 4.4a1 1 0 0 0-2 0V12c0 .3.1.6.3.8l3.6 3.3a1 1 0 0 0 1.4-1.5L13 11.6z"/>');
const LENS = draw('<path fill-rule="evenodd" d="M10.3 1.8a8.5 8.5 0 1 0 5 15.4l4.7 4.7a1.4 1.4 0 0 0 2-2l-4.7-4.7a8.5 8.5 0 0 0-7-13.4zm0 2.9a5.6 5.6 0 1 1 0 11.2 5.6 5.6 0 0 1 0-11.2z"/>');
const QUBIT = draw('<path fill-rule="evenodd" d="M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21zm0 1.5a9 9 0 0 1 9 8.4c-1.7-1.9-5.2-2.9-9-2.9s-7.3 1-9 2.9A9 9 0 0 1 12 3zm0 7c5.3 0 8.7 1.7 8.7 3.2S17.3 16.4 12 16.4s-8.7-1.7-8.7-3.2S6.7 10 12 10z"/><path d="m11.3 13.3 4.2-7.6 1.3.7-4.2 7.6z"/><circle cx="16.6" cy="5.4" r="1.9"/>');
const BRAID = draw('<path d="M5 1.5c0 6 14 5 14 11s-14 5-14 10" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><path d="M19 1.5c0 2.8-3 4.1-6 5.3M11 8.2c-3.2 1.2-6 2.3-6 4.6 0 2.5 3 3.3 6.2 4.2M13.5 17.7c3 .9 5.5 2.1 5.5 4.8" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" opacity=".7"/>');

const all = (letter) => `all?letter=${letter}`, ask = (q) => `search?q=${encodeURIComponent(q)}`;
const SETS = {
  library: [[BOOK, '', 'category theory'], [OPEN, '', 'homotopy type theory'], [ROW, '', 'topos theory'], [MARK, '', 'algebraic geometry'], [BOOK, '', 'group theory'], [OPEN, '', 'quantum field theory'], [ROW, '', 'differential geometry'], [BOOK, '', 'type theory'], [MARK, '', 'homotopy theory'], [OPEN, '', 'geometry of physics'], [ROW, '', 'Lie theory'], [BOOK, '', 'analysis']],
  forum: [[SAY, '', 'All discussions', 'forum/'], ['?', T, 'nLab General Discussions', 'forum/'], [TALK, '', 'Mathematics, Physics & Philosophy', 'forum/?c=15'], ['“', T, 'Latest changes', 'forum/?c=2'], ['!', T, 'nLab Technical Matters', 'forum/?c=9'], ['@', T, 'n-Forum', 'forum/?c=17'], ['…', T, 'All discussions', 'forum/'], ['”', T, 'Mathematics, Physics & Philosophy', 'forum/?c=15'], ['&', T, 'nLab General Discussions', 'forum/?c=5']],
  cqts: [[QUBIT, '', 'qubit'], ['|ψ⟩', M, 'quantum state'], [BRAID, '', 'braid group'], ['|0⟩', M, 'qubit'], ['ℏ', A, "Planck's constant"], ['⟨φ|', M, 'Hilbert space'], ['↑', M, 'spin'], ['σ', I, 'Pauli matrix'], ['|1⟩', M, 'quantum measurement'], ['H', M, 'quantum logic gate'], ['τ', I, 'anyon'], ['↓', M, 'spin'], ['⊗', M, 'quantum entanglement'], ['U', I, 'unitary operator'], [BRAID, '', 'topological quantum computation']],
  recent: [['+', T, 'Sandbox'], [PEN, '', 'HowTo'], ['−', T, 'Recent changes', 'recent'], [CLOCK, '', 'Recent changes', 'recent'], ['±', T, 'Latest changes', 'forum/?c=2'], ['✓', M, 'HowTo'], ['→', M, 'All pages', 'all'], ['*', T, 'Sandbox']],
  all: [...'AQGZRMKBWSEXDNYT'].map((c, k) => [c, [T, M, F, C, I][k % 5], `Pages under ${c}`, all(c)]),
  write: [[PEN, '', 'How to write', 'wiki/HowTo/'], ['¶', T, 'Sandbox'], [CARET, '', 'How to write', 'wiki/HowTo/'], ['§', T, 'definition'], ['Aa', T, 'How to write', 'wiki/HowTo/'], ['“ ”', T, 'theorem'], ['∎', A, 'proof'], ['{ }', T, 'Sandbox'], ['&', T, 'nLab General Discussions', 'forum/?c=5'], ['*', T, 'How to write', 'wiki/HowTo/']],
  search: [[LENS, '', 'monad', ask('monad')], ['?', T, 'sheaf', ask('sheaf')], ['“ ”', T, '“natural transformation”', ask('"natural transformation"')], ['*', T, 'homot*', ask('homot*')], ['∧', M, 'topos logic', ask('topos logic')], ['¬', M, 'ring -theory', ask('ring -theory')], [LENS, '', 'anyon', ask('anyon')], ['#', T, 'kind:theorem', ask('kind:theorem')]],
};
SETS.profile = SETS.suggestions = SETS.write;

const ready = (list) => list.map(([sign, font, name, to]) => [BLACKBOARD[sign] || sign, font, name, typeof to === 'string' ? to : pageUrl(name)]);
// null: the page will say itself, once it has loaded
export function symbolsOf(path) {
  const page = /^[a-z]*/.exec(path)[0];
  return page === 'wiki' ? null : ready(SETS[page] || MATHS);
}
// the symbols an article uses, the most frequent first
export function symbolsIn(source) {
  const used = [...MATHS, ...MORE].map((s) => [s, (source.match(s[3]) || []).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([s]) => s);
  if (used.length < 7) { const start = source.length % MATHS.length; for (let k = 0; used.length < 9; k++) { const s = MATHS[(start + k * 5) % MATHS.length]; if (!used.includes(s)) used.push(s); } }
  return ready(used);
}
