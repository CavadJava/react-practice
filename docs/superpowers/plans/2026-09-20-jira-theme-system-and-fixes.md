# jira Theme System + UX Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the confusing "project key already exists" error and empty-project-list rendering, and add a real theme system (4 accent colors × dark/light mode) with a topbar picker.

**Architecture:** Two small logic fixes in `ProjectsPage.jsx` (error-message mapping, empty-state message), plus a new `ThemeContext` (React Context + `localStorage`) that sets `data-accent`/`data-theme` attributes on `<html>`, consumed by new CSS override blocks in `index.css` and a new picker UI in `Layout.jsx`.

**Tech Stack:** React Context (no new dependency), CSS custom properties with attribute-selector overrides (same mechanism as AutoParts's `[data-theme='carvana']`), `localStorage` for persistence — matches the existing stack exactly.

## Global Constraints

- Project key uniqueness stays **global** across all users (no backend/schema change) — this matches real Jira's own behavior and is the correct fix per the spec's bug investigation. Only the frontend's error *message* changes.
- Accent colors: Blue `#3b82f6` (current default, kept), Green `#10b981`, Purple `#8b5cf6`, Orange `#f59e0b`.
- Modes: Dark (current default, kept), Light.
- Theme state persists in `localStorage` and applies via `data-accent` / `data-theme` attributes on `<html>`, not `<body>` or a wrapper div — CSS attribute selectors target `:root[data-accent="..."]` and `:root[data-theme="..."]`.
- No new external dependencies.
- Every existing test must keep passing; the one exception is `ProjectsPage.test.jsx`'s error-message assertion and the empty-list case, which need updates because the underlying behavior is intentionally changing (this is not a break — the spec explicitly changes what the empty list and the 409 error render).

---

## File Structure

```
frontend/
  src/
    context/
      ThemeContext.jsx        — new: theme state, localStorage sync, <html> attribute sync
      ThemeContext.test.jsx    — new
    components/
      ThemePicker.jsx           — new: topbar dropdown (accent swatches + dark/light toggle)
      ThemePicker.test.jsx       — new
      Layout.jsx                 — modified: renders ThemePicker in the topbar
      Layout.test.jsx             — modified: wrap in ThemeProvider (needed since Layout now renders ThemePicker, which reads the context)
    pages/
      ProjectsPage.jsx              — modified: clearer 409 error message, empty-list message
      ProjectsPage.test.jsx          — modified: updated assertions for both changes
    App.jsx                          — modified: wrap the whole app in ThemeProvider
    index.css                        — modified: accent/light-mode override blocks appended
```

---

## Task 1: Fix the duplicate-key error message and empty project list

**Files:**
- Modify: `frontend/src/pages/ProjectsPage.jsx`
- Modify: `frontend/src/pages/ProjectsPage.test.jsx`

**Interfaces:**
- Consumes: `ApiError` shape from `api/client.js` (already has a `.status` field — no changes needed there).
- No new exports — this task only changes `ProjectsPage`'s internal rendering logic.

- [ ] **Step 1: Update the failing/changed tests first**

Replace the existing "shows an error message when listing fails" test's
assertion style isn't changing (it stays as-is, listing failures are
unrelated to this fix), but add two new tests and update one existing
test's setup to use a realistic 409 `ApiError` instead of a generic
`Error`:

