// What the site derives from an nLab page's source: its summary, kind, fields, links and alternative names.
// Plain JavaScript with no dependencies, shared by the build scripts (scripts/mirror-index.mjs, Node)
// and the Edge Functions (supabase/functions/*, Deno), so a page looks the same however it was loaded.

// Last traces of source code in a line of plain text: numbered characters (&#246;), LaTeX spacing (\\,) and escapes, dashes.
// Safe to apply twice, so it also cleans summaries that were stored before.
export function tidy(t) {
  return String(t || '')
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => char(parseInt(n, 16), m)).replace(/&#(\d+);/g, (m, n) => char(+n, m))
    .replace(/&lbrack;/g, '[').replace(/&rbrack;/g, ']').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/\\([[\]'"`*_#&%.()-])/g, '$1').replace(/\\[,;:!>]/g, ' ').replace(/\\([^\\]{1,60})\\(?![a-zA-Z])/g, (m, set) => `{${set.trim()}}`).replace(/\\ /g, ' ').replace(/\\[a-zA-Z]+(?![a-zA-Z])/g, '').replace(/\\/g, '')
    .replace(/\$/g, '').replace(/(\s)---?(?=\s)/g, '$1–').replace(/---/g, '—').replace(/--/g, '–')
    .replace(/\(\s*,\s*/g, '(').replace(/,(\s*,)+/g, ',').replace(/\s+([,.;:])(?=\s|$)/g, '$1')
    .replace(/\s+/g, ' ').trim();
}
const char = (n, raw) => { try { return n > 31 ? String.fromCodePoint(n) : ' '; } catch { return raw; } };

/* ---------- summary: the first real paragraph, preferring the "Idea" section ---------- */
export function plain(t) {
  return tidy(t
    .replace(/\[\[!\w+[^\]]*\]\]/g, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\{:[^}]*\}/g, '').replace(/<[^>]+>/g, '')
    .replace(/\$\$[\s\S]*?\$\$/g, ' … ')
    .replace(/\\(mathbb|mathcal|mathbf|mathrm|operatorname|text|mathsf|mathfrak)\{([^}]*)\}/g, '$2')
    .replace(/\\(to|rightarrow|longrightarrow)\b/g, '→').replace(/\\(simeq|cong)\b/g, '≃').replace(/\\infty\b/g, '∞').replace(/\\in\b/g, '∈').replace(/\\times\b/g, '×').replace(/\\otimes\b/g, '⊗')
    .replace(/\\[a-zA-Z]+/g, '').replace(/(\\?)[{}]/g, (m, set) => (set ? m[1] : '')).replace(/\$/g, '')
    .replace(/(\*\*|__|\*|_)(\S[^*_]*?)\1/g, '$2')
    .replace(/&lbrack;/g, '[').replace(/&rbrack;/g, ']').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/g, '')
    .replace(/---/g, '—').replace(/--/g, '–'));
}

