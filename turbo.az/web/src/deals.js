// "Bazardan ucuz": a listing is a deal when its price is ≥7% below the median of
// comparable listings (same make+model, year within ±1) among the loaded results.
const RATES = { azn: 1, usd: 1.7, eur: 1.85 };
export const DEAL_PCT = 7;
const MIN_PEERS = 3;

export const yearOf = (it) => {
  const m = /\b(19[5-9]\d|20[0-4]\d)\b/.exec(it.attrs || '');
  return m ? +m[1] : null;
};
const azn = (it) => it.price * (RATES[it.currency] ?? 1);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Returns Map(id -> { pct, median }) for listings that are deals. */
export function findDeals(items) {
  const out = new Map();
  for (const it of items) {
    const y = yearOf(it);
    if (!it.price || y == null) continue;
    const peers = items.filter((o) => o.title === it.title && o.price && Math.abs((yearOf(o) ?? -99) - y) <= 1);
    if (peers.length < MIN_PEERS) continue;
    const med = median(peers.map(azn));
    const pct = Math.round((1 - azn(it) / med) * 100);
    if (pct >= DEAL_PCT) out.set(it.id, { pct, median: Math.round(med) });
  }
  return out;
}
