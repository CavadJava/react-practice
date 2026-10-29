# Monitoring Platform Design

**Date:** 2026-10-29  
**Domain:** monitoring.myteslahubs.com  
**Author:** cavadjava

---

## Overview

Admin-only web panel that runs at `monitoring.myteslahubs.com`. Provides a single place to view all projects deployed on the `157.180.73.79` server, manage their systemd services (start/stop/restart), read and edit `.env` files (key-value CRUD), upload files, and view live system metrics (CPU, RAM, disk).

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
- Read and write `.env` files: parse key=value, return as JSON, write back on update
- File operations: list directory, upload file, delete file
- Project auto-detection: scan configured root paths (e.g. `/home/deploy/`) for subdirectories containing `.env` or a known marker file

### 2. Go Backend API

Runs behind Caddy, exposes REST API at `/api/`.

Responsibilities:
- JWT auth via Platform Identity Service (port 8097) — admin role required
- Persist project registry in Postgres: project name, service name, env file path, deploy dir, hidden flag
- Merge auto-detected projects with manual registry entries
- Proxy requests to the agent
- Log all destructive operations (restart, env write, file upload) to an audit table

Endpoints (summary):
```
POST   /api/auth/login
GET    /api/projects               list all projects
POST   /api/projects               manually add project
PUT    /api/projects/:id           update project metadata
DELETE /api/projects/:id           remove from registry

GET    /api/projects/:id/service   get service status
POST   /api/projects/:id/service/start
POST   /api/projects/:id/service/stop
POST   /api/projects/:id/service/restart

GET    /api/projects/:id/env       list all key-value pairs
PUT    /api/projects/:id/env       update one key
POST   /api/projects/:id/env       add new key
DELETE /api/projects/:id/env/:key  delete a key

GET    /api/projects/:id/files     list files in deploy dir
POST   /api/projects/:id/files     upload file
DELETE /api/projects/:id/files/:name

GET    /api/metrics                system-wide CPU/RAM/disk (polled every 10s)
```

### 3. React Frontend

Single-page admin panel served at `monitoring.myteslahubs.com`.

Pages:
- **Dashboard** — system metrics (CPU/RAM/disk gauges, updated in real-time via polling)
- **Projects list** — all projects with service status badge (running/stopped/unknown)
- **Project detail** — tabs: Service, Environment, Files
  - *Service tab*: status, start/stop/restart buttons, last action log
  - *Environment tab*: key-value table, inline edit, add row, delete row
  - *Files tab*: file list, upload button, delete
- **Add project** — manual form (name, service name, env path, deploy dir)

Auth: login page → JWT stored in memory (not localStorage), refresh on tab reload.

---

## Project Auto-Detection

Agent scans configured root directories (e.g. `/home/deploy/`, `/var/www/`) on startup and on-demand. A subdirectory is considered a project candidate if it contains a `.env` file or a `*.service` symlink. Detected projects are returned to the backend; backend merges with the Postgres registry (manual entries take precedence on conflicts). Admin can hide auto-detected entries.

---

## Database Schema (Postgres)

```sql
-- projects registry
CREATE TABLE monitoring.projects (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  service     TEXT,           -- systemd unit name, e.g. "autopulse.service"
  env_path    TEXT,           -- absolute path to .env file
  deploy_dir  TEXT,           -- absolute path to deploy dir for file ops
  hidden      BOOLEAN DEFAULT FALSE,
  source      TEXT DEFAULT 'manual', -- 'manual' | 'auto'
  created_at  TIMESTAMPTZ DEFAULT now(),
  updated_at  TIMESTAMPTZ DEFAULT now()
);

-- audit log
CREATE TABLE monitoring.audit_log (
  id         BIGSERIAL PRIMARY KEY,
  project_id UUID REFERENCES monitoring.projects(id),
  action     TEXT NOT NULL,  -- 'restart', 'env_update', 'file_upload', etc.
  detail     JSONB,
  performed_at TIMESTAMPTZ DEFAULT now()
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
