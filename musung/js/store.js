// 無聲 — 필름통 (IndexedDB). 사용할 수 없으면 메모리에만 둔다.

const DB = 'musung', STORE = 'items';
let dbp = null;
const mem = [];
let memId = 1;

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function tx(mode, fn) {
  dbp = dbp || open();
  const db = await dbp;
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => res(req && req.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

export async function add(item) {
  try { return await tx('readwrite', s => s.add(item)); }
  catch { const id = memId++; mem.push({ ...item, id }); return id; }
}

export async function all() {
  try { return (await tx('readonly', s => s.getAll())).concat(mem).sort((a, b) => a.created - b.created); }
  catch { return mem.slice(); }
}

export async function remove(id) {
  const i = mem.findIndex(m => m.id === id);
  if (i >= 0) { mem.splice(i, 1); return; }
  try { await tx('readwrite', s => s.delete(id)); } catch {}
}
