// tiny IndexedDB key-value + visit history
const DB = 'sitevisit', V = 1;
function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, V);
    r.onupgradeneeded = () => { const db = r.result; db.createObjectStore('kv'); db.createObjectStore('visits', { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const MEM = { kv: new Map(), visits: new Map() };
async function tx(store, mode, fn) {
  let db; try { db = await open(); } catch (e) { return memTx(store, fn); }
  return new Promise((res, rej) => { const t = db.transaction(store, mode); const s = t.objectStore(store); const out = fn(s); t.oncomplete = () => res(out.result); t.onerror = () => rej(t.error); });
}
export const kvGet = (k) => tx('kv', 'readonly', (s) => s.get(k));
export const kvSet = (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k));
export const kvDel = (k) => tx('kv', 'readwrite', (s) => s.delete(k));
export const visitPut = (v) => tx('visits', 'readwrite', (s) => s.put(v));
export const visitGet = (id) => tx('visits', 'readonly', (s) => s.get(id));
export const visitAll = async () => (await tx('visits', 'readonly', (s) => s.getAll())).sort((a, b) => b.createdAt - a.createdAt);
export const visitDel = (id) => tx('visits', 'readwrite', (s) => s.delete(id));

function memTx(store, fn) {   // IndexedDB blocked (private/sandboxed view): keep data in memory only
  const m = MEM[store], r = {};
  const o = { get: (k) => { r.result = m.get(k); return r; }, getAll: () => { r.result = [...m.values()]; return r; },
    put: (v, k) => { m.set(store === 'kv' ? k : v.id, v); return r; }, delete: (k) => { m.delete(k); return r; } };
  fn(o); return Promise.resolve(r.result);
}
