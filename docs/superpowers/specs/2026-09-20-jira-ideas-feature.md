# jira Ideas Feature — Design Spec

**Date:** 2026-09-20
**Status:** Approved
**Repo:** `me-github/jira` (both `backend-go`/`backend-java` and `frontend`)

## Purpose

Let any logged-in jira user submit free-form ideas/suggestions, and let
admins (identity-service `system_role` of `admin` or `superadmin`) review
all submitted ideas and change their status. This is a general idea
inbox, not scoped to feedback about jira itself, and not tied to any
specific project.

## Data Model

New table, shared by both backends (same Postgres database/schema as
`projects`/`project_members`):

```sql
CREATE TABLE ideas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'accepted', 'rejected')),
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ideas_created_by ON ideas(created_by);
```

`created_by` stores the identity-service `user_id` (a plain string, same
convention as `projects.created_by` and `project_members.user_id`).

## Authorization

Uses the JWT's existing `system_role` claim — no new lookup, no new
concept. Both backends already decode this claim (`Claims.SystemRole` in
Go, `Claims.systemRole()` in Java) for their own JWT verification;
`system_role == "admin"` or `system_role == "superadmin"` means admin
access for this feature. This is a platform-wide role from
identity-service, distinct from jira's own per-project
`project_members.role` (admin/member) — the two must not be conflated.

## API Contract (both backends implement identically)

All endpoints require authentication (existing `RequireAuth` middleware).

### `POST /api/v1/ideas`
Any authenticated user. Request: `{"title": "string", "description": "string"}`.
Response 201: `{"id","title","description","status":"new","created_by","created_at","updated_at"}`.
400 if `title` or `description` is blank.

### `GET /api/v1/ideas`
- Caller with `system_role` in `{admin, superadmin}`: returns **all**
  ideas, newest first.
- Any other caller: returns only ideas where `created_by` matches their
  own `user_id`, newest first.
Response 200: array of the same shape as the POST response.

### `PATCH /api/v1/ideas/{id}/status`
Admin only (`system_role` in `{admin, superadmin}`) — any other caller
gets 403. Request: `{"status": "new"|"reviewing"|"accepted"|"rejected"}`.
Response 200: the updated idea. 400 if `status` isn't one of the four
values. 404 if the idea doesn't exist.

## Frontend

- New sidebar link: "💡 Ideas", added to `Layout.jsx` alongside the
  existing "Projects" link.
- New page `IdeasPage.jsx` at route `/ideas`, wrapped in the same
  `RequireAuth`/`Layout` chrome as the existing pages. Single page for
  both regular users and admins — no separate "admin panel" route, since
  the only admin-specific behavior is an extra status-change control per
  row, not a different data view or navigation structure (YAGNI: a
  second route would duplicate the list-rendering logic for no real
  benefit).
- Layout: a submission form (title + description) at the top, then a
  list of ideas below (as cards, matching the existing `.card` styling
  from the design-system work), each showing title, description, status
  badge, submitter, and — only if the caller is an admin (determined
  client-side from the JWT's `system_role` claim, same
  decode-the-token-locally approach already used for `getCurrentUserId()`)
  — a status dropdown to change it inline.
- A non-admin sees only their own ideas and no status-change control,
  matching what the backend already filters/permits — the frontend
  doesn't need its own separate admin check beyond reading `system_role`
  to decide whether to render the dropdown; the backend is the actual
  authority (a non-admin's PATCH attempt would 403 regardless of what the
  frontend shows).

## Scope

- No comments/replies on ideas.
- No voting/upvoting.
- No categories/tags.
- No email notifications on status change.
- No pagination — Phase 1 scope, matches the existing `projects`/`ideas`
  list endpoints' current lack of pagination; can be added later if
  volume warrants it.