```jsx
// frontend/src/pages/ProjectsPage.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ProjectsPage from './ProjectsPage'
import * as projectsApi from '../api/projects'
import { ApiError } from '../api/client'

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

  it('shows a "no projects yet" message when the list is empty', async () => {
    vi.spyOn(projectsApi, 'listProjects').mockResolvedValue([])

    render(
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>,
    )

    await waitFor(() => expect(projectsApi.listProjects).toHaveBeenCalled())
    expect(screen.getByText(/don't have any projects yet/i)).toBeInTheDocument()
  })

  it('does not show the "no projects yet" message once projects exist', async () => {
    vi.spyOn(projectsApi, 'listProjects').mockResolvedValue([
      { id: 'p1', name: 'Alpha', key: 'ALP', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z' },
    ])

    render(
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText('Alpha')).toBeInTheDocument())
    expect(screen.queryByText(/don't have any projects yet/i)).not.toBeInTheDocument()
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

  it('shows a clear message when project creation fails with a 409 conflict', async () => {
    vi.spyOn(projectsApi, 'listProjects').mockResolvedValue([])
    vi.spyOn(projectsApi, 'createProject').mockRejectedValue(new ApiError(409, 'project key already exists'))

    render(
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>,
    )

    await waitFor(() => expect(projectsApi.listProjects).toHaveBeenCalled())

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'Beta' } })
    fireEvent.change(screen.getByLabelText(/key/i), { target: { value: 'TAKEN' } })
    fireEvent.click(screen.getByRole('button', { name: /create/i }))

    await waitFor(() =>
      expect(screen.getByText(/already used by another project/i)).toBeInTheDocument(),
    )
    // The raw backend string should NOT be shown verbatim for this case.
    expect(screen.queryByText(/^project key already exists$/i)).not.toBeInTheDocument()
  })

  it('shows the raw backend message for non-409 creation errors', async () => {
    vi.spyOn(projectsApi, 'listProjects').mockResolvedValue([])
    vi.spyOn(projectsApi, 'createProject').mockRejectedValue(new ApiError(500, 'internal error'))

    render(
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>,
    )

    await waitFor(() => expect(projectsApi.listProjects).toHaveBeenCalled())

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'Beta' } })
    fireEvent.change(screen.getByLabelText(/key/i), { target: { value: 'X' } })
    fireEvent.click(screen.getByRole('button', { name: /create/i }))

    await waitFor(() => expect(screen.getByText(/internal error/i)).toBeInTheDocument())
  })
})
```

- [ ] **Step 2: Run tests to verify the new/changed ones fail**

Run: `cd frontend && npm test -- src/pages/ProjectsPage.test.jsx`
Expected: FAIL — the four new/changed assertions (`no projects yet` message,
409-specific message, its absence check, the raw-500-message check) don't
match current behavior yet. The three untouched tests (list render,
listing-failure error, create-adds-to-list) should still pass.

- [ ] **Step 3: Implement the fixes in ProjectsPage.jsx**

```jsx
// frontend/src/pages/ProjectsPage.jsx
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listProjects, createProject } from '../api/projects'
import { ApiError } from '../api/client'
import ProjectForm from '../components/ProjectForm'

export default function ProjectsPage() {
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    listProjects()
      .then(setProjects)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  async function handleCreate({ name, key }) {
    setError(null)
    try {
      const project = await createProject({ name, key })
      setProjects((prev) => [...prev, project])
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError('This key is already used by another project (keys are unique across all of jira). Try a different key.')
      } else {
        setError(err.message)
      }
    }
  }

  return (
    <div>
      <h1>Projects</h1>
      {error && <p className="error">{error}</p>}
      <ProjectForm onSubmit={handleCreate} />
      {!loading && !error && projects.length === 0 && (
        <p>You don't have any projects yet. Create your first one above.</p>
      )}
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

Note the empty-state message is only shown when `!error` — this avoids
showing "no projects yet" stacked on top of a listing-failure error
message (in that case the list is empty because loading failed, not
because there are genuinely zero projects, so only the error should show).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd frontend && npm test -- src/pages/ProjectsPage.test.jsx`
Expected: PASS (all 7 tests)

- [ ] **Step 5: Run the full test suite**

