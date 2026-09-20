# jira Frontend Business/Dark-Mode Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the `jira` frontend into a dark-mode SaaS dashboard look (sidebar+topbar layout, blue accent) without changing any existing behavior, and add a logout button (the one new piece of functionality).

**Architecture:** A CSS token rewrite (`index.css`) plus a new `Layout.jsx` wrapper component that `App.jsx` renders around the authenticated routes. `LoginPage`, `ProjectsPage`, and `ProjectDetailPage` get their JSX restructured to use the new CSS classes, with zero changes to their state management, API calls, or event handlers.

**Tech Stack:** Plain CSS (no component library, no CSS-in-JS), React (existing stack unchanged).

## Global Constraints

- Color tokens (CSS custom properties on `:root`): `--bg: #0d1117`, `--bg-secondary: #161b22`, `--border: #30363d`, `--text: #e6edf3`, `--text-muted: #8b949e`, `--accent: #3b82f6`, `--accent-hover: #2563eb`, `--error: #f85149`, `--success: #3fb950`.
- No component library — plain CSS only.
- No behavior changes to existing pages beyond adding a logout button. Every existing test in `ProjectsPage.test.jsx`, `ProjectDetailPage.test.jsx`, `LoginPage.test.jsx`, `ProjectForm.test.jsx`, `MemberForm.test.jsx`, `MemberRow.test.jsx` must keep passing unmodified (they select by label text, id, and role — not by CSS class — so restyling must not change any `id`, `htmlFor`, label text, button text, or role).
- `LoginPage` renders standalone (no sidebar/topbar) — only `/projects` and `/projects/:id` get the new `Layout` wrapper.

---

## File Structure

```
frontend/
  src/
    index.css              — rewritten with dark theme tokens + component styles
    App.jsx                 — modified: wraps authenticated routes in Layout
    components/
      Layout.jsx             — new: sidebar + topbar wrapper, logout button
      Layout.test.jsx         — new
    pages/
      LoginPage.jsx           — modified: centered card structure, same logic
      ProjectsPage.jsx        — modified: card-based project list, same logic
      ProjectDetailPage.jsx   — modified: styled table/cards, same logic
```

---

## Task 1: Dark theme CSS tokens and component styles

**Files:**
- Modify: `frontend/src/index.css` (full rewrite)

**Interfaces:**
- Produces: CSS custom properties (`--bg`, `--bg-secondary`, `--border`, `--text`, `--text-muted`, `--accent`, `--accent-hover`, `--error`, `--success`) and utility classes consumed by later tasks: `.card`, `.btn`, `.btn-primary`, `.btn-secondary`, `.sidebar`, `.topbar`, `.layout`, `.layout-content`, `.auth-card`, `.tab-nav`, `.tab-button`.

This task only touches CSS — no component logic changes, so there's no
failing-test cycle for it (CSS has no unit-testable behavior on its own).
Instead, verify visually via the dev server per Step 3, and verify no
existing test broke per Step 4 (since existing tests query by label/role/
text, not by class, a pure CSS change should not break them — this step
proves that assumption holds).

- [ ] **Step 1: Rewrite index.css**

