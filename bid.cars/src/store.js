import { useEffect, useState, useSyncExternalStore } from 'react';

const KEY = 'bidcars.watch';
let watch; try { watch = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { watch = new Set(); }
const subs = new Set();
const emit = () => { try { localStorage.setItem(KEY, JSON.stringify([...watch])); } catch {} subs.forEach((f) => f()); };
let snap = [...watch];
export function useWatchlist() {
  const list = useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => snap);
  return {
    list, has: (id) => list.includes(id),
    toggle: (id) => { watch.has(id) ? watch.delete(id) : watch.add(id); snap = [...watch]; emit(); },
  };
}

export function useNow(ms = 1000) {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return n;
}

export function countdown(endsAt, now) {
  const d = Math.max(0, endsAt - now); if (!d) return 'Ended';
  const h = Math.floor(d / 3600e3), m = Math.floor(d / 60e3) % 60, s = Math.floor(d / 1e3) % 60;
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// Persisted bids placed by the user: { [lotId]: [{ amt, at }] }
const BKEY = 'bidcars.bids';
let bids; try { bids = JSON.parse(localStorage.getItem(BKEY) || '{}'); } catch { bids = {}; }
const bsubs = new Set();
export function useBids() {
  const all = useSyncExternalStore((f) => (bsubs.add(f), () => bsubs.delete(f)), () => bids);
  return {
    all, of: (id) => all[id] || [],
    add: (id, amt) => {
      bids = { ...bids, [id]: [{ amt, at: Date.now() }, ...(bids[id] || [])] };
      try { localStorage.setItem(BKEY, JSON.stringify(bids)); } catch {}
      bsubs.forEach((f) => f());
    },
  };
}
