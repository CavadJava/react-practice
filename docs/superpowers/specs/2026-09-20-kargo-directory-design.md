# Kargo Directory — Design Spec

**Date:** 2026-09-20
**Status:** Approved

## Purpose

A React Native mobile app where a user can register/log in and browse a catalog
of cargo/shipping companies operating in Azerbaijan — a directory, not a
tracking or booking platform. Users search the catalog by name and view a
company's contact details.

## Scope

- User registration and login
- Browsable/searchable catalog of cargo companies
- Company detail view (name, logo, description, phone, email, website)

Out of scope for this iteration:
- Shipment tracking / order booking
- In-app admin panel for managing companies (companies are seeded manually)
- Pricing/tariff comparison

## Repository Structure

New standalone monorepo: `kargo-directory` (GitHub, under CavadJava),
checked out locally at `workspace/me-github/kargo-directory`.

```
kargo-directory/
├── backend/   Go + Postgres REST API (read-only company directory)
└── app/       React Native app (bare CLI, not Expo)
```

## Backend (`/backend`)

- Go service, own Postgres database `kargo_directory`.
- Single table `companies`:
  - `id` (uuid, pk)
  - `name` (text)
  - `logo_url` (text, nullable)
  - `description` (text, nullable)
  - `phone` (text, nullable)
  - `email` (text, nullable)
  - `website` (text, nullable)
  - `created_at` (timestamptz)
- Endpoints (all public, no auth on this service):
  - `GET /companies` — list all companies
  - `GET /companies?search=<query>` — case-insensitive name filter
  - `GET /companies/:id` — single company detail
- No write endpoints in this iteration. Companies are added via a seed
  script / direct DB insert run manually by the developer.
- Deploy target: 157.180.73.79, new port (pick one not already in use —
  check `my-servers` cache first), systemd service, Caddy reverse proxy.
  Public hostname (subdomain under myteslahubs.com, or sslip.io as a
  fallback) to be decided at deploy time.

## Auth

Authentication is **not** implemented in this app's own backend. It goes
through the existing Teslahubs-wide `platform-identity-service`
(157.180.73.79:8097):

- Register: `POST /physical/registration` (same shape as auto-parts' flow)
- Login: `POST /physical/login`
- "KargoDirectory" is registered as a new Product in platform-identity-service,
  subscription-gated the same way ESound and AutoParts are.
- The RN app stores the returned JWT in `AsyncStorage` and attaches it as a
  bearer token on requests (even though the directory API itself doesn't
  currently require it — kept for forward compatibility, e.g. if
  write/admin endpoints are added later).

## RN App (`/app`, bare React Native CLI)

Screens:
1. **Login** — email/phone + password, calls platform-identity-service
2. **Register** — same fields as platform-identity-service's public
   self-service registration endpoint
3. **Catalog** — list of companies (logo + name + short description card),
   search bar at top filtering by name (calls backend's `?search=`)
4. **Company Detail** — full description, phone, email, website (tap-to-call
   / tap-to-open-website where applicable)
5. Logout action (clears stored JWT, returns to Login)

Catalog is login-gated: unauthenticated users only see Login/Register.

Tech choices:
- Bare React Native CLI (matches teslahubs-v1 pattern in this workspace)
- `AsyncStorage` for JWT persistence
- `fetch` for API calls, two base URLs: platform-identity-service and the
  kargo-directory backend

## Data Seeding

Initial DB is empty. A handful of real Azerbaijani cargo companies will be
added via a manual seed script after backend is deployed — specifics
(which companies, contact info) to be gathered separately, not part of this
spec.

## Testing / Verification

- Backend: basic endpoint tests (list, search, get-by-id, 404 case).
- RN app: manual smoke test only — this environment has no UI-tap
  automation (consistent with other RN projects in this workspace, e.g.
  teslahubs-v1).
