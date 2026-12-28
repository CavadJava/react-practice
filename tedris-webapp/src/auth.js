// Login against platform-identity-service (identity.myteslahubs.com).
// Mirrors the jira frontend's client: POST /api/v1/auth/login returns
// { success, data: { token, expires_at } } and the token is then sent as a
// Bearer header to protected endpoints.
const IDENTITY_BASE_URL = import.meta.env.VITE_IDENTITY_BASE_URL || 'https://identity.myteslahubs.com';
// The "interview" Product in platform-identity-service. Self-service signup
// (POST /products/{id}/register) subscribes the new user to this product.
const INTERVIEW_PRODUCT_ID = '7c422510-3bf7-4790-a0c0-7f48de4ffb66';
const KEY = 'tedris-auth';
const ADMIN_ROLES = ['admin', 'superadmin'];
const listeners = new Set();

// The JWT payload carries user_id and system_role. Read here only for UI
// decisions; the server enforces access on every protected request.
function claimsOf(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '=')));
  } catch {
    return {};
  }
}

function readSession() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s?.token || !s?.expiresAt) return null;
    // Sessions saved by older builds lack role/access; drop them so the
    // user signs in again and gets the current permissions.
    if (Date.parse(s.expiresAt) <= Date.now() || !s.role || !s.access || !s.profile) {
      localStorage.removeItem(KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

let session = readSession();

function writeSession(next) {
  session = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: session lives only for this page load */
  }
  listeners.forEach((fn) => fn());
}

export function isAuthenticated() {
  if (session && Date.parse(session.expiresAt) <= Date.now()) writeSession(null);
  return Boolean(session);
}

// Profile label: "Dragon <ad>"; falls back to username, then plain "Dragon".
export function profileLabel() {
  const p = session?.profile || {};
  const who = (p.name || p.username || '').trim();
  return who ? `Dragon ${who}` : 'Dragon';
}

// Bearer token for other backend services (community-service).
export function authToken() {
  return session?.token || null;
}

export function isAdmin() {
  return Boolean(session && ADMIN_ROLES.includes(session.role));
}

// Admins read everything. Other subscribers read only granted paths and
// anything beneath a granted path (a grant on a folder covers its lessons).
export function canRead(path) {
  if (!session) return false;
  if (isAdmin() || session.access?.all) return true;
  return (session.access?.paths || []).some((g) => path === g || path.startsWith(`${g}/`));
}

// A file is visible if readable. A folder is visible if it is granted itself
// or holds something visible. Used by the menu, sidebar and home page.
export function isVisibleNode(node) {
  if (node.type === 'file') return canRead(node.path);
  if (canRead(node.path)) return true;
  return (node.children || []).some(isVisibleNode);
}

// Grants change while a user is signed in (an admin opens the SQL course for
// them, or takes it away): re-read them in the background so the menu, lesson
// pages and community follow without signing in again.
let refreshing = false;
export async function refreshAccess() {
  if (!session || refreshing) return;
  refreshing = true;
  try {
    const access = await fetchAccess(session.token);
    if (session && JSON.stringify(access) !== JSON.stringify(session.access)) writeSession({ ...session, access });
  } catch {
    /* offline or token expired: keep the current access */
  } finally {
    refreshing = false;
  }
}
// Changes whenever the granted paths change (used to re-render the app).
export function accessKey() {
  return session ? JSON.stringify(session.access || {}) : '';
}
if (typeof window !== 'undefined') {
  setTimeout(refreshAccess, 0);
  setInterval(refreshAccess, 60_000);
  window.addEventListener('focus', refreshAccess);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function identityFetch(path, options = {}) {
  let response;
  try {
    response = await fetch(`${IDENTITY_BASE_URL}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
    });
  } catch {
    throw new Error('Identity serverinə qoşulmaq olmadı');
  }
  let body = null;
  try {
    body = await response.json();
  } catch {
    /* non-JSON body */
  }
  if (!response.ok || !body?.success) {
    // identity returns error as { code, message }; tolerate a plain string too.
    const detail = body?.error?.message || body?.error || body?.message;
    throw new Error(typeof detail === 'string' ? detail : 'Əməliyyat alınmadı');
  }
  return body.data;
}

// Authenticated calls to identity (admin screen, grant lookups).
export function identityApi(path, options = {}) {
  if (!session) return Promise.reject(new Error('AUTH_REQUIRED'));
  return identityFetch(path, {
    ...options,
    headers: { Authorization: `Bearer ${session.token}`, ...options.headers },
  });
}

export const INTERVIEW = `/api/v1/products/${INTERVIEW_PRODUCT_ID}`;

async function hasInterviewAccess(token) {
  const data = await identityFetch(`${INTERVIEW}/access`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  // identity returns an access level string: "full" (subscribed) or "demo".
  return data?.access === 'full';
}

// Own profile (identity allows reading your own user). Used for the label.
async function fetchProfile(userId, token) {
  if (!userId) return { name: '', username: '' };
  try {
    const data = await identityFetch(`/api/v1/users/${userId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return { name: data?.name || '', username: data?.username || '' };
  } catch {
    return { name: '', username: '' };
  }
}

async function fetchAccess(token) {
  return identityFetch(`${INTERVIEW}/grants/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

function revokeQuietly(token) {
  identityFetch('/api/v1/auth/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => {});
}

export async function login(identifier, password) {
  const attempt = (extra) =>
    identityFetch('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password, ...extra }),
    });
  // Accounts created by this site's signup are product accounts: identity
  // finds them only when the interview product_id is sent. Try the plain
  // login first (admins, global accounts), then the product-scoped one.
  let data;
  try {
    data = await attempt({});
  } catch (e) {
    data = await attempt({ product_id: INTERVIEW_PRODUCT_ID }).catch(() => {
      throw e;
    });
  }
  if (!(await hasInterviewAccess(data.token))) {
    revokeQuietly(data.token);
    throw new Error('Bu hesabın interview layihəsinə icazəsi yoxdur');
  }
  const claims = claimsOf(data.token);
  const access = await fetchAccess(data.token);
  const profile = await fetchProfile(claims.user_id, data.token);
  writeSession({
    token: data.token,
    expiresAt: data.expires_at,
    role: claims.system_role || null,
    userId: claims.user_id || null,
    access,
    profile,
  });
}

export async function register({ name, username, email, phone, password }) {
  const data = await identityFetch(`${INTERVIEW}/register`, {
    method: 'POST',
    body: JSON.stringify({ name, username, email, phone, password }),
  });
  const claims = claimsOf(data.token);
  const access = await fetchAccess(data.token).catch(() => ({ all: false, paths: [] }));
  const profile = await fetchProfile(claims.user_id, data.token);
  writeSession({
    token: data.token,
    expiresAt: data.expires_at,
    role: claims.system_role || null,
    userId: claims.user_id || null,
    access,
    profile,
  });
}

export async function logout() {
  const token = session?.token;
  writeSession(null);
  if (token) {
    try {
      await identityFetch('/api/v1/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      /* local session already cleared; server revocation is best-effort */
    }
  }
  // Reload so cached per-user state (search index, open pages) is dropped.
  window.location.reload();
}

// Sends the session token with a content request. The server (Caddy +
// identity) decides whether the file is returned; a 401/403 ends the local
// session for 401 and is reported to the caller otherwise.
export async function authedFetch(url) {
  if (!session) throw new Error('AUTH_REQUIRED');
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${session.token}` },
  });
  if (response.status === 401) {
    writeSession(null);
    throw new Error('AUTH_REQUIRED');
  }
  return response;
}
