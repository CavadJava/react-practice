// Dərs tamamlama işarəsi. Yalnız bu brauzerdə saxlanılır (per-viewer rahatlıq); server-də yoxdur.
import { useSyncExternalStore } from 'react';

const KEY = 'tedris-progress';
const listeners = new Set();

function read() {
  try {
    const raw = window.localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

let cache = read();

function write(set) {
  cache = set;
  try {
    window.localStorage.setItem(KEY, JSON.stringify([...set]));
  } catch {
    /* localStorage yoxdursa, yalnız sessiya ərzində işləyir */
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function isDone(path) {
  return cache.has(path);
}

export function toggleDone(path) {
  const next = new Set(cache);
  if (next.has(path)) next.delete(path);
  else next.add(path);
  write(next);
}

// Komponentdə: həmin yolun tamamlanıb-tamamlanmadığı (dəyişəndə yenilənir)
export function useDone(path) {
  return useSyncExternalStore(subscribe, () => cache.has(path));
}
