# Jira Phase 1 Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a React frontend for `jira`'s Phase 1 scope — login (JWT paste), project list/create, and project membership/role management — working against either backend via two npm scripts.

**Architecture:** Vite + React, plain CSS, `fetch`-based API client, React Router for three pages. A single `api/client.js` centralizes the base URL (from `VITE_API_BASE_URL`), the `Authorization` header, and 401-triggered logout — every page-level API call goes through it so error/auth handling is never duplicated.

**Tech Stack:** React 18, Vite, react-router-dom, no component library, no data-fetching library (plain `fetch` + component state).

## Global Constraints

- Two npm scripts (`dev:go`, `dev:java`) select the backend via `VITE_API_BASE_URL` (`http://localhost:8080` / `http://localhost:8081`) — no runtime toggle in the UI.
- Auth is JWT-paste only: no real identity-service redirect. Token lives in `localStorage`, sent as `Authorization: Bearer <token>` on every request.
- A 401 from any request clears the token and redirects to `/login`, via one shared code path in `api/client.js` — never duplicated per page.
- Backend response field names are snake_case exactly as both backends emit them: `ProjectResponse{id, name, key, created_by, created_at}`, `MemberResponse{project_id, user_id, role, created_at}` — the frontend reads these fields as-is, no renaming/mapping layer.
- Scope is exactly: login, project list/create/view, member list/add/role-change/remove. No issue/board/sprint/comment UI — Phase 2+ backends don't exist yet.
- Client-side validation is minimal (non-empty required fields only) — the backend's `{"error": "..."}` responses are the source of truth for validation errors, surfaced via the shared error-handling path.

---

## File Structure

```
frontend/
  src/
    api/
      client.js         — fetch wrapper: base URL, auth header, 401 handling, error parsing
      projects.js         — listProjects, createProject, getProject
      members.js          — listMembers, addMember, updateMemberRole, removeMember
    pages/
      LoginPage.jsx
      ProjectsPage.jsx
      ProjectDetailPage.jsx
    components/
      ProjectForm.jsx
      MemberForm.jsx
      MemberRow.jsx
    App.jsx              — router setup, auth-gated routes
    main.jsx
    index.css
  .env.development         — default VITE_API_BASE_URL
  index.html
  package.json
  vite.config.js
```

---

## Task 1: Vite scaffold + API client with auth/401 handling

**Files:**
- Create: `frontend/package.json`
- Create: `frontend/vite.config.js`
- Create: `frontend/index.html`
- Create: `frontend/.env.development`
- Create: `frontend/src/main.jsx`
- Create: `frontend/src/index.css`
- Create: `frontend/src/api/client.js`
- Create: `frontend/src/api/client.test.js`
- Create: `frontend/vitest.config.js` (or extend `vite.config.js` with a `test` block, whichever keeps things simplest — see Step 1)

**Interfaces:**
- Produces: `getToken()`, `setToken(token)`, `clearToken()` (localStorage wrappers); `apiFetch(path, options)` — does the fetch, attaches `Authorization: Bearer <token>` if a token exists, parses JSON, throws an `ApiError{status, message}` on non-2xx (message taken from the response body's `error` field when present), and on a 401 response calls `clearToken()` and sets `window.location.href = '/login'` before throwing. `ApiError` class exported.

- [ ] **Step 1: Scaffold the Vite project**

```bash
cd /Users/frontend/workspace/me-github/jira
npm create vite@latest frontend -- --template react
cd frontend
npm install
npm install react-router-dom
npm install -D vitest jsdom @testing-library/react @testing-library/jest-dom
```

After scaffolding, replace the generated `vite.config.js` with:

```js
// frontend/vite.config.js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
  },
})
```

Add a test script to `package.json`'s `"scripts"` block:
```json
"test": "vitest run"
```

Add two dev scripts to `package.json`'s `"scripts"` block (alongside Vite's default `dev`):
```json
"dev:go": "VITE_API_BASE_URL=http://localhost:8080 vite",
"dev:java": "VITE_API_BASE_URL=http://localhost:8081 vite"
```

- [ ] **Step 2: Write `.env.development`**

```
# frontend/.env.development
VITE_API_BASE_URL=http://localhost:8080
```

This is the fallback if someone runs plain `npm run dev` without one of the two named scripts — defaults to Go.

- [ ] **Step 3: Write the failing test for `apiFetch`'s success path**

