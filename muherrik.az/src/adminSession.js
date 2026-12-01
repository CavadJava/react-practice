// Admin (moderator) session token — shared by AdminPage and the site Header.
// sessionStorage: lives only in this tab. Changes are broadcast so the Header updates at once.
import { useEffect, useState } from 'react';

const KEY = 'muherrik_admin_token';
const EVT = 'muherrik-admin-session';

export const getAdminToken = () => { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } };
export const setAdminToken = (t) => {
  try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY); } catch { /* private mode */ }
  window.dispatchEvent(new Event(EVT));
};

export function useAdminSession() {
  const [on, setOn] = useState(() => !!getAdminToken());
  useEffect(() => {
    const sync = () => setOn(!!getAdminToken());
    window.addEventListener(EVT, sync);
    return () => window.removeEventListener(EVT, sync);
  }, []);
  return on;
}
