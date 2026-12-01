const BASE = import.meta.env.VITE_API_URL ?? '';

async function request(path, opts) {
  const res = await fetch(BASE + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.fields = data.fields;
    throw err;
  }
  return data;
}

export const api = {
  categories: () => request('/api/categories'),
  cities: () => request('/api/cities'),
  listings: (params) => request('/api/listings?' + new URLSearchParams(params)),
  listing: (id) => request(`/api/listings/${id}`),
  create: (body) => request('/api/listings', { method: 'POST', body: JSON.stringify(body) }),
};

// Shared reference data, cached for the session.
let refCache;
export function loadRefData() {
  refCache ??= Promise.all([api.categories(), api.cities()]).then(([categories, cities]) => ({
    categories,
    cities,
  }));
  refCache.catch(() => (refCache = undefined));
  return refCache;
}

export const formatPrice = (n) => new Intl.NumberFormat('az-AZ').format(n) + ' ₼';

export function timeAgo(iso) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'indicə';
  if (diff < 3600) return `${Math.floor(diff / 60)} dəq əvvəl`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} saat əvvəl`;
  if (diff < 172800) return 'dünən';
  return new Date(iso).toLocaleDateString('az-AZ', { day: 'numeric', month: 'long' });
}
