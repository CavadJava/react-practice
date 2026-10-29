# Monitoring Platform Design

**Date:** 2026-10-29 (updated 2026-10-29)
**Domain:** monitoring.myteslahubs.com  
**Author:** cavadjava

---

## Overview

Admin-only web panel that runs at `monitoring.myteslahubs.com`. Provides a single place to view all projects deployed on the `157.180.73.79` server. Each project (e.g. `autopulse`) can have multiple **components** (backend, frontend, mobile-api, etc.) — each with its own systemd service, port, `.env` file, and deploy directory.

Per component: start/stop/restart, port status (open/closed), `.env` CRUD, file management. System-wide metrics (CPU, RAM, disk) shown on the dashboard.

Designed for one server today; architecture supports adding more servers later by deploying an agent on each.

---

## Architecture

```
monitoring.myteslahubs.com
        │  (HTTPS via Caddy)
   ┌────▼────────────────────┐
   │  React Frontend          │  admin panel SPA
   └────────────┬────────────┘
                │ REST / WebSocket
   ┌────────────▼────────────┐
   │  Go Backend API          │  auth, business logic, Postgres
   └────────────┬────────────┘
                │ localhost:AGENT_PORT
   ┌────────────▼────────────┐
   │  Go Agent                │  runs on 157.180.73.79
   └─────────────────────────┘
        │           │          │          │
   systemd     .env files   file I/O   /proc metrics
```

Backend and Agent run on the same server. Agent is **never exposed externally** — only `localhost` binding. Caddy terminates TLS and proxies to the backend.

---

## Components

### 1. Go Agent

Runs as a background process (systemd unit: `monitoring-agent.service`) on each managed server.

Responsibilities:
- Expose a local HTTP API (localhost only) for the backend to call
- Collect system metrics: CPU%, RAM used/total, disk used/total
- Execute systemd commands: `systemctl start/stop/restart/status <service>`
- Check port status: whether a given TCP port is listening (`ss -tlnp` or `/proc/net/tcp`)
- Read and write `.env` files: parse key=value, return as JSON, write back on update
- File operations: list directory, upload file, delete file
- Project auto-detection: scan configured root paths (e.g. `/home/deploy/`) for subdirectories containing `.env` or a known marker file

### 2. Go Backend API

Runs behind Caddy, exposes REST API at `/api/`.

Responsibilities:
- JWT auth via Platform Identity Service (port 8097) — admin role required
- Persist project registry and component registry in Postgres (`monitoring` schema)
- Merge auto-detected projects with manual registry entries
- Proxy requests to the agent
- Log all destructive operations (restart, env write, file upload) to an audit table

Endpoints (summary):
```
POST   /api/auth/login

GET    /api/projects                           list all projects
POST   /api/projects                           manually add project
PUT    /api/projects/:id                       update project metadata
DELETE /api/projects/:id                       remove project from registry

GET    /api/projects/:id/components            list components of a project
POST   /api/projects/:id/components            add component to project
PUT    /api/projects/:id/components/:cid       update component
DELETE /api/projects/:id/components/:cid       remove component

GET    /api/projects/:id/components/:cid/service/status
POST   /api/projects/:id/components/:cid/service/start
POST   /api/projects/:id/components/:cid/service/stop
POST   /api/projects/:id/components/:cid/service/restart
GET    /api/projects/:id/components/:cid/port  check if port is listening

GET    /api/projects/:id/components/:cid/env       list all key-value pairs
PUT    /api/projects/:id/components/:cid/env       update one key
POST   /api/projects/:id/components/:cid/env       add new key
DELETE /api/projects/:id/components/:cid/env       delete a key (key in body)

GET    /api/projects/:id/components/:cid/files     list files
POST   /api/projects/:id/components/:cid/files     upload file
DELETE /api/projects/:id/components/:cid/files     delete file (name in query)

GET    /api/metrics                system-wide CPU/RAM/disk (polled every 10s)
```

### 3. React Frontend

Single-page admin panel served at `monitoring.myteslahubs.com`.

Pages:
- **Dashboard** — system metrics (CPU/RAM/disk gauges, updated in real-time via polling)
- **Projects list** — all projects; each row shows component count and aggregate status
- **Project detail** — component cards listed vertically; each card is expandable with tabs:
  - *Service tab*: systemd status badge, port status (open/closed), start/stop/restart buttons
  - *Environment tab*: key-value table, inline edit, add row, delete row
  - *Files tab*: file list, upload button, delete
