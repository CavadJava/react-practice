# Monitoring Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a React admin SPA at `monitoring.myteslahubs.com` with login, dashboard (system metrics), projects list, and per-project tabs for service control, `.env` CRUD, and file management.

**Architecture:** Vite + React + TypeScript. API calls to `/api/*` (same origin). JWT stored in memory (React context), lost on reload (re-login). No external UI lib — plain CSS modules. Deployed as static files to `/var/www/monitoring/` on the server.

**Tech Stack:** Vite 5, React 18, TypeScript 5, React Router v6, plain CSS modules

## Global Constraints

- No localStorage for JWT — memory only (React context)
- All API calls include `Authorization: Bearer <token>` header
- Backend base URL: `/api` (relative, same origin)
- Build output: `dist/` → deploy to `/var/www/monitoring/`
- Polling interval for metrics: 10 seconds
- Polling interval for service status: 15 seconds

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
│   ├── App.tsx                     # Router setup
│   ├── api.ts                      # fetch wrapper with auth header
│   ├── auth/
│   │   ├── AuthContext.tsx         # JWT in memory, login/logout
│   │   └── LoginPage.tsx
│   ├── dashboard/
│   │   └── DashboardPage.tsx       # CPU/RAM/disk gauges, polling
│   ├── projects/
│   │   ├── ProjectsPage.tsx        # list with status badges
│   │   ├── ProjectDetailPage.tsx   # tabs: Service / Env / Files
│   │   ├── AddProjectPage.tsx      # manual add form
│   │   ├── ServiceTab.tsx
│   │   ├── EnvTab.tsx
│   │   └── FilesTab.tsx
│   └── styles/
│       └── global.css
└── deploy.sh
```

---

## Task 1: Scaffold Vite + React + TypeScript project

**Files:**
- Create: `monitoring-frontend/` (all scaffold files)

**Interfaces:**
- Produces: running dev server on `localhost:5173`

- [ ] **Step 1: Scaffold project**

```bash
npm create vite@latest monitoring-frontend -- --template react-ts
cd monitoring-frontend
npm install
```

- [ ] **Step 2: Install React Router**

```bash
npm install react-router-dom
```

- [ ] **Step 3: Write src/styles/global.css**

```css
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: system-ui, sans-serif; background: #f5f6fa; color: #1a1a2e; }
button { cursor: pointer; }
```

- [ ] **Step 4: Write index.html title**

Replace `<title>Vite + React + TS</title>` with `<title>Monitoring</title>`

- [ ] **Step 5: Verify dev server starts**

```bash
npm run dev
# open http://localhost:5173 — expect Vite default page
```

- [ ] **Step 6: Commit**

```bash
git add monitoring-frontend/
git commit -m "feat(frontend): scaffold Vite React TS project"
```

---

## Task 2: API client & Auth context

**Files:**
- Create: `monitoring-frontend/src/api.ts`
- Create: `monitoring-frontend/src/auth/AuthContext.tsx`

**Interfaces:**
- Produces: `api(path, options?)` — fetch wrapper that injects `Authorization` header from context
- Produces: `useAuth()` → `{ token: string | null, login(token): void, logout(): void }`
- Produces: `AuthProvider` wrapping component

- [ ] **Step 1: Write src/api.ts**

```typescript
let _token: string | null = null;

export function setToken(t: string | null) { _token = t; }

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...options?.headers,
  };
  if (_token) (headers as Record<string,string>)['Authorization'] = `Bearer ${_token}`;
  const res = await fetch(`/api${path}`, { ...options, headers });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function apiUpload(path: string, formData: FormData): Promise<unknown> {
  const headers: HeadersInit = {};
  if (_token) (headers as Record<string,string>)['Authorization'] = `Bearer ${_token}`;
  const res = await fetch(`/api${path}`, { method: 'POST', headers, body: formData });
  if (!res.ok) throw new Error(`Upload error ${res.status}`);
  return res.json();
}
```

- [ ] **Step 2: Write src/auth/AuthContext.tsx**

```typescript
import { createContext, useContext, useState, ReactNode } from 'react';
import { setToken } from '../api';

