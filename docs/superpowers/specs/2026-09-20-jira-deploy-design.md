# jira.myteslahubs.com Deploy — Design Spec

**Date:** 2026-09-20
**Status:** Approved
**Repo:** `me-github/jira` (deploy target: shared server `157.180.73.79`)

## Purpose

Deploy the `jira` Phase 1 stack (both backends + frontend) to
`jira.myteslahubs.com`, on the same shared server that hosts every other
`myteslahubs.com` project, following that host's established pattern
(Cloudflare-proxied domain, systemd services, Caddy reverse proxy).

## Domain & Server

- Domain: `jira.myteslahubs.com`, Cloudflare DNS A record → `157.180.73.79`,
  **Proxied** (orange cloud) — never DNS-only, per the host's standing
  UFW rule (ports 80/443 only accept traffic from Cloudflare's IP ranges).
- Server: `157.180.73.79` (`ubuntu-4gb-hel1-1`), same host as AutoPulse,
  AutoParts, teslahubs.nav, map-api, etc. — see
  `me-github/my-servers/myteslahubs-server.md` for the host's shared
  conventions (Caddy backup-before-edit, UFW/Cloudflare IP allowlist,
  the sslip.io fallback pattern).

## Backends — both live simultaneously

This is a two-implementation comparison project, so both backends run in
production, not just one:

- **Go backend** — systemd service `jira-backend-go`, binary at
  `/opt/jira-backend-go/`, listening on a loopback-only port chosen at
  deploy time (check `ss -tlnp` on the server for the next free port in
  this host's already-used range before picking one — see
  `my-servers/*.md` for ports already taken by other projects, e.g. 8090
  avtopulse, 8091 teslahubs-nav-backend, 8092 autoparts, 8093 map-api,
  8094/8096 map-api backing services).
- **Java backend** — systemd service `jira-backend-java`, running the
  Spring Boot fat jar at `/opt/jira-backend-java/`, its own separate
  loopback-only port.
- Both connect to the same Postgres database (see below) and the same
  `JWT_SECRET` value, set identically in both systemd unit files
  (Java's JJWT library requires ≥32 bytes; Go now validates the same
  minimum — see Phase 1's `config.Validate()`).

## Routing (Caddy)

Frontend is the default route; Go is the default API; Java is reachable
under a distinct subpath (per project's design decision on this):

```
jira.myteslahubs.com, jira.157.180.73.79.sslip.io {
    handle /java-api/* {
        uri strip_prefix /java-api
        reverse_proxy 127.0.0.1:<java-port>
    }
    handle /api/* {
        reverse_proxy 127.0.0.1:<go-port>
    }
    handle {
        root * /opt/jira-frontend/dist
        try_files {path} /index.html
        file_server
    }
}
```

The sslip.io fallback host is included per this server's established
pattern (DNS-independent access path), even though the primary access is
via the myteslahubs.com domain.

## Frontend

- **Static build, not a live dev server.** `npm run build` locally,
  `rsync` the `dist/` output to `/opt/jira-frontend/dist` on the server,
  served by Caddy's `file_server`. This repo's own host has a documented
  incident (`xerite.myteslahubs.com`) where running a Vite dev server live
  in production leaked full TypeScript source via `/src/*` — never repeat
  that pattern.
- Built with `VITE_API_BASE_URL=""` (empty/relative) so its `fetch` calls
  resolve against whatever origin serves the page — i.e. same-origin
  `/api/*`, which Caddy routes to the Go backend. This makes Go the
  frontend's effective default backend in production, matching the design
  decision above. There is no built-in UI way to switch the deployed
  frontend to talk to the Java backend instead — that remains a
  local-dev-only distinction (`dev:go`/`dev:java` scripts), except via
  manually hitting `/java-api/*` endpoints directly (e.g. with curl) for
  backend comparison purposes.
- No CORS changes needed for production (same-origin requests). The
  existing `localhost:5173` CORS allowance in both backends stays as-is
  for local development and is not widened for production, since
  production traffic never needs it.

## Database

- New Postgres database + role on the server's shared Postgres instance:
  `jira` database, `jira` role (matching the `autoparts`/`autoparts`,
  `esound`/`esound` naming convention already used on this host).
- Apply `db/migrations/001_init.sql` once, directly, before starting
  either backend service.
- Both systemd units point at this same database via their respective
  connection-string formats (Go: `DB_URL=postgres://jira:<password>@localhost:5432/jira?sslmode=disable`;
  Java: `DB_URL=jdbc:postgresql://localhost:5432/jira`, `DB_USER=jira`,
  `DB_PASSWORD=<password>`).

## Out of Scope

- Any real identity-service integration in production — the deployed app
  still uses the same JWT-paste login flow as local dev. Wiring `jira` as
  a real Product in `platform-identity-service` is a separate, later
  decision, not part of this deploy.
- TLS cert management — handled automatically by Caddy once the Cloudflare
  DNS record and Caddy site block are in place (matches every other
  project on this host).
- Load balancing / horizontal scaling / monitoring beyond what the host
  already has (systemd + journalctl, per existing convention).
