# Monitoring Frontend Implementation Plan (v2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a React admin SPA at `monitoring.myteslahubs.com` with login, dashboard (system metrics), projects list, and per-project detail page showing expandable component cards — each with Service (status, port, start/stop/restart), Environment (key-value CRUD), and Files tabs.

**Architecture:** Vite + React + TypeScript. API calls to `/api/*` (same origin). JWT in memory. No UI library — plain inline styles. Built to `/var/www/monitoring/` on server.

**Tech Stack:** Vite 5, React 18, TypeScript 5, React Router v6

## Global Constraints

- JWT stored in React context only — never localStorage
- All API calls include `Authorization: Bearer <token>` header
- Backend base: `/api` (relative, same origin)
- Metrics polling: every 10 seconds
- Service status polling: every 15 seconds
- Port status shown on each component card alongside service status

---

## File Structure

```
monitoring-frontend/
├── index.html
├── vite.config.ts
├── tsconfig.json
├── package.json
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── api.ts                          # fetch wrapper + token injection
│   ├── auth/
│   │   ├── AuthContext.tsx
│   │   └── LoginPage.tsx
│   ├── layout/
│   │   └── Layout.tsx                  # sidebar nav
│   ├── dashboard/
│   │   └── DashboardPage.tsx           # CPU/RAM/disk gauges
│   ├── projects/
│   │   ├── ProjectsPage.tsx            # list with component count
│   │   ├── AddProjectPage.tsx
│   │   ├── ProjectDetailPage.tsx       # project header + component cards
│   │   ├── ComponentCard.tsx           # expandable card with tabs
│   │   ├── AddComponentPage.tsx
│   │   ├── tabs/
│   │   │   ├── ServiceTab.tsx          # status + port + start/stop/restart
│   │   │   ├── EnvTab.tsx              # key-value CRUD
│   │   │   └── FilesTab.tsx            # file list/upload/delete
│   └── styles/
│       └── global.css
└── deploy.sh
```

---

## Task 1: Scaffold Vite + React + TypeScript

**Files:**
- Create: all scaffold files under `monitoring-frontend/`

**Interfaces:**
- Produces: running dev server on `localhost:5173`

- [ ] **Step 1: Scaffold**

```bash
npm create vite@latest monitoring-frontend -- --template react-ts
cd monitoring-frontend
npm install
npm install react-router-dom
```

- [ ] **Step 2: Write src/styles/global.css**

```css
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: system-ui, sans-serif; background: #f5f6fa; color: #1a1a2e; font-size: 14px; }
button { cursor: pointer; font-size: 14px; }
input, select { font-size: 14px; }
```

- [ ] **Step 3: Update index.html title to "Monitoring"**

- [ ] **Step 4: Verify dev server**

```bash
npm run dev
# http://localhost:5173 — Vite default page
```

- [ ] **Step 5: Commit**

```bash
git add monitoring-frontend/
git commit -m "feat(frontend): scaffold Vite React TS"
```

---

## Task 2: API client + Auth context

**Files:**
- Create: `monitoring-frontend/src/api.ts`
- Create: `monitoring-frontend/src/auth/AuthContext.tsx`

**Interfaces:**
- Produces: `setToken(t: string | null): void` — module-level setter used by AuthContext
- Produces: `api<T>(path: string, options?: RequestInit): Promise<T>` — injects Bearer token
- Produces: `apiUpload(path: string, formData: FormData): Promise<unknown>`
- Produces: `useAuth() → { token: string | null, login(t: string): void, logout(): void }`
- Produces: `<AuthProvider>` wrapping component

- [ ] **Step 1: Write src/api.ts**

```typescript
let _token: string | null = null;
export function setToken(t: string | null) { _token = t; }

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.headers as Record<string, string>),
  };
  if (_token) headers['Authorization'] = `Bearer ${_token}`;
  const res = await fetch(`/api${path}`, { ...options, headers });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

export async function apiUpload(path: string, formData: FormData): Promise<unknown> {
  const headers: Record<string, string> = {};
  if (_token) headers['Authorization'] = `Bearer ${_token}`;
  const res = await fetch(`/api${path}`, { method: 'POST', headers, body: formData });
  if (!res.ok) throw new Error(`Upload ${res.status}`);
  return res.json();
}
```

- [ ] **Step 2: Write src/auth/AuthContext.tsx**

```typescript
import { createContext, useContext, useState, ReactNode } from 'react';
import { setToken } from '../api';

interface AuthCtx { token: string | null; login(t: string): void; logout(): void; }
const Ctx = createContext<AuthCtx>({ token: null, login: () => {}, logout: () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setT] = useState<string | null>(null);
  const login = (t: string) => { setT(t); setToken(t); };
  const logout = () => { setT(null); setToken(null); };
  return <Ctx.Provider value={{ token, login, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() { return useContext(Ctx); }
```