interface AuthCtx { token: string | null; login(t: string): void; logout(): void; }
const AuthContext = createContext<AuthCtx>({ token: null, login: () => {}, logout: () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(null);
  function login(t: string) { setTokenState(t); setToken(t); }
  function logout() { setTokenState(null); setToken(null); }
  return <AuthContext.Provider value={{ token, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() { return useContext(AuthContext); }
```

- [ ] **Step 3: Commit**

```bash
git add monitoring-frontend/src/api.ts monitoring-frontend/src/auth/AuthContext.tsx
git commit -m "feat(frontend): API client and auth context"
```

---

## Task 3: Login page & routing skeleton

**Files:**
- Create: `monitoring-frontend/src/auth/LoginPage.tsx`
- Create: `monitoring-frontend/src/App.tsx`
- Modify: `monitoring-frontend/src/main.tsx`

**Interfaces:**
- Consumes: `useAuth().login(token)`, `POST /api/auth/login` → `{"token":"..."}`
- Produces: `/login` route, redirect to `/` when authed, redirect to `/login` when not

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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) throw new Error('Invalid credentials');
      const { token } = await res.json();
      login(token);
      nav('/');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
    }
  }

  return (
    <div style={{ maxWidth: 360, margin: '120px auto', padding: 32, background: '#fff', borderRadius: 8, boxShadow: '0 2px 12px #0001' }}>
      <h1 style={{ marginBottom: 24, fontSize: 22 }}>Monitoring</h1>
      <form onSubmit={handleSubmit}>
        <input value={email} onChange={e => setEmail(e.target.value)}
          placeholder="Email" type="email" required
          style={{ display: 'block', width: '100%', marginBottom: 12, padding: 10, border: '1px solid #ddd', borderRadius: 4 }} />
        <input value={password} onChange={e => setPassword(e.target.value)}
          placeholder="Password" type="password" required
          style={{ display: 'block', width: '100%', marginBottom: 16, padding: 10, border: '1px solid #ddd', borderRadius: 4 }} />
        {error && <p style={{ color: 'red', marginBottom: 12, fontSize: 13 }}>{error}</p>}
        <button type="submit"
          style={{ width: '100%', padding: 10, background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 4, fontWeight: 600 }}>
          Sign in
        </button>
      </form>
    </div>
  );
}
```

- [ ] **Step 2: Write src/App.tsx**

```typescript
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import LoginPage from './auth/LoginPage';
import DashboardPage from './dashboard/DashboardPage';
import ProjectsPage from './projects/ProjectsPage';
import ProjectDetailPage from './projects/ProjectDetailPage';
import AddProjectPage from './projects/AddProjectPage';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  return token ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<RequireAuth><DashboardPage /></RequireAuth>} />
          <Route path="/projects" element={<RequireAuth><ProjectsPage /></RequireAuth>} />
          <Route path="/projects/add" element={<RequireAuth><AddProjectPage /></RequireAuth>} />
          <Route path="/projects/:id" element={<RequireAuth><ProjectDetailPage /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
```

- [ ] **Step 3: Update src/main.tsx**

```typescript
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/global.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>
);
```

- [ ] **Step 4: Verify in browser**

```bash
npm run dev
# open http://localhost:5173 — expect redirect to /login
# login page renders with email+password form
```

- [ ] **Step 5: Commit**

```bash
git add monitoring-frontend/src/
git commit -m "feat(frontend): login page and routing skeleton"
```

---

## Task 4: Nav layout component

**Files:**
- Create: `monitoring-frontend/src/Layout.tsx`

**Interfaces:**
- Consumes: `useAuth().logout()`
- Produces: sidebar nav (Dashboard, Projects) + logout button wrapping page content

- [ ] **Step 1: Write src/Layout.tsx**

```typescript
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { ReactNode } from 'react';

export default function Layout({ children }: { children: ReactNode }) {
  const { logout } = useAuth();
  const nav = useNavigate();
  function handleLogout() { logout(); nav('/login'); }

  const linkStyle = ({ isActive }: { isActive: boolean }) => ({
    display: 'block', padding: '10px 16px', borderRadius: 6,
    background: isActive ? '#3b82f6' : 'transparent',
    color: isActive ? '#fff' : '#374151',
    textDecoration: 'none', fontWeight: 500, marginBottom: 4,
  });

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <aside style={{ width: 200, background: '#fff', borderRight: '1px solid #e5e7eb', padding: 16, display: 'flex', flexDirection: 'column' }}>
        <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 24 }}>Monitoring</div>
        <NavLink to="/" end style={linkStyle}>Dashboard</NavLink>
        <NavLink to="/projects" style={linkStyle}>Projects</NavLink>
        <div style={{ flex: 1 }} />
        <button onClick={handleLogout}
          style={{ padding: '8px 16px', background: 'none', border: '1px solid #e5e7eb', borderRadius: 6, color: '#6b7280' }}>
          Logout
        </button>
      </aside>
      <main style={{ flex: 1, padding: 32, overflow: 'auto' }}>{children}</main>
    </div>
  );
}
```

- [ ] **Step 2: Wrap pages with Layout in App.tsx**

```typescript
// Replace RequireAuth usage for authenticated routes:
<Route path="/" element={<RequireAuth><Layout><DashboardPage /></Layout></RequireAuth>} />
<Route path="/projects" element={<RequireAuth><Layout><ProjectsPage /></Layout></RequireAuth>} />
<Route path="/projects/add" element={<RequireAuth><Layout><AddProjectPage /></Layout></RequireAuth>} />
<Route path="/projects/:id" element={<RequireAuth><Layout><ProjectDetailPage /></Layout></RequireAuth>} />
```

- [ ] **Step 3: Commit**

```bash
git add monitoring-frontend/src/
git commit -m "feat(frontend): nav layout with sidebar"
```

---

## Task 5: Dashboard page — system metrics

**Files:**
- Create: `monitoring-frontend/src/dashboard/DashboardPage.tsx`

**Interfaces:**
- Consumes: `GET /api/metrics` → `{ cpu_percent: number, ram_used: number, ram_total: number, disk_used: number, disk_total: number }`
- Produces: 3 gauge cards (CPU %, RAM GB, Disk GB), auto-refreshes every 10s

- [ ] **Step 1: Write src/dashboard/DashboardPage.tsx**

```typescript
import { useEffect, useState } from 'react';
import { api } from '../api';

interface Metrics {
  cpu_percent: number;
  ram_used: number; ram_total: number;
  disk_used: number; disk_total: number;
}

function GaugeCard({ label, value, max, unit }: { label: string; value: number; max: number; unit: string }) {
  const pct = Math.round((value / max) * 100);
  const color = pct > 85 ? '#ef4444' : pct > 60 ? '#f59e0b' : '#22c55e';
  return (
    <div style={{ background: '#fff', borderRadius: 10, padding: 24, minWidth: 200, boxShadow: '0 1px 4px #0001' }}>
      <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 8 }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 700 }}>{pct}%</div>
      <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 4 }}>
        {(value / 1073741824).toFixed(1)} / {(max / 1073741824).toFixed(1)} {unit}
      </div>
      <div style={{ marginTop: 12, height: 6, background: '#f3f4f6', borderRadius: 3 }}>
        <div style={{ height: '100%', width: `${pct}%`, background: color, borderRadius: 3, transition: 'width 0.4s' }} />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [error, setError] = useState('');

  async function load() {
    try {
      setMetrics(await api<Metrics>('/metrics'));
    } catch {
      setError('Cannot reach agent');
    }
  }

  useEffect(() => {
    load();
    const id = setInterval(load, 10_000);
    return () => clearInterval(id);
  }, []);

  if (error) return <p style={{ color: 'red' }}>{error}</p>;
  if (!metrics) return <p>Loading…</p>;

  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 24 }}>Dashboard</h1>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ background: '#fff', borderRadius: 10, padding: 24, minWidth: 200, boxShadow: '0 1px 4px #0001' }}>
          <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 8 }}>CPU</div>
          <div style={{ fontSize: 28, fontWeight: 700 }}>{metrics.cpu_percent.toFixed(1)}%</div>
          <div style={{ marginTop: 12, height: 6, background: '#f3f4f6', borderRadius: 3 }}>
            <div style={{ height: '100%', width: `${metrics.cpu_percent}%`, background: metrics.cpu_percent > 85 ? '#ef4444' : '#3b82f6', borderRadius: 3 }} />
          </div>
        </div>
        <GaugeCard label="RAM" value={metrics.ram_used} max={metrics.ram_total} unit="GB" />
        <GaugeCard label="Disk" value={metrics.disk_used} max={metrics.disk_total} unit="GB" />
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add monitoring-frontend/src/dashboard/
git commit -m "feat(frontend): dashboard page with CPU/RAM/disk gauges"
```

---

## Task 6: Projects list page

**Files:**
- Create: `monitoring-frontend/src/projects/ProjectsPage.tsx`

**Interfaces:**
- Consumes: `GET /api/projects` → `Project[]` where `Project = { id: string, name: string, service: string, source: string }`
- Consumes: `GET /api/projects/:id/service/status` → `{ status: string }`
- Produces: table of projects with status badge, link to detail, "Add project" button

- [ ] **Step 1: Write src/projects/ProjectsPage.tsx**

```typescript
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Project { id: string; name: string; service: string; source: string; }
interface StatusMap { [id: string]: string; }

function Badge({ status }: { status: string }) {
  const color = status === 'active' ? '#22c55e' : status === 'failed' ? '#ef4444' : '#9ca3af';
  return <span style={{ background: color + '22', color, borderRadius: 12, padding: '2px 10px', fontSize: 12, fontWeight: 600 }}>{status || 'unknown'}</span>;
}

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [statuses, setStatuses] = useState<StatusMap>({});

  useEffect(() => {
    api<Project[]>('/projects').then(ps => {
      setProjects(ps ?? []);
      ps?.forEach(p => {
        if (p.service) {
          api<{ status: string }>(`/projects/${p.id}/service/status`)
            .then(s => setStatuses(prev => ({ ...prev, [p.id]: s.status })))
            .catch(() => {});
        }
      });
    });
  }, []);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700 }}>Projects</h1>
        <Link to="/projects/add" style={{ background: '#3b82f6', color: '#fff', padding: '8px 16px', borderRadius: 6, textDecoration: 'none', fontWeight: 600 }}>+ Add project</Link>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff', borderRadius: 10, overflow: 'hidden', boxShadow: '0 1px 4px #0001' }}>
        <thead>
          <tr style={{ background: '#f9fafb', fontSize: 13, color: '#6b7280' }}>
            <th style={{ padding: '12px 16px', textAlign: 'left' }}>Name</th>
            <th style={{ padding: '12px 16px', textAlign: 'left' }}>Service</th>
            <th style={{ padding: '12px 16px', textAlign: 'left' }}>Status</th>
            <th style={{ padding: '12px 16px', textAlign: 'left' }}>Source</th>
          </tr>
        </thead>
        <tbody>
          {projects.map(p => (
            <tr key={p.id} style={{ borderTop: '1px solid #f3f4f6' }}>
              <td style={{ padding: '12px 16px' }}>
                <Link to={`/projects/${p.id}`} style={{ color: '#3b82f6', textDecoration: 'none', fontWeight: 500 }}>{p.name}</Link>
              </td>
              <td style={{ padding: '12px 16px', fontSize: 13, color: '#6b7280' }}>{p.service || '—'}</td>
              <td style={{ padding: '12px 16px' }}><Badge status={statuses[p.id] || (p.service ? 'loading' : '—')} /></td>
              <td style={{ padding: '12px 16px', fontSize: 12, color: '#9ca3af' }}>{p.source}</td>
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
git add monitoring-frontend/src/projects/ProjectsPage.tsx
git commit -m "feat(frontend): projects list page with status badges"
```

---

## Task 7: Project detail — Service tab

**Files:**
- Create: `monitoring-frontend/src/projects/ServiceTab.tsx`

**Interfaces:**
- Consumes: `GET /api/projects/:id/service/status` → `{ status: string }`
- Consumes: `POST /api/projects/:id/service/start|stop|restart` → `{ ok: boolean }`
- Produces: status display + Start / Stop / Restart buttons, auto-refresh every 15s

- [ ] **Step 1: Write src/projects/ServiceTab.tsx**

```typescript
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function ServiceTab({ projectId }: { projectId: string }) {
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState('');
  const [msg, setMsg] = useState('');

  async function loadStatus() {
    try {
      const s = await api<{ status: string }>(`/projects/${projectId}/service/status`);
      setStatus(s.status);
    } catch { setStatus('unknown'); }
  }

  async function action(act: string) {
    setLoading(act); setMsg('');
    try {
      await api(`/projects/${projectId}/service/${act}`, { method: 'POST' });
      setMsg(`${act} sent`);
      setTimeout(loadStatus, 1500);
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : 'Error');
    } finally { setLoading(''); }
  }

  useEffect(() => {
    loadStatus();
    const id = setInterval(loadStatus, 15_000);
    return () => clearInterval(id);
  }, [projectId]);

  const color = status === 'active' ? '#22c55e' : status === 'failed' ? '#ef4444' : '#9ca3af';

  return (
    <div>
      <div style={{ marginBottom: 20 }}>
        <span style={{ fontSize: 14, color: '#6b7280' }}>Status: </span>
        <span style={{ fontWeight: 700, color }}>{status || 'loading…'}</span>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        {['start','stop','restart'].map(act => (
          <button key={act} onClick={() => action(act)} disabled={!!loading}
            style={{ padding: '8px 20px', borderRadius: 6, border: 'none', fontWeight: 600,
              background: act === 'stop' ? '#fee2e2' : act === 'restart' ? '#fef9c3' : '#dcfce7',
              color: act === 'stop' ? '#ef4444' : act === 'restart' ? '#d97706' : '#16a34a',
              opacity: loading === act ? 0.6 : 1 }}>
            {loading === act ? '…' : act.charAt(0).toUpperCase() + act.slice(1)}
          </button>
        ))}
      </div>
      {msg && <p style={{ marginTop: 12, fontSize: 13, color: '#6b7280' }}>{msg}</p>}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add monitoring-frontend/src/projects/ServiceTab.tsx
git commit -m "feat(frontend): service tab with start/stop/restart"
```

---

## Task 8: Project detail — Env tab

**Files:**
- Create: `monitoring-frontend/src/projects/EnvTab.tsx`

**Interfaces:**
- Consumes: `GET /api/projects/:id/env` → `{ [key: string]: string }`
- Consumes: `PUT /api/projects/:id/env` body `{ key, value }` → `{ ok: true }`
- Consumes: `POST /api/projects/:id/env` body `{ key, value }` → `{ ok: true }`
- Consumes: `DELETE /api/projects/:id/env` body `{ key }` → `{ ok: true }`
- Produces: key-value table with inline edit, add row form, delete per row

- [ ] **Step 1: Write src/projects/EnvTab.tsx**

```typescript
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function EnvTab({ projectId }: { projectId: string }) {
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const [editKey, setEditKey] = useState('');
  const [editVal, setEditVal] = useState('');
  const [newKey, setNewKey] = useState('');
  const [newVal, setNewVal] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    const data = await api<Record<string, string>>(`/projects/${projectId}/env`);
    setPairs(data ?? {});
  }

  useEffect(() => { load(); }, [projectId]);

  async function saveEdit(key: string) {
    await api(`/projects/${projectId}/env`, { method: 'PUT', body: JSON.stringify({ key, value: editVal }) });
    setEditKey(''); setEditVal(''); load();
  }

  async function addRow() {
    if (!newKey) return;
    await api(`/projects/${projectId}/env`, { method: 'POST', body: JSON.stringify({ key: newKey, value: newVal }) });
    setNewKey(''); setNewVal(''); setMsg('Added'); load();
  }

  async function deleteRow(key: string) {
    if (!confirm(`Delete ${key}?`)) return;
    await api(`/projects/${projectId}/env`, { method: 'DELETE', body: JSON.stringify({ key }) });
    load();
  }

  return (
    <div>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 20 }}>
        <thead>
          <tr style={{ background: '#f9fafb', fontSize: 13, color: '#6b7280' }}>
            <th style={{ padding: '10px 12px', textAlign: 'left', width: '35%' }}>Key</th>
            <th style={{ padding: '10px 12px', textAlign: 'left' }}>Value</th>
            <th style={{ width: 80 }} />
          </tr>
        </thead>
        <tbody>
          {Object.entries(pairs).map(([k, v]) => (
            <tr key={k} style={{ borderTop: '1px solid #f3f4f6' }}>
              <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: 13 }}>{k}</td>
              <td style={{ padding: '10px 12px' }}>
                {editKey === k
                  ? <input value={editVal} onChange={e => setEditVal(e.target.value)} autoFocus
                      style={{ width: '100%', padding: '4px 8px', border: '1px solid #3b82f6', borderRadius: 4, fontFamily: 'monospace' }} />
                  : <span style={{ fontFamily: 'monospace', fontSize: 13 }}>{v}</span>}
              </td>
              <td style={{ padding: '10px 12px', display: 'flex', gap: 6 }}>
                {editKey === k
                  ? <button onClick={() => saveEdit(k)} style={{ color: '#22c55e', background: 'none', border: 'none', fontWeight: 600 }}>Save</button>
                  : <button onClick={() => { setEditKey(k); setEditVal(v); }} style={{ color: '#3b82f6', background: 'none', border: 'none' }}>Edit</button>}
                <button onClick={() => deleteRow(k)} style={{ color: '#ef4444', background: 'none', border: 'none' }}>Del</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input value={newKey} onChange={e => setNewKey(e.target.value)} placeholder="KEY"
          style={{ padding: '8px 10px', border: '1px solid #e5e7eb', borderRadius: 4, fontFamily: 'monospace', width: 160 }} />
        <input value={newVal} onChange={e => setNewVal(e.target.value)} placeholder="value"
          style={{ padding: '8px 10px', border: '1px solid #e5e7eb', borderRadius: 4, fontFamily: 'monospace', flex: 1 }} />
        <button onClick={addRow}
          style={{ padding: '8px 16px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 4, fontWeight: 600 }}>
          Add
        </button>
      </div>
      {msg && <p style={{ marginTop: 8, fontSize: 12, color: '#22c55e' }}>{msg}</p>}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add monitoring-frontend/src/projects/EnvTab.tsx
git commit -m "feat(frontend): env tab with key-value CRUD"
```

---

## Task 9: Project detail — Files tab

**Files:**
- Create: `monitoring-frontend/src/projects/FilesTab.tsx`

**Interfaces:**
- Consumes: `GET /api/projects/:id/files` → `FileInfo[]` where `FileInfo = { name: string, size: number, is_dir: boolean, mod_time: string }`
- Consumes: `POST /api/projects/:id/files` multipart → `{ ok: true, name: string }`
- Consumes: `DELETE /api/projects/:id/files?name=` → `{ ok: true }`
- Produces: file list table, upload button, delete per file

- [ ] **Step 1: Write src/projects/FilesTab.tsx**

```typescript
import { useEffect, useRef, useState } from 'react';
import { api, apiUpload } from '../api';

interface FileInfo { name: string; size: number; is_dir: boolean; mod_time: string; }

function fmtSize(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b/1024).toFixed(1)} KB`;
  return `${(b/1048576).toFixed(1)} MB`;
}

export default function FilesTab({ projectId }: { projectId: string }) {
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function load() {
    const data = await api<FileInfo[]>(`/projects/${projectId}/files`);
    setFiles(data ?? []);
  }

  useEffect(() => { load(); }, [projectId]);

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const fd = new FormData();
    fd.append('file', file);
    await apiUpload(`/projects/${projectId}/files`, fd);
    setUploading(false);
    load();
  }

  async function deleteFile(name: string) {
    if (!confirm(`Delete ${name}?`)) return;
    await api(`/projects/${projectId}/files?name=${encodeURIComponent(name)}`, { method: 'DELETE' });
    load();
  }

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <input ref={inputRef} type="file" style={{ display: 'none' }} onChange={upload} />
        <button onClick={() => inputRef.current?.click()} disabled={uploading}
          style={{ padding: '8px 16px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600 }}>
          {uploading ? 'Uploading…' : 'Upload file'}
        </button>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ background: '#f9fafb', fontSize: 13, color: '#6b7280' }}>
            <th style={{ padding: '10px 12px', textAlign: 'left' }}>Name</th>
            <th style={{ padding: '10px 12px', textAlign: 'left' }}>Size</th>
            <th style={{ padding: '10px 12px', textAlign: 'left' }}>Modified</th>
            <th style={{ width: 60 }} />
          </tr>
        </thead>
        <tbody>
          {files.map(f => (
            <tr key={f.name} style={{ borderTop: '1px solid #f3f4f6' }}>
              <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: 13 }}>
                {f.is_dir ? '📁 ' : ''}{f.name}
              </td>
              <td style={{ padding: '10px 12px', fontSize: 13, color: '#6b7280' }}>{f.is_dir ? '—' : fmtSize(f.size)}</td>
              <td style={{ padding: '10px 12px', fontSize: 12, color: '#9ca3af' }}>{new Date(f.mod_time).toLocaleString()}</td>
              <td style={{ padding: '10px 12px' }}>
                {!f.is_dir && <button onClick={() => deleteFile(f.name)} style={{ color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer' }}>Del</button>}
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
git add monitoring-frontend/src/projects/FilesTab.tsx
git commit -m "feat(frontend): files tab with list/upload/delete"
```

---

## Task 10: Project detail page & Add project page

**Files:**
- Create: `monitoring-frontend/src/projects/ProjectDetailPage.tsx`
- Create: `monitoring-frontend/src/projects/AddProjectPage.tsx`

**Interfaces:**
- Consumes: `useParams().id`, `GET /api/projects` to find project by id
- Consumes: `POST /api/projects` body `{ name, service, env_path, deploy_dir }` → `{ id }`
- Produces: tabbed detail page (Service / Env / Files), Add project form

- [ ] **Step 1: Write src/projects/ProjectDetailPage.tsx**

```typescript
import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../api';
import ServiceTab from './ServiceTab';
import EnvTab from './EnvTab';
import FilesTab from './FilesTab';

interface Project { id: string; name: string; service: string; env_path: string; deploy_dir: string; }

export default function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const nav = useNavigate();
  const [project, setProject] = useState<Project | null>(null);
  const [tab, setTab] = useState<'service'|'env'|'files'>('service');

  useEffect(() => {
    if (!id) return;
    api<Project[]>('/projects').then(ps => {
      const p = ps?.find(x => x.id === id);
      if (!p) nav('/projects');
      else setProject(p);
    });
  }, [id]);

  if (!project) return <p>Loading…</p>;

  const tabs = ['service','env','files'] as const;

  return (
    <div>
      <div style={{ marginBottom: 4, fontSize: 13, color: '#6b7280' }}>
        <span style={{ cursor: 'pointer', color: '#3b82f6' }} onClick={() => nav('/projects')}>Projects</span> / {project.name}
      </div>
      <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 24 }}>{project.name}</h1>
      <div style={{ display: 'flex', gap: 0, marginBottom: 24, borderBottom: '2px solid #e5e7eb' }}>
        {tabs.map(t => (
          <button key={t} onClick={() => setTab(t)}
            style={{ padding: '10px 20px', background: 'none', border: 'none', fontWeight: tab===t ? 700 : 400,
              borderBottom: tab===t ? '2px solid #3b82f6' : '2px solid transparent',
              color: tab===t ? '#3b82f6' : '#6b7280', cursor: 'pointer', marginBottom: -2 }}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      <div style={{ background: '#fff', borderRadius: 10, padding: 24, boxShadow: '0 1px 4px #0001' }}>
        {tab === 'service' && <ServiceTab projectId={project.id} />}
        {tab === 'env'     && <EnvTab projectId={project.id} />}
        {tab === 'files'   && <FilesTab projectId={project.id} />}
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
  const [form, setForm] = useState({ name: '', service: '', env_path: '', deploy_dir: '' });
  const [error, setError] = useState('');

  function update(k: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) => setForm(f => ({ ...f, [k]: e.target.value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault(); setError('');
    try {
      await api('/projects', { method: 'POST', body: JSON.stringify(form) });
      nav('/projects');
    } catch { setError('Failed to create project'); }
  }

  const field = (label: string, key: keyof typeof form, placeholder: string) => (
    <div style={{ marginBottom: 16 }}>
      <label style={{ display: 'block', fontSize: 13, color: '#374151', marginBottom: 4 }}>{label}</label>
      <input value={form[key]} onChange={update(key)} placeholder={placeholder}
        style={{ width: '100%', padding: '10px 12px', border: '1px solid #e5e7eb', borderRadius: 6, fontFamily: 'monospace' }} />
    </div>
  );

  return (
    <div style={{ maxWidth: 480 }}>
      <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 24 }}>Add Project</h1>
      <div style={{ background: '#fff', borderRadius: 10, padding: 24, boxShadow: '0 1px 4px #0001' }}>
        <form onSubmit={handleSubmit}>
          {field('Name', 'name', 'autopulse')}
          {field('Service name', 'service', 'autopulse.service')}
          {field('.env path', 'env_path', '/home/deploy/autopulse/.env')}
          {field('Deploy directory', 'deploy_dir', '/home/deploy/autopulse')}
          {error && <p style={{ color: '#ef4444', fontSize: 13, marginBottom: 12 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit"
              style={{ padding: '10px 20px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600 }}>
              Save
            </button>
            <button type="button" onClick={() => nav('/projects')}
              style={{ padding: '10px 20px', background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: 6 }}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add monitoring-frontend/src/projects/
git commit -m "feat(frontend): project detail page (tabs) and add project form"
```

---

## Task 11: Vite proxy config & build + deploy

**Files:**
- Modify: `monitoring-frontend/vite.config.ts` — dev proxy to backend
- Create: `monitoring-frontend/deploy.sh`

- [ ] **Step 1: Update vite.config.ts**

```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:8098',
    },
  },
});
```

- [ ] **Step 2: Write deploy.sh**

```bash
#!/bin/bash
set -e
npm run build
rsync -avz dist/ user@157.180.73.79:/var/www/monitoring/
echo "Frontend deployed to /var/www/monitoring/"
```

- [ ] **Step 3: Create /var/www/monitoring on server**

```bash
# on server:
sudo mkdir -p /var/www/monitoring
sudo chown www-data:www-data /var/www/monitoring
```

- [ ] **Step 4: Build and deploy**

```bash
chmod +x deploy.sh
./deploy.sh
```

- [ ] **Step 5: Verify**

```
Open https://monitoring.myteslahubs.com in browser
- Login page renders
- After login: Dashboard shows CPU/RAM/disk
- Projects page shows list
- Project detail: Service / Env / Files tabs work
```

- [ ] **Step 6: Commit**

```bash
git add monitoring-frontend/
git commit -m "feat(frontend): vite proxy config and deploy script"
```