Run: `cd frontend && npm test`
Expected: all tests pass (39 prior + 4 new in this file = some tests were
also modified/replaced, so the exact count may differ slightly — the key
check is zero failures).

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/pages/ProjectsPage.jsx frontend/src/pages/ProjectsPage.test.jsx
git commit -m "fix(frontend): clarify duplicate-key error and empty project list"
```

---

## Task 2: ThemeContext (accent + mode state, localStorage, <html> attributes)

**Files:**
- Create: `frontend/src/context/ThemeContext.jsx`
- Create: `frontend/src/context/ThemeContext.test.jsx`

**Interfaces:**
- Produces: `ThemeProvider` (component, takes `children`), `useTheme()` hook returning `{ accent, mode, setAccent(accent), setMode(mode) }`. `accent` is one of `'blue'|'green'|'purple'|'orange'`, `mode` is one of `'dark'|'light'`.

- [ ] **Step 1: Write the failing test for ThemeContext**

```jsx
// frontend/src/context/ThemeContext.test.jsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ThemeProvider, useTheme } from './ThemeContext'

function TestConsumer() {
  const { accent, mode, setAccent, setMode } = useTheme()
  return (
    <div>
      <span data-testid="accent">{accent}</span>
      <span data-testid="mode">{mode}</span>
      <button onClick={() => setAccent('green')}>set green</button>
      <button onClick={() => setMode('light')}>set light</button>
    </div>
  )
}

