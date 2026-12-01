import { useEffect, useState } from 'react';

// Car-credit estimate helpers (annuity). The same formula runs on the server (credit.Monthly) — the browser
// only previews; the server recomputes with the admin-set rate when a request is sent.
export const TERMS = [12, 24, 36, 48, 60, 72, 84];
export const MAX_DOWN_PCT = 90;

export function monthlyPayment(principal, annualPct, n) {
  if (!(principal > 0) || !(n > 0)) return 0;
  const r = annualPct / 100 / 12;
  return r === 0 ? principal / n : (principal * r) / (1 - (1 + r) ** -n);
}

export function estimate({ price, down, term, rate }) {
  const loan = Math.max(0, price - down);
  const monthly = monthlyPayment(loan, rate, term);
  const total = monthly * term;
  return { loan, monthly, total, interest: Math.max(0, total - loan), cost: down + total };
}

export const termsFor = (maxTerm) => [...TERMS.filter((t) => t <= maxTerm), ...(TERMS.includes(maxTerm) ? [] : [maxTerm])].sort((a, b) => a - b);

// admin-set defaults (rate, min down payment, max term) — fetched once per page load
const FALLBACK = { rate: 16, min_down_pct: 20, max_term: 84, min_term: 6 };
let cache = null;
let inflight = null;
export function useCreditConfig() {
  const [cfg, setCfg] = useState(cache);
  useEffect(() => {
    if (cache) return undefined;
    let alive = true;
    inflight = inflight || fetch('/api/credit/config').then((r) => (r.ok ? r.json() : FALLBACK)).catch(() => FALLBACK).then((c) => { cache = c; return c; });
    inflight.then((c) => alive && setCfg(c));
    return () => { alive = false; };
  }, []);
  return cfg;
}
export const resetCreditConfig = () => { cache = null; inflight = null; };

export { fmtNum as nf } from './format.js';