- [ ] **Step 3: Commit**

```bash
git add monitoring-frontend/src/api.ts monitoring-frontend/src/auth/AuthContext.tsx
git commit -m "feat(frontend): API client and auth context"
```

---

## Task 3: Login page + routing skeleton + layout

**Files:**
- Create: `monitoring-frontend/src/auth/LoginPage.tsx`
- Create: `monitoring-frontend/src/layout/Layout.tsx`
- Create: `monitoring-frontend/src/App.tsx`
- Modify: `monitoring-frontend/src/main.tsx`

**Interfaces:**
- Consumes: `useAuth().login(token)`, `POST /api/auth/login` → `{"token":"..."}`
- Produces: `/login` route unauthenticated, all other routes under `<Layout>` require auth

- [ ] **Step 1: Write src/auth/LoginPage.tsx**

```typescript
import { useState, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';

export default function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) throw new Error('Yanlış məlumat');
      const { token } = await res.json();
      login(token);
      nav('/');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Xəta');
    }
  }

  return (
    <div style={{ maxWidth: 360, margin: '120px auto', padding: 32, background: '#fff', borderRadius: 10, boxShadow: '0 2px 16px #0001' }}>
      <h1 style={{ marginBottom: 24, fontSize: 20, fontWeight: 700 }}>Monitoring</h1>
      <form onSubmit={submit}>
        <input value={email} onChange={e => setEmail(e.target.value)} placeholder="Email" type="email" required
          style={{ display: 'block', width: '100%', marginBottom: 12, padding: '10px 12px', border: '1px solid #e5e7eb', borderRadius: 6 }} />
        <input value={password} onChange={e => setPassword(e.target.value)} placeholder="Şifrə" type="password" required
          style={{ display: 'block', width: '100%', marginBottom: 16, padding: '10px 12px', border: '1px solid #e5e7eb', borderRadius: 6 }} />
        {error && <p style={{ color: '#ef4444', marginBottom: 12 }}>{error}</p>}
        <button type="submit"
          style={{ width: '100%', padding: '10px 0', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600 }}>
          Daxil ol
        </button>
      </form>
    </div>
  );
}
```

- [ ] **Step 2: Write src/layout/Layout.tsx**

```typescript
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { ReactNode } from 'react';

export default function Layout({ children }: { children: ReactNode }) {
  const { logout } = useAuth();
  const nav = useNavigate();
  const link = ({ isActive }: { isActive: boolean }) => ({
    display: 'block', padding: '9px 14px', borderRadius: 6, textDecoration: 'none',
    fontWeight: 500, marginBottom: 2,
    background: isActive ? '#3b82f6' : 'transparent',
    color: isActive ? '#fff' : '#374151',
  });
  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <aside style={{ width: 200, background: '#fff', borderRight: '1px solid #e5e7eb', padding: '20px 12px', display: 'flex', flexDirection: 'column', gap: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 15, padding: '4px 14px', marginBottom: 16, color: '#111' }}>Monitoring</div>
        <NavLink to="/" end style={link}>Dashboard</NavLink>
        <NavLink to="/projects" style={link}>Layihələr</NavLink>
        <div style={{ flex: 1 }} />
        <button onClick={() => { logout(); nav('/login'); }}
          style={{ padding: '8px 14px', background: 'none', border: '1px solid #e5e7eb', borderRadius: 6, color: '#6b7280', textAlign: 'left' }}>
          Çıxış
        </button>
      </aside>
      <main style={{ flex: 1, padding: 32, overflowY: 'auto' }}>{children}</main>
    </div>
  );
}
```

- [ ] **Step 3: Write src/App.tsx**

```typescript
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import LoginPage from './auth/LoginPage';
import Layout from './layout/Layout';
import DashboardPage from './dashboard/DashboardPage';
import ProjectsPage from './projects/ProjectsPage';
import ProjectDetailPage from './projects/ProjectDetailPage';
import AddProjectPage from './projects/AddProjectPage';
import AddComponentPage from './projects/AddComponentPage';

function Guard({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  return token ? <Layout>{children}</Layout> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<Guard><DashboardPage /></Guard>} />
          <Route path="/projects" element={<Guard><ProjectsPage /></Guard>} />
          <Route path="/projects/add" element={<Guard><AddProjectPage /></Guard>} />
          <Route path="/projects/:pid" element={<Guard><ProjectDetailPage /></Guard>} />
          <Route path="/projects/:pid/components/add" element={<Guard><AddComponentPage /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
```

- [ ] **Step 4: Update src/main.tsx**

```typescript
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/global.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>
);
```

- [ ] **Step 5: Verify routing**

```bash
npm run dev
# /login renders login form
# / redirects to /login when not authed
```

- [ ] **Step 6: Commit**

