# Jira Clone — Design Spec

**Date:** 2026-09-19
**Status:** Approved (overall design + roadmap); Phase 1 to be detailed next
**Repo:** new repo at `me-github/jira` (not yet created on GitHub)

## Purpose

Learning/portfolio project: build a Jira-like issue tracker. The distinguishing
goal is not the product itself but running **two parallel, interchangeable
backend implementations** (Java/Spring Boot and Go) against the same API
contract and the same database, for comparison and practice. This is not a
production tool for real team use.

## Repo Structure

Monorepo:

```
jira/
  frontend/          React app
  backend-java/       Spring Boot implementation
  backend-go/         Go implementation
  docs/               shared docs, DB migrations, API contract
```

Both backends implement the identical API contract and read/write the same
Postgres schema, so their responses can be compared directly. Shared SQL
migration files live under `docs/` (or a `db/` folder) so schema never drifts
between the two backend implementations.

## Frontend ↔ Backend Wiring

Single React codebase. Backend selection happens via an `.env` variable
(`API_BASE_URL`) pointing at either the Java or the Go service. Since both
expose the same contract, the frontend code never changes based on which
backend is active. No runtime toggle in the UI — this is a build/dev-time
choice.

## Database

Postgres. Both backends connect to the **same database and schema** — not
separate databases. This is the point: identical data, two server
implementations, directly comparable behavior.

## Authentication & Identity

No auth is built in this project. Authentication is delegated entirely to
the existing **platform-identity-service** at `identity.myteslahubs.com`
(see [[platform-identity-service-deploy]]).

- `jira` registers as a new Product in platform-identity-service, the same
  way ESound and AutoParts did.
- Login/register/JWT issuance happens on identity-service; jira never
  implements its own login form logic beyond redirecting to it.
- Both jira backends (Java and Go) only **verify** the JWT issued by
  identity-service (shared verification logic per language, not a
  reimplementation of identity-service).

## Authorization / Roles

Distinct from authentication. Jira manages its **own** role system,
independent of identity-service:

- Roles are scoped per-project: `admin` / `member`.
- Role assignments are stored in jira's own Postgres schema (a
  project-membership table), not in identity-service.
- identity-service only answers "who is this user"; jira answers "what can
  this user do in this project."

## Roadmap (4 phases)

Each phase gets its own spec → plan → implementation cycle, and each phase
is implemented **twice** — once in `backend-java`, once in `backend-go` —
against the same contract.

- **Phase 1 — Foundation:** JWT verification middleware (calling
  identity-service), Project CRUD, project membership + role
  (admin/member) management.
- **Phase 2 — Issue & Board:** Issue CRUD, statuses (todo/in-progress/done),
  Kanban board with drag-and-drop.
- **Phase 3 — Hierarchy:** Epic → Story → Subtask parent/child
  relationships.
- **Phase 4 — Sprint & Tracking:** Sprint/backlog management, comments on
  issues, activity log.

Phase 1 is the next thing to design in detail (via writing-plans).

## Out of Scope (for now)

- Real-time updates / websockets
- Notifications
- Fine-grained permissions beyond admin/member
- Search/filtering (may be reconsidered when scoping Phase 4)