describe('ThemeContext', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-accent')
    document.documentElement.removeAttribute('data-theme')
  })

  it('defaults to blue accent and dark mode', () => {
    render(
      <ThemeProvider>
        <TestConsumer />
      </ThemeProvider>,
    )

    expect(screen.getByTestId('accent')).toHaveTextContent('blue')
    expect(screen.getByTestId('mode')).toHaveTextContent('dark')
  })

  it('sets the data-accent attribute on <html> to match the default', () => {
    render(
      <ThemeProvider>
        <TestConsumer />
      </ThemeProvider>,
    )

    expect(document.documentElement.getAttribute('data-accent')).toBe('blue')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('updates accent, the <html> attribute, and localStorage when setAccent is called', () => {
    render(
      <ThemeProvider>
        <TestConsumer />
      </ThemeProvider>,
    )

    fireEvent.click(screen.getByText('set green'))

    expect(screen.getByTestId('accent')).toHaveTextContent('green')
    expect(document.documentElement.getAttribute('data-accent')).toBe('green')
    expect(localStorage.getItem('jira_theme_accent')).toBe('green')
  })

  it('updates mode, the <html> attribute, and localStorage when setMode is called', () => {
    render(
      <ThemeProvider>
        <TestConsumer />
      </ThemeProvider>,
    )

    fireEvent.click(screen.getByText('set light'))

    expect(screen.getByTestId('mode')).toHaveTextContent('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(localStorage.getItem('jira_theme_mode')).toBe('light')
  })

  it('reads a previously persisted accent/mode from localStorage on mount', () => {
    localStorage.setItem('jira_theme_accent', 'purple')
    localStorage.setItem('jira_theme_mode', 'light')

    render(
      <ThemeProvider>
        <TestConsumer />
      </ThemeProvider>,
    )

    expect(screen.getByTestId('accent')).toHaveTextContent('purple')
    expect(screen.getByTestId('mode')).toHaveTextContent('light')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npm test -- src/context/ThemeContext.test.jsx`
Expected: FAIL — `context/ThemeContext.jsx` doesn't exist.

- [ ] **Step 3: Implement ThemeContext.jsx**

```jsx
// frontend/src/context/ThemeContext.jsx
import { createContext, useContext, useEffect, useState } from 'react'

const ACCENT_KEY = 'jira_theme_accent'
const MODE_KEY = 'jira_theme_mode'

const VALID_ACCENTS = ['blue', 'green', 'purple', 'orange']
const VALID_MODES = ['dark', 'light']

const ThemeContext = createContext(null)

function readStored(key, validValues, fallback) {
  const value = localStorage.getItem(key)
  return validValues.includes(value) ? value : fallback
}

export function ThemeProvider({ children }) {
  const [accent, setAccentState] = useState(() => readStored(ACCENT_KEY, VALID_ACCENTS, 'blue'))
  const [mode, setModeState] = useState(() => readStored(MODE_KEY, VALID_MODES, 'dark'))

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accent)
  }, [accent])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', mode)
  }, [mode])

  function setAccent(next) {
    setAccentState(next)
    localStorage.setItem(ACCENT_KEY, next)
  }

  function setMode(next) {
    setModeState(next)
    localStorage.setItem(MODE_KEY, next)
  }

  return (
    <ThemeContext.Provider value={{ accent, mode, setAccent, setMode }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return context
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npm test -- src/context/ThemeContext.test.jsx`
Expected: PASS (all 5 tests)

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/context/ThemeContext.jsx frontend/src/context/ThemeContext.test.jsx
git commit -m "feat(frontend): add ThemeContext for accent color and dark/light mode"
```

---

## Task 3: ThemePicker component + wire into Layout and App

**Files:**
- Create: `frontend/src/components/ThemePicker.jsx`
- Create: `frontend/src/components/ThemePicker.test.jsx`
- Modify: `frontend/src/components/Layout.jsx`
- Modify: `frontend/src/components/Layout.test.jsx`
- Modify: `frontend/src/App.jsx`

**Interfaces:**
- Consumes: `useTheme()` from `../context/ThemeContext` (Task 2).
- Produces: `ThemePicker` (default export, no props — reads/writes theme via context directly).

- [ ] **Step 1: Write the failing test for ThemePicker**

```jsx
// frontend/src/components/ThemePicker.test.jsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ThemePicker from './ThemePicker'
import { ThemeProvider } from '../context/ThemeContext'

function renderPicker() {
  return render(
    <ThemeProvider>
      <ThemePicker />
    </ThemeProvider>,
  )
}

describe('ThemePicker', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('renders a toggle button that opens the dropdown', () => {
    renderPicker()

    expect(screen.queryByRole('button', { name: /green/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /theme/i }))

    expect(screen.getByRole('button', { name: /green/i })).toBeInTheDocument()
  })

  it('sets the accent to green when the green swatch is clicked', () => {
    renderPicker()

    fireEvent.click(screen.getByRole('button', { name: /theme/i }))
    fireEvent.click(screen.getByRole('button', { name: /green/i }))

    expect(document.documentElement.getAttribute('data-accent')).toBe('green')
  })

  it('toggles mode to light when the Light option is clicked', () => {
    renderPicker()

    fireEvent.click(screen.getByRole('button', { name: /theme/i }))
    fireEvent.click(screen.getByRole('button', { name: /^light$/i }))

    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npm test -- src/components/ThemePicker.test.jsx`
Expected: FAIL — `components/ThemePicker.jsx` doesn't exist.

- [ ] **Step 3: Implement ThemePicker.jsx**

```jsx
// frontend/src/components/ThemePicker.jsx
import { useState } from 'react'
import { useTheme } from '../context/ThemeContext'

const ACCENTS = [
  { value: 'blue', label: 'Blue', swatch: '#3b82f6' },
  { value: 'green', label: 'Green', swatch: '#10b981' },
  { value: 'purple', label: 'Purple', swatch: '#8b5cf6' },
  { value: 'orange', label: 'Orange', swatch: '#f59e0b' },
]

export default function ThemePicker() {
  const [open, setOpen] = useState(false)
  const { accent, mode, setAccent, setMode } = useTheme()

  return (
    <div className="theme-picker">
      <button type="button" onClick={() => setOpen((prev) => !prev)}>
        🎨 Theme
      </button>
      {open && (
        <div className="theme-picker-dropdown card">
          <p className="theme-picker-label">Accent color</p>
          <div className="theme-picker-swatches">
            {ACCENTS.map((a) => (
              <button
                key={a.value}
                type="button"
                className="theme-swatch"
                style={{ backgroundColor: a.swatch }}
                aria-label={a.label}
                aria-pressed={accent === a.value}
                onClick={() => setAccent(a.value)}
              />
            ))}
          </div>
          <p className="theme-picker-label">Mode</p>
          <div className="theme-picker-modes">
            <button
              type="button"
              aria-pressed={mode === 'dark'}
              onClick={() => setMode('dark')}
            >
              Dark
            </button>
            <button
              type="button"
              aria-pressed={mode === 'light'}
              onClick={() => setMode('light')}
            >
              Light
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npm test -- src/components/ThemePicker.test.jsx`
Expected: PASS (all 3 tests)

- [ ] **Step 5: Wire ThemePicker into Layout.jsx's topbar**

```jsx
// frontend/src/components/Layout.jsx
import { Link, useNavigate } from 'react-router-dom'
import { clearToken } from '../api/client'
import ThemePicker from './ThemePicker'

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
        <div className="topbar-actions">
          <ThemePicker />
          <button type="button" onClick={handleLogout}>
            Log out
          </button>
        </div>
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

- [ ] **Step 6: Update Layout.test.jsx to wrap in ThemeProvider**

`Layout` now renders `ThemePicker`, which calls `useTheme()` — any test
rendering `Layout` outside a `ThemeProvider` will now throw. Update the
existing test file's render calls:

```jsx
// frontend/src/components/Layout.test.jsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Layout from './Layout'
import { setToken, getToken, clearToken } from '../api/client'
import { ThemeProvider } from '../context/ThemeContext'

function renderLayout(children) {
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <Layout>{children}</Layout>
      </MemoryRouter>
    </ThemeProvider>,
  )
}

describe('Layout', () => {
  beforeEach(() => {
    clearToken()
    localStorage.removeItem('jira_theme_accent')
    localStorage.removeItem('jira_theme_mode')
  })

  it('renders its children inside the content area', () => {
    renderLayout(<p>page content</p>)

    expect(screen.getByText('page content')).toBeInTheDocument()
  })

  it('renders the jira wordmark and a Projects sidebar link', () => {
    renderLayout(<p>content</p>)

    expect(screen.getByText('jira')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /projects/i })).toHaveAttribute('href', '/projects')
  })

  it('clears the token and navigates to /login when Log out is clicked', () => {
    setToken('some-token')

    renderLayout(<p>content</p>)

    fireEvent.click(screen.getByRole('button', { name: /log out/i }))

    expect(getToken()).toBeNull()
  })
})
```

- [ ] **Step 7: Run the Layout test suite to confirm it passes with the ThemeProvider wrapper**

Run: `cd frontend && npm test -- src/components/Layout.test.jsx`
Expected: PASS (all 3 tests)

- [ ] **Step 8: Wrap the whole app in ThemeProvider in App.jsx**

```jsx
// frontend/src/App.jsx
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { getToken } from './api/client'
import { ThemeProvider } from './context/ThemeContext'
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
    <ThemeProvider>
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
    </ThemeProvider>
  )
}
```

`ThemeProvider` wraps everything, including `/login`, since the theme
picker's effect (setting `<html>` attributes) should apply on the login
page too — a user who set Light mode should see it immediately on
`/login`, not only after authenticating. (Note: the login page itself
doesn't render the `ThemePicker` control, since `Layout` — which contains
it — is only used for authenticated routes per the existing design; the
theme still *applies* everywhere because the CSS attributes are global on
`<html>`, but the control to change it only appears once logged in. This
matches the spec's scope: the picker lives in the topbar, which only
authenticated pages have.)

- [ ] **Step 9: Run the full test suite**

Run: `cd frontend && npm test`
Expected: all tests pass.

- [ ] **Step 10: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/components/ThemePicker.jsx frontend/src/components/ThemePicker.test.jsx frontend/src/components/Layout.jsx frontend/src/components/Layout.test.jsx frontend/src/App.jsx
git commit -m "feat(frontend): add ThemePicker dropdown to the topbar"
```