```bash
git add monitoring-frontend/src/
git commit -m "feat(frontend): login, layout, routing"
```

---

## Task 4: Dashboard page

**Files:**
- Create: `monitoring-frontend/src/dashboard/DashboardPage.tsx`

**Interfaces:**
- Consumes: `GET /api/metrics` → `{ cpu_percent: number, ram_used: number, ram_total: number, disk_used: number, disk_total: number }`
- Produces: 3 gauge cards auto-refreshing every 10s

- [ ] **Step 1: Write src/dashboard/DashboardPage.tsx**

```typescript
import { useEffect, useState } from 'react';
import { api } from '../api';

interface Metrics { cpu_percent: number; ram_used: number; ram_total: number; disk_used: number; disk_total: number; }

function gb(bytes: number) { return (bytes / 1073741824).toFixed(1); }

function Gauge({ label, pct, used, total, unit }: { label: string; pct: number; used: number; total: number; unit: string }) {
  const color = pct > 85 ? '#ef4444' : pct > 60 ? '#f59e0b' : '#22c55e';
  return (
    <div style={{ background: '#fff', borderRadius: 10, padding: 24, minWidth: 180, boxShadow: '0 1px 4px #0001' }}>
      <div style={{ color: '#6b7280', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 30, fontWeight: 700 }}>{pct.toFixed(1)}%</div>
      {total > 0 && <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 2 }}>{gb(used)} / {gb(total)} {unit}</div>}
      <div style={{ marginTop: 10, height: 5, background: '#f3f4f6', borderRadius: 3 }}>
        <div style={{ height: '100%', width: `${Math.min(pct, 100)}%`, background: color, borderRadius: 3, transition: 'width 0.4s' }} />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [m, setM] = useState<Metrics | null>(null);
  const [err, setErr] = useState('');

  async function load() {
    try { setM(await api<Metrics>('/metrics')); }
    catch { setErr('Agent əlçatmaz'); }
  }

  useEffect(() => { load(); const id = setInterval(load, 10_000); return () => clearInterval(id); }, []);

  if (err) return <p style={{ color: '#ef4444' }}>{err}</p>;
  if (!m) return <p style={{ color: '#9ca3af' }}>Yüklənir…</p>;

  return (
    <div>
      <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 24 }}>Dashboard</h1>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <Gauge label="CPU" pct={m.cpu_percent} used={0} total={0} unit="" />
        <Gauge label="RAM" pct={(m.ram_used / m.ram_total) * 100} used={m.ram_used} total={m.ram_total} unit="GB" />
        <Gauge label="Disk" pct={(m.disk_used / m.disk_total) * 100} used={m.disk_used} total={m.disk_total} unit="GB" />
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add monitoring-frontend/src/dashboard/
git commit -m "feat(frontend): dashboard with CPU/RAM/disk gauges"
```

---

## Task 5: Projects list page + Add project page

**Files:**
- Create: `monitoring-frontend/src/projects/ProjectsPage.tsx`
- Create: `monitoring-frontend/src/projects/AddProjectPage.tsx`

**Interfaces:**
- Consumes: `GET /api/projects` → `Project[]` where `Project = { id: string, name: string, source: string }`
- Consumes: `GET /api/projects/{pid}/components` → `Component[]` (for count badge)
- Consumes: `POST /api/projects` body `{"name":"..."}` → `{"id":"..."}`
- Produces: table with project name, component count, source badge; link to detail; Add button

- [ ] **Step 1: Write src/projects/ProjectsPage.tsx**