```js
// frontend/src/api/client.test.js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { apiFetch, setToken, clearToken, getToken, ApiError } from './client'

describe('apiFetch', () => {
  beforeEach(() => {
    clearToken()
    vi.stubGlobal('fetch', vi.fn())
    delete window.location
    window.location = { href: '' }
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns parsed JSON on a 2xx response', async () => {
    fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ id: 'p1', name: 'Test' }),
    })

    const result = await apiFetch('/api/v1/projects')

    expect(result).toEqual({ id: 'p1', name: 'Test' })
  })

  it('attaches Authorization header when a token is set', async () => {
    setToken('my-jwt')
    fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) })

    await apiFetch('/api/v1/projects')

    const [, options] = fetch.mock.calls[0]
    expect(options.headers.Authorization).toBe('Bearer my-jwt')
  })

  it('does not attach Authorization header when no token is set', async () => {
    fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) })

    await apiFetch('/api/v1/projects')

    const [, options] = fetch.mock.calls[0]
    expect(options.headers.Authorization).toBeUndefined()
  })

  it('throws ApiError with the backend error message on a non-2xx response', async () => {
    fetch.mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({ error: 'project key already exists' }),
    })

    await expect(apiFetch('/api/v1/projects', { method: 'POST' })).rejects.toMatchObject({
      status: 409,
      message: 'project key already exists',
    })
  })

  it('clears the token and redirects to /login on a 401 response', async () => {
    setToken('stale-jwt')
    fetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ error: 'unauthorized', message: 'missing or invalid authorization header' }),
    })

    await expect(apiFetch('/api/v1/projects')).rejects.toBeInstanceOf(ApiError)

    expect(getToken()).toBeNull()
    expect(window.location.href).toBe('/login')
  })
})
```

- [ ] **Step 4: Run test to verify it fails**

Run: `cd frontend && npm test`
Expected: FAIL — `apiFetch`, `setToken`, `clearToken`, `getToken`, `ApiError` don't exist yet (module not found or undefined exports).

- [ ] **Step 5: Implement `api/client.js`**

```js
// frontend/src/api/client.js
const TOKEN_KEY = 'jira_jwt'

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token)
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY)
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const BASE_URL = import.meta.env.VITE_API_BASE_URL

export async function apiFetch(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...options.headers }
  const token = getToken()
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const response = await fetch(`${BASE_URL}${path}`, { ...options, headers })

  if (response.status === 401) {
    clearToken()
    window.location.href = '/login'
    const body = await safeParseJson(response)
    throw new ApiError(401, body?.error || 'unauthorized')
  }

  if (!response.ok) {
    const body = await safeParseJson(response)
    throw new ApiError(response.status, body?.error || `request failed with status ${response.status}`)
  }

  if (response.status === 204) {
    return null
  }

  return response.json()
}

async function safeParseJson(response) {
  try {
    return await response.json()
  } catch {
    return null
  }
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `cd frontend && npm test`
Expected: PASS (all 5 tests)

- [ ] **Step 7: Write `main.jsx` and minimal `index.css`**

```jsx
// frontend/src/main.jsx
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
```

```css
/* frontend/src/index.css */
body {
  font-family: system-ui, sans-serif;
  max-width: 720px;
  margin: 2rem auto;
  padding: 0 1rem;
  color: #1a1a1a;
}

.error {
  color: #b00020;
  margin: 0.5rem 0;
}

input, textarea, select, button {
  font-size: 1rem;
  padding: 0.4rem;
}

form {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  max-width: 320px;
  margin-bottom: 1.5rem;
}

table {
  border-collapse: collapse;
  width: 100%;
}

th, td {
  text-align: left;
  padding: 0.4rem;
  border-bottom: 1px solid #ddd;
}

a {
  color: #2563eb;
}
```

`App.jsx` doesn't exist yet — that's Task 2. This step is just scaffolding `main.jsx`/`index.css` so the Vite dev server can eventually boot; it will fail to compile until Task 2 adds `App.jsx`, which is expected and fine at this point in the plan.

- [ ] **Step 8: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/package.json frontend/package-lock.json frontend/vite.config.js frontend/index.html frontend/.env.development frontend/src/main.jsx frontend/src/index.css frontend/src/api/client.js frontend/src/api/client.test.js frontend/.gitignore
git commit -m "feat(frontend): scaffold Vite app and API client with auth/401 handling"
```

