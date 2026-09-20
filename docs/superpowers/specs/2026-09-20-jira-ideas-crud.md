# jira Ideas Full CRUD — Design Spec

**Date:** 2026-09-20
**Status:** Approved
**Repo:** `me-github/jira` (both `backend-go`/`backend-java` and `frontend`)

## Purpose

The Ideas feature currently supports Create, Read (list), and a partial
Update (admin-only status change), but no full Update and no Delete.
Complete it into full CRUD: the idea's owner can edit its title/
description and delete it; an admin can also delete any idea
(moderation), in addition to the existing admin-only status change.

## Authorization Rules

- **Update (title/description):** owner only (`created_by ==
  caller.user_id`), regardless of the idea's current status. Not
  admin-overridable — an admin changes status, not content, per the
  existing feature's separation of concerns.
- **Delete:** owner OR admin (`system_role` in `{admin, superadmin}`).
  Admins need delete for moderation (spam/inappropriate content) even on
  ideas they didn't create.
- **Status change:** unchanged from the existing feature — admin only.

## API Contract (both backends implement identically)

### `PUT /api/v1/ideas/{id}`
Owner only. Request: `{"title": "string", "description": "string"}`.
Response 200: the full updated idea (same shape as the existing
POST/GET responses). 400 if either field is blank. 403 if the caller
isn't the owner. 404 if the idea doesn't exist.

### `DELETE /api/v1/ideas/{id}`
Owner or admin. Response 204. 403 if the caller is neither the owner nor
an admin. 404 if the idea doesn't exist.

## Frontend

`IdeasPage.jsx`'s existing idea cards gain, per card:

- **Edit button**, shown only when the caller is the idea's owner
  (`idea.created_by === getCurrentUserId()`). Clicking it swaps the
  card's static title/description into an inline edit form (reusing the
  same title/description input pattern as the submission form at the
  top of the page) with Save/Cancel. Save calls the new `updateIdea`
  API function; on success the card reverts to its static display with
  the new content.
- **Delete button**, shown when the caller is the owner OR an admin.
  Clicking it shows a confirmation prompt (a plain `window.confirm` is
  sufficient for this scope — no custom modal component exists yet in
  this codebase) before calling the new `deleteIdea` API function; on
  success the idea is removed from the list.

The existing admin-only status dropdown is unaffected by this change —
it continues to render independently of the new Edit/Delete controls
(an admin viewing someone else's idea sees the status dropdown and the
Delete button, but not Edit; the owner sees Edit and Delete but not the
status dropdown unless they're also an admin, matching the existing
pattern of showing controls a caller is actually authorized to use).

## Scope

- No edit history/audit trail.
- No "are you sure" custom modal — `window.confirm` for the delete
  confirmation, consistent with this being a small scope addition, not a
  new UI pattern investment.
- No bulk delete.

## Out of Scope

- No soft-delete/trash/undo — deletion is permanent, matching how
  `projects`/`project_members` deletion already works in this codebase
  (`DELETE /api/v1/projects/{id}/members/{userId}` is a hard delete with
  `ON DELETE CASCADE`, no recovery).
