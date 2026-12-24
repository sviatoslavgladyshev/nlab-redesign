// The picture dialog: drop a file, choose one, paste one, or give a web address; then say what it shows.
//   askPicture({ src, alt })  →  { src, alt } or null
import { esc } from '../../core/nlab.js';
import { imageAddress, isPicture, keepImage } from '../../core/images.js';
import { icons } from '../../ui/app.js';
import { clearFieldError, fieldError, keepCaret } from '../../ui/ask.js';

export const pictureSource = ({ src, alt = '', width }) => (width ? `<img src="${esc(src)}" alt="${esc(alt)}" width="${Math.round(width)}">` : `![${alt.replace(/[[\]\n]/g, ' ').trim()}](${src})`);
const plain = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
export function parsePicture(source) {
  const s = source.trim(), md = s.match(/^!\[([^\]\n]*)\]\(([^)\s]+)\)$/);
  if (md) return { alt: md[1], src: md[2], width: 0 };
  if (!/^<img\b[^<>]*>$/.test(s) || /\s(style|class|id|align|height)=/.test(s)) return null; // written with more care than kept here
  const get = (k) => plain(s.match(new RegExp(`\\s${k}="([^"]*)"`))?.[1] || '');
  return get('src') ? { src: get('src'), alt: get('alt'), width: parseInt(get('width'), 10) || 0 } : null;
}

export function askPicture({ src = '', alt = '' } = {}) {
  return new Promise((resolve) => {
    const box = document.createElement('dialog');
    keepCaret(box);
    box.className = 'modal ask pic-ask';
    box.setAttribute('aria-labelledby', 'pic-title');
    box.innerHTML = `<form method="dialog"><h2 id="pic-title">${src ? 'Your picture' : 'Add a picture'}</h2>
      <button type="button" class="pic-drop"><i data-lucide="image"></i><b>Drop a picture here</b><span>or choose one from your computer</span><img alt="" hidden></button>
      <input type="file" accept="image/*" hidden>
      <label class="pic-url">Or its web address<input name="url" type="text" inputmode="url" placeholder="https://" autocomplete="off" spellcheck="false"></label>
      <label class="pic-alt" hidden>What does it show?<input name="alt" placeholder="A commutative square" autocomplete="off"></label>
      <div class="modal-actions"><button type="button" class="tbtn" data-no>Cancel</button><button type="submit" class="tbtn primary"><i data-lucide="check"></i><span>${src ? 'Save' : 'Add picture'}</span></button></div></form>`;
    document.body.append(box);
    icons();
    const $ = (s) => box.querySelector(s), drop = $('.pic-drop'), file = $('[type=file]'), url = $('[name=url]'), img = drop.querySelector('img');
    let now = '', answer = null, turn = 0, bad = '';
    const show = async (next) => {
      const mine = ++turn, address = await imageAddress(next).catch(() => null);
      if (mine !== turn) return;
      if (!address) { fieldError(url, 'There is no picture at this address'); return; }
      img.onload = () => { if (mine === turn) { now = next; img.hidden = false; drop.classList.add('has-pic'); $('.pic-alt').hidden = false; $('.pic-url').hidden = !!next.startsWith('nlab-image:'); clearFieldError(); } };
      img.onerror = () => { if (mine === turn) { now = ''; bad = next; img.hidden = true; drop.classList.remove('has-pic'); fieldError(url, 'There is no picture at this address'); } };
      img.src = address;
    };
    const take = async (f) => {
      if (!isPicture(f)) { fieldError(url, 'That file is not a picture'); return; }
      drop.classList.add('is-busy');
      try { await show(await keepImage(f)); $('[name=alt]').focus(); } catch (e) { fieldError(url, e.message); }
      drop.classList.remove('is-busy');
    };
    drop.addEventListener('click', () => file.click());
    file.addEventListener('change', () => { if (file.files[0]) take(file.files[0]); file.value = ''; });
    box.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
    box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) drop.classList.remove('is-over'); });
    box.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('is-over'); if (e.dataTransfer.files[0]) take(e.dataTransfer.files[0]); });
    box.addEventListener('paste', (e) => { const f = [...e.clipboardData.files].find(isPicture); if (f) { e.preventDefault(); take(f); } });
    let typing = 0;
    url.addEventListener('input', () => { clearTimeout(typing); turn += 1; now = ''; const v = url.value.trim(); if (/^https?:\/\/\S+\.\S+/i.test(v)) typing = setTimeout(() => show(v), 350); });
    $('form').addEventListener('submit', (e) => {
      const v = url.value.trim();
      if (!now && v !== bad && /^https?:\/\/\S+$/i.test(v)) now = v; // slow to load: taken at its word
      if (!now) { e.preventDefault(); fieldError(url, v && v === bad ? 'There is no picture at this address' : v ? 'A web address starts with https://' : 'Drop a picture above, or paste its address'); return; }
      answer = { src: now, alt: $('[name=alt]').value.trim() };
    });
    $('[data-no]').addEventListener('click', () => box.close());
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    box.addEventListener('close', () => { turn += 1; box.remove(); resolve(answer); });
    box.showModal();
    if (src) { if (!src.startsWith('nlab-image:')) url.value = src; $('[name=alt]').value = alt; show(src); }
    drop.focus({ focusVisible: false });
  });
}