- **Add project** — manual form (project name)
- **Add/Edit component** — form: label (backend/frontend/etc.), service name, port, env path, deploy dir

Auth: login page → JWT stored in memory (not localStorage), refresh on tab reload.

---

## Project & Component Model

A **project** is a logical grouping (e.g. `autopulse`). A project has one or more **components**:

| Component label | Service | Port | .env | Deploy dir |
|---|---|---|---|---|
| backend | autopulse-backend.service | 8080 | /home/deploy/autopulse/backend/.env | /home/deploy/autopulse/backend |
| frontend | autopulse-frontend.service | 3000 | /home/deploy/autopulse/frontend/.env | /home/deploy/autopulse/frontend |
| mobile-api | — | — | /home/deploy/autopulse/mobile/.env | — |

All fields are optional — a component may have a service but no port (static files), or an env file but no service (mobile build config).

## Project Auto-Detection

Agent scans configured root directories (e.g. `/home/deploy/`, `/var/www/`) on startup and on-demand. A subdirectory is considered a project candidate if it contains a `.env` file. Each `.env`-containing subdirectory of a project dir is surfaced as a candidate component. Detected projects and components are returned to the backend; the Postgres registry takes precedence on conflicts. Admin can hide auto-detected entries.

---

## Database Schema (Postgres)

```sql
-- projects registry
CREATE TABLE monitoring.projects (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  hidden     BOOLEAN NOT NULL DEFAULT FALSE,
  source     TEXT NOT NULL DEFAULT 'manual',  -- 'manual' | 'auto'
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- components: each project has 1..N components
CREATE TABLE monitoring.components (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES monitoring.projects(id) ON DELETE CASCADE,
  label      TEXT NOT NULL,   -- e.g. 'backend', 'frontend', 'mobile-api'
  service    TEXT,            -- systemd unit name, e.g. 'autopulse-backend.service'
  port       INT,             -- TCP port to check, nullable
  env_path   TEXT,            -- absolute path to .env file, nullable
  deploy_dir TEXT,            -- absolute path for file ops, nullable
  hidden     BOOLEAN NOT NULL DEFAULT FALSE,
  source     TEXT NOT NULL DEFAULT 'manual',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- audit log (component-level)
CREATE TABLE monitoring.audit_log (
  id           BIGSERIAL PRIMARY KEY,
  project_id   UUID REFERENCES monitoring.projects(id) ON DELETE SET NULL,
  component_id UUID REFERENCES monitoring.components(id) ON DELETE SET NULL,
  action       TEXT NOT NULL,  -- 'restart', 'env_update', 'file_upload', 'file_delete', etc.
  detail       JSONB,
  performed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

Uses the shared `teslahubs` Postgres database, `monitoring` schema — matching the pattern of other services.

---

## Security

- Agent binds to `127.0.0.1` only — not reachable from outside the server
- All frontend-to-backend traffic over HTTPS (Caddy + Cloudflare)
- Auth: JWT from Platform Identity Service, admin role required for all endpoints
- `.env` values transmitted over HTTPS only; stored on disk as plain text (same as today)
- Every write operation (env change, file upload, service action) written to `monitoring.audit_log`
- Future: per-server agent tokens for multi-server setups

---

## Deployment

- **Agent**: systemd unit `monitoring-agent.service`, binary at `/usr/local/bin/monitoring-agent`, config at `/etc/monitoring-agent/config.yaml`
- **Backend**: systemd unit `monitoring-backend.service`, binary at `/usr/local/bin/monitoring-backend`
- **Frontend**: built React SPA, served by Caddy from `/var/www/monitoring/`
- **Caddy**: new block for `monitoring.myteslahubs.com` — reverse proxy to backend API, serve static for frontend
- **Postgres**: `monitoring` schema in existing `teslahubs` database

---

## Future Considerations

- Multi-server support: register additional servers, each with its own agent; backend routes requests to correct agent by server ID
- Auth changes: currently admin-only; can add roles later
- Real-time log streaming: `journalctl -f` output via WebSocket
- Metrics history: store periodic snapshots for trend graphs