(If Vite's scaffold created its own `frontend/.gitignore`, review it first — it should already ignore `node_modules/` and `dist/`; the root `.gitignore` also has `frontend/dist/` and `node_modules/` already, so a duplicate is harmless but check for conflicts before committing both.)

---

## Task 2: Router shell + LoginPage

**Files:**
- Create: `frontend/src/App.jsx`
- Create: `frontend/src/pages/LoginPage.jsx`
- Create: `frontend/src/pages/LoginPage.test.jsx`

**Interfaces:**
- Consumes: `getToken()`, `setToken()` from `api/client.js` (Task 1).
- Produces: `App` component (default export) rendering the router with routes `/login`, `/projects`, `/projects/:id`; an `AuthGate` wrapper (or equivalent logic) that redirects to `/login` when `getToken()` is falsy, used by the `/projects` and `/projects/:id` routes but not `/login` itself.

- [ ] **Step 1: Write the failing test for LoginPage**

```jsx
// frontend/src/pages/LoginPage.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import LoginPage from './LoginPage'
import { getToken, clearToken } from '../api/client'

describe('LoginPage', () => {
  beforeEach(() => {
    clearToken()
  })

  it('stores the pasted token and navigates to /projects on submit', () => {
    const navigate = vi.fn()
    vi.mock('react-router-dom', async () => {
      const actual = await vi.importActual('react-router-dom')
      return { ...actual, useNavigate: () => navigate }
    })

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText(/jwt/i), { target: { value: 'pasted-token' } })
    fireEvent.click(screen.getByRole('button', { name: /log in/i }))

    expect(getToken()).toBe('pasted-token')
  })

  it('does not submit when the token field is empty', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: /log in/i }))

    expect(getToken()).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npm test`
Expected: FAIL — `pages/LoginPage.jsx` doesn't exist.

- [ ] **Step 3: Implement LoginPage.jsx**

```jsx
// frontend/src/pages/LoginPage.jsx
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { setToken } from '../api/client'

export default function LoginPage() {
  const [token, setTokenInput] = useState('')
  const navigate = useNavigate()

  function handleSubmit(e) {
    e.preventDefault()
    if (!token.trim()) {
      return
    }
    setToken(token.trim())
    navigate('/projects')
  }

  return (
    <div>
      <h1>jira — log in</h1>
      <p>Paste a JWT issued by identity.myteslahubs.com (or a local test token).</p>
      <form onSubmit={handleSubmit}>
        <label htmlFor="jwt-input">JWT</label>
        <textarea
          id="jwt-input"
          rows={4}
          value={token}
          onChange={(e) => setTokenInput(e.target.value)}
        />
        <button type="submit">Log in</button>
      </form>
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npm test`
Expected: PASS (both tests)

- [ ] **Step 5: Implement App.jsx with routing and the auth gate**

```jsx
// frontend/src/App.jsx
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { getToken } from './api/client'
import LoginPage from './pages/LoginPage'
import ProjectsPage from './pages/ProjectsPage'
import ProjectDetailPage from './pages/ProjectDetailPage'

function RequireAuth({ children }) {
  if (!getToken()) {
    return <Navigate to="/login" replace />
  }
  return children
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

`ProjectsPage` and `ProjectDetailPage` don't exist yet — Tasks 3 and 4 add them. This step's own test coverage is just LoginPage (already covered above); App.jsx's routing wiring will be exercised end-to-end once those pages exist, and isn't independently unit-tested here since it's pure composition with no logic of its own beyond the `RequireAuth` redirect, which is simple enough to verify by inspection plus manual run in Task 4's final step.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/App.jsx frontend/src/pages/LoginPage.jsx frontend/src/pages/LoginPage.test.jsx
git commit -m "feat(frontend): add router shell, auth gate, and login page"
```

---

## Task 3: Projects API + ProjectsPage (list + create)

**Files:**
- Create: `frontend/src/api/projects.js`
- Create: `frontend/src/api/projects.test.js`
- Create: `frontend/src/components/ProjectForm.jsx`
- Create: `frontend/src/pages/ProjectsPage.jsx`
- Create: `frontend/src/pages/ProjectsPage.test.jsx`

**Interfaces:**
- Consumes: `apiFetch` from `api/client.js` (Task 1).
- Produces: `listProjects()` → `Promise<Array<{id, name, key, created_by, created_at}>>`; `createProject({name, key})` → `Promise<{id, name, key, created_by, created_at}>`; `ProjectForm` component taking an `onSubmit({name, key})` prop; `ProjectsPage` default export.

- [ ] **Step 1: Write the failing test for the projects API module**

```js
// frontend/src/api/projects.test.js
import { describe, it, expect, vi } from 'vitest'
import { listProjects, createProject } from './projects'
import * as client from './client'

describe('projects api', () => {
  it('listProjects calls GET /api/v1/projects', async () => {
    const spy = vi.spyOn(client, 'apiFetch').mockResolvedValue([{ id: 'p1' }])

    const result = await listProjects()

    expect(spy).toHaveBeenCalledWith('/api/v1/projects')
    expect(result).toEqual([{ id: 'p1' }])
  })

  it('createProject POSTs name and key as JSON', async () => {
    const spy = vi.spyOn(client, 'apiFetch').mockResolvedValue({ id: 'p1', key: 'MP' })

    const result = await createProject({ name: 'My Project', key: 'MP' })

    expect(spy).toHaveBeenCalledWith('/api/v1/projects', {
      method: 'POST',
      body: JSON.stringify({ name: 'My Project', key: 'MP' }),
    })
    expect(result).toEqual({ id: 'p1', key: 'MP' })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npm test`
Expected: FAIL — `api/projects.js` doesn't exist.

- [ ] **Step 3: Implement `api/projects.js`**

```js
// frontend/src/api/projects.js
import { apiFetch } from './client'

export function listProjects() {
  return apiFetch('/api/v1/projects')
}

export function createProject({ name, key }) {
  return apiFetch('/api/v1/projects', {
    method: 'POST',
    body: JSON.stringify({ name, key }),
  })
}

export function getProject(id) {
  return apiFetch(`/api/v1/projects/${id}`)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npm test`
Expected: PASS (both tests)

- [ ] **Step 5: Write the failing test for ProjectForm**

```jsx
// frontend/src/components/ProjectForm.test.jsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ProjectForm from './ProjectForm'

describe('ProjectForm', () => {
  it('calls onSubmit with name and key when both are filled', () => {
    const onSubmit = vi.fn()
    render(<ProjectForm onSubmit={onSubmit} />)

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'My Project' } })
    fireEvent.change(screen.getByLabelText(/key/i), { target: { value: 'MP' } })
    fireEvent.click(screen.getByRole('button', { name: /create/i }))

    expect(onSubmit).toHaveBeenCalledWith({ name: 'My Project', key: 'MP' })
  })

  it('does not call onSubmit when name is blank', () => {
    const onSubmit = vi.fn()
    render(<ProjectForm onSubmit={onSubmit} />)

    fireEvent.change(screen.getByLabelText(/key/i), { target: { value: 'MP' } })
    fireEvent.click(screen.getByRole('button', { name: /create/i }))

    expect(onSubmit).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 6: Run test to verify it fails**

Run: `cd frontend && npm test`
Expected: FAIL — `components/ProjectForm.jsx` doesn't exist.

- [ ] **Step 7: Implement ProjectForm.jsx**

```jsx
// frontend/src/components/ProjectForm.jsx
import { useState } from 'react'

export default function ProjectForm({ onSubmit }) {
  const [name, setName] = useState('')
  const [key, setKey] = useState('')

  function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim() || !key.trim()) {
      return
    }
    onSubmit({ name: name.trim(), key: key.trim() })
    setName('')
    setKey('')
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="project-name">Name</label>
      <input id="project-name" value={name} onChange={(e) => setName(e.target.value)} />

      <label htmlFor="project-key">Key</label>
      <input id="project-key" value={key} onChange={(e) => setKey(e.target.value)} />

      <button type="submit">Create project</button>
    </form>
  )
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `cd frontend && npm test`
Expected: PASS (both tests)

