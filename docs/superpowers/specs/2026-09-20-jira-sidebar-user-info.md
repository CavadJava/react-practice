# jira Sidebar User Info — Design Spec

**Date:** 2026-09-20
**Status:** Approved
**Repo:** `me-github/jira`, `frontend/` directory

## Purpose

The sidebar currently shows only a single "Projects" link and otherwise
looks empty. Add the logged-in user's name and email to the bottom of the
sidebar, fetched from `platform-identity-service`.

## Backend Endpoint

`GET {identity-base}/api/v1/users/{id}` on platform-identity-service
already supports this — its own doc comment states "Özünü, ya da
(superadmin olarsa) istənilən useri görə bilər" (a caller can fetch their
own user record with no special permission). Response shape:

```json
{
  "id": "string",
  "name": "string",
  "username": "string",
  "email": "string",
  "system_role": "string",
  "status": "string"
}
```

No backend changes needed — this is a pure frontend addition.

## Frontend Changes

- `src/api/identity.js` gains `getUser(userId)`: calls
  `GET /api/v1/users/{userId}` against `VITE_IDENTITY_BASE_URL`, with the
  caller's own JWT as a Bearer token (unlike `login`/`register`, which
  send no token since the caller isn't authenticated yet at that point).
- `Layout.jsx` extracts the caller's `user_id` from the stored JWT (same
  decode approach already used in `ProjectDetailPage.jsx`'s
  `currentUserId()` helper — this should be extracted into a shared
  utility rather than duplicated a third time) on mount, calls `getUser`,
  and renders the result at the bottom of the sidebar: name on one line,
  email below it in a smaller/muted style.
- Loading state: nothing shown until the fetch resolves (no flash of
  placeholder text) — the sidebar's existing content (Projects link)
  is unaffected either way.
- Error state: if the fetch fails (network issue, token expired, etc.),
  the sidebar silently shows nothing extra — this is a nice-to-have
  enhancement, not blocking functionality, so a failure here must never
  surface an error banner or break the rest of the page.

## Shared JWT-decode utility (housekeeping)

`ProjectDetailPage.jsx` already has a local `currentUserId()` function
that decodes the JWT payload. Extract this into `src/api/client.js`
(alongside `getToken`/`setToken`/`clearToken`, since it operates on the
same stored token) as an exported `getCurrentUserId()`, and have both
`ProjectDetailPage.jsx` and the new `Layout.jsx` code use it. This avoids
a third near-duplicate of the same decode logic.

## Scope

- No new pages, no navigation changes beyond the sidebar's new bottom
  section.
- No backend changes.
- Every existing test must keep passing; `ProjectDetailPage.test.jsx`'s
  behavior is unchanged (it already tests `currentUserId()`'s effects
  indirectly via the admin-form-visibility tests) — only the
  implementation moves, not the behavior.

## Out of Scope

- No avatar/profile picture.
- No "edit profile" or account-settings link from this sidebar section
  — display only.
- No caching of the fetched user info across page navigations (Phase 1
  scope keeps this simple — the sidebar persists across `/projects` and
  `/projects/:id` since `Layout` wraps both routes without unmounting
  between them under React Router's normal behavior, so in practice this
  fetch happens once per session unless the user does a full page reload,
  which is treated as an acceptable Phase 1 tradeoff, not a bug to fix
  here).
