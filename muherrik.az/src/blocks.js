import { useEffect, useState, useSyncExternalStore } from 'react';
import { fetchPreview, isPreview } from './designPreview.js';

// Page blocks from the design workflow (topbar + /elanlar containers). Admin preview tab → the DRAFT blocks.
export const DEFAULT_BLOCKS = {
  topbar: { enabled: false, style: 'dark', items: [] },
  listings: [
    { id: 'deals', type: 'deals', enabled: true, title: 'Bazardan ucuz', limit: 12 },
    { id: 'vip', type: 'vip', enabled: true, title: 'VIP', subtitle: 'Önə çıxarılmış elanlar', limit: 12 },
    { id: 'results', type: 'results', enabled: true },
  ],
};
let blocks = DEFAULT_BLOCKS;
let ready = false;
let loading = null;
const subs = new Set();
function load() {
  loading = loading || (isPreview()
    ? fetchPreview().then((d) => d?.blocks)
    : fetch('/api/blocks').then((r) => (r.ok ? r.json() : null)).catch(() => null)
  ).then((b) => { if (b?.listings) blocks = b; ready = true; subs.forEach((f) => f()); });
}
const subscribe = (f) => { subs.add(f); load(); return () => subs.delete(f); };
export const useBlocks = () => useSyncExternalStore(subscribe, () => blocks, () => blocks);
export const useBlocksReady = () => useSyncExternalStore(subscribe, () => ready, () => ready);

// live counts for the topbar badges (cached server-side for 60 s)
let counts = null;
let cLoading = null;
export function useCounts() {
  const [c, setC] = useState(counts);
  useEffect(() => {
    if (counts) return undefined;
    let alive = true;
    cLoading = cLoading || fetch('/api/stats/counts').then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((d) => { counts = d; return d; });
    cLoading.then((d) => alive && setC(d));
    return () => { alive = false; };
  }, []);
  return c || {};
}
