# jira Sidebar User Info Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the logged-in user's name and email at the bottom of the sidebar, fetched from platform-identity-service, and extract the duplicated JWT-decode logic into a shared utility.

**Architecture:** A new `getCurrentUserId()` export in `api/client.js` (extracted from `ProjectDetailPage.jsx`'s existing local function), a new `getUser(userId)` in `api/identity.js` that calls identity-service's `GET /api/v1/users/{id}` with a Bearer token, and `Layout.jsx` fetching+rendering the result on mount.

**Tech Stack:** No new dependencies — same `fetch`-based pattern already used throughout `frontend/src/api/`.

## Global Constraints

- `GET {identity-base}/api/v1/users/{id}` requires a Bearer token (unlike `login`/`register`, which send none) — the caller fetches their own record, which the endpoint already permits with no special role.
- Response envelope from identity-service is `{"success":true,"data":{...}}`, same as `login`/`register` — reuse the existing `identityFetch` helper in `api/identity.js`, don't duplicate the envelope-unwrapping logic.
- The sidebar's user-info fetch failing must never surface an error banner or break the rest of the page — silently render nothing extra on failure.
- `getCurrentUserId()` (the shared JWT-decode utility) replaces `ProjectDetailPage.jsx`'s local `currentUserId()` — behavior must stay identical (same decode approach, same `null` return on failure), only the location changes.
- Every existing test must keep passing.

---

## File Structure

```
frontend/
  src/
    api/
      client.js          — modified: add exported getCurrentUserId()
      client.test.js       — modified: add tests for getCurrentUserId()
      identity.js           — modified: add getUser(userId)
      identity.test.js       — modified: add tests for getUser
    pages/
      ProjectDetailPage.jsx    — modified: use the shared getCurrentUserId() instead of its local copy
    components/
      Layout.jsx                — modified: fetch+render user info in the sidebar
      Layout.test.jsx             — modified: add tests for the new sidebar section
```

---

## Task 1: Extract getCurrentUserId() into api/client.js

**Files:**
- Modify: `frontend/src/api/client.js`
- Modify: `frontend/src/api/client.test.js`
- Modify: `frontend/src/pages/ProjectDetailPage.jsx`

**Interfaces:**
- Produces: `getCurrentUserId(): string | null` — decodes the stored JWT's payload and returns its `user_id` claim, or `null` if there's no token or decoding fails. Exported from `api/client.js` alongside `getToken`/`setToken`/`clearToken`.
- Consumes (in `ProjectDetailPage.jsx`): replaces the local `currentUserId()` function — same call sites, same behavior.

- [ ] **Step 1: Write the failing test for getCurrentUserId**

```js
// Add to frontend/src/api/client.test.js, inside the existing file —
// import getCurrentUserId alongside the other named imports at the top:
// import { apiFetch, setToken, clearToken, getToken, getCurrentUserId, ApiError } from './client'
//
// Add this new describe block after the existing `describe('apiFetch', ...)` block:

describe('getCurrentUserId', () => {
  beforeEach(() => {
    clearToken()
  })

  it('returns null when there is no token', () => {
    expect(getCurrentUserId()).toBeNull()
  })

  it('returns the user_id claim from a valid JWT payload', () => {
    // Header/signature content doesn't matter — only the payload segment is read.
    const payload = btoa(JSON.stringify({ user_id: 'user-42' }))
    setToken(`eyJhbGciOiJIUzI1NiJ9.${payload}.sig`)

    expect(getCurrentUserId()).toBe('user-42')
  })

  it('returns null when the token is malformed', () => {
    setToken('not-a-real-jwt')

    expect(getCurrentUserId()).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npm test -- src/api/client.test.js`
Expected: FAIL — `getCurrentUserId` is not exported from `./client` yet
(import error or undefined function).

- [ ] **Step 3: Add getCurrentUserId to client.js**

```js
// frontend/src/api/client.js — add this export, e.g. after clearToken()
export function getCurrentUserId() {
  const token = getToken()
  if (!token) return null
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    return payload.user_id
  } catch {
    return null
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npm test -- src/api/client.test.js`
Expected: PASS (all tests in this file, including the 3 new ones)

- [ ] **Step 5: Update ProjectDetailPage.jsx to use the shared function**

```jsx
// frontend/src/pages/ProjectDetailPage.jsx
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { getProject } from '../api/projects'
import { listMembers, addMember, updateMemberRole, removeMember } from '../api/members'
import { getCurrentUserId } from '../api/client'
import MemberForm from '../components/MemberForm'
import MemberRow from '../components/MemberRow'

export default function ProjectDetailPage() {
  const { id } = useParams()
  const [project, setProject] = useState(null)
  const [members, setMembers] = useState([])
  const [error, setError] = useState(null)

  useEffect(() => {
    getProject(id).then(setProject).catch((err) => setError(err.message))
    listMembers(id).then(setMembers).catch((err) => setError(err.message))
  }, [id])

  const isAdmin = members.some((m) => m.user_id === getCurrentUserId() && m.role === 'admin')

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

Only change from the current file: the local `currentUserId()` function
is removed, `getCurrentUserId` is imported from `../api/client` instead,
and its two call sites (`isAdmin` line) now call the imported function.

- [ ] **Step 6: Run the ProjectDetailPage test suite to confirm it still passes unmodified**

Run: `cd frontend && npm test -- src/pages/ProjectDetailPage.test.jsx`
Expected: PASS (all 4 tests, no test file changes needed — these tests
already exercise `isAdmin` behavior end-to-end via a real JWT in
`localStorage`, so they're agnostic to whether the decode logic lives
locally or in a shared function).

- [ ] **Step 7: Run the full test suite**

Run: `cd frontend && npm test`
Expected: all tests pass.

- [ ] **Step 8: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/api/client.js frontend/src/api/client.test.js frontend/src/pages/ProjectDetailPage.jsx
git commit -m "refactor(frontend): extract getCurrentUserId into api/client.js"
```

---

## Task 2: Add getUser to api/identity.js

**Files:**
- Modify: `frontend/src/api/identity.js`
- Modify: `frontend/src/api/identity.test.js`

**Interfaces:**
- Consumes: `getToken()` from `./client` (for the Bearer header), the existing `identityFetch` helper already defined in this file.
- Produces: `getUser(userId)` → `Promise<{id, name, username, email, system_role, status}>`.

- [ ] **Step 1: Write the failing test for getUser**

```js
// Add to frontend/src/api/identity.test.js — add this new test inside
// the existing `describe('identity api', ...)` block, after the
// register tests. Also add `setToken, clearToken` to the existing
// `import { ... } from './client'` style import if not already present
// (check the top of the file — client.js's setToken/clearToken/ApiError
// need importing alongside ApiError, which is likely already imported).

it('getUser calls GET /api/v1/users/:id with the caller Bearer token', async () => {
  setToken('caller-jwt')
  fetch.mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => ({
      success: true,
      data: { id: 'user-1', name: 'Test User', username: 'testuser', email: 'test@example.com', system_role: 'user', status: 'ACTIVE' },
    }),
  })

  const result = await getUser('user-1')

  const [url, options] = fetch.mock.calls[0]
  expect(url).toContain('/api/v1/users/user-1')
  expect(options.headers.Authorization).toBe('Bearer caller-jwt')
  expect(result).toEqual({
    id: 'user-1', name: 'Test User', username: 'testuser', email: 'test@example.com', system_role: 'user', status: 'ACTIVE',
  })
})
```

Since `identity.test.js` currently stubs `fetch` per-test with
`vi.stubGlobal`/`fetch.mockResolvedValueOnce` (check the existing file's
`beforeEach`/`afterEach` setup — it should already have this pattern from
the `login`/`register` tests), this new test follows the same style. Add
`import { setToken, clearToken } from './client'` to the top of the test
file if not already imported, and add a `clearToken()` call in
`beforeEach` if one doesn't already exist, so tokens don't leak between
tests.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npm test -- src/api/identity.test.js`
Expected: FAIL — `getUser` is not exported from `./identity` yet.

- [ ] **Step 3: Implement getUser in identity.js**

```js
// frontend/src/api/identity.js
// Add this import at the top, alongside the existing `import { ApiError } from './client'`:
// import { ApiError, getToken } from './client'
//
// Then add this export, e.g. after register():

export function getUser(userId) {
  const token = getToken()
  return identityFetch(`/api/v1/users/${userId}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
}
```

Note `identityFetch` (already defined in this file) merges its own
`Content-Type` header with whatever `options.headers` is passed, so
adding `Authorization` here doesn't need any changes to `identityFetch`
itself.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npm test -- src/api/identity.test.js`
Expected: PASS (all tests in this file, including the new one)

- [ ] **Step 5: Run the full test suite**

Run: `cd frontend && npm test`
Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/api/identity.js frontend/src/api/identity.test.js
git commit -m "feat(frontend): add getUser to identity API client"
```

---

## Task 3: Render user info in the sidebar

**Files:**
- Modify: `frontend/src/components/Layout.jsx`
- Modify: `frontend/src/components/Layout.test.jsx`
- Modify: `frontend/src/index.css`

**Interfaces:**
- Consumes: `getCurrentUserId()` from `../api/client` (Task 1), `getUser(userId)` from `../api/identity` (Task 2).
- No new exports — `Layout` itself gains internal state, no prop/API changes.

- [ ] **Step 1: Write the failing tests for the sidebar user info**

```jsx
// frontend/src/components/Layout.test.jsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Layout from './Layout'
import { setToken, getToken, clearToken } from '../api/client'
import { ThemeProvider } from '../context/ThemeContext'
import * as identityApi from '../api/identity'

// A JWT with payload {"user_id":"user-1"} and a dummy header/signature —
// only the payload segment is read, so header/signature content doesn't
// matter for these tests. Matches the pattern already used in
// ProjectDetailPage.test.jsx.
const FAKE_JWT = 'eyJhbGciOiJIUzI1NiJ9.' + btoa('{"user_id":"user-1"}') + '.sig'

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
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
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

  it('fetches and displays the current user\'s name and email in the sidebar', async () => {
    setToken(FAKE_JWT)
    vi.spyOn(identityApi, 'getUser').mockResolvedValue({
      id: 'user-1', name: 'Jane Doe', username: 'jane', email: 'jane@example.com', system_role: 'user', status: 'ACTIVE',
    })

    renderLayout(<p>content</p>)

    await waitFor(() => expect(screen.getByText('Jane Doe')).toBeInTheDocument())
    expect(screen.getByText('jane@example.com')).toBeInTheDocument()
    expect(identityApi.getUser).toHaveBeenCalledWith('user-1')
  })

  it('renders normally with no user info section when the fetch fails', async () => {
    setToken(FAKE_JWT)
    vi.spyOn(identityApi, 'getUser').mockRejectedValue(new Error('network error'))

    renderLayout(<p>content</p>)

    await waitFor(() => expect(identityApi.getUser).toHaveBeenCalled())
    // No error banner, no crash — the rest of the layout still renders normally.
    expect(screen.getByText('jira')).toBeInTheDocument()
    expect(screen.queryByText(/network error/i)).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify the new tests fail**

Run: `cd frontend && npm test -- src/components/Layout.test.jsx`
Expected: FAIL — the two new tests fail (`getUser` isn't called from
`Layout` yet, so no name/email render). The three prior tests should
still pass.

- [ ] **Step 3: Implement the sidebar user info in Layout.jsx**

```jsx
// frontend/src/components/Layout.jsx
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { clearToken, getCurrentUserId } from '../api/client'
import { getUser } from '../api/identity'
import ThemePicker from './ThemePicker'

export default function Layout({ children }) {
  const navigate = useNavigate()
  const [user, setUser] = useState(null)

  useEffect(() => {
    const userId = getCurrentUserId()
    if (!userId) return
    getUser(userId)
      .then(setUser)
      .catch(() => {
        // Silently ignore — the user-info sidebar section is a nice-to-have,
        // never worth an error banner or breaking the rest of the page.
      })
  }, [])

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
          {user && (
            <div className="sidebar-user">
              <p className="sidebar-user-name">{user.name}</p>
              <p className="sidebar-user-email">{user.email}</p>
            </div>
          )}
        </nav>
        <div className="layout-content">{children}</div>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify all Layout tests pass**

Run: `cd frontend && npm test -- src/components/Layout.test.jsx`
Expected: PASS (all 5 tests)

- [ ] **Step 5: Add sidebar user info styles to index.css**

Add this block after the existing `.sidebar a:hover { ... }` rule in
`frontend/src/index.css`:

```css
.sidebar-user {
  margin-top: auto;
  padding: var(--space-4) var(--space-5);
  border-top: 1px solid var(--border);
}

.sidebar-user-name {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text-primary);
}

.sidebar-user-email {
  margin: 0.15rem 0 0;
  font-size: 0.8rem;
  color: var(--text-tertiary);
}
```

Also update `.sidebar`'s existing rule to make it a flex column so
`margin-top: auto` on `.sidebar-user` pushes it to the bottom — find the
current `.sidebar { ... }` rule in `index.css` and add `display: flex;
flex-direction: column;` to it (it currently only has `width`,
`flex-shrink`, `background`, `border-right`, `padding`).

- [ ] **Step 6: Run the full test suite to confirm nothing else broke**

Run: `cd frontend && npm test`
Expected: all tests pass — CSS-only additions don't affect any test
querying by label/role/text.

- [ ] **Step 7: Manual/automated visual verification**

If a headless browser is available (as used throughout this project's
history), run one check against a locally-running dev server: inject a
valid token into `localStorage`, navigate to `/projects`, confirm the
sidebar's bottom section shows a name/email once the fetch resolves, and
confirm it sits at the bottom of the sidebar (not immediately below the
Projects link) via `getBoundingClientRect()` or a visual screenshot
comparison. Note that this requires the identity-service to actually be
reachable — in an environment where it isn't (this project has
previously noted its own sandbox has no outbound internet to
identity-service), verify Task 2's `getUser` unit test coverage is
sufficient and mock `getUser` in a headless-browser check the same way
`Layout.test.jsx` does, or defer full end-to-end visual verification to
the production deploy step (Task 4), where identity-service is reachable.

- [ ] **Step 8: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/components/Layout.jsx frontend/src/components/Layout.test.jsx frontend/src/index.css
git commit -m "feat(frontend): show current user's name and email in the sidebar"
```

---

## Task 4: Deploy to production

**Files:**
- None (build + deploy only)

**Interfaces:**
- None — ships Tasks 1-3's already-committed code.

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

If a headless browser is available, run one real pass against
production: register or log in with a real identity-service account,
confirm the sidebar shows that account's actual name and email at the
bottom (this is the first point where the real identity-service `GET
/api/v1/users/{id}` call can be exercised end-to-end, since Task 3 Step 7
likely deferred full verification here). Also confirm the rest of the
page still works normally (Projects link, theme picker, logout) — this
change only adds to `Layout`, it shouldn't affect anything else.

- [ ] **Step 4: Update the deploy notes**

Append a short dated note to `me-github/my-servers/jira-myteslahubs-deploy.md`
recording this change (sidebar now shows the logged-in user's name/email,
fetched from identity-service's `GET /api/v1/users/{id}`, silently
ignored on failure). This file is a plain cache, not a git repo — edit
and save directly, no commit needed for it.

---

## Self-Review Notes

- **Spec coverage:** shared `getCurrentUserId()` utility (Task 1),
  `getUser` API client (Task 2), sidebar rendering + failure handling
  (Task 3), deploy (Task 4) — every spec section has a task.
- **No placeholders:** every step has literal, complete code.
- **Type/interface consistency:** `getCurrentUserId()`'s behavior
  (decode JWT payload, return `user_id` or `null`) is defined once in
  Task 1 and consumed identically in `ProjectDetailPage.jsx` (Task 1) and
  `Layout.jsx` (Task 3) — no divergent copies. `getUser(userId)`'s return
  shape (`{id, name, username, email, system_role, status}`) matches
  identity-service's actual `userResponse` struct (verified against
  `platform-identity-service/internal/handlers/auth_handler.go` before
  writing this plan) and is consumed correctly in `Layout.jsx` (only
  `name`/`email` are rendered, the rest are available but unused, which
  is fine — no over-fetching concern since it's the same single GET
  either way).
- **Failure-mode check:** Task 3's `Layout.jsx` explicitly swallows
  `getUser` failures with an empty catch (with a comment explaining why,
  matching the spec's explicit requirement that this feature must never
  surface an error banner) — verified this doesn't silently swallow
  *other* bugs by keeping the catch narrowly scoped to just this one
  fetch call, not wrapping any other logic in `Layout`.
