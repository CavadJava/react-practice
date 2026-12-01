import { useEffect, useSyncExternalStore } from 'react';
import { fetchPreview, isPreview } from './designPreview.js';

// Side-rail ads, shared by both rails:
//  • paid banners from the admin panel (GET /api/banners) rotate every ROTATE_MS with a crossfade —
//    weighted by `weight`, never the same banner on both sides at once, never the same one twice in a row;
//  • with no paid banner, the rails rotate the site's own promos (HOUSE) instead of an empty placeholder.
// Rotation pauses while a rail is hovered, while the tab is hidden, and for prefers-reduced-motion users.
export const ROTATE_MS = 8000;

export const HOUSE = [
  { id: 'h-credit', house: true, icon: '💳', title: 'Avtomobili kreditlə al', text: 'Aylıq ödənişi bir dəqiqəyə hesablayın', cta: 'Kalkulyator', href: '/kredit', tone: 'blue' },
  { id: 'h-value', house: true, icon: '📊', title: 'Maşınınız neçəyə gedər?', text: 'Bazar qiymətini oxşar elanlarla müqayisə edin', cta: 'Qiymətləndir', href: '/qiymetlendir', tone: 'green' },
  { id: 'h-sell', house: true, icon: '🚗', title: 'Maşınınızı satın', text: 'Elan yerləşdirmək pulsuzdur, 1 ay saytda qalır', cta: 'Elan yerləşdir', href: '/yeni-elan', tone: 'red' },
  { id: 'h-invite', house: true, icon: '🎁', title: 'Dostunu dəvət et', text: 'Dostun elan verəndə +100 bonus xal qazan', cta: 'Dəvət et', href: '/elanlarim', tone: 'amber' },
  { id: 'h-ad', house: true, icon: '📢', title: 'Burada sizin reklamınız', text: '160 × 600 · elan səhifələrinin sol və sağ sütunu', tone: 'gray' },
];

const fits = (b, side) => b.house || b.slot === side || b.slot === 'both';
function pick(list, avoid) {
  let from = list.filter((b) => !avoid.includes(b.id));
  if (!from.length) from = list.filter((b) => b.id !== avoid[avoid.length - 1]); // at least differ from the other side
  if (!from.length) from = list;
  if (!from.length) return null;
  let r = Math.random() * from.reduce((n, b) => n + (b.weight || 1), 0);
  for (const b of from) { r -= b.weight || 1; if (r < 0) return b; }
  return from[from.length - 1];
}

// ---- tiny shared store (both rails read it) ----
let state = { left: null, right: null, paid: false, ready: false };
const subs = new Set();
const hovered = { left: false, right: false };
let list = [];
let topPaid = [];
let timer = null;
const emit = () => subs.forEach((f) => f());

// choose(next) — exported for tests: new picks for both sides given the previous ones
export function choose(items, prev = {}) {
  const left = hovered.left ? prev.left : pick(items.filter((b) => fits(b, 'left')), [prev.left?.id].filter(Boolean));
  const right = hovered.right ? prev.right : pick(items.filter((b) => fits(b, 'right')), [prev.right?.id, left?.id].filter(Boolean));
  return { left: left ?? null, right: right ?? null };
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function tick() {
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  state = { ...state, ...choose(list, state) };
  emit();
}
let loading = null;
function load() {
  const src = isPreview() // admin preview: banner placement from the design draft
    ? fetchPreview().then((d) => ({ items: d?.banners || [] }))
    : fetch('/api/banners').then((r) => (r.ok ? r.json() : { items: [] })).catch(() => ({ items: [] }));
  loading = loading || src.then((d) => {
    topPaid = (d.items || []).filter((b) => b.slot === 'top'); // horizontal page blocks (AdBlock)
    const paid = (d.items || []).filter((b) => b.slot !== 'top');
    list = paid.length ? paid : HOUSE;
    state = { ...choose(list), paid: paid.length > 0, ready: true };
    emit();
    const canRotate = list.length > 1 && !reduced();
    if (canRotate && !timer) timer = setInterval(tick, ROTATE_MS);
  });
}
const subscribe = (f) => { subs.add(f); load(); return () => subs.delete(f); };

export function useRail(side) {
  const s = useSyncExternalStore(subscribe, () => state, () => state);
  const item = s[side];
  // one impression per paid banner shown (the server also de-duplicates per visitor)
  useEffect(() => {
    if (!item || item.house || isPreview()) return; // previews are not impressions
    const url = `/api/banners/${item.id}/view`;
    try { if (!navigator.sendBeacon?.(url)) fetch(url, { method: 'POST', keepalive: true }).catch(() => {}); } catch { /* ignore */ }
  }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return { item, paid: s.paid, ready: s.ready, setHover: (v) => { hovered[side] = v; }, count: list.filter((b) => fits(b, side)).length };
}

// horizontal ad blocks on /elanlar: paid "top" banners (rotating), or the site's own promos when none
export function useTopBanners() {
  useSyncExternalStore(subscribe, () => state, () => state);
  return { items: topPaid.length ? topPaid : HOUSE, paid: topPaid.length > 0, ready: state.ready };
}
export function beacon(b) {
  if (!b || b.house || isPreview()) return;
  const url = `/api/banners/${b.id}/view`;
  try { if (!navigator.sendBeacon?.(url)) fetch(url, { method: 'POST', keepalive: true }).catch(() => {}); } catch { /* ignore */ }
}
