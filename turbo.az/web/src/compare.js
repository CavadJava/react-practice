import { useSyncExternalStore } from 'react';

// Müqayisə siyahısı (maks. 3 elan) — localStorage-də saxlanır, bütün komponentlər arasında paylaşılır.
const KEY = 'turbo-compare';
export const COMPARE_MAX = 3;
const subs = new Set();

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === "string" && /^\d+$/.test(x)).slice(0, COMPARE_MAX) : [];
  } catch { return []; }
}
let ids = read();

function set(next) {
  ids = next;
  try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch {}
  subs.forEach((f) => f());
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (e.key === KEY) { ids = read(); subs.forEach((f) => f()); } });
}

const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };

export function useCompare() {
  const list = useSyncExternalStore(subscribe, () => ids);
  const has = (id) => list.includes(id);
  const full = list.length >= COMPARE_MAX;
  const toggle = (id) => {
    if (ids.includes(id)) set(ids.filter((x) => x !== id));
    else if (ids.length < COMPARE_MAX) set([...ids, id]);
  };
  const clear = () => set([]);
  return { ids: list, has, full, toggle, clear };
}
