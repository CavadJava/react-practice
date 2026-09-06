# Vault Admin Panel — Design Spec

Date: 2026-09-07
Repo: new standalone GitHub repo `vault` (code lives there, not in react-practice)
Deploy target: `vault.myteslahubs.com` on the 157.180.73.79 server (Cloudflare-fronted; raw IP never exposed publicly)

## Purpose

A self-hosted admin panel for storing company-scoped credentials and secrets: database
connection details, email/Gmail/Google-auth/Tesla logins, server/environment files, and
QR code images. Single admin user, encrypted at rest.

## Architecture

- **Frontend**: React (Vite), single admin SPA.
- **Backend**: Go (chi or Gin router), REST JSON API.
- **Database**: PostgreSQL. Schema TBD-at-plan-time whether it's its own DB or a dedicated
  schema on the shared `teslahubs` Postgres instance (matching the esound/teslahubs-nav
  pattern already in use on that server).
- **Encryption**: AES-256-GCM for all secret string fields and the env-file blob. Key
  supplied via `.env` (`VAULT_ENCRYPTION_KEY`), never committed, never stored in DB.
- **Auth**: Single hardcoded admin account (username + bcrypt password hash in `.env`).
  Login issues an HttpOnly, Secure session cookie backed by a server-side session store
  (DB-backed `sessions` table is fine given single-user scale). All `/api/*` routes except
  `/api/login` require a valid session; unauthenticated requests get 401.
- **Deployment**: systemd service running the Go binary, Caddy reverse-proxying
  `vault.myteslahubs.com` to it and serving the built React static assets, Cloudflare in
  front (Origin CA cert pattern already used by other subdomains on this server).

## Data model

```
companies
  id            uuid/serial PK
  name          text
  created_at    timestamptz

credentials
  id            uuid/serial PK
  company_id    FK -> companies.id
  type          enum: database | gmail | email | google_auth | tesla | server_env | qr
  label         text                 -- user-facing name for this credential entry
  payload       jsonb (encrypted)    -- shape depends on type, see below
  created_at    timestamptz
  updated_at    timestamptz

sessions
  id            text PK (session token)
  created_at    timestamptz
  expires_at    timestamptz
```

Payload shape per `type` (encrypted as a whole before storing in `payload`, decrypted
only when explicitly revealed):

- `database`: `{ db_type: postgres|cassandra|oracle, host, port, db_name, schema, username, password }`
- `gmail` / `email` / `google_auth` / `tesla`: `{ username_or_email, password, notes? }`
- `server_env`: `{ server_name, environment, env_file_contents }` (env_file_contents is a text blob)
- `qr`: `{ image_base64, mime_type }` (PNG stored as base64 inside the encrypted payload)

Encryption is applied to the serialized JSON payload as one unit per credential row —
simpler than field-by-field encryption and sufficient since the whole payload is
sensitive for every type.

## API surface (high level)

- `POST /api/login`, `POST /api/logout`
- `GET/POST /api/companies`, `PUT/DELETE /api/companies/:id`
- `GET /api/companies/:id/credentials` — list, payload NOT decrypted (masked/omitted)
- `POST /api/companies/:id/credentials` — create (payload encrypted server-side)
- `PUT/DELETE /api/credentials/:id`
- `POST /api/credentials/:id/reveal` — decrypts and returns the payload once, for the
  reveal/copy action; not included in any list response

## Frontend

- Login page (username/password form).
- Dashboard: companies list → expand into a company's credentials grouped by type.
- Add/edit forms per credential type, with QR type supporting drag-and-drop or
  paste-from-clipboard image upload (converted to base64 client-side before POST).
- Secret fields masked (••••) by default; a reveal button calls the `/reveal` endpoint
  on demand, plus a copy-to-clipboard button. Revealed values re-mask after navigating
  away or a short timeout.

## Error handling

- Wrong login credentials → 401 with generic "invalid credentials" (no user enumeration).
- Expired/invalid session → 401, frontend redirects to login.
- Decryption failure (e.g. key mismatch) → 500, logged server-side, generic error to client.
- Validation errors (missing required fields per type) → 400 with field-level messages.

## Testing

- Go: unit tests for the encrypt/decrypt round-trip, and handler tests for auth
  middleware (rejects missing/expired session) and CRUD endpoints.
- React: component tests for the type-specific credential forms; manual click-through
  for login → create company → add each credential type → reveal/copy flow.

## Out of scope (YAGNI for this pass)

- Multi-user accounts, roles/permissions.
- Password rotation reminders, audit log of who viewed what.
- Automatic deploy pipeline (CI/CD) — initial deploy is manual per the AutoPulse/esound pattern.
