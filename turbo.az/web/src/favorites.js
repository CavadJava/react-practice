import { useSyncExternalStore } from 'react';

// Favourites: full card data is stored (not just ids) so the page renders
// without refetching turbo.az. Shared across tabs via the storage event.
const KEY = 'turbo-favs';
const subs = new Set();

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => x && typeof x.id === 'string') : [];
  } catch { return []; }
}
let list = read();

function write(next) {
  list = next;
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch {}
  subs.forEach((f) => f());
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (e.key === KEY) { list = read(); subs.forEach((f) => f()); } });
}

const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };

export function useFavorites() {
  const items = useSyncExternalStore(subscribe, () => list);
  const has = (id) => items.some((x) => x.id === id);
  const toggle = (it) => write(has(it.id) ? list.filter((x) => x.id !== it.id) : [{ ...it, savedAt: Date.now() }, ...list]);
  return { items, has, toggle, clear: () => write([]) };
}
