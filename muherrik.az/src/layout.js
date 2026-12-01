import { useEffect, useState, useSyncExternalStore } from 'react';
import { fetchPreview, isPreview } from './designPreview.js';

// Admin-tuned site dimensions (Admin → Ayarlar → 📐 Görünüş ölçüləri) applied as CSS variables on <html>.
// Defaults mirror backend/internal/layout and the fallbacks written in the CSS, so the page looks the same
// before the values arrive.
export const LAYOUT_DEFAULTS = {
  container_w: 1280, side_pad: 16, ads_total_w: 1640, ad_w: 160, ad_h: 600, ad_gap: 24, ad_top: 84,
  ad_min_screen: 1400, hero_pad_y: 18, hero_pad_x: 20, hero_radius: 18, card_min: 230,
  card_gap: 16, card_img_pct: 62, card_radius: 14, card_pad: 14, card_price: 19, rail_card_w: 215, rail_pad: 16, rail_radius: 18,
  header_h: 64, logo_size: 32, logo_font: 20, nav_font: 16, nav_gap: 2, footer_pad: 32, footer_font: 13,
};
const VARS = {
  container_w: '--container-w', side_pad: '--side-pad', ads_total_w: '--ads-total-w', ad_w: '--ad-w', ad_h: '--ad-h',
  ad_gap: '--ad-gap', ad_top: '--ad-top', hero_pad_y: '--hero-pad-y', hero_pad_x: '--hero-pad-x', hero_radius: '--hero-radius', card_min: '--card-min',
  card_gap: '--card-gap', card_img_pct: '--card-img-pct', card_radius: '--card-radius', card_pad: '--card-pad', card_price: '--card-price',
  rail_card_w: '--rail-card-w', rail_pad: '--rail-pad', rail_radius: '--rail-radius', header_h: '--header-h', logo_size: '--logo-size',
  logo_font: '--logo-font', nav_font: '--nav-font', nav_gap: '--nav-gap', footer_pad: '--footer-pad', footer_font: '--footer-font',
};
const UNITLESS = new Set(['card_img_pct']); // used inside aspect-ratio

let values = { ...LAYOUT_DEFAULTS };
const subs = new Set();
let loading = null;

function apply(v) {
  if (typeof document === 'undefined') return;
  const st = document.documentElement.style;
  for (const [k, cssVar] of Object.entries(VARS)) if (Number.isFinite(v[k])) st.setProperty(cssVar, v[k] + (UNITLESS.has(k) ? '' : 'px'));
}
function set(v) { values = { ...LAYOUT_DEFAULTS, ...v }; apply(values); subs.forEach((f) => f()); }

export function refreshLayout() {
  // admin preview mode: the design DRAFT's dimensions instead of the live ones
  loading = (isPreview() ? fetchPreview().then((d) => d?.layout || {}) : fetch('/api/layout').then((r) => (r.ok ? r.json() : {})).catch(() => ({}))).then(set);
  return loading;
}
/** live preview in the admin panel (not saved) */
export const previewLayout = (v) => set(v);

const subscribe = (f) => { subs.add(f); if (!loading) refreshLayout(); return () => subs.delete(f); };
export const useLayout = () => useSyncExternalStore(subscribe, () => values, () => values);

// true while the viewport is at least `px` wide (used for the ad-rail breakpoint, which is admin-tunable)
export function useMinWidth(px) {
  const q = `(min-width: ${px}px)`;
  const [ok, setOk] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches);
  useEffect(() => {
    const m = window.matchMedia?.(q);
    if (!m) return undefined;
    setOk(m.matches);
    const on = (e) => setOk(e.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [q]);
  return ok;
}
