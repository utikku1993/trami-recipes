// One small key-value store in IndexedDB. Nothing leaves the phone.
const open = () => new Promise((ok, no) => {
  const q = indexedDB.open('trami', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('kv');
  q.onsuccess = () => { q.result.onversionchange = () => q.result.close(); ok(q.result); };
  q.onerror = () => no(q.error);
});
let db;
const conn = () => (db ??= open());
export async function loadAll() {
  const d = await conn();
  return new Promise((ok, no) => {
    const out = {}, q = d.transaction('kv').objectStore('kv').openCursor();
    q.onsuccess = () => { const c = q.result; if (c) { out[c.key] = c.value; c.continue(); } else ok(out); };
    q.onerror = () => no(q.error);
  });
}
/** Writes several keys in one transaction, so a backup restore is all or nothing. */
export async function save(obj) {
  const d = await conn(), copy = structuredClone(obj);
  return new Promise((ok, no) => {
    const t = d.transaction('kv', 'readwrite'), s = t.objectStore('kv');
    for (const [k, v] of Object.entries(copy)) s.put(v, k);
    t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error);
  });
}
