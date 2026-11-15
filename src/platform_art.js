// Platform for the Claude-hosted artifact page: db (shared rows) = back office inbox, sample = AI sketch, downloads = save PDF
import { PROMPT } from './prompt.js';
const use = (n) => (window.claude && window.claude.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null));
const memo = {}; const cap = (n) => (memo[n] = memo[n] || use(n));
export const toB64 = (buf) => { let s = ''; const u = new Uint8Array(buf), n = 0x8000; for (let i = 0; i < u.length; i += n) s += String.fromCharCode.apply(null, u.subarray(i, i + n)); return btoa(s); };
const fromB64 = (b64) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };
export const canGPS = false;
export const needsSettings = false;
export const canSend = () => true;
export const canAI = () => true;
export async function getPosition() { throw new Error('Is Claude page mein GPS nahi chalta'); }
const CH = 180000;
export async function submit(cfg, p) {
  const db = await cap('db'); if (!db) throw new Error('Is page ka access (Contributor) chahiye - owner se maango');
  const id = Date.now() + '-' + Math.random().toString(36).slice(2, 7), b64 = toB64(p.pdf), parts = Math.ceil(b64.length / CH);
  for (let i = 0; i < parts; i++) await db.doc(`visits/${id}/parts/p${i}`).set({ i, d: b64.slice(i * CH, (i + 1) * CH) });
  await db.doc(`visits/${id}`).set({ ...p.meta, filename: p.filename, parts, size: p.pdf.byteLength, createdAt: Date.now() });
  return { ok: true, url: '' };
}
export async function sketch(cfg, p) {
  const sample = await cap('sample'); if (!sample) throw new Error('AI is view mein available nahi');
  const lim = await sample.limits().catch(() => null); if (!lim || !lim.images) throw new Error('image bhejna allowed nahi');
  const bin = atob(p.image), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const sk = await sample.json(PROMPT + '\nExtra info typed by the visitor (paper wins on conflict): ' + JSON.stringify(p.context || {}) + '\nReturn the JSON now.',
    { images: [new Blob([u], { type: 'image/jpeg' })], modelTier: 'default' });
  return { ok: true, sketch: sk };
}
export async function share(v, toast) {
  const dl = await cap('downloads'); if (!dl) return toast('Save is view mein available nahi');
  try { await dl.save({ filename: v.name, data: new Blob([v.pdf], { type: 'application/pdf' }) }); } catch (e) { if (e && e.code !== 'declined') toast('Save nahi hua: ' + (e.message || e.code)); }
}
export const backoffice = {
  async subscribe(cb, err) {
    const db = await cap('db'); if (!db) { err(new Error('db nahi mila')); return () => {}; }
    return db.collection('visits').orderBy('createdAt', 'desc').limit(200).onSnapshot((s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))), err);
  },
  async fetchPdf(id, parts) {
    const db = await cap('db'); let b64 = '';
    for (let i = 0; i < parts; i++) { const s = await db.doc(`visits/${id}/parts/p${i}`).get(); if (!s.exists) throw new Error('PDF ka hissa nahi mila'); b64 += s.data().d; }
    return fromB64(b64);
  },
};

export async function nearby(lat, lon) {
  const sample = await cap('sample'); if (!sample) throw new Error('AI is view mein available nahi');
  return sample.json('You are helping a property valuer in India. For the GPS point lat=' + lat + ', lon=' + lon + ', use your geographic knowledge to identify the place and the NEAREST (straight-line distance, km, one decimal) railway station, bus stand (bus station / main bus stop) and hospital. '
    + 'Reply with only JSON: {"village":"","tehsil":"","district":"","state":"","railway":[{"name":"","km":0}],"bus":[{"name":"","km":0}],"hospital":[{"name":"","km":0}]} with up to 3 items each, nearest first. '
    + 'Use real place names you are reasonably sure exist near this point; if unsure about an item or a field, leave it out or use an empty string. Do not invent names.', { modelTier: 'default' });
}
export const showGeo = true;
export const canExcel = false;
export const buildSrgExcel = null;
export const shareFile = async () => {};