- [ ] **Step 9: Write the failing test for ProjectsPage**

```jsx
// frontend/src/pages/ProjectsPage.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ProjectsPage from './ProjectsPage'
import * as projectsApi from '../api/projects'

describe('ProjectsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('renders the list of projects on load', async () => {
    vi.spyOn(projectsApi, 'listProjects').mockResolvedValue([
      { id: 'p1', name: 'Alpha', key: 'ALP', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z' },
    ])

    render(
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText('Alpha')).toBeInTheDocument())
  })

  it('shows an error message when listing fails', async () => {
    vi.spyOn(projectsApi, 'listProjects').mockRejectedValue(new Error('server exploded'))

    render(
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText(/server exploded/i)).toBeInTheDocument())
  })

  it('adds the newly created project to the list on successful create', async () => {
    vi.spyOn(projectsApi, 'listProjects').mockResolvedValue([])
    vi.spyOn(projectsApi, 'createProject').mockResolvedValue({
      id: 'p2', name: 'Beta', key: 'BET', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z',
    })

    render(
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>,
    )

    await waitFor(() => expect(projectsApi.listProjects).toHaveBeenCalled())

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'Beta' } })
    fireEvent.change(screen.getByLabelText(/key/i), { target: { value: 'BET' } })
    fireEvent.click(screen.getByRole('button', { name: /create/i }))

    await waitFor(() => expect(screen.getByText('Beta')).toBeInTheDocument())
  })
})
```

