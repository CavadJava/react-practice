# jira Frontend Business/Dark-Mode Redesign — Design Spec

**Date:** 2026-09-20
**Status:** Approved
**Repo:** `me-github/jira`, `frontend/` directory

## Purpose

Replace the current plain/minimal frontend styling with a business-grade,
dark-mode SaaS dashboard look (Linear/GitHub dark-mode style), without
changing any existing functionality (login/register, project CRUD,
membership management all stay behaviorally identical).

## Visual Direction

Dark SaaS dashboard, blue accent.

**Color tokens** (CSS custom properties on `:root`):

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0d1117` | Page background |
| `--bg-secondary` | `#161b22` | Sidebar, cards, table headers |
| `--border` | `#30363d` | Dividers, card/input borders |
| `--text` | `#e6edf3` | Primary text |
| `--text-muted` | `#8b949e` | Secondary text, labels |
| `--accent` | `#3b82f6` | Links, primary buttons, focus rings |
| `--accent-hover` | `#2563eb` | Primary button hover |
| `--error` | `#f85149` | Error messages |
| `--success` | `#3fb950` | (reserved for future use, e.g. success toasts) |

## Layout

A new `Layout.jsx` component wraps every authenticated page (Projects,
Project Detail) with:

- **Top bar**: "jira" wordmark on the left, a "Log out" button on the
  right (new behavior — calls `clearToken()` and navigates to `/login`;
  didn't exist before this redesign).
- **Sidebar**: fixed left panel with a "Projects" link. Only one link in
  Phase 1 scope; structured so Phase 2 can add Board/Issues links later
  without restructuring.
- **Content area**: renders the active page's content (Projects list or
  Project Detail), unchanged in function, restyled to fit the dark theme
  (cards instead of bare lists, styled table).

`LoginPage` is NOT wrapped in this layout — it stays a standalone,
centered card on the plain dark background, since the user isn't
authenticated yet and has no sidebar destinations.

## Component Changes

- `index.css` — fully rewritten with the color tokens above, card/button/
  input/table styles matching the dark theme. No component library added.
- New `src/components/Layout.jsx` — the sidebar+topbar wrapper described
  above.
- `App.jsx` — `RequireAuth`-wrapped routes render inside `Layout`, `/login`
  route does not.
- `LoginPage.jsx` — restyled into a centered card with clearer pill-style
  tab switching between Login/Register; no change to its logic (still
  calls the same `login`/`register` functions from `api/identity.js`).
- `ProjectsPage.jsx`, `ProjectDetailPage.jsx` — restyled only (project
  list becomes cards, member table gets the dark theme's table styling).
  No changes to data fetching, state, or API calls.

## Out of Scope

- No new pages, no new API calls, no behavior changes beyond adding the
  logout button (a one-line addition: `clearToken()` + `navigate('/login')`
  in `Layout.jsx`).
- No component library (Mantine, Chakra, etc.) — plain CSS only, matching
  the project's existing "no component library" constraint from Phase 1's
  frontend spec.
- No light-mode toggle — dark mode is the only mode.