export function summarize(src) {
  const body = src.replace(/\r/g, '');
  const at = body.search(/^#+\s*(Idea|Definition|Statement|Overview)\b/im);
  const paras = (at >= 0 ? body.slice(at) : body).split(/\n\s*\n/);
  let fallback = '';
  const cut = (t) => (t.length > 230 ? `${t.slice(0, 230).replace(/\s+\S*$/, '')}…` : t);
  for (const raw of paras) {
    const p = raw.trim();
    if (!p || /^(#|>|\+--|=--|\*|\{:|\\|\[\[!|\||\d+\.|-\s|<)/.test(p)) continue;
    const t = plain(p);
    if (t.length < 40) continue;
    if (t.length < 60 || /[:,]$/.test(t) || /^(So|Thus|Hence|Then|Here|In particular),? /.test(t)) { fallback ||= t; continue; }
    return cut(t);
  }
  return fallback ? cut(fallback) : '';
}

/* ---------- structure: categories, subject menus, links, alternative names ---------- */
export const categoriesOf = (src) => [...src.matchAll(/^category:\s*(.+)$/gim)]
  .flatMap((m) => m[1].split(',').map((c) => c.trim().toLowerCase())).filter(Boolean);

// "[[!include X - contents]]": the subject menus a page belongs to
export const includesOf = (src) => [...new Set([...src.matchAll(/\[\[!include\s+(.+?)\s+-\s+contents\s*\]\]/g)].map((m) => m[1].trim()))];

// lower-cased names of the pages this page links to
export const linksOf = (src) => [...new Set([...src.replace(/\[\[!include[^\]]*\]\]/g, '').matchAll(/\[\[([^\]|#!][^\]|#]*)/g)]
  .map((m) => m[1].trim().toLowerCase()))];

// "[[!redirects X]]": other names that lead to this page
export const aliasesOf = (src) => [...src.matchAll(/\[\[!redirects\s+([^\]]+?)\s*\]\]/g)].map((m) => m[1].trim());

/* ---------- kind and field, for the Library ---------- */
// Fields group the nLab's subject menus ("X - contents" includes) and category tags.
export const FIELDS = {
  'Category theory': ['category theory', 'higher category theory', '2-category theory', '(0,1)-category theory', 'monoidal categories', 'infinity-limits', 'relations', 'equality and equivalence', 'duality', 'enriched category theory', 'categorical algebra', 'category'],
  Algebra: ['higher algebra', 'algebra', 'group theory', 'representation theory', 'homological algebra', 'monoid theory', 'higher linear algebra', 'differential graded objects', 'linear algebra', 'ring theory', 'number theory', 'arithmetic'],
  'Homotopy theory & topology': ['homotopy', 'topology', 'stable homotopy theory', 'model category theory', 'algebraic topology', 'manifolds and cobordisms', 'bundles', 'knot theory', 'mapping space', 'fibrations', 'homotopy theory'],
  Geometry: ['synthetic differential geometry', 'higher geometry', 'supergeometry', 'arithmetic geometry', 'complex geometry', 'Riemannian geometry', 'symplectic geometry', 'higher spin geometry', 'algebraic geometry', 'differential geometry', 'noncommutative geometry', 'geometry'],
  Cohomology: ['cohomology', 'differential cohomology', 'infinity-Chern-Weil theory', 'index theory', 'K-theory', 'motivic cohomology'],
  'Topos theory': ['topos theory', '(infinity,1)-topos', 'cohesive infinity-toposes', 'descent and locality', 'modalities', 'sheaf theory'],
  'Logic & foundations': ['type theory', 'constructivism', 'foundations', 'model theory', 'deduction and induction', 'universe', 'logic', 'set theory', 'foundational axiom', 'computer science', 'software'],
  'Lie theory': ['infinity-Lie theory', 'Lie theory'],
  Analysis: ['analysis', 'measure theory', 'functional analysis', 'integration theory', 'probability', 'operator algebra'],
  Physics: ['string theory', 'functorial quantum field theory', 'infinity-Chern-Simons theory', 'physics', 'quantum field theory', 'gravity', 'fields and quanta', 'solid state physics', 'quantum mechanics', 'algebraic quantum field theory'],
  Combinatorics: ['graph theory', 'combinatorics'],
};
// subject (lower-cased) → index of its field in FIELDS
export const SUBJECT_FIELD = new Map(Object.keys(FIELDS).flatMap((f, i) => FIELDS[f].map((sub) => [sub.toLowerCase(), i])));

export function kindOf(name, cats) {
  if (/sandbox/i.test(name)) return 's';
  if (cats.includes('people')) return 'p';
  if (cats.includes('reference')) return 'r';
  if (cats.includes('disambiguation')) return 'd';
  if (/\b(theorem|lemma|conjecture|hypothesis|principle|correspondence|formula|inequality|duality|equivalence|criterion|axiom)s?\b/i.test(name)) return 't';
  return 'c';
}

// bit i set = the page belongs to field i, by its own subject menus and categories
// (the full build also gives people the fields of the pages that cite them; see scripts/mirror-index.mjs)
export function fieldsOf(src, cats = categoriesOf(src)) {
  let mask = 0;
  for (const s of [...includesOf(src), ...cats]) {
    const f = SUBJECT_FIELD.get(s.toLowerCase());
    if (f != null) mask |= 1 << f;
  }
  return mask;
}

// Everything the database keeps about a page, from its name and source
export function pageMeta(name, src) {
  const cats = categoriesOf(src);
  return { kind: kindOf(name, cats), summary: summarize(src), fields: fieldsOf(src, cats), links: linksOf(src).filter((l) => l && l.length <= 300).slice(0, 2000), aliases: aliasesOf(src) };
}