- [ ] **Step 10: Run test to verify it fails**

Run: `cd frontend && npm test`
Expected: FAIL — `pages/ProjectsPage.jsx` doesn't exist.

- [ ] **Step 11: Implement ProjectsPage.jsx**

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
      <ul>
        {projects.map((p) => (
          <li key={p.id}>
            <Link to={`/projects/${p.id}`}>{p.name}</Link> ({p.key})
          </li>
        ))}
      </ul>
    </div>
  )
}
```

- [ ] **Step 12: Run test to verify it passes**

Run: `cd frontend && npm test`
Expected: PASS (all 3 tests)

- [ ] **Step 13: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/api/projects.js frontend/src/api/projects.test.js frontend/src/components/ProjectForm.jsx frontend/src/components/ProjectForm.test.jsx frontend/src/pages/ProjectsPage.jsx frontend/src/pages/ProjectsPage.test.jsx
git commit -m "feat(frontend): add projects API, ProjectForm, and ProjectsPage"
```

---

## Task 4: Members API + MemberForm/MemberRow + ProjectDetailPage

**Files:**
- Create: `frontend/src/api/members.js`
- Create: `frontend/src/api/members.test.js`
- Create: `frontend/src/components/MemberForm.jsx`
- Create: `frontend/src/components/MemberForm.test.jsx`
- Create: `frontend/src/components/MemberRow.jsx`
- Create: `frontend/src/components/MemberRow.test.jsx`
- Create: `frontend/src/pages/ProjectDetailPage.jsx`
- Create: `frontend/src/pages/ProjectDetailPage.test.jsx`

**Interfaces:**
- Consumes: `apiFetch` from `api/client.js` (Task 1), `getProject` from `api/projects.js` (Task 3).
- Produces: `listMembers(projectId)`, `addMember(projectId, {user_id, role})`, `updateMemberRole(projectId, userId, role)`, `removeMember(projectId, userId)`; `MemberForm` (prop `onSubmit({user_id, role})`); `MemberRow` (props `member`, `isAdmin`, `onRoleChange(role)`, `onRemove()`); `ProjectDetailPage` default export, reads `:id` from the route.

To determine whether the logged-in caller is an admin on this project (needed to decide whether to show admin-only controls), decode the JWT payload client-side (base64-decode the middle segment, parse `user_id` — no signature verification needed client-side, the backend re-verifies on every request regardless) and compare it against each member row's `user_id` to find the caller's own role.

- [ ] **Step 1: Write the failing test for the members API module**

```js
// frontend/src/api/members.test.js
import { describe, it, expect, vi } from 'vitest'
import { listMembers, addMember, updateMemberRole, removeMember } from './members'
import * as client from './client'

describe('members api', () => {
  it('listMembers calls GET /api/v1/projects/:id/members', async () => {
    const spy = vi.spyOn(client, 'apiFetch').mockResolvedValue([])

    await listMembers('proj-1')

    expect(spy).toHaveBeenCalledWith('/api/v1/projects/proj-1/members')
  })

  it('addMember POSTs user_id and role', async () => {
    const spy = vi.spyOn(client, 'apiFetch').mockResolvedValue({ user_id: 'user-2', role: 'member' })

    await addMember('proj-1', { user_id: 'user-2', role: 'member' })

    expect(spy).toHaveBeenCalledWith('/api/v1/projects/proj-1/members', {
      method: 'POST',
      body: JSON.stringify({ user_id: 'user-2', role: 'member' }),
    })
  })

  it('updateMemberRole PATCHes the role', async () => {
    const spy = vi.spyOn(client, 'apiFetch').mockResolvedValue({ role: 'admin' })

    await updateMemberRole('proj-1', 'user-2', 'admin')

    expect(spy).toHaveBeenCalledWith('/api/v1/projects/proj-1/members/user-2', {
      method: 'PATCH',
      body: JSON.stringify({ role: 'admin' }),
    })
  })

  it('removeMember DELETEs the member', async () => {
    const spy = vi.spyOn(client, 'apiFetch').mockResolvedValue(null)

    await removeMember('proj-1', 'user-2')

    expect(spy).toHaveBeenCalledWith('/api/v1/projects/proj-1/members/user-2', { method: 'DELETE' })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npm test`