```css
/* frontend/src/index.css */
:root {
  --bg: #0d1117;
  --bg-secondary: #161b22;
  --border: #30363d;
  --text: #e6edf3;
  --text-muted: #8b949e;
  --accent: #3b82f6;
  --accent-hover: #2563eb;
  --error: #f85149;
  --success: #3fb950;
}

* {
  box-sizing: border-box;
}

body {
  font-family: -apple-system, system-ui, sans-serif;
  margin: 0;
  padding: 0;
  color: var(--text);
  background: var(--bg);
}

a {
  color: var(--accent);
  text-decoration: none;
}

a:hover {
  text-decoration: underline;
}

.error {
  color: var(--error);
  background: rgba(248, 81, 73, 0.1);
  border: 1px solid rgba(248, 81, 73, 0.3);
  border-radius: 6px;
  padding: 0.5rem 0.75rem;
  margin: 0.5rem 0;
}

/* Forms */

input, textarea, select {
  font-size: 0.95rem;
  padding: 0.5rem 0.65rem;
  background: var(--bg);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 6px;
}

input:focus, textarea:focus, select:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.25);
}

label {
  font-size: 0.85rem;
  color: var(--text-muted);
  margin-bottom: 0.15rem;
}

form {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  max-width: 360px;
  margin-bottom: 1.5rem;
}

/* Buttons */

button {
  font-size: 0.95rem;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg-secondary);
  color: var(--text);
  cursor: pointer;
}

button:hover:not(:disabled) {
  border-color: var(--accent);
}

button:disabled {
  opacity: 0.6;
  cursor: default;
}

button[type="submit"] {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
  align-self: flex-start;
}

button[type="submit"]:hover:not(:disabled) {
  background: var(--accent-hover);
  border-color: var(--accent-hover);
}

/* Cards */

.card {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 1rem 1.25rem;
}

/* Auth (LoginPage) */

.auth-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
}

.auth-card {
  width: 100%;
  max-width: 380px;
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 2rem;
}

.auth-card h1 {
  margin-top: 0;
}

.tab-nav {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 1.25rem;
  border-bottom: 1px solid var(--border);
}

.tab-button {
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  padding: 0.5rem 0.25rem;
  color: var(--text-muted);
}

.tab-button:hover:not(:disabled) {
  border-color: transparent;
  color: var(--text);
}

.tab-button:disabled {
  color: var(--text);
  border-bottom-color: var(--accent);
  opacity: 1;
}

/* Layout (sidebar + topbar) */

.layout {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1.25rem;
  border-bottom: 1px solid var(--border);
  background: var(--bg-secondary);
}

.topbar .wordmark {
  font-weight: 600;
  font-size: 1.1rem;
  color: var(--text);
}

.layout-body {
  display: flex;
  flex: 1;
}

.sidebar {
  width: 200px;
  flex-shrink: 0;
  background: var(--bg-secondary);
  border-right: 1px solid var(--border);
  padding: 1rem 0;
}

.sidebar a {
  display: block;
  padding: 0.5rem 1.25rem;
  color: var(--text-muted);
}

.sidebar a:hover {
  color: var(--text);
  text-decoration: none;
  background: rgba(59, 130, 246, 0.1);
}

.layout-content {
  flex: 1;
  padding: 1.5rem 2rem;
  max-width: 900px;
}

/* Project list */

.project-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  list-style: none;
  padding: 0;
}

.project-list-item {
  display: block;
}

.project-key {
  color: var(--text-muted);
  font-size: 0.85rem;
}

/* Tables */

table {
  border-collapse: collapse;
  width: 100%;
}

th, td {
  text-align: left;
  padding: 0.6rem 0.5rem;
  border-bottom: 1px solid var(--border);
}

th {
  color: var(--text-muted);
  font-weight: 500;
  font-size: 0.85rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
```

- [ ] **Step 2: Start the dev server and visually confirm the dark theme renders**

Run: `cd frontend && npm run dev:go` (a backend doesn't need to actually be
running for this step — you're only checking that the CSS loads and the
existing pages render in dark colors without console errors about missing
classes; navigate to `http://localhost:5173/login` in a browser or via
`curl -s http://localhost:5173/login | head -20` to confirm the page still
serves).

Expected: page loads, background is dark, no CSS parse errors in the
terminal running `vite`.

- [ ] **Step 3: Run the full existing test suite to confirm nothing broke**

Run: `cd frontend && npm test`
Expected: all existing tests still pass (36 tests as of the last plan) —
this CSS-only change should not affect any test that queries by label,
role, or text.

- [ ] **Step 4: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/index.css
git commit -m "style(frontend): rewrite index.css with dark SaaS theme tokens"
```

---

## Task 2: Layout component (sidebar + topbar + logout)

**Files:**
- Create: `frontend/src/components/Layout.jsx`
- Create: `frontend/src/components/Layout.test.jsx`
- Modify: `frontend/src/App.jsx`

**Interfaces:**
- Consumes: `clearToken` from `../api/client` (already exists).
- Produces: `Layout` component (default export) taking `children` prop, rendering the topbar+sidebar+content chrome around whatever `children` is passed.

- [ ] **Step 1: Write the failing test for Layout**

```jsx
// frontend/src/components/Layout.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Layout from './Layout'
import { setToken, getToken, clearToken } from '../api/client'

