import { useEffect, useState } from 'react';

// Admin-controlled switches from GET /api/settings. Fetched once per page load; everything is
// OFF until loaded (and if the request fails), so a disabled feature never flashes on screen.
let cache = null;
let inflight = null;
const subs = new Set();

function fetchSettings() {
  if (!inflight) {
    inflight = fetch('/api/settings').then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
      .then((d) => { cache = d; subs.forEach((f) => f(d)); return d; });
  }
  return inflight;
}

export function refreshSiteSettings() { inflight = null; return fetchSettings(); }

export function useSiteSettings() {
  const [s, setS] = useState(cache || {});
  useEffect(() => {
    subs.add(setS);
    if (!cache) fetchSettings();
    return () => subs.delete(setS);
  }, []);
  return s;
}