Expected: FAIL — `api/members.js` doesn't exist.

- [ ] **Step 3: Implement `api/members.js`**

```js
// frontend/src/api/members.js
import { apiFetch } from './client'

export function listMembers(projectId) {
  return apiFetch(`/api/v1/projects/${projectId}/members`)
}

export function addMember(projectId, { user_id, role }) {
  return apiFetch(`/api/v1/projects/${projectId}/members`, {
    method: 'POST',
    body: JSON.stringify({ user_id, role }),
  })
}

export function updateMemberRole(projectId, userId, role) {
  return apiFetch(`/api/v1/projects/${projectId}/members/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  })
}

export function removeMember(projectId, userId) {
  return apiFetch(`/api/v1/projects/${projectId}/members/${userId}`, { method: 'DELETE' })
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npm test`
Expected: PASS (all 4 tests)

- [ ] **Step 5: Write the failing test for MemberForm**

```jsx
// frontend/src/components/MemberForm.test.jsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import MemberForm from './MemberForm'

describe('MemberForm', () => {
  it('calls onSubmit with user_id and role', () => {
    const onSubmit = vi.fn()
    render(<MemberForm onSubmit={onSubmit} />)

    fireEvent.change(screen.getByLabelText(/user id/i), { target: { value: 'user-2' } })
    fireEvent.change(screen.getByLabelText(/role/i), { target: { value: 'admin' } })
    fireEvent.click(screen.getByRole('button', { name: /add member/i }))

    expect(onSubmit).toHaveBeenCalledWith({ user_id: 'user-2', role: 'admin' })
  })

  it('does not call onSubmit when user id is blank', () => {
    const onSubmit = vi.fn()
    render(<MemberForm onSubmit={onSubmit} />)

    fireEvent.click(screen.getByRole('button', { name: /add member/i }))

    expect(onSubmit).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 6: Run test to verify it fails**

Run: `cd frontend && npm test`
Expected: FAIL — `components/MemberForm.jsx` doesn't exist.

- [ ] **Step 7: Implement MemberForm.jsx**

```jsx
// frontend/src/components/MemberForm.jsx
import { useState } from 'react'

export default function MemberForm({ onSubmit }) {
  const [userId, setUserId] = useState('')
  const [role, setRole] = useState('member')

  function handleSubmit(e) {
    e.preventDefault()
    if (!userId.trim()) {
      return
    }
    onSubmit({ user_id: userId.trim(), role })
    setUserId('')
    setRole('member')
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="member-user-id">User ID</label>
      <input id="member-user-id" value={userId} onChange={(e) => setUserId(e.target.value)} />

      <label htmlFor="member-role">Role</label>
      <select id="member-role" value={role} onChange={(e) => setRole(e.target.value)}>
        <option value="member">member</option>
        <option value="admin">admin</option>
      </select>

      <button type="submit">Add member</button>
    </form>
  )
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `cd frontend && npm test`
Expected: PASS (both tests)

- [ ] **Step 9: Write the failing test for MemberRow**

```jsx
// frontend/src/components/MemberRow.test.jsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import MemberRow from './MemberRow'

const member = { project_id: 'p1', user_id: 'user-2', role: 'member', created_at: '2026-01-01T00:00:00Z' }

describe('MemberRow', () => {
  it('renders user id and role', () => {
    render(<MemberRow member={member} isAdmin={false} onRoleChange={vi.fn()} onRemove={vi.fn()} />)

    expect(screen.getByText('user-2')).toBeInTheDocument()
    expect(screen.getByText('member')).toBeInTheDocument()
  })

  it('shows role-change and remove controls when isAdmin is true', () => {
    render(<MemberRow member={member} isAdmin={true} onRoleChange={vi.fn()} onRemove={vi.fn()} />)

    expect(screen.getByRole('button', { name: /remove/i })).toBeInTheDocument()
  })

  it('does not show admin controls when isAdmin is false', () => {
    render(<MemberRow member={member} isAdmin={false} onRoleChange={vi.fn()} onRemove={vi.fn()} />)

    expect(screen.queryByRole('button', { name: /remove/i })).not.toBeInTheDocument()
  })

  it('calls onRemove when the remove button is clicked', () => {
    const onRemove = vi.fn()
    render(<MemberRow member={member} isAdmin={true} onRoleChange={vi.fn()} onRemove={onRemove} />)

    fireEvent.click(screen.getByRole('button', { name: /remove/i }))

    expect(onRemove).toHaveBeenCalled()
  })

  it('calls onRoleChange with the new role when the select changes', () => {
    const onRoleChange = vi.fn()
    render(<MemberRow member={member} isAdmin={true} onRoleChange={onRoleChange} onRemove={vi.fn()} />)

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'admin' } })

    expect(onRoleChange).toHaveBeenCalledWith('admin')
  })
})
```

- [ ] **Step 10: Run test to verify it fails**

Run: `cd frontend && npm test`
Expected: FAIL — `components/MemberRow.jsx` doesn't exist.

- [ ] **Step 11: Implement MemberRow.jsx**

```jsx
// frontend/src/components/MemberRow.jsx
export default function MemberRow({ member, isAdmin, onRoleChange, onRemove }) {
  return (
    <tr>
      <td>{member.user_id}</td>
      <td>
        {isAdmin ? (
          <select value={member.role} onChange={(e) => onRoleChange(e.target.value)}>
            <option value="member">member</option>
            <option value="admin">admin</option>
          </select>
        ) : (
          member.role
        )}
      </td>
      {isAdmin && (
        <td>
          <button onClick={onRemove}>Remove</button>
        </td>
      )}
    </tr>
  )
}
```

- [ ] **Step 12: Run test to verify it passes**

Run: `cd frontend && npm test`
Expected: PASS (all 5 tests)

- [ ] **Step 13: Write the failing test for ProjectDetailPage**

```jsx
// frontend/src/pages/ProjectDetailPage.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import ProjectDetailPage from './ProjectDetailPage'
import * as projectsApi from '../api/projects'
import * as membersApi from '../api/members'
import { setToken, clearToken } from '../api/client'

// A JWT with payload {"user_id":"user-1"} and a dummy header/signature —
// only the payload segment is read by the page, so header/signature
// content doesn't matter for this test.
const FAKE_JWT = 'eyJhbGciOiJIUzI1NiJ9.' + btoa('{"user_id":"user-1"}') + '.sig'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/projects/p1']}>
      <Routes>
        <Route path="/projects/:id" element={<ProjectDetailPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProjectDetailPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    clearToken()
    setToken(FAKE_JWT)
  })

  it('renders project info and members', async () => {
    vi.spyOn(projectsApi, 'getProject').mockResolvedValue({ id: 'p1', name: 'Alpha', key: 'ALP' })
    vi.spyOn(membersApi, 'listMembers').mockResolvedValue([
      { project_id: 'p1', user_id: 'user-1', role: 'admin', created_at: '2026-01-01T00:00:00Z' },
    ])

    renderPage()

    await waitFor(() => expect(screen.getByText('Alpha')).toBeInTheDocument())
    expect(screen.getByText('user-1')).toBeInTheDocument()
  })

  it('shows the add-member form when the caller is an admin', async () => {
    vi.spyOn(projectsApi, 'getProject').mockResolvedValue({ id: 'p1', name: 'Alpha', key: 'ALP' })
    vi.spyOn(membersApi, 'listMembers').mockResolvedValue([
      { project_id: 'p1', user_id: 'user-1', role: 'admin', created_at: '2026-01-01T00:00:00Z' },
    ])

    renderPage()

    await waitFor(() => expect(screen.getByLabelText(/user id/i)).toBeInTheDocument())
  })

  it('hides the add-member form when the caller is a plain member', async () => {
    vi.spyOn(projectsApi, 'getProject').mockResolvedValue({ id: 'p1', name: 'Alpha', key: 'ALP' })
    vi.spyOn(membersApi, 'listMembers').mockResolvedValue([
      { project_id: 'p1', user_id: 'user-1', role: 'member', created_at: '2026-01-01T00:00:00Z' },
    ])

    renderPage()

    await waitFor(() => expect(screen.getByText('Alpha')).toBeInTheDocument())
    expect(screen.queryByLabelText(/user id/i)).not.toBeInTheDocument()
  })

  it('adds a member to the list after a successful add', async () => {
    vi.spyOn(projectsApi, 'getProject').mockResolvedValue({ id: 'p1', name: 'Alpha', key: 'ALP' })
    vi.spyOn(membersApi, 'listMembers').mockResolvedValue([
      { project_id: 'p1', user_id: 'user-1', role: 'admin', created_at: '2026-01-01T00:00:00Z' },
    ])
    vi.spyOn(membersApi, 'addMember').mockResolvedValue({
      project_id: 'p1', user_id: 'user-2', role: 'member', created_at: '2026-01-01T00:00:00Z',
    })

    renderPage()

    await waitFor(() => expect(screen.getByLabelText(/user id/i)).toBeInTheDocument())

    fireEvent.change(screen.getByLabelText(/user id/i), { target: { value: 'user-2' } })
    fireEvent.click(screen.getByRole('button', { name: /add member/i }))

    await waitFor(() => expect(screen.getByText('user-2')).toBeInTheDocument())
  })
})
```

- [ ] **Step 14: Run test to verify it fails**

Run: `cd frontend && npm test`
Expected: FAIL — `pages/ProjectDetailPage.jsx` doesn't exist.

- [ ] **Step 15: Implement ProjectDetailPage.jsx**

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
      <p>Key: {project.key}</p>
      {error && <p className="error">{error}</p>}

      <h2>Members</h2>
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

      {isAdmin && <MemberForm onSubmit={handleAddMember} />}
    </div>
  )
}
```

