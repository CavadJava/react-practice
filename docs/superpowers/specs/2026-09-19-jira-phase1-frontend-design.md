# Jira Phase 1 Frontend — Design Spec

**Date:** 2026-09-19
**Status:** Approved
**Repo:** `me-github/jira`, new `frontend/` directory

## Purpose

A React frontend for Phase 1 of the `jira` learning project, covering only
what Phase 1's backends expose: login, project CRUD, and project
membership/role management. No issues, boards, sprints, or comments — that
is Phase 2+ and those backends don't exist yet.

## Backend Selection

Both backends (`backend-go`, `backend-java`) implement the identical
contract from Phase 1. The frontend is a single codebase with two npm
scripts selecting which backend it talks to via an env variable:

- `npm run dev:go` — `VITE_API_BASE_URL=http://localhost:8080`
- `npm run dev:java` — `VITE_API_BASE_URL=http://localhost:8081`

No runtime toggle in the UI — this is a dev-time/build-time choice, same
approach as the original backend design.

## Stack

- React (Vite)
- Plain CSS, no component library
- `fetch` for HTTP, no data-fetching library
- React Router for the three pages (login / projects / project detail)

## Authentication

No real identity-service redirect flow. A login page lets the user paste a
JWT (minted separately against `identity.myteslahubs.com`, or a local test
token during development, matching how the backends themselves were
verified during Phase 1). The token is stored in `localStorage` and
attached as `Authorization: Bearer <token>` on every API request. A 401
response from any request clears the stored token and redirects to
`/login`.

## Pages

1. **Login** (`/login`) — a single textarea/input for the JWT, a submit
   button that stores it and redirects to `/projects`.
2. **Projects** (`/projects`) — lists the caller's projects
   (`GET /api/v1/projects`) and a form to create a new one
   (`POST /api/v1/projects`, fields: name, key). Each project links to its
   detail page.
3. **Project Detail** (`/projects/:id`) — shows project info
   (`GET /api/v1/projects/:id`) and its member list
   (`GET /api/v1/projects/:id/members`). If the caller is an admin on this
   project (determined by finding their own row in the member list), shows
   an "add member" form (`POST .../members`, fields: user_id, role) and,
   per member row, a role-change control (`PATCH .../members/:userId`) and
   a remove button (`DELETE .../members/:userId`).

## File Structure

```
frontend/
  src/
    api/
      client.js       — fetch wrapper: base URL from env, auth header,
                         401 handling, JSON parsing, error normalization
      projects.js      — listProjects, createProject, getProject
      members.js        — listMembers, addMember, updateMemberRole, removeMember
    pages/
      LoginPage.jsx
      ProjectsPage.jsx
      ProjectDetailPage.jsx
    components/
      ProjectForm.jsx
      MemberForm.jsx
      MemberRow.jsx
    App.jsx            — router setup, auth-gated routes
    main.jsx
  .env.development       — VITE_API_BASE_URL default (overridden by the two scripts)
  package.json
  vite.config.js
```

## Error Handling

`api/client.js` centralizes all error handling: non-2xx responses are
parsed for the backend's `{"error": "..."}` shape (both backends use this
consistently per Phase 1's contract-parity work) and thrown as a typed
error the pages catch and display inline. A 401 specifically triggers the
logout-and-redirect behavior described above, everywhere in the app, via
one shared code path — not duplicated per page.

## Out of Scope

- Issue/board/sprint/comment UI (Phase 2+, backends don't exist yet)
- Real identity-service OAuth redirect
- Any component library
- Client-side form validation beyond what's needed to avoid obviously
  broken requests (e.g. non-empty name/key) — the backend is the source of
  truth for validation errors, which are surfaced via the error-handling
  path above