```typescript
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Project { id: string; name: string; source: string; }

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    api<Project[]>('/projects').then(ps => {
      setProjects(ps ?? []);
      ps?.forEach(p => {
        if (p.id) {
          api<unknown[]>(`/projects/${p.id}/components`)
            .then(cs => setCounts(prev => ({ ...prev, [p.id]: cs?.length ?? 0 })))
            .catch(() => {});
        }
      });
    });
  }, []);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700 }}>Layihələr</h1>
        <Link to="/projects/add" style={{ background: '#3b82f6', color: '#fff', padding: '8px 16px', borderRadius: 6, textDecoration: 'none', fontWeight: 600 }}>+ Əlavə et</Link>
      </div>
      <div style={{ background: '#fff', borderRadius: 10, boxShadow: '0 1px 4px #0001', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f9fafb', color: '#6b7280', fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              <th style={{ padding: '12px 16px', textAlign: 'left' }}>Ad</th>
              <th style={{ padding: '12px 16px', textAlign: 'left' }}>Komponentlər</th>
              <th style={{ padding: '12px 16px', textAlign: 'left' }}>Mənbə</th>
            </tr>
          </thead>
          <tbody>
            {projects.map(p => (
              <tr key={p.id ?? p.name} style={{ borderTop: '1px solid #f3f4f6' }}>
                <td style={{ padding: '12px 16px' }}>
                  {p.id
                    ? <Link to={`/projects/${p.id}`} style={{ color: '#3b82f6', textDecoration: 'none', fontWeight: 500 }}>{p.name}</Link>
                    : <span style={{ color: '#9ca3af' }}>{p.name}</span>}
                </td>
                <td style={{ padding: '12px 16px', color: '#374151' }}>{p.id ? (counts[p.id] ?? '…') : '—'}</td>
                <td style={{ padding: '12px 16px' }}>
                  <span style={{ fontSize: 11, background: p.source === 'auto' ? '#fef9c3' : '#f0fdf4', color: p.source === 'auto' ? '#d97706' : '#16a34a', borderRadius: 10, padding: '2px 8px' }}>{p.source}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Write src/projects/AddProjectPage.tsx**

```typescript
import { useState, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';

export default function AddProjectPage() {
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    try {
      await api('/projects', { method: 'POST', body: JSON.stringify({ name }) });
      nav('/projects');
    } catch { setError('Xəta baş verdi'); }
  }

  return (
    <div style={{ maxWidth: 400 }}>
      <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 20 }}>Yeni layihə</h1>
      <div style={{ background: '#fff', borderRadius: 10, padding: 24, boxShadow: '0 1px 4px #0001' }}>
        <form onSubmit={submit}>
          <label style={{ display: 'block', marginBottom: 4, color: '#374151' }}>Layihə adı</label>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="autopulse" required
            style={{ display: 'block', width: '100%', padding: '10px 12px', border: '1px solid #e5e7eb', borderRadius: 6, marginBottom: 16 }} />
          {error && <p style={{ color: '#ef4444', marginBottom: 12 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" style={{ padding: '9px 20px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600 }}>Yadda saxla</button>
            <button type="button" onClick={() => nav('/projects')} style={{ padding: '9px 20px', background: '#f3f4f6', border: 'none', borderRadius: 6 }}>Ləğv et</button>
          </div>
        </form>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add monitoring-frontend/src/projects/ProjectsPage.tsx monitoring-frontend/src/projects/AddProjectPage.tsx
git commit -m "feat(frontend): projects list and add project page"
```

---

## Task 6: Service tab

**Files:**
- Create: `monitoring-frontend/src/projects/tabs/ServiceTab.tsx`

**Interfaces:**
- Consumes: `GET /api/projects/{pid}/components/{cid}/service/status` → `{ status: string }`
- Consumes: `GET /api/projects/{pid}/components/{cid}/port` → `{ port: number, open: boolean }`
- Consumes: `POST /api/projects/{pid}/components/{cid}/service/start|stop|restart` → `{ ok: boolean }`
- Produces: status badge + port badge + action buttons; auto-refresh every 15s

- [ ] **Step 1: Write src/projects/tabs/ServiceTab.tsx**

```typescript
import { useEffect, useState } from 'react';
import { api } from '../../api';

function Badge({ label, color }: { label: string; color: string }) {
  return <span style={{ background: color + '22', color, borderRadius: 12, padding: '2px 10px', fontSize: 12, fontWeight: 600 }}>{label}</span>;
}

export default function ServiceTab({ pid, cid, hasService, hasPort }: {
  pid: string; cid: string; hasService: boolean; hasPort: boolean;
}) {
  const [status, setStatus] = useState('');
  const [portOpen, setPortOpen] = useState<boolean | null>(null);
  const [loading, setLoading] = useState('');
  const [msg, setMsg] = useState('');

  async function loadStatus() {
    if (hasService) {
      api<{ status: string }>(`/projects/${pid}/components/${cid}/service/status`)
        .then(s => setStatus(s.status))
        .catch(() => setStatus('unknown'));
    }
    if (hasPort) {
      api<{ open: boolean }>(`/projects/${pid}/components/${cid}/port`)
        .then(p => setPortOpen(p.open))
        .catch(() => setPortOpen(null));
    }
  }

  async function action(act: string) {
    setLoading(act); setMsg('');
    try {
      await api(`/projects/${pid}/components/${cid}/service/${act}`, { method: 'POST' });
      setMsg(`${act} göndərildi`);
      setTimeout(loadStatus, 1500);
    } catch { setMsg('Xəta'); }
    finally { setLoading(''); }
  }

  useEffect(() => {
    loadStatus();
    const id = setInterval(loadStatus, 15_000);
    return () => clearInterval(id);
  }, [pid, cid]);

  const statusColor = status === 'active' ? '#22c55e' : status === 'failed' ? '#ef4444' : '#9ca3af';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {hasService && <div><span style={{ color: '#6b7280', marginRight: 6 }}>Servis:</span><Badge label={status || 'yüklənir'} color={statusColor} /></div>}
        {hasPort && portOpen !== null && <div><span style={{ color: '#6b7280', marginRight: 6 }}>Port:</span><Badge label={portOpen ? 'açıq' : 'bağlı'} color={portOpen ? '#22c55e' : '#ef4444'} /></div>}
        {!hasService && !hasPort && <span style={{ color: '#9ca3af' }}>Servis konfiqurasiyası yoxdur</span>}
      </div>
      {hasService && (
        <div style={{ display: 'flex', gap: 8 }}>
          {(['start', 'stop', 'restart'] as const).map(act => (
            <button key={act} onClick={() => action(act)} disabled={!!loading}
              style={{
                padding: '7px 16px', borderRadius: 6, border: 'none', fontWeight: 600, opacity: loading === act ? 0.6 : 1,
                background: act === 'stop' ? '#fee2e2' : act === 'restart' ? '#fef9c3' : '#dcfce7',
                color: act === 'stop' ? '#ef4444' : act === 'restart' ? '#d97706' : '#16a34a',
              }}>
              {loading === act ? '…' : act === 'start' ? 'Start' : act === 'stop' ? 'Stop' : 'Restart'}
            </button>
          ))}
        </div>
      )}
      {msg && <p style={{ color: '#6b7280', fontSize: 12 }}>{msg}</p>}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add monitoring-frontend/src/projects/tabs/ServiceTab.tsx
git commit -m "feat(frontend): ServiceTab with status, port badge, start/stop/restart"
```

---

## Task 7: Env tab

**Files:**
- Create: `monitoring-frontend/src/projects/tabs/EnvTab.tsx`

**Interfaces:**
- Consumes: `GET /api/projects/{pid}/components/{cid}/env` → `{ [key: string]: string }`
- Consumes: `PUT /api/projects/{pid}/components/{cid}/env` body `{key, value}` → `{ok: true}`
- Consumes: `POST /api/projects/{pid}/components/{cid}/env` body `{key, value}` → `{ok: true}`
- Consumes: `DELETE /api/projects/{pid}/components/{cid}/env` body `{key}` → `{ok: true}`
- Produces: key-value table, inline edit per row, add row form, delete per row

- [ ] **Step 1: Write src/projects/tabs/EnvTab.tsx**

```typescript
import { useEffect, useState } from 'react';
import { api } from '../../api';

export default function EnvTab({ pid, cid, hasEnv }: { pid: string; cid: string; hasEnv: boolean }) {
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const [editKey, setEditKey] = useState('');
  const [editVal, setEditVal] = useState('');
  const [newKey, setNewKey] = useState('');
  const [newVal, setNewVal] = useState('');
  const [msg, setMsg] = useState('');
  const base = `/projects/${pid}/components/${cid}/env`;

  async function load() {
    if (!hasEnv) return;
    try { setPairs(await api<Record<string, string>>(base) ?? {}); }
    catch { setMsg('Env faylı oxunmadı'); }
  }

  useEffect(() => { load(); }, [pid, cid]);

  async function saveEdit(key: string) {
    await api(base, { method: 'PUT', body: JSON.stringify({ key, value: editVal }) });
    setEditKey(''); setEditVal(''); load();
  }

  async function addRow() {
    if (!newKey) return;
    await api(base, { method: 'POST', body: JSON.stringify({ key: newKey, value: newVal }) });
    setNewKey(''); setNewVal(''); load();
  }

  async function del(key: string) {
    if (!confirm(`"${key}" silinsin?`)) return;
    await api(base, { method: 'DELETE', body: JSON.stringify({ key }) });
    load();
  }

  if (!hasEnv) return <p style={{ color: '#9ca3af' }}>Bu komponent üçün env_path konfiqurasiya edilməyib.</p>;

  const inp = (val: string, set: (v: string) => void, ph: string, mono = false) => (
    <input value={val} onChange={e => set(e.target.value)} placeholder={ph}
      style={{ padding: '6px 10px', border: '1px solid #e5e7eb', borderRadius: 4, fontFamily: mono ? 'monospace' : 'inherit', fontSize: 13 }} />
  );

  return (
    <div>
      {msg && <p style={{ color: '#ef4444', marginBottom: 8, fontSize: 12 }}>{msg}</p>}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 16 }}>
        <thead>
          <tr style={{ background: '#f9fafb', color: '#6b7280', fontSize: 12 }}>
            <th style={{ padding: '8px 12px', textAlign: 'left', width: '35%' }}>Key</th>
            <th style={{ padding: '8px 12px', textAlign: 'left' }}>Value</th>
            <th style={{ width: 80 }} />
          </tr>
        </thead>
        <tbody>
          {Object.entries(pairs).map(([k, v]) => (
            <tr key={k} style={{ borderTop: '1px solid #f3f4f6' }}>
              <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontSize: 12 }}>{k}</td>
              <td style={{ padding: '8px 12px' }}>
                {editKey === k
                  ? <input value={editVal} onChange={e => setEditVal(e.target.value)} autoFocus
                      style={{ width: '100%', padding: '4px 8px', border: '1px solid #3b82f6', borderRadius: 4, fontFamily: 'monospace', fontSize: 12 }} />
                  : <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{v}</span>}
              </td>
              <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                {editKey === k
                  ? <button onClick={() => saveEdit(k)} style={{ color: '#22c55e', background: 'none', border: 'none', fontWeight: 600, marginRight: 6 }}>✓</button>
                  : <button onClick={() => { setEditKey(k); setEditVal(v); }} style={{ color: '#3b82f6', background: 'none', border: 'none', marginRight: 6 }}>Düzəlt</button>}
                <button onClick={() => del(k)} style={{ color: '#ef4444', background: 'none', border: 'none' }}>Sil</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        {inp(newKey, setNewKey, 'KEY', true)}
        <div style={{ flex: 1 }}>{inp(newVal, setNewVal, 'dəyər', true)}</div>
        <button onClick={addRow}
          style={{ padding: '7px 16px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600, whiteSpace: 'nowrap' }}>
          + Əlavə et
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add monitoring-frontend/src/projects/tabs/EnvTab.tsx
git commit -m "feat(frontend): EnvTab with key-value CRUD"
```

---

## Task 8: Files tab

**Files:**
- Create: `monitoring-frontend/src/projects/tabs/FilesTab.tsx`

**Interfaces:**
- Consumes: `GET /api/projects/{pid}/components/{cid}/files` → `FileInfo[]` where `FileInfo = { name: string, size: number, is_dir: boolean, mod_time: string }`
- Consumes: `POST /api/projects/{pid}/components/{cid}/files` multipart → `{ ok: true, name: string }`
- Consumes: `DELETE /api/projects/{pid}/components/{cid}/files?name=` → `{ ok: true }`
- Produces: file list, upload button, delete per file

- [ ] **Step 1: Write src/projects/tabs/FilesTab.tsx**

```typescript
import { useEffect, useRef, useState } from 'react';
import { api, apiUpload } from '../../api';

interface FileInfo { name: string; size: number; is_dir: boolean; mod_time: string; }

function fmtSize(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1048576).toFixed(1)} MB`;
}

export default function FilesTab({ pid, cid, hasFiles }: { pid: string; cid: string; hasFiles: boolean }) {
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [uploading, setUploading] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const base = `/projects/${pid}/components/${cid}/files`;

  async function load() {
    if (!hasFiles) return;
    try { setFiles(await api<FileInfo[]>(base) ?? []); }
    catch { setFiles([]); }
  }

  useEffect(() => { load(); }, [pid, cid]);

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return;
    setUploading(true);
    const fd = new FormData(); fd.append('file', file);
    await apiUpload(base, fd);
    setUploading(false); load();
  }

  async function del(name: string) {
    if (!confirm(`"${name}" silinsin?`)) return;
    await api(`${base}?name=${encodeURIComponent(name)}`, { method: 'DELETE' });
    load();
  }

  if (!hasFiles) return <p style={{ color: '#9ca3af' }}>Bu komponent üçün deploy_dir konfiqurasiya edilməyib.</p>;

  return (
    <div>
      <input ref={ref} type="file" style={{ display: 'none' }} onChange={upload} />
      <button onClick={() => ref.current?.click()} disabled={uploading}
        style={{ padding: '7px 16px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600, marginBottom: 16 }}>
        {uploading ? 'Yüklənir…' : '↑ Fayl yüklə'}
      </button>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ background: '#f9fafb', color: '#6b7280', fontSize: 12 }}>
            <th style={{ padding: '8px 12px', textAlign: 'left' }}>Ad</th>
            <th style={{ padding: '8px 12px', textAlign: 'left' }}>Ölçü</th>
            <th style={{ padding: '8px 12px', textAlign: 'left' }}>Dəyişdirilmə</th>
            <th style={{ width: 50 }} />
          </tr>
        </thead>
        <tbody>
          {files.map(f => (
            <tr key={f.name} style={{ borderTop: '1px solid #f3f4f6' }}>
              <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontSize: 12 }}>{f.is_dir ? '📁 ' : ''}{f.name}</td>
              <td style={{ padding: '8px 12px', fontSize: 12, color: '#6b7280' }}>{f.is_dir ? '—' : fmtSize(f.size)}</td>
              <td style={{ padding: '8px 12px', fontSize: 11, color: '#9ca3af' }}>{new Date(f.mod_time).toLocaleString()}</td>
              <td style={{ padding: '8px 12px' }}>
                {!f.is_dir && <button onClick={() => del(f.name)} style={{ color: '#ef4444', background: 'none', border: 'none' }}>Sil</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add monitoring-frontend/src/projects/tabs/FilesTab.tsx
git commit -m "feat(frontend): FilesTab with list/upload/delete"
```

---

## Task 9: Component card + Project detail page

**Files:**
- Create: `monitoring-frontend/src/projects/ComponentCard.tsx`
- Create: `monitoring-frontend/src/projects/ProjectDetailPage.tsx`
- Create: `monitoring-frontend/src/projects/AddComponentPage.tsx`

**Interfaces:**
- Consumes: `GET /api/projects` (find by pid), `GET /api/projects/{pid}/components` → `Component[]`
- Consumes: `Component = { id: string, label: string, service: string, port: number | null, env_path: string, deploy_dir: string, source: string }`
- Produces: expandable component card with 3 tabs; project detail page lists all cards

- [ ] **Step 1: Write src/projects/ComponentCard.tsx**

```typescript
import { useState } from 'react';
import ServiceTab from './tabs/ServiceTab';
import EnvTab from './tabs/EnvTab';
import FilesTab from './tabs/FilesTab';

interface Component {
  id: string; label: string; service: string; port: number | null;
  env_path: string; deploy_dir: string; source: string;
}

export default function ComponentCard({ pid, component }: { pid: string; component: Component }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'service' | 'env' | 'files'>('service');
  const { id, label, service, port, env_path, deploy_dir, source } = component;

  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 10, marginBottom: 12, background: '#fff', overflow: 'hidden' }}>
      {/* Header */}
      <div onClick={() => setOpen(o => !o)}
        style={{ display: 'flex', alignItems: 'center', padding: '14px 20px', cursor: 'pointer', gap: 12, userSelect: 'none' }}>
        <span style={{ fontSize: 16 }}>{open ? '▾' : '▸'}</span>
        <span style={{ fontWeight: 600, fontSize: 15 }}>{label}</span>
        {service && <span style={{ fontSize: 11, color: '#6b7280', fontFamily: 'monospace' }}>{service}</span>}
        {port && <span style={{ fontSize: 11, background: '#eff6ff', color: '#3b82f6', borderRadius: 10, padding: '2px 8px' }}>:{port}</span>}
        {source === 'auto' && <span style={{ fontSize: 11, background: '#fef9c3', color: '#d97706', borderRadius: 10, padding: '2px 8px', marginLeft: 'auto' }}>auto</span>}
      </div>

      {/* Expanded content */}
      {open && (
        <div style={{ borderTop: '1px solid #f3f4f6' }}>
          {/* Tabs */}
          <div style={{ display: 'flex', gap: 0, padding: '0 20px', borderBottom: '1px solid #f3f4f6' }}>
            {(['service', 'env', 'files'] as const).map(t => (
              <button key={t} onClick={() => setTab(t)}
                style={{
                  padding: '10px 16px', background: 'none', border: 'none', cursor: 'pointer',
                  fontWeight: tab === t ? 700 : 400,
                  color: tab === t ? '#3b82f6' : '#6b7280',
                  borderBottom: tab === t ? '2px solid #3b82f6' : '2px solid transparent',
                  marginBottom: -1,
                }}>
                {t === 'service' ? 'Servis' : t === 'env' ? 'Mühit' : 'Fayllar'}
              </button>
            ))}
          </div>
          {/* Tab content */}
          <div style={{ padding: 20 }}>
            {tab === 'service' && <ServiceTab pid={pid} cid={id} hasService={!!service} hasPort={port != null} />}
            {tab === 'env'     && <EnvTab pid={pid} cid={id} hasEnv={!!env_path} />}
            {tab === 'files'   && <FilesTab pid={pid} cid={id} hasFiles={!!deploy_dir} />}
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Write src/projects/ProjectDetailPage.tsx**

```typescript
import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api } from '../api';
import ComponentCard from './ComponentCard';

interface Project { id: string; name: string; }
interface Component { id: string; label: string; service: string; port: number | null; env_path: string; deploy_dir: string; source: string; }

export default function ProjectDetailPage() {
  const { pid } = useParams<{ pid: string }>();
  const nav = useNavigate();
  const [project, setProject] = useState<Project | null>(null);
  const [components, setComponents] = useState<Component[]>([]);

  useEffect(() => {
    if (!pid) return;
    api<Project[]>('/projects').then(ps => {
      const p = ps?.find(x => x.id === pid);
      if (!p) { nav('/projects'); return; }
      setProject(p);
    });
    api<Component[]>(`/projects/${pid}/components`).then(cs => setComponents(cs ?? []));
  }, [pid]);

  if (!project) return <p style={{ color: '#9ca3af' }}>Yüklənir…</p>;

  return (
    <div>
      <div style={{ marginBottom: 4, fontSize: 12, color: '#9ca3af' }}>
        <Link to="/projects" style={{ color: '#6b7280', textDecoration: 'none' }}>Layihələr</Link> / {project.name}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700 }}>{project.name}</h1>
        <Link to={`/projects/${pid}/components/add`}
          style={{ marginLeft: 'auto', background: '#f0fdf4', color: '#16a34a', border: '1px solid #bbf7d0', borderRadius: 6, padding: '6px 14px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
          + Komponent əlavə et
        </Link>
      </div>
      {components.length === 0
        ? <p style={{ color: '#9ca3af' }}>Hələ komponent yoxdur. Yuxarıdakı düyməyə basın.</p>
        : components.map(c => <ComponentCard key={c.id ?? c.label} pid={pid!} component={c} />)}
    </div>
  );
}
```

- [ ] **Step 3: Write src/projects/AddComponentPage.tsx**

```typescript
import { useState, FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';

export default function AddComponentPage() {
  const { pid } = useParams<{ pid: string }>();
  const nav = useNavigate();
  const [form, setForm] = useState({ label: '', service: '', port: '', env_path: '', deploy_dir: '' });
  const [error, setError] = useState('');

  const update = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    try {
      const body = {
        label: form.label,
        service: form.service || undefined,
        port: form.port ? parseInt(form.port) : undefined,
        env_path: form.env_path || undefined,
        deploy_dir: form.deploy_dir || undefined,
      };
      await api(`/projects/${pid}/components`, { method: 'POST', body: JSON.stringify(body) });
      nav(`/projects/${pid}`);
    } catch { setError('Xəta baş verdi'); }
  }

  const field = (label: string, key: keyof typeof form, ph: string, type = 'text') => (
    <div style={{ marginBottom: 14 }}>
      <label style={{ display: 'block', marginBottom: 4, color: '#374151', fontSize: 13 }}>{label}</label>
      <input type={type} value={form[key]} onChange={update(key)} placeholder={ph}
        style={{ display: 'block', width: '100%', padding: '9px 12px', border: '1px solid #e5e7eb', borderRadius: 6, fontFamily: 'monospace' }} />
    </div>
  );

  return (
    <div style={{ maxWidth: 480 }}>
      <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 20 }}>Yeni komponent</h1>
      <div style={{ background: '#fff', borderRadius: 10, padding: 24, boxShadow: '0 1px 4px #0001' }}>
        <form onSubmit={submit}>
          {field('Label *', 'label', 'backend')}
          {field('Servis adı', 'service', 'autopulse-backend.service')}
          {field('Port', 'port', '8080', 'number')}
          {field('.env yolu', 'env_path', '/home/deploy/autopulse/backend/.env')}
          {field('Deploy qovluğu', 'deploy_dir', '/home/deploy/autopulse/backend')}
          {error && <p style={{ color: '#ef4444', marginBottom: 12, fontSize: 13 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" style={{ padding: '9px 20px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600 }}>Yadda saxla</button>
            <button type="button" onClick={() => nav(`/projects/${pid}`)} style={{ padding: '9px 20px', background: '#f3f4f6', border: 'none', borderRadius: 6 }}>Ləğv et</button>
          </div>
        </form>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add monitoring-frontend/src/projects/
git commit -m "feat(frontend): ComponentCard, ProjectDetailPage, AddComponentPage"
```

---

## Task 10: Vite proxy config, build & deploy

**Files:**
- Modify: `monitoring-frontend/vite.config.ts`
- Create: `monitoring-frontend/deploy.sh`

- [ ] **Step 1: Update vite.config.ts**

```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://localhost:8098' },
  },
});
```

- [ ] **Step 2: Write deploy.sh**

```bash
#!/bin/bash
set -e
npm run build
rsync -avz --delete dist/ user@157.180.73.79:/var/www/monitoring/
echo "Frontend deployed."
```

- [ ] **Step 3: Create target dir on server**

```bash
# on server:
sudo mkdir -p /var/www/monitoring
sudo chown $USER:$USER /var/www/monitoring
```

- [ ] **Step 4: Build and deploy**

```bash
npm run build
chmod +x deploy.sh
./deploy.sh
```

- [ ] **Step 5: End-to-end verify in browser**

```
1. Open https://monitoring.myteslahubs.com → redirects to /login
2. Login with admin credentials
3. Dashboard: CPU/RAM/disk gauges update every 10s
4. Layihələr: shows autopulse with component count
5. Click autopulse → detail page with component cards
6. Expand "backend" card → Service tab: status + port badge + restart button
7. Env tab: key-value table, edit a value, verify written to server .env
8. Files tab: upload a file, verify it appears, delete it
```

- [ ] **Step 6: Commit**

```bash
git add monitoring-frontend/
git commit -m "feat(frontend): vite proxy, build and deploy script"
```
