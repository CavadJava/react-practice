import { useEffect, useState } from 'react';

// Invite code from /?ref=CODE (any page). Kept in localStorage until it is applied to a new
// account after login/registration (see auth.jsx) — survives the identity redirect / new tab.
const KEY = 'mb_ref';
const CODE_RE = /^[A-Za-z0-9]{5,12}$/;

export const normRef = (c) => (c || '').trim().toUpperCase();
export const validRef = (c) => CODE_RE.test(normRef(c));
export function getRef() { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }
export function setRef(c) { try { if (validRef(c)) localStorage.setItem(KEY, normRef(c)); } catch { /* ignore */ } }
export function clearRef() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

// capture once at startup
try {
  const ref = new URLSearchParams(window.location.search).get('ref');
  if (ref && validRef(ref)) setRef(ref);
} catch { /* ignore */ }

// {valid, inviter, bonus, inviter_bonus} | null while loading / when no code
export function useRefInfo(code) {
  const [info, setInfo] = useState(null);
  useEffect(() => {
    const c = normRef(code);
    if (!validRef(c)) { setInfo(code ? { valid: false } : null); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      fetch(`/api/referral/${encodeURIComponent(c)}`).then((r) => r.json()).then((d) => alive && setInfo(d)).catch(() => alive && setInfo(null));
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [code]);
  return info;
}
