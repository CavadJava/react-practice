import { getAdminToken } from './adminSession.js';

// Admin-only "preview the design draft on the real site". The flag lives in sessionStorage (per tab; a tab opened
// with window.open from the admin page gets a copy together with the admin token), so ordinary visitors never see it.
const KEY = 'mb_design_preview';
export const isPreview = () => { try { return sessionStorage.getItem(KEY) === '1' && !!getAdminToken(); } catch { return false; } };
export const startPreview = () => { try { sessionStorage.setItem(KEY, '1'); } catch { /* ignore */ } };
export const stopPreview = () => { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } };

let cache = null;
/** { layout, banners, has_draft } as the site would look with the draft applied */
export function fetchPreview() {
  cache = cache || fetch('/api/admin/design/preview', { headers: { Authorization: 'Bearer ' + getAdminToken() } })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return cache;
}
export const adminFetch = (path, opts = {}) => fetch('/api/admin' + path, {
  ...opts, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + getAdminToken(), ...(opts.headers || {}) },
}).then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || `Xəta (HTTP ${r.status})`); return d; });
