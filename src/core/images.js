// Pictures added from the computer. While a page is a draft they stay in this browser (IndexedDB) and the source
// names them: ![a square](nlab-image:k3x9…). Publishing puts them on the site and writes their addresses instead.
import { currentUser, storeImage } from './db.js';

const SCHEME = 'nlab-image:', REF = /nlab-image:([\w-]+)/g;
const shown = new Map(); // id → its address in this window
let dbP;
const store = (mode) => (dbP ??= new Promise((ok, no) => {
  const r = indexedDB.open('nlab-images', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
})).then((db) => db.transaction('files', mode).objectStore('files'));
const done = (request) => new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); });

export const isPicture = (file) => /^image\//.test(file?.type || '');

// Drawn anew at a sensible size: a photo becomes light, and leaves behind where and with what it was taken.
async function light(file) {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    await img.decode();
    if (file.type === 'image/gif') { if (file.size > 5e6) throw new Error('This animation is over 5 MB. Choose a smaller one.'); return file; }
    const vector = file.type === 'image/svg+xml', w = img.naturalWidth || 800, h = img.naturalHeight || 600, k = Math.min(vector ? 2 : 1, 2000 / Math.max(w, h));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(w * k), height: Math.round(h * k) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('This picture could not be read.'))), 'image/webp', 0.88));
  } catch (e) {
    throw e.name === 'EncodingError' ? new Error('This kind of picture cannot be opened here. Save it as PNG or JPEG first.') : e;
  } finally { URL.revokeObjectURL(url); }
}

export async function keepImage(file) {
  const blob = await light(file), id = crypto.randomUUID().replaceAll('-', '').slice(0, 16);
  await done((await store('readwrite')).put(blob, id));
  shown.set(id, URL.createObjectURL(blob));
  return SCHEME + id;
}
const load = async (id) => {
  if (!shown.has(id)) { const blob = await done((await store('readonly')).get(id)); if (blob) shown.set(id, URL.createObjectURL(blob)); }
  return shown.get(id);
};
export const imageAddress = async (src) => (src.startsWith(SCHEME) ? load(src.slice(SCHEME.length)) : src);

// in rendered HTML: the picture itself where it is at hand; the others follow with fillImages
export const showImages = (html) => (html.includes(SCHEME) ? html.replace(/(<img\b[^>]*?)\ssrc="nlab-image:([\w-]+)"/g, (_, head, id) => `${head} data-src="${SCHEME}${id}"${shown.has(id) ? ` src="${shown.get(id)}"` : ''}`) : html);
export function fillImages(root) {
  root.querySelectorAll(`img[data-src^="${SCHEME}"]:not([src])`).forEach((img) => load(img.dataset.src.slice(SCHEME.length)).catch(() => null).then((url) => {
    if (url) img.src = url; else img.replaceWith(Object.assign(document.createElement('span'), { className: 'img-away', textContent: 'This picture is in the browser it was added in.' }));
  }));
}

// the source with every picture on the site
export async function publishImages(source) {
  const ids = [...new Set([...source.matchAll(REF)].map((m) => m[1]))];
  if (!ids.length) return source;
  if (!currentUser()) throw new Error('Sign in first: the pictures of this page are put on the site with it.');
  const at = new Map();
  for (const id of ids) {
    const blob = await done((await store('readonly')).get(id));
    if (!blob) throw new Error('One of the pictures is in another browser. Add it again here, or publish from there.');
    at.set(id, await storeImage(id, blob));
  }
  return source.replace(REF, (_, id) => at.get(id));
}
