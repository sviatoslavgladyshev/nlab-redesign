// One leaf of the open book, with something printed on both sides. It is made of narrow strips, each hinged on the one
// before, so that it bends: the outer edge is lifted first, the rest follows, and the edge comes down last. The whole
// movement is worked out beforehand and handed to the browser as animations, which run evenly whatever the page is doing.
const TIME = 880, STEPS = 32;
const ease = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * x * (x * (6 * x - 15) + 10); };

// draw front and back: functions that fill a page element
export function makeLeaf(stack, side, front, back, { turned = false, fast = false } = {}) {
  const W = side.clientWidth, el = document.createElement('div'), F = document.createElement('section'), B = document.createElement('section');
  el.className = 'op-leaf';
  F.className = 'op-page is-front'; B.className = 'op-page is-back'; front(F); back(B);
  const N = F.querySelectorAll('*').length + B.querySelectorAll('*').length > 2500 ? 6 : 12, w = W / N, moves = [];
  // the angle of strip i at time t: strips further out start earlier and arrive later
  const angle = (i, t) => { const near = 1 - (i + 1) / N; return -180 * ease((t - 0.27 * near) / (1 - 0.5 * near)); };
  const times = Array.from({ length: STEPS + 1 }, (_, k) => k / STEPS);
  const move = (node, frames) => { const a = node.animate(frames, { duration: fast ? 1 : TIME, fill: 'both', easing: 'linear' }); a.pause(); moves.push(a); };
  let parent = el;
  for (let i = 0; i < N; i++) {
    const strip = document.createElement('div');
    strip.className = 'op-strip'; strip.style.cssText = `left:${i ? w : side.offsetLeft}px;width:${w}px`;
    [F, B].forEach((page, k) => {
      const face = document.createElement('div'), copy = page.cloneNode(true), shade = document.createElement('i');
      face.className = `op-face${k ? ' is-under' : ''}${i === N - 1 ? ' is-outer' : ''}`; face.style.width = `${i === N - 1 ? w : w + 1}px`;
      copy.style.cssText = `width:${W}px;left:${k ? -(W - (i + 1) * w - (i === N - 1 ? 0 : 1)) : -i * w}px`;
      face.append(copy, shade); strip.append(face);
      // the light comes from the upper left: a page darkens as it turns away from it
      move(shade, { opacity: times.map((t) => { const a = -angle(i, t) * Math.PI / 180; return (k ? 0.36 * Math.max(0, Math.sin(a)) ** 1.4 : 0.2 * Math.sin(a) + 0.04 * Math.sin(2 * a)).toFixed(4); }) });
    });
    move(strip, { transform: times.map((t) => `rotateY(${(angle(i, t) - (i ? angle(i - 1, t) : 0)).toFixed(3)}deg)`) });
    parent.append(strip); parent = strip;
  }
  // the shadow it throws on the pages beneath, first on the right and then on the left
  for (const s of ['right', 'left']) {
    const cast = document.createElement('i');
    cast.className = `op-cast is-${s}`; el.prepend(cast);
    move(cast, { opacity: times.map((t) => { const a = -angle(N - 1, t) * Math.PI / 180; return (s === 'right' ? Math.sin(a) * (1 + Math.cos(a)) / 1.3 : Math.sin(a) * (1 - Math.cos(a)) / 1.3).toFixed(4); }) });
  }
  const length = moves[0].effect.getTiming().duration, seek = (p) => { el.classList.toggle('is-moving', p > 0 && p < 1); moves.forEach((a) => { a.pause(); a.currentTime = p * length; }); };
  seek(turned ? 1 : 0);
  stack.append(el);
  return {
    el, seek,
    async play(forward) {
      el.classList.add('is-moving');
      moves.forEach((a) => { a.playbackRate = forward ? 1 : -1; a.play(); });
      await Promise.all(moves.map((a) => a.finished.catch(() => {})));
      el.classList.remove('is-moving');
      moves.forEach((a) => a.pause());
    },
    hurry() { moves.forEach((a) => a.updatePlaybackRate(Math.sign(a.playbackRate) * 2.8)); },
  };
}