---

## Task 4: CSS override blocks for accent colors and light mode

**Files:**
- Modify: `frontend/src/index.css`

**Interfaces:**
- Consumes: `data-accent` / `data-theme` attributes on `<html>`, set by `ThemeContext` (Task 2).
- No new class names — only new `:root[data-accent="..."]` and `:root[data-theme="light"]` selector blocks appended after the existing `:root { ... }` block.

This is a CSS-only task. No failing-test cycle applies (same rationale as
prior CSS-only tasks in this project's history) — verify via Step 2's
automated browser check.

- [ ] **Step 1: Append accent and light-mode override blocks to index.css**

Add this block immediately after the existing `:root { ... }` block (i.e.,
after line 49 of the current file, before the `*, *::before, *::after`
rule):

```css
/* Accent overrides — each swaps only the --accent* tokens, independent
   of light/dark mode. Blue is the default already set in :root above. */

:root[data-accent="green"] {
  --accent: #10b981;
  --accent-strong: #059669;
  --accent-soft: rgba(16, 185, 129, 0.14);
  --accent-medium: rgba(16, 185, 129, 0.32);
  --accent-solidish: rgba(16, 185, 129, 0.92);
}

:root[data-accent="purple"] {
  --accent: #8b5cf6;
  --accent-strong: #7c3aed;
  --accent-soft: rgba(139, 92, 246, 0.14);
  --accent-medium: rgba(139, 92, 246, 0.32);
  --accent-solidish: rgba(139, 92, 246, 0.92);
}

:root[data-accent="orange"] {
  --accent: #f59e0b;
  --accent-strong: #d97706;
  --accent-soft: rgba(245, 158, 11, 0.14);
  --accent-medium: rgba(245, 158, 11, 0.32);
  --accent-solidish: rgba(245, 158, 11, 0.92);
}

/* Light mode — swaps only surface/text/shadow tokens, independent of
   whichever accent is active. Structurally mirrors AutoParts's
   [data-theme='carvana'] block. */

:root[data-theme="light"] {
  --bg-primary: #f4f7fb;
  --bg-secondary: #ffffff;
  --bg-elevated: #eef2f8;
  --border: #dce3ee;
  --border-strong: #b9c4d6;

  --text-primary: #10192b;
  --text-secondary: #57647a;
  --text-tertiary: #8a97ac;

  --shadow-sm: 0 1px 2px rgba(16, 25, 43, 0.06);
  --shadow-md: 0 4px 16px rgba(16, 25, 43, 0.08), 0 1px 2px rgba(16, 25, 43, 0.04);
  --shadow-lg: 0 12px 40px rgba(16, 25, 43, 0.12), 0 2px 8px rgba(16, 25, 43, 0.06);
}
```

- [ ] **Step 2: Append ThemePicker component styles to index.css**

Add this block after the `.tab-button:disabled` rule (existing
Auth/LoginPage section) or anywhere after the base component rules — it's
independent of the ones around it:

```css
/* Theme picker (topbar dropdown) */

.topbar-actions {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  position: relative;
}

.theme-picker {
  position: relative;
}

.theme-picker-dropdown {
  position: absolute;
  top: calc(100% + var(--space-2));
  right: 0;
  z-index: 10;
  width: 200px;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.theme-picker-label {
  margin: 0;
  font-size: 0.75rem;
  color: var(--text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.theme-picker-swatches {
  display: flex;
  gap: var(--space-2);
}

.theme-swatch {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 2px solid var(--border);
  padding: 0;
  cursor: pointer;
}

.theme-swatch[aria-pressed="true"] {
  border-color: var(--text-primary);
  box-shadow: 0 0 0 2px var(--bg-elevated), 0 0 0 4px var(--text-primary);
}

.theme-picker-modes {
  display: flex;
  gap: var(--space-2);
}

.theme-picker-modes button[aria-pressed="true"] {
  border-color: var(--accent);
  background: var(--accent-soft);
}
```

- [ ] **Step 3: Run the full test suite to confirm nothing broke**

Run: `cd frontend && npm test`
Expected: all tests pass — CSS-only additions don't affect any test
querying by label/role/text.

- [ ] **Step 4: Manual/automated visual verification**

Run: `cd frontend && npm run dev:go`, open `http://localhost:5173/login`
first to sanity-check nothing broke visually with no theme picker present
(login page doesn't render `Layout`), then inject a token into
`localStorage` and navigate to `/projects` to see the full topbar with
the theme picker.

If a headless browser is available (as used throughout this project's
history for production/local verification), run an automated check
instead:

```js
// click the theme button, click Green, confirm the CSS variable actually changed
await page.click('button:has-text("Theme")')
await page.click('button[aria-label="Green"]')
const accentValue = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())
console.log(accentValue) // expect "#10b981"

// click Light, confirm the background actually changed
await page.click('button:has-text("Light")')
const bgValue = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
console.log(bgValue) // expect a light color, not the dark rgb(13, 17, 23)

// reload the page — confirm the choice persisted
await page.reload()
const accentAfterReload = await page.evaluate(() => document.documentElement.getAttribute('data-accent'))
console.log(accentAfterReload) // expect "green"
```

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/index.css
git commit -m "style(frontend): add accent-color and light-mode CSS override blocks"
```

---

## Task 5: Deploy to production

**Files:**
- None (build + deploy only)

**Interfaces:**
- None — ships Tasks 1-4's already-committed code.

- [ ] **Step 1: Build the frontend for production**

Run: `cd frontend && npm run build`
Expected: build succeeds.

- [ ] **Step 2: Deploy dist/ to the production server**

Run:
```bash
rsync -avz -e "ssh -i ~/.ssh/youtube-remote-webrtc_ed25519" \
  frontend/dist/ root@157.180.73.79:/opt/jira-frontend/dist/
```

- [ ] **Step 3: Verify the live site**

Run: `curl -s -o /dev/null -w "%{http_code}\n" https://jira.myteslahubs.com/`
Expected: `200`.

If a headless browser is available, run one real pass against production:
register/log in, open the theme picker in the topbar, switch to Green +
Light, confirm both apply visually and via computed styles (same checks
as Task 4 Step 4, against `https://jira.myteslahubs.com` instead of
localhost), reload the page and confirm the choice persisted. Also verify
the two bug fixes: create a project with a key that's already taken
(reuse one of the existing keys already in the production DB, e.g. query
via SSH first to find one) and confirm the new clearer message shows, not
the raw "project key already exists" string.

- [ ] **Step 4: Update the deploy notes**

Append a short dated note to `me-github/my-servers/jira-myteslahubs-deploy.md`
recording this change (theme system + the two UX fixes) and briefly
restating the root cause investigation's finding (global key uniqueness
is correct/kept; only messaging changed) so a future session doesn't
re-investigate the same "bug" from scratch. This file is a plain cache,
not a git repo — edit and save directly, no commit needed for it.

---

## Self-Review Notes

- **Spec coverage:** duplicate-key message fix (Task 1), empty-list
  message (Task 1), ThemeContext (Task 2), ThemePicker UI (Task 3), CSS
  override blocks (Task 4), deploy (Task 5) — every spec section has a
  task.
- **No placeholders:** every step has literal, complete code.
- **Type/interface consistency:** `useTheme()`'s returned shape
  (`{accent, mode, setAccent, setMode}`) is used identically in
  `ThemePicker.jsx` (Task 3) as defined in `ThemeContext.jsx` (Task 2) —
  verified by writing both in the same pass. `ApiError`'s `.status` field
  (used in Task 1) matches its existing definition in `api/client.js`
  (checked against the current file before writing this plan — no
  changes needed there).
- **Test-breakage awareness:** `Layout.test.jsx` needed updating (Task 3
  Step 6) because `Layout` now depends on `ThemeContext` via
  `ThemePicker` — this is flagged explicitly in the task rather than
  silently modifying the file, and the plan explains why before showing
  the diff.