- [ ] **Step 16: Run test to verify it passes**

Run: `cd frontend && npm test`
Expected: PASS (all 4 tests)

- [ ] **Step 17: Run the full frontend test suite**

Run: `cd frontend && npm test`
Expected: all tests across all files pass (client, projects api, members api, ProjectForm, MemberForm, MemberRow, LoginPage, ProjectsPage, ProjectDetailPage).

- [ ] **Step 18: Manual smoke test against the Go backend**

This is the first point where the full app is wired end-to-end — verify it actually boots and talks to a real backend, not just passes unit tests.

1. Ensure a local Postgres has `db/migrations/001_init.sql` applied and both `JWT_SECRET`/`DB_URL` env vars are set consistently (see `docs/phase1-contract-check.md` in the repo root for the exact commands used during backend verification).
2. In one terminal: `cd backend-go && go run ./cmd/api` (or however it was run during Task 6's contract check).
3. In another terminal: `cd frontend && npm run dev:go`.
4. Mint a test JWT (same approach as `docs/phase1-contract-check.md`'s Python snippet, using the same `JWT_SECRET`).
5. Open the app, paste the JWT on `/login`, confirm redirect to `/projects`, create a project, open its detail page, confirm you appear as admin, add a second fake `user_id` as a member, change their role, remove them.
6. Note in your task report whether this worked end-to-end or what broke.

- [ ] **Step 19: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/api/members.js frontend/src/api/members.test.js frontend/src/components/MemberForm.jsx frontend/src/components/MemberForm.test.jsx frontend/src/components/MemberRow.jsx frontend/src/components/MemberRow.test.jsx frontend/src/pages/ProjectDetailPage.jsx frontend/src/pages/ProjectDetailPage.test.jsx
git commit -m "feat(frontend): add members API, MemberForm/MemberRow, and ProjectDetailPage"
```

---

## Self-Review Notes

- **Spec coverage:** Login (Task 2), project list/create (Task 3), project detail + member list/add/role-change/remove (Task 4), API client with 401 handling (Task 1) — all spec sections covered.
- **Type consistency:** Field names checked against actual backend structs (`ProjectResponse`, `MemberResponse` in `backend-go/internal/handler/*.go`) — `user_id`, `project_id`, `created_by`, `created_at`, `key`, `role` used consistently across `api/members.js`, `api/projects.js`, and all components/pages.
- **No placeholders:** all steps have literal code. Task 4 Step 18 (manual smoke test) is intentionally a manual verification step, not a placeholder — it's the one point where the plan can't give literal "run this and expect X" for a full end-to-end check without a live backend, so it asks the implementer to record what happened instead.