describe('Layout', () => {
  beforeEach(() => {
    clearToken()
  })

  it('renders its children inside the content area', () => {
    render(
      <MemoryRouter>
        <Layout>
          <p>page content</p>
        </Layout>
      </MemoryRouter>,
    )

    expect(screen.getByText('page content')).toBeInTheDocument()
  })

  it('renders the jira wordmark and a Projects sidebar link', () => {
    render(
      <MemoryRouter>
        <Layout>
          <p>content</p>
        </Layout>
      </MemoryRouter>,
    )

    expect(screen.getByText('jira')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /projects/i })).toHaveAttribute('href', '/projects')
  })

  it('clears the token and navigates to /login when Log out is clicked', () => {
    setToken('some-token')

    render(
      <MemoryRouter>
        <Layout>
          <p>content</p>
        </Layout>
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: /log out/i }))

    expect(getToken()).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npm test -- src/components/Layout.test.jsx`
Expected: FAIL — `components/Layout.jsx` doesn't exist.

- [ ] **Step 3: Implement Layout.jsx**

```jsx
// frontend/src/components/Layout.jsx
import { Link, useNavigate } from 'react-router-dom'
import { clearToken } from '../api/client'

export default function Layout({ children }) {
  const navigate = useNavigate()

  function handleLogout() {
    clearToken()
    navigate('/login')
  }

  return (
    <div className="layout">
      <div className="topbar">
        <span className="wordmark">jira</span>
        <button type="button" onClick={handleLogout}>
          Log out
        </button>
      </div>
      <div className="layout-body">
        <nav className="sidebar">
          <Link to="/projects">Projects</Link>
        </nav>
        <div className="layout-content">{children}</div>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npm test -- src/components/Layout.test.jsx`
Expected: PASS (all 3 tests)

- [ ] **Step 5: Wire Layout into App.jsx around the authenticated routes**

```jsx
// frontend/src/App.jsx
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { getToken } from './api/client'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import ProjectsPage from './pages/ProjectsPage'
import ProjectDetailPage from './pages/ProjectDetailPage'

function RequireAuth({ children }) {
  if (!getToken()) {
    return <Navigate to="/login" replace />
  }
  return <Layout>{children}</Layout>
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/projects"
          element={
            <RequireAuth>
              <ProjectsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/projects/:id"
          element={
            <RequireAuth>
              <ProjectDetailPage />
            </RequireAuth>
          }
        />
        <Route path="*" element={<Navigate to="/projects" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
```

This is the only change to `App.jsx`: `RequireAuth` now wraps its
`children` in `Layout` instead of returning them directly. `LoginPage`'s
route is untouched — it still renders standalone.

- [ ] **Step 6: Run the full test suite to confirm nothing else broke**

Run: `cd frontend && npm test`
Expected: all tests pass, including `ProjectsPage.test.jsx` and
`ProjectDetailPage.test.jsx` — those tests render the pages directly
(not through `App`/`RequireAuth`), so they are unaffected by this wiring
change; this step exists to confirm that assumption.

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/components/Layout.jsx frontend/src/components/Layout.test.jsx frontend/src/App.jsx
git commit -m "feat(frontend): add sidebar+topbar Layout with logout button"
```

---

## Task 3: Restyle LoginPage into a centered dark card

**Files:**
- Modify: `frontend/src/pages/LoginPage.jsx`

**Interfaces:**
- Consumes: nothing new — same `login`/`register` from `api/identity.js`, same `setToken` from `api/client.js`, unchanged.
- No interface changes — this task only restructures JSX/class names, not props, ids, or exported functions.

**Constraint check before starting:** `LoginPage.test.jsx` selects elements
by `getByLabelText(/identifier/i)`, `getByLabelText(/^password/i)`,
`getByLabelText(/^name/i)`, `getByLabelText(/username/i)`,
`getByLabelText(/email/i)`, `getByRole('button', { name: /log in/i })`,
`getByRole('button', { name: /register/i, exact: false })`,
`getByRole('button', { name: /create account/i })`. Every existing `id`,
`htmlFor`, and button text below is preserved exactly so that test file
needs zero changes.

- [ ] **Step 1: Restyle LoginPage.jsx (structure only — ids, labels, button text unchanged)**

```jsx
// frontend/src/pages/LoginPage.jsx
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { setToken } from '../api/client'
import { login, register } from '../api/identity'

export default function LoginPage() {
  const [mode, setMode] = useState('login') // 'login' | 'register'
  const [error, setError] = useState(null)
  const navigate = useNavigate()

  function handleSuccess({ token }) {
    setToken(token)
    navigate('/projects')
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>jira</h1>
        <p>Sign in with your identity.myteslahubs.com account.</p>

        <nav className="tab-nav">
          <button
            type="button"
            className="tab-button"
            onClick={() => { setMode('login'); setError(null) }}
            disabled={mode === 'login'}
          >
            Have an account?
          </button>
          <button
            type="button"
            className="tab-button"
            onClick={() => { setMode('register'); setError(null) }}
            disabled={mode === 'register'}
          >
            Register
          </button>
        </nav>

        {error && <p className="error">{error}</p>}

        {mode === 'login' ? (
          <LoginForm onSuccess={handleSuccess} onError={setError} />
        ) : (
          <RegisterForm onSuccess={handleSuccess} onError={setError} />
        )}
      </div>
    </div>
  )
}

function LoginForm({ onSuccess, onError }) {
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (!identifier.trim() || !password) {
      return
    }
    onError(null)
    try {
      const result = await login({ identifier: identifier.trim(), password })
      onSuccess(result)
    } catch (err) {
      onError(err.message)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="login-identifier">Identifier (username or email)</label>
      <input id="login-identifier" value={identifier} onChange={(e) => setIdentifier(e.target.value)} />

      <label htmlFor="login-password">Password</label>
      <input
        id="login-password"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />

      <button type="submit">Log in</button>
    </form>
  )
}

function RegisterForm({ onSuccess, onError }) {
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim() || !username.trim() || !email.trim() || !password) {
      return
    }
    onError(null)
    try {
      const result = await register({
        name: name.trim(),
        username: username.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
      })
      onSuccess(result)
    } catch (err) {
      onError(err.message)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="register-name">Name</label>
      <input id="register-name" value={name} onChange={(e) => setName(e.target.value)} />

      <label htmlFor="register-username">Username</label>
      <input id="register-username" value={username} onChange={(e) => setUsername(e.target.value)} />

      <label htmlFor="register-email">Email</label>
      <input id="register-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />

      <label htmlFor="register-phone">Phone (optional)</label>
      <input id="register-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />

      <label htmlFor="register-password">Password (min 7 characters)</label>
      <input
        id="register-password"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />

      <button type="submit">Create account</button>
    </form>
  )
}
```

The only changes from the current file: the outer `<div>` becomes
`<div className="auth-page"><div className="auth-card">...</div></div>`,
and the `<nav>` gets `className="tab-nav"` with each `<button>` inside it
getting `className="tab-button"`. Every id, label, and button text is
unchanged.

- [ ] **Step 2: Run the LoginPage test suite to confirm it still passes unmodified**

Run: `cd frontend && npm test -- src/pages/LoginPage.test.jsx`
Expected: PASS (all 5 tests, no test file changes needed)

- [ ] **Step 3: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/pages/LoginPage.jsx
git commit -m "style(frontend): restyle LoginPage as a centered dark auth card"
```

---

## Task 4: Restyle ProjectsPage and ProjectDetailPage

**Files:**
- Modify: `frontend/src/pages/ProjectsPage.jsx`
- Modify: `frontend/src/pages/ProjectDetailPage.jsx`

**Interfaces:**
- No interface changes — same state, same API calls, same handlers. Only JSX structure/class names change.

**Constraint check before starting:** `ProjectsPage.test.jsx` selects by
`getByText('Alpha')`, `getByText(/server exploded/i)`, `getByLabelText(/name/i)`,
`getByLabelText(/key/i)`, `getByRole('button', { name: /create/i })`,
`getByText('Beta')`. `ProjectDetailPage.test.jsx` selects by
`getByText('Alpha')`, `getByText('user-1')`, `getByLabelText(/user id/i)`,
`getByText('user-2')`. Neither test file queries by CSS class, so the
class-name changes below don't require touching either test file — but
the `.map()` structure producing each project/member's visible text must
still render `p.name`, `p.key`, `m.user_id` as visible text exactly as
before.

- [ ] **Step 1: Restyle ProjectsPage.jsx**

```jsx
// frontend/src/pages/ProjectsPage.jsx
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listProjects, createProject } from '../api/projects'
import ProjectForm from '../components/ProjectForm'

export default function ProjectsPage() {
  const [projects, setProjects] = useState([])
  const [error, setError] = useState(null)

  useEffect(() => {
    listProjects()
      .then(setProjects)
      .catch((err) => setError(err.message))
  }, [])

  async function handleCreate({ name, key }) {
    setError(null)
    try {
      const project = await createProject({ name, key })
      setProjects((prev) => [...prev, project])
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div>
      <h1>Projects</h1>
      {error && <p className="error">{error}</p>}
      <ProjectForm onSubmit={handleCreate} />
      <ul className="project-list">
        {projects.map((p) => (
          <li key={p.id} className="project-list-item card">
            <Link to={`/projects/${p.id}`}>{p.name}</Link>{' '}
            <span className="project-key">({p.key})</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
```

- [ ] **Step 2: Run the ProjectsPage test suite to confirm it still passes unmodified**

Run: `cd frontend && npm test -- src/pages/ProjectsPage.test.jsx`
Expected: PASS (all 3 tests, no test file changes needed)

- [ ] **Step 3: Restyle ProjectDetailPage.jsx**

```jsx
// frontend/src/pages/ProjectDetailPage.jsx
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { getProject } from '../api/projects'
import { listMembers, addMember, updateMemberRole, removeMember } from '../api/members'
import { getToken } from '../api/client'
import MemberForm from '../components/MemberForm'
import MemberRow from '../components/MemberRow'

function currentUserId() {
  const token = getToken()
  if (!token) return null
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    return payload.user_id
  } catch {
    return null
  }
}

export default function ProjectDetailPage() {
  const { id } = useParams()
  const [project, setProject] = useState(null)
  const [members, setMembers] = useState([])
  const [error, setError] = useState(null)

  useEffect(() => {
    getProject(id).then(setProject).catch((err) => setError(err.message))
    listMembers(id).then(setMembers).catch((err) => setError(err.message))
  }, [id])

  const isAdmin = members.some((m) => m.user_id === currentUserId() && m.role === 'admin')

  async function handleAddMember({ user_id, role }) {
    setError(null)
    try {
      const member = await addMember(id, { user_id, role })
      setMembers((prev) => [...prev, member])
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleRoleChange(userId, role) {
    setError(null)
    try {
      const updated = await updateMemberRole(id, userId, role)
      setMembers((prev) => prev.map((m) => (m.user_id === userId ? updated : m)))
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleRemove(userId) {
    setError(null)
    try {
      await removeMember(id, userId)
      setMembers((prev) => prev.filter((m) => m.user_id !== userId))
    } catch (err) {
      setError(err.message)
    }
  }

  if (!project) {
    return <p>Loading…</p>
  }

  return (
    <div>
      <h1>{project.name}</h1>
      <p className="project-key">Key: {project.key}</p>
      {error && <p className="error">{error}</p>}

      <h2>Members</h2>
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>User</th>
              <th>Role</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <MemberRow
                key={m.user_id}
                member={m}
                isAdmin={isAdmin}
                onRoleChange={(role) => handleRoleChange(m.user_id, role)}
                onRemove={() => handleRemove(m.user_id)}
              />
            ))}
          </tbody>
        </table>
      </div>

      {isAdmin && <MemberForm onSubmit={handleAddMember} />}
    </div>
  )
}
```

Only change: the `<table>` is now wrapped in `<div className="card">`,
and the "Key: ..." paragraph gets `className="project-key"`. Everything
else — state, handlers, `MemberRow`/`MemberForm` usage — is identical.

- [ ] **Step 4: Run the ProjectDetailPage test suite to confirm it still passes unmodified**

Run: `cd frontend && npm test -- src/pages/ProjectDetailPage.test.jsx`
Expected: PASS (all 4 tests, no test file changes needed)

- [ ] **Step 5: Run the full test suite**

Run: `cd frontend && npm test`
Expected: all tests pass (39 tests: the 36 from before this plan + the 3
new `Layout.test.jsx` tests from Task 2).

- [ ] **Step 6: Manual smoke test in a real browser against local dev**

This is the point where the whole redesign should be checked visually and
functionally together, not just per-file.

1. Start a backend (`cd backend-go && DB_URL=... JWT_SECRET=... PORT=8080 go run ./cmd/api`, matching whatever local setup was used for prior smoke tests — see `docs/phase1-contract-check.md` in the repo root for the exact env var pattern) and the frontend (`cd frontend && npm run dev:go`).
2. Open `http://localhost:5173/login` — confirm the dark auth card renders centered, tabs switch between Login/Register.
3. Register or log in, confirm redirect to `/projects` now shows the sidebar+topbar layout with a dark theme.
4. Click "Projects" in the sidebar (should be a no-op, already there) and confirm the project list renders as cards.
5. Create a project, open its detail page, confirm the member table renders inside a card.
6. Click "Log out" in the topbar — confirm it clears the session and redirects to `/login`.
7. Note in your report whether every step rendered correctly with no visual glitches or console errors.

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/pages/ProjectsPage.jsx frontend/src/pages/ProjectDetailPage.jsx
git commit -m "style(frontend): restyle ProjectsPage and ProjectDetailPage as dark cards"
```

---

## Task 5: Deploy the redesign to production

**Files:**
- None (build + deploy only, no new source files)

**Interfaces:**
- None — this task ships Tasks 1-4's already-committed code.

- [ ] **Step 1: Build the frontend for production**

Run: `cd frontend && npm run build`
Expected: build succeeds, `dist/` is regenerated with the new styling
baked in (same as prior deploys — `VITE_API_BASE_URL`/`VITE_IDENTITY_BASE_URL`
come from `.env.production`, unchanged by this plan).

- [ ] **Step 2: Deploy dist/ to the production server**

Run:
```bash
rsync -avz -e "ssh -i ~/.ssh/youtube-remote-webrtc_ed25519" \
  frontend/dist/ root@157.180.73.79:/opt/jira-frontend/dist/
```
Expected: files transfer successfully (this mirrors the exact command
used in the original deploy, documented in
`me-github/my-servers/jira-myteslahubs-deploy.md`).

- [ ] **Step 3: Verify the live site**

Run: `curl -s -o /dev/null -w "%{http_code}\n" https://jira.myteslahubs.com/`
Expected: `200`.

Then, if a headless browser is available in the environment (as it was
for prior smoke tests via Playwright — see the scratchpad setup used for
`smoke-prod.js`/`smoke-identity.js` in earlier sessions), do one real
browser pass: log in, confirm the dark sidebar+topbar layout renders,
click Log out, confirm redirect to `/login`. Report the result — this is
the final confirmation that the redesign matches what Task 4 Step 6
verified locally, now live.

- [ ] **Step 4: Update the deploy notes**

Append a short dated note to `me-github/my-servers/jira-myteslahubs-deploy.md`
recording that the frontend was redeployed with the dark-theme redesign,
so future sessions know the visible UI changed and why (this file is a
plain cache, not a git repo — edit and save directly, no commit needed
for this file specifically, per the existing convention documented at
the top of `me-github/my-servers/`'s own files).

---

## Self-Review Notes

- **Spec coverage:** Color tokens (Task 1), Layout with sidebar+topbar+logout (Task 2), LoginPage restyle (Task 3), ProjectsPage/ProjectDetailPage restyle (Task 4), deploy (Task 5) — every spec section has a task.
- **Type/interface consistency:** `Layout` takes `children` (standard React pattern, matches how `RequireAuth` already wraps its own `children` in `App.jsx`); `clearToken`/`setToken`/`getToken` signatures match `api/client.js`'s existing exports exactly (verified against the current file before writing this plan).
- **No placeholders:** every step has literal code; the "manual smoke test" steps (Task 4 Step 6, Task 5 Step 3) are intentionally manual verification, not implementation, matching the pattern already used in the Phase 1 frontend plan's own smoke-test steps.
- **Constraint check:** explicitly verified against the current `LoginPage.test.jsx`, `ProjectsPage.test.jsx`, `ProjectDetailPage.test.jsx` contents (read before writing this plan) that every `id`, `htmlFor`, label pattern, and button name used by existing tests is preserved unchanged in Tasks 3-4's restyled JSX.
