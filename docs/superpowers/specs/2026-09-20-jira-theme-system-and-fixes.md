# jira Theme System + UX Fixes — Design Spec

**Date:** 2026-09-20
**Status:** Approved
**Repo:** `me-github/jira`, `frontend/` directory

## Purpose

Three related frontend improvements found during a debugging session:

1. Clarify the "project key already exists" error so users understand why
   it happens (the constraint is correct, the messaging wasn't).
2. Give an empty project list a clear "no projects yet" message instead of
   rendering nothing.
3. Add a real theme system (accent color + light/dark mode), replacing the
   single fixed dark-blue theme, matching the flexibility of AutoParts's
   `[data-theme='carvana']` pattern but generalized to more than one axis.

## Bug Investigation Summary

**Root cause of "project key already exists" confusion:** `projects.key`
has a database-level `UNIQUE` constraint that is global across all users
(not scoped per-user) — this matches real Jira's own behavior, where a
project key like `JIRA` is unique platform-wide because issue IDs
(`JIRA-123`) are built from it. `GET /api/v1/projects`, however, only
returns projects the caller is a *member* of. A user who registers a new
identity-service account (a fresh `user_id` every time, since register
always creates a new user) sees an empty list — even though other users'
projects exist and occupy the global key namespace. Attempting to reuse a
key already taken by another user's project fails with a technically
correct but confusing error, since the user has no way to see why a key
they've never used themselves is "already" taken.

**Decision:** Keep global key uniqueness (correct, matches real Jira,
avoids a data-model change that would complicate Phase 2's issue IDs).
Fix the messaging instead: make the error text explain the actual
situation, and make the empty-list case explicit so a new user doesn't
read the two facts (empty list + duplicate-key error) as contradictory or
as a bug.

## Fix 1: Clearer duplicate-key error message

`ProjectForm`'s consumer (`ProjectsPage`) currently surfaces the backend's
raw error message verbatim: `"project key already exists"`. Replace this
specific case with a clearer, user-facing message when the error is a 409
conflict on project creation: **"This key is already used by another
project (keys are unique across all of jira). Try a different key."**

This is a frontend-only change — detect the 409 status (already carried
on `ApiError.status`) and substitute this message when it's set, instead
of showing the raw backend string. Other error statuses continue to show
the backend's message as-is.

## Fix 2: Empty project list message

`ProjectsPage` currently renders an empty `<ul>` with no explanation when
the caller has zero projects. Add: **"You don't have any projects yet.
Create your first one above."**, shown only when loading has finished and
the list is empty (not shown during the initial fetch, and not shown
alongside an error).

## Feature: Theme system (accent color × light/dark mode)

A new `ThemeContext` (React Context + `localStorage` persistence) controls
two independent choices:

- **Accent color:** Blue (`#3b82f6`, current default), Green (`#10b981`),
  Purple (`#8b5cf6`), Orange (`#f59e0b`).
- **Mode:** Dark (current default), Light.

These combine via two HTML attributes on `<html>`: `data-accent="blue|green|purple|orange"`
and `data-theme="dark|light"`. CSS selectors like
`:root[data-accent="green"]` override just the accent tokens (`--accent`,
`--accent-strong`, `--accent-soft`, `--accent-medium`, `--accent-solidish`)
independent of mode; `:root[data-theme="light"]` overrides just the
surface/text tokens (`--bg-primary/secondary/elevated`, `--text-primary/
secondary/tertiary`, `--border`, shadow tint) independent of accent. This
keeps the override matrix additive (2 accent blocks + 1 light-mode block,
not 8 separate combinations) rather than combinatorial.

A new topbar control (in `Layout.jsx`) — a "🎨" button that opens a small
dropdown with four accent-color swatches (clickable colored circles) and
a Dark/Light toggle. Selecting either persists to `localStorage` and
updates the `<html>` attributes immediately (no page reload).

Light mode's token values follow the same structural relationships as
AutoParts's `carvana` theme (white/near-white surfaces, dark text, accent
kept vivid) — adapted to whichever accent color is currently active
rather than AutoParts's fixed blue.

## Scope

- No new pages, no backend changes (the 409/empty-list fixes are pure
  frontend error-handling and rendering logic; the theme system is pure
  frontend/CSS).
- Every existing test must keep passing unmodified or with minimal,
  clearly-justified updates (the empty-list test in
  `ProjectsPage.test.jsx` will need a new assertion, since that's exactly
  the behavior being added — this is an intentional, expected test change,
  not a break).

## Out of Scope

- No per-user project key scoping (rejected during brainstorming — matches
  real Jira's own global-key behavior, avoids complicating Phase 2 issue
  IDs).
- No additional accent colors beyond the four listed, no custom color
  picker.
- No system-preference (`prefers-color-scheme`) auto-detection for light/
  dark — the user picks explicitly via the dropdown, default is Dark to
  match what's already deployed.
