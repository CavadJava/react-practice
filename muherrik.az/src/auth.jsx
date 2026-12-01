import { clearRef, getRef } from './referral.js';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';

// Accounts live in platform-identity-service (identity.myteslahubs.com, product "masinbaz.az").
// Browser talks to it same-origin via /api/v1 (Vite proxy in dev, Caddy in prod), gets a JWT,
// and trades it for our own HttpOnly session cookie at /api/auth/identity-session.
export const PRODUCT_ID = '9e4c6215-9ea7-4f7f-9147-f608769d43e2';
export const MIN_PASSWORD = 7;

const AuthCtx = createContext(null);

async function json(res) { return res.json().catch(() => ({})); }

async function exchange(token) {
  const res = await fetch('/api/auth/identity-session', {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
  });
  const d = await json(res);
  if (!res.ok) throw new Error(d.error || 'Giriş alınmadı');
  return d.user;
}

function identityError(body, fallback) {
  const code = body?.error?.code || '';
  const msg = body?.error?.message || '';
  if (/username/i.test(code + msg) && /taken|exist|mövcud/i.test(code + msg)) return 'Bu istifadəçi adı artıq tutulub';
  if (/email/i.test(code + msg) && /taken|exist|mövcud/i.test(code + msg)) return 'Bu e-poçt artıq qeydiyyatdan keçib';
  return msg || fallback;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  useEffect(() => {
    if (!user) return;
    const code = getRef();
    if (!code) return;
    fetch('/api/me/referral', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })
      .then((r) => { if (r.status !== 401) clearRef(); })
      .catch(() => {});
  }, [user]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setUser(d?.user || null))
      .catch(() => setUser(null))
      .finally(() => setReady(true));
  }, []);

  const login = useCallback(async (identifier, password) => {
    const res = await fetch('/api/v1/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier, password, product_id: PRODUCT_ID }),
    });
    const body = await json(res);
    if (!res.ok || !body.success) throw new Error('İstifadəçi adı/e-poçt və ya şifrə yanlışdır');
    const u = await exchange(body.data.token);
    setUser(u);
    return u;
  }, []);

  const register = useCallback(async ({ name, username, email, phone, password }) => {
    if (password.length < MIN_PASSWORD) throw new Error(`Şifrə ən azı ${MIN_PASSWORD} simvol olmalıdır`);
    const res = await fetch(`/api/v1/products/${PRODUCT_ID}/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, username, email, phone: phone || undefined, password }),
    });
    const body = await json(res);
    if (res.status === 409) {
      // The username/email already has a Teslahubs account (shared by all Teslahubs products).
      // Registering it to masinbaz.az = sign in with that account; the backend then subscribes it to the product.
      const lres = await fetch('/api/v1/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: username || email, password, product_id: PRODUCT_ID }),
      });
      const lbody = await json(lres);
      if (!lres.ok || !lbody.success) {
        throw new Error(`${identityError(body, 'Bu hesab artıq mövcuddur')}. Bu ad/e-poçt artıq Teslahubs hesabıdır — həmin hesabın şifrəsini yazın və ya “Daxil ol” bölməsindən girin.`);
      }
      const u = await exchange(lbody.data.token);
      setUser(u);
      return u;
    }
    if (!res.ok || !body.success) throw new Error(identityError(body, 'Qeydiyyat alınmadı'));
    const u = await exchange(body.data.token);
    setUser(u);
    return u;
  }, []);

  // Sub-store (portal) login: identity issues the token, we exchange it as usual.
  const portalLogin = useCallback(async (slug, method, identifier, password) => {
    const res = await fetch(`/api/v1/portal/${encodeURIComponent(slug)}/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ method, identifier, password }),
    });
    const body = await json(res);
    if (!res.ok || !body.success) throw new Error(body?.error?.message || 'Giriş alınmadı');
    const u = await exchange(body.data.token);
    setUser(u);
    return u;
  }, []);

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    setUser(null);
  }, []);

  return <AuthCtx.Provider value={{ user, ready, login, register, portalLogin, logout }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
