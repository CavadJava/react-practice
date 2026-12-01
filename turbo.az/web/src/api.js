import { useEffect, useState } from 'react';

const BASE = import.meta.env.VITE_API_URL ?? '';

// VITE_LIVE=0 builds the "filter only" site: no listings are loaded from turbo.az,
// the search opens on turbo.az itself (used for the public deploy).
export const LIVE = import.meta.env.VITE_LIVE !== '0';

async function request(path) {
  const res = await fetch(BASE + path);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  catalog: () => request('/api/catalog'),
  cars: (query) => request('/api/cars?' + query),
  valuation: (query) => request('/api/turbo/valuation?' + query),
  live: (query) => request('/api/turbo?' + query),
  listing: (id) => request(`/api/turbo/listing/${id}`),
  car: (id) => request(`/api/cars/${id}`),
};

let catalogCache;
export function loadCatalog() {
  catalogCache ??= api.catalog();
  catalogCache.catch(() => (catalogCache = undefined));
  return catalogCache;
}

/** Runs an async loader whenever deps change; ignores stale responses. */
export function useAsync(fn, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn()
      .then((data) => alive && setState({ data, error: null, loading: false }))
      .catch((error) => alive && setState({ data: null, error, loading: false }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

export const useCatalog = () => useAsync(loadCatalog, []);

export function useDebounced(value, ms = 400) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const SYM = { azn: '₼', usd: '$', eur: '€' };
export const formatPrice = (n, cur = 'azn') => new Intl.NumberFormat('az-AZ').format(n) + ' ' + (SYM[cur] ?? cur);
// Listing links go through our own /autos/:id (it forwards to turbo.az), so the
// address shown on hover is AvtoAxtar's, not turbo.az's.
export const listingHref = (x) => `/autos/${encodeURIComponent(x.id)}`;

export const nameOf = (opts = [], id) => opts.find((o) => String(o.id) === String(id))?.name ?? id;
