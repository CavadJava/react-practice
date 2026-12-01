// Helpers for turbo.az's q[...] query scheme. The app's own URL uses exactly
// these params, so the current search maps 1:1 to a turbo.az link.

export const TURBO_BASE = 'https://turbo.az/autos';

const listKey = (k) => `q[${k}][]`;
const oneKey = (k) => `q[${k}]`;

export const getList = (p, k) => p.getAll(listKey(k));
export const getOne = (p, k) => p.get(oneKey(k)) ?? '';

/** Returns a copy of params with a list value toggled. */
export function toggleList(p, k, id) {
  const next = new URLSearchParams(p);
  const cur = next.getAll(listKey(k));
  next.delete(listKey(k));
  const vals = cur.includes(id) ? cur.filter((v) => v !== id) : [...cur, id];
  vals.forEach((v) => next.append(listKey(k), v));
  if (k === 'make') next.delete(listKey('model')); // models belong to makes
  return next;
}

export function setList(p, k, ids) {
  const next = new URLSearchParams(p);
  next.delete(listKey(k));
  ids.forEach((v) => next.append(listKey(k), v));
  if (k === 'make') next.delete(listKey('model'));
  return next;
}

export function setOne(p, k, v) {
  const next = new URLSearchParams(p);
  v === '' || v == null ? next.delete(oneKey(k)) : next.set(oneKey(k), v);
  return next;
}

/** Only q[...] params, in a stable order — used as the API query & turbo link. */
export function turboQuery(p) {
  const out = new URLSearchParams();
  [...p.entries()].filter(([k]) => k.startsWith('q[')).forEach(([k, v]) => out.append(k, v));
  return out;
}

// kind=vip → turbo.az's VIP listing page (/autos/vip); it takes the same q[...] filters
export const turboURL = (p) => {
  const base = p.get('kind') === 'vip' ? `${TURBO_BASE}/vip` : TURBO_BASE;
  const q = turboQuery(p).toString();
  return q ? `${base}?${q}` : base;
};

/** Accepts a full turbo.az URL or a bare query string. */
export function parseTurboURL(raw) {
  const s = raw.trim();
  const i = s.indexOf('?');
  const q = turboQuery(new URLSearchParams(i >= 0 ? s.slice(i + 1) : s));
  if (/turbo\.az\/autos\/vip/.test(s)) q.set('kind', 'vip');
  return q;
}

export const countActive = (p) => new Set([...turboQuery(p).keys()].filter((k) => k !== 'q[currency]')).size
  + (p.get('kind') === 'vip' ? 1 : 0) + (p.get('only') === 'premium' ? 1 : 0);
