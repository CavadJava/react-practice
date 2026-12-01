import { useEffect, useState } from 'react';

async function req(path, opts) {
  const res = await fetch('/api' + path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { status: res.status, data });
  return data;
}

export const api = {
  listings: (params) => req('/listings?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== false && v != null))),
  listing: (id) => req('/listings/' + id),
  create: (body) => req('/listings', { method: 'POST', body: JSON.stringify(body) }),
  brands: () => req('/brands'),
  cities: () => req('/cities'),
  colors: () => req('/colors'),
  features: () => req('/features'),
};

// Tiny fetch hook: re-runs when deps change, ignores stale responses
export function useApi(fn, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    fn().then((data) => alive && setState({ data, error: null, loading: false }))
        .catch((error) => alive && setState({ data: null, error, loading: false }));
    return () => { alive = false; };
  }, deps);
  return state;
}
