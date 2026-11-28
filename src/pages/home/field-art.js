// Home: a small living picture on each field tile, drawn in the field's own language.
//   category theory — a commuting square whose arrows draw themselves once
//   homotopy        — a based loop that deforms continuously (a homotopy, literally)
//   physics         — an atom with electrons on three orbits
//   logic           — a proof tree that builds itself from the leaves down
//   geometry        — a turning globe of meridians
//   algebra         — the cyclic group C₆ acting on a hexagon: a marker steps from vertex to vertex
// The pictures are small and slow; the square and the proof draw once and then stay. Animations run
// only while the tile is on screen, and not at all with reduced motion.

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NS = 'http://www.w3.org/2000/svg';

const ARROW = `<defs><marker id="fa-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
  <path d="M0 1 L9 5 L0 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>`;

const art = {
  // X → Y, X → Z, Y → W, Z → W, and the diagonal X → W
  0: `${ARROW}
    <g class="fa-obj"><text x="34" y="38">X</text><text x="160" y="38">Y</text><text x="34" y="128">Z</text><text x="160" y="128">W</text></g>
    <g class="fa-arrows" marker-end="url(#fa-head)">
      <path pathLength="1" style="--i:0" d="M54 32 H150"/>
      <path pathLength="1" style="--i:1" d="M40 46 V108"/>
      <path pathLength="1" style="--i:2" d="M166 46 V108"/>
      <path pathLength="1" style="--i:3" d="M54 122 H150"/>
      <path pathLength="1" style="--i:4" class="fa-diag" d="M56 46 L150 108"/>
    </g>
    <circle class="fa-check" cx="103" cy="77" r="7"/>`,

  2: `<path class="fa-loop" d="M100 112 C 52 112 40 60 70 40 C 92 26 124 24 140 44 C 160 70 150 112 100 112 Z">
      <animate attributeName="d" dur="18s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.33;.66;1"
        keySplines=".45 0 .55 1;.45 0 .55 1;.45 0 .55 1" values="
        M100 112 C 52 112 40 60 70 40 C 92 26 124 24 140 44 C 160 70 150 112 100 112 Z;
        M100 112 C 30 100 74 70 60 30 C 96 54 110 10 150 30 C 130 70 176 96 100 112 Z;
        M100 112 C 80 104 86 92 90 84 C 96 76 104 76 110 84 C 114 92 120 104 100 112 Z;
        M100 112 C 52 112 40 60 70 40 C 92 26 124 24 140 44 C 160 70 150 112 100 112 Z"/></path>
    <path class="fa-ghost" d="M100 112 C 30 100 74 70 60 30 C 96 54 110 10 150 30 C 130 70 176 96 100 112 Z"/>
    <circle class="fa-base" cx="100" cy="112" r="5"/>`,

  9: `<circle class="fa-nucleus" cx="100" cy="70" r="9"/>
    <g class="fa-orbits">
      <ellipse id="fa-o1" cx="100" cy="70" rx="78" ry="24"/>
      <ellipse cx="100" cy="70" rx="78" ry="24" transform="rotate(60 100 70)"/>
      <ellipse cx="100" cy="70" rx="78" ry="24" transform="rotate(-60 100 70)"/>
    </g>
    <g class="fa-electrons">
      <circle r="4.5"><animateMotion dur="9s" repeatCount="indefinite" path="M22 70 a78 24 0 1 0 156 0 a78 24 0 1 0 -156 0"/></circle>
      <g transform="rotate(60 100 70)"><circle r="4.5"><animateMotion dur="12s" begin="-4s" repeatCount="indefinite" path="M22 70 a78 24 0 1 0 156 0 a78 24 0 1 0 -156 0"/></circle></g>
      <g transform="rotate(-60 100 70)"><circle r="4.5"><animateMotion dur="10.5s" begin="-7s" repeatCount="indefinite" path="M22 70 a78 24 0 1 0 156 0 a78 24 0 1 0 -156 0"/></circle></g>
    </g>`,

  // leaves at the top, inference lines, one conclusion at the bottom
  6: `<g class="fa-proof">
      <g style="--i:0"><path d="M28 22 H62"/><path d="M78 22 H112"/><path d="M128 22 H150"/><path d="M160 22 H182"/></g>
      <g style="--i:1"><path class="fa-rule" d="M22 38 H118"/><path class="fa-rule" d="M124 38 H188"/></g>
      <g style="--i:2"><path d="M46 56 H94"/><path d="M136 56 H176"/></g>
      <g style="--i:3"><path class="fa-rule" d="M38 74 H184"/></g>
      <g style="--i:4"><path d="M84 92 H140"/></g>
      <g style="--i:5"><text x="112" y="124">⊢</text></g>
    </g>`,

  3: `<circle class="fa-rim" cx="100" cy="70" r="56"/>
    <ellipse class="fa-eq" cx="100" cy="70" rx="56" ry="15"/>
    <ellipse class="fa-eq" cx="100" cy="44" rx="45" ry="11"/>
    <ellipse class="fa-eq" cx="100" cy="96" rx="45" ry="11"/>
    ${[0, 1, 2, 3].map((k) => `<ellipse class="fa-mer" cx="100" cy="70" rx="56" ry="56">
      <animate attributeName="rx" dur="20s" begin="${-5 * k}s" repeatCount="indefinite" values="56;0;56" keyTimes="0;.5;1" calcMode="spline" keySplines=".37 0 .63 1;.37 0 .63 1"/></ellipse>`).join('')}
    <circle class="fa-pt" cx="100" cy="70" r="4.5">
      <animate attributeName="cx" dur="20s" repeatCount="indefinite" values="44;156;44" keyTimes="0;.5;1" calcMode="spline" keySplines=".37 0 .63 1;.37 0 .63 1"/>
      <animate attributeName="opacity" dur="20s" repeatCount="indefinite" values="1;1;.2;1" keyTimes="0;.5;.75;1"/></circle>`,

  1: (() => {
    const pts = Array.from({ length: 6 }, (_, k) => {
      const a = (Math.PI / 3) * k - Math.PI / 2;
      return [100 + 54 * Math.cos(a), 70 + 54 * Math.sin(a)];
    });
    const poly = pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L');
    const star1 = [0, 2, 4].map((k) => pts[k].map((v) => v.toFixed(1)).join(' ')).join(' L');
    const star2 = [1, 3, 5].map((k) => pts[k].map((v) => v.toFixed(1)).join(' ')).join(' L');
    return `<g class="fa-hex"><path class="fa-poly" d="M${poly} Z"/><path class="fa-star" d="M${star1} Z"/><path class="fa-star" d="M${star2} Z"/>
      ${pts.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4"/>`).join('')}</g>
      <circle class="fa-act" r="7"><animateMotion dur="15s" repeatCount="indefinite" calcMode="linear" keyPoints="0;0;.1667;.1667;.3333;.3333;.5;.5;.6667;.6667;.8333;.8333;1"
        keyTimes="0;.0833;.1667;.25;.3333;.4167;.5;.5833;.6667;.75;.8333;.9167;1" path="M${poly} Z"/></circle>
      <text class="fa-label" x="100" y="76">C₆</text>`;
  })(),
};

export function fieldArt(root = document) {
  const tiles = [...root.querySelectorAll('.h-field')].filter((t) => /field=(\d+)/.test(t.getAttribute('href') || ''));
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => entries.forEach((e) => {
    const svg = e.target.querySelector('.fa');
    if (!svg) return;
    svg.classList.toggle('is-paused', !e.isIntersecting);
    if (e.isIntersecting) svg.unpauseAnimations?.(); else svg.pauseAnimations?.();
  }), { rootMargin: '80px' }) : null;

  tiles.forEach((tile) => {
    const f = +/field=(\d+)/.exec(tile.getAttribute('href'))[1];
    if (!(f in art)) return;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', `fa fa-${f}`);
    svg.setAttribute('viewBox', '0 0 200 140');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.innerHTML = art[f];
    tile.prepend(svg);
    if (reduce) { svg.pauseAnimations?.(); svg.setCurrentTime?.(2.4); return; }
    if (io) { svg.classList.add('is-paused'); svg.pauseAnimations?.(); io.observe(tile); }
  });
}
