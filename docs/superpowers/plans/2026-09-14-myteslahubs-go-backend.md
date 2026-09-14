# MyTeslaHubs Go Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a new Go backend (`myteslahubs-backend`) that (1) stores contact/order submissions from the MyTeslaHubs Next.js site with category+product context, and (2) serves charging-station data from Postgres instead of a hardcoded frontend array — then wire the existing `myteslahubs-web` Next.js app to both endpoints and deploy everything to the live server.

**Architecture:** A standalone Go service (flat `main` package, mirroring `teslahubs.nav/backend`'s file layout: `main.go`, `config.go`, `migrations.go`, `http_helpers.go`, `handlers.go`, `store.go`) connecting via `pgx/v5` to the shared `teslahubs` Postgres database under a new `main-story` schema. One table, `main_story`, holds both order and station rows, disambiguated by a `category` column. No authentication — every endpoint is public, matching this host's convention for public marketing-site APIs (e.g. `map-api-backend`). The Next.js frontend gets two changes: `ContactForm` reads `category`/`product` from the URL query string and POSTs to `/api/orders`, and `ChargingMap` fetches its station list from `/api/stations` instead of a hardcoded array. Caddy splits `myteslahubs.com` traffic: `/api/*` goes to the new Go backend, everything else keeps going to the existing Next.js `reverse_proxy 127.0.0.1:3010`.

**Tech Stack:** Go 1.21+, `github.com/jackc/pgx/v5` (pgxpool), stdlib `net/http`. Frontend side: existing Next.js 16 App Router app (`myteslahubs-web`), no new frontend dependencies.

## Global Constraints

- Database: shared `teslahubs` Postgres instance on `157.180.73.79:5432`, existing role `teslahubs` (already has `Create role, Create DB` — this plan grants it schema-level rights, does not create a new role)
- Schema name: `main-story` (contains a hyphen — every SQL reference MUST double-quote it: `"main-story"`; the DSN's `search_path` value must also be quoted: `options=-csearch_path%3D%22main-story%22`)
- Table name: `main_story` (underscore, unquoted — only the schema name has the hyphen)
- Backend listens on `127.0.0.1:8099` only, never `0.0.0.0` (port 8090-8098 are all occupied by other services on this host, confirmed via `ss -ltn` on 2026-09-14)
- No authentication on any endpoint in this plan
- All user-facing/DB string content stays in Azerbaijani exactly as it already exists in the frontend — do not translate or invent new copy
- The systemd service name is `myteslahubs-backend.service`; the deploy directory on the server is `/opt/myteslahubs-backend`
- Never commit real database credentials to git — the `.env` file lives only on the server (mode 600) and is `.gitignore`d in the backend repo

---

### Task 1: Scaffold the Go backend module and config loading

**Files:**
- Create: `/Users/frontend/workspace/me-github/myteslahubs-backend/go.mod`
- Create: `/Users/frontend/workspace/me-github/myteslahubs-backend/config.go`
- Create: `/Users/frontend/workspace/me-github/myteslahubs-backend/.gitignore`
- Create: `/Users/frontend/workspace/me-github/myteslahubs-backend/.env.example`

**Interfaces:**
- Produces: `Config` struct with fields `Port string`, `DatabaseURL string`; `loadConfig() (Config, error)` reads `PORT` (default `"8099"`) and `DATABASE_URL` (required, error if empty) from environment variables

- [ ] **Step 1: Create the project directory and initialize the Go module**

```bash
mkdir -p /Users/frontend/workspace/me-github/myteslahubs-backend
cd /Users/frontend/workspace/me-github/myteslahubs-backend
go mod init myteslahubs-backend
```

- [ ] **Step 2: Write `.gitignore`**

```
.env
myteslahubs-backend
*.log
```

- [ ] **Step 3: Write `.env.example`**

```bash
PORT=8099
DATABASE_URL=postgres://teslahubs:REPLACE_WITH_REAL_PASSWORD@127.0.0.1:5432/teslahubs?sslmode=disable&options=-csearch_path%3D%22main-story%22
```

- [ ] **Step 4: Write `config.go`**

```go
package main

import (
	"fmt"
	"os"
)

// Config is read entirely from environment variables — same convention as
// teslahubs-nav-backend's config.go, so the systemd unit's Environment=
// lines (or an EnvironmentFile= pointing at .env) are the single source of
// truth for deployed values, never a config file synced separately from
// the code.
type Config struct {
	Port        string
	DatabaseURL string
}

func loadConfig() (Config, error) {
	cfg := Config{
		Port:        getEnvDefault("PORT", "8099"),
		DatabaseURL: os.Getenv("DATABASE_URL"),
	}

	if cfg.DatabaseURL == "" {
		return cfg, fmt.Errorf("DATABASE_URL is required")
	}

	return cfg, nil
}

func getEnvDefault(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
```

- [ ] **Step 5: Install pgx**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-backend
go get github.com/jackc/pgx/v5
```

- [ ] **Step 6: Verify the module builds (no main() yet, so build the package only)**

```bash
go vet ./...
```

Expected: no output, exit code 0.

- [ ] **Step 7: Init git and commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-backend
git init
git add -A
git commit -m "chore: scaffold Go module and config loading"
```

---

### Task 2: Migrations — schema, table, and station seed data

**Files:**
- Create: `/Users/frontend/workspace/me-github/myteslahubs-backend/migrations.go`

**Interfaces:**
- Consumes: nothing from other tasks
- Produces: `runMigrations(ctx context.Context, pool *pgxpool.Pool) error`, imported by `main.go` in Task 4

- [ ] **Step 1: Write `migrations.go`**

```go
package main

import (
	"context"
	"fmt"
	"log"

	"github.com/jackc/pgx/v5/pgxpool"
)

// migration is applied in order, once, tracked in schema_migrations — same
// pattern as teslahubs-nav-backend's migrations.go. Applying migrations
// from Go on every startup (not a manual `psql -f` step) keeps the
// tracking table and the actual schema in sync automatically.
type migration struct {
	id  string
	sql string
}

var migrations = []migration{
	{
		id: "0001_create_schema_and_main_story",
		sql: `
			CREATE TABLE "main-story".main_story (
				id SERIAL PRIMARY KEY,
				category TEXT NOT NULL,
				name TEXT,
				contact TEXT,
				message TEXT,
				product_name TEXT,
				station_name TEXT,
				station_address TEXT,
				lat DOUBLE PRECISION,
				lng DOUBLE PRECISION,
				created_at TIMESTAMPTZ NOT NULL DEFAULT now()
			);

			CREATE INDEX main_story_category_idx ON "main-story".main_story (category);
		`,
	},
	{
		// Seeds the 4 charging stations that are currently hardcoded in
		// the frontend's ChargingMap.jsx (see the design spec at
		// docs/superpowers/specs/2026-09-14-myteslahubs-go-backend-design.md
		// in the react-practice repo) so GET /api/stations returns the
		// exact same 4 stations the site already shows, with no visible
		// change to site visitors on the day this ships.
		id: "0002_seed_stations",
		sql: `
			INSERT INTO "main-story".main_story (category, station_name, station_address, lat, lng) VALUES
				('station', 'Park Hill Residence - 2', 'Sakinlər üçün — 60 kW', 40.38147, 49.89005),
				('station', 'Mida 1 Hövsan', 'Bakı, Hövsan', 40.3802, 50.07285),
				('station', 'AC - Tofiq Bəhramov', 'Bakı', 40.39643, 49.85116),
				('station', 'M2 - MİDA Yasamal', 'Bakı, Yasamal r.', 40.3729325, 49.7991204);
		`,
	},
}

func runMigrations(ctx context.Context, pool *pgxpool.Pool) error {
	// The "main-story" schema must exist before anything else in this
	// function runs — the connection's search_path (set via the
	// DATABASE_URL's options=-csearch_path=... param, see .env.example)
	// resolves to "main-story", but an unqualified CREATE TABLE (like
	// schema_migrations right below) has nowhere to go if that schema
	// doesn't exist yet on a brand-new database. This bootstrap step is
	// idempotent and kept separate from the schema_migrations tracking
	// table itself, since the tracking table can't record its own
	// prerequisite.
	if _, err := pool.Exec(ctx, `CREATE SCHEMA IF NOT EXISTS "main-story";`); err != nil {
		return fmt.Errorf("creating main-story schema: %w", err)
	}

	_, err := pool.Exec(ctx, `
		CREATE TABLE IF NOT EXISTS schema_migrations (
			id TEXT PRIMARY KEY,
			applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
		);
	`)
	if err != nil {
		return fmt.Errorf("creating schema_migrations table: %w", err)
	}

	for _, m := range migrations {
		var alreadyApplied bool
		err := pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE id = $1)`, m.id).Scan(&alreadyApplied)
		if err != nil {
			return fmt.Errorf("checking migration %s: %w", m.id, err)
		}
		if alreadyApplied {
			continue
		}

		tx, err := pool.Begin(ctx)
		if err != nil {
			return fmt.Errorf("beginning transaction for migration %s: %w", m.id, err)
		}

		if _, err := tx.Exec(ctx, m.sql); err != nil {
			tx.Rollback(ctx)
			return fmt.Errorf("applying migration %s: %w", m.id, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO schema_migrations (id) VALUES ($1)`, m.id); err != nil {
			tx.Rollback(ctx)
			return fmt.Errorf("recording migration %s: %w", m.id, err)
		}
		if err := tx.Commit(ctx); err != nil {
			return fmt.Errorf("committing migration %s: %w", m.id, err)
		}

		log.Printf("applied migration: %s", m.id)
	}

	return nil
}
```

**Note on the `schema_migrations` table itself:** it is created in whatever schema the connection's `search_path` resolves to — since the `.env`'s `DATABASE_URL` sets `options=-csearch_path%3D%22main-story%22`, both `schema_migrations` and `main_story` end up living in the `main-story` schema. This matches teslahubs-nav-backend's approach of letting `search_path` determine placement rather than schema-qualifying every single statement. On a brand-new database that schema doesn't exist yet, so `runMigrations` creates it explicitly as its very first step (see the `CREATE SCHEMA IF NOT EXISTS` call above) before creating `schema_migrations` — this was a real bug found during local end-to-end testing (Postgres refused an unqualified `CREATE TABLE` with "no schema has been selected to create in" against a fresh database) and fixed in the actual implementation.

- [ ] **Step 2: Verify the file compiles**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-backend
go build ./...
```

Expected: fails with an "unused" or "no main" style error is NOT expected yet since there's no `main()` — instead expect a `go build` output of nothing if it's building as a library, OR run `go vet ./...` instead, which is the correct check at this stage (no main() exists until Task 4).

```bash
go vet ./...
```

Expected: no output, exit code 0.

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: add migrations for main-story schema, main_story table, and station seed data"
```

---

### Task 3: Store layer and HTTP helpers

**Files:**
- Create: `/Users/frontend/workspace/me-github/myteslahubs-backend/store.go`
- Create: `/Users/frontend/workspace/me-github/myteslahubs-backend/http_helpers.go`

**Interfaces:**
- Consumes: nothing from other tasks (uses `pgxpool.Pool` directly)
- Produces:
  - `type Order struct { Category, Name, Contact, Message, ProductName string }`
  - `type Station struct { ID int; StationName, StationAddress string; Lat, Lng float64 }`
  - `newStore(pool *pgxpool.Pool) *Store`
  - `(s *Store) CreateOrder(ctx context.Context, o Order) (int, error)` — returns the new row's `id`
  - `(s *Store) ListStations(ctx context.Context) ([]Station, error)`
  - `writeJSON(w http.ResponseWriter, status int, body any)`
  - `writeError(w http.ResponseWriter, status int, message string)`
  - `withCORS(next http.HandlerFunc) http.HandlerFunc`
- Consumed by: Task 4 (`handlers.go`, `main.go`)

- [ ] **Step 1: Write `store.go`**

```go
package main

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Order is one row from the "order-*" categories in main_story — the
// fields the frontend's ContactForm submits. StationName/StationAddress/
// Lat/Lng are irrelevant for orders and left as NULL in the DB (see
// migrations.go's main_story table — every column is nullable except id/
// category/created_at, since a single table holds both orders and
// stations, disambiguated by category).
type Order struct {
	Category    string
	Name        string
	Contact     string
	Message     string
	ProductName string
}

// Station is one row from the "station" category in main_story.
type Station struct {
	ID             int
	StationName    string
	StationAddress string
	Lat            float64
	Lng            float64
}

type Store struct {
	pool *pgxpool.Pool
}

func newStore(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool}
}

func (s *Store) CreateOrder(ctx context.Context, o Order) (int, error) {
	var id int
	err := s.pool.QueryRow(ctx, `
		INSERT INTO main_story (category, name, contact, message, product_name)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id
	`, o.Category, o.Name, o.Contact, o.Message, o.ProductName).Scan(&id)
	return id, err
}

func (s *Store) ListStations(ctx context.Context) ([]Station, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, station_name, station_address, lat, lng
		FROM main_story
		WHERE category = 'station'
		ORDER BY id
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var stations []Station
	for rows.Next() {
		var st Station
		if err := rows.Scan(&st.ID, &st.StationName, &st.StationAddress, &st.Lat, &st.Lng); err != nil {
			return nil, err
		}
		stations = append(stations, st)
	}
	return stations, rows.Err()
}
```

Note: queries here do NOT schema-qualify `main_story` (no `"main-story".` prefix) — this relies on the connection's `search_path` (set in the `DATABASE_URL`, see `.env.example` from Task 1) already pointing at `"main-story"`. This matches how `store.go`'s migrations.go counterpart in Task 2 lets `search_path` place the table.

- [ ] **Step 2: Write `http_helpers.go`**

```go
package main

import (
	"encoding/json"
	"log"
	"net/http"
)

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		log.Printf("writeJSON encode error: %v", err)
	}
}

type errorResponse struct {
	Error string `json:"error"`
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, errorResponse{Error: message})
}

// withCORS lets the frontend call this API — this backend is reached via
// Caddy's same-origin /api/* path split (see the design spec's Deploy
// section), so cross-origin requests are not expected in production, but
// this is kept wide-open (matching teslahubs-nav-backend's withCORS) so
// local frontend dev (Next.js on localhost:3000, this backend on
// localhost:8099 — two different origins) works without extra config.
func withCORS(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next(w, r)
	}
}
```

- [ ] **Step 3: Verify compilation**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-backend
go vet ./...
```

Expected: no output, exit code 0.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: add Store layer (orders, stations) and HTTP helpers"
```

---

### Task 4: HTTP handlers and main.go wiring

**Files:**
- Create: `/Users/frontend/workspace/me-github/myteslahubs-backend/handlers.go`
- Create: `/Users/frontend/workspace/me-github/myteslahubs-backend/main.go`

**Interfaces:**
- Consumes: `Config`/`loadConfig` (Task 1), `runMigrations` (Task 2), `Store`/`newStore`/`Order`/`Station`/`writeJSON`/`writeError`/`withCORS` (Task 3)
- Produces: a runnable `main()` that starts an HTTP server on `127.0.0.1:<PORT>` with routes `POST /api/orders` and `GET /api/stations`

- [ ] **Step 1: Write `handlers.go`**

```go
package main

import (
	"encoding/json"
	"net/http"
)

// validOrderCategories are the only accepted values for an order's
// category — one per site section that has a "Sifariş Ver" CTA, plus
// order-elaqe as the default for a plain /elaqe visit with no query
// params (see the design spec's POST /api/orders section).
var validOrderCategories = map[string]bool{
	"order-magaza":    true,
	"order-xidmet":    true,
	"order-it-heller": true,
	"order-sarj":      true,
	"order-elaqe":     true,
}

type createOrderRequest struct {
	Category    string `json:"category"`
	Name        string `json:"name"`
	Contact     string `json:"contact"`
	Message     string `json:"message"`
	ProductName string `json:"productName"`
}

type createOrderResponse struct {
	ID int `json:"id"`
}

type orderHandlers struct {
	store *Store
}

func (h *orderHandlers) create(w http.ResponseWriter, r *http.Request) {
	var req createOrderRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return
	}

	if req.Category == "" {
		req.Category = "order-elaqe"
	}
	if !validOrderCategories[req.Category] {
		writeError(w, http.StatusBadRequest, "Unknown category.")
		return
	}
	if req.Name == "" || req.Contact == "" {
		writeError(w, http.StatusBadRequest, "name and contact are required.")
		return
	}

	id, err := h.store.CreateOrder(r.Context(), Order{
		Category:    req.Category,
		Name:        req.Name,
		Contact:     req.Contact,
		Message:     req.Message,
		ProductName: req.ProductName,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not save order.")
		return
	}

	writeJSON(w, http.StatusCreated, createOrderResponse{ID: id})
}

type stationResponse struct {
	ID             int     `json:"id"`
	StationName    string  `json:"stationName"`
	StationAddress string  `json:"stationAddress"`
	Lat            float64 `json:"lat"`
	Lng            float64 `json:"lng"`
}

type stationHandlers struct {
	store *Store
}

func (h *stationHandlers) list(w http.ResponseWriter, r *http.Request) {
	stations, err := h.store.ListStations(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load stations.")
		return
	}

	out := make([]stationResponse, 0, len(stations))
	for _, st := range stations {
		out = append(out, stationResponse{
			ID:             st.ID,
			StationName:    st.StationName,
			StationAddress: st.StationAddress,
			Lat:            st.Lat,
			Lng:            st.Lng,
		})
	}

	writeJSON(w, http.StatusOK, out)
}
```

- [ ] **Step 2: Write `main.go`**

```go
package main

import (
	"context"
	"log"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	cfg, err := loadConfig()
	if err != nil {
		log.Fatalf("config error: %v", err)
	}

	ctx := context.Background()

	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("connecting to postgres: %v", err)
	}
	defer pool.Close()

	if err := runMigrations(ctx, pool); err != nil {
		log.Fatalf("running migrations: %v", err)
	}

	store := newStore(pool)
	orderH := &orderHandlers{store: store}
	stationH := &stationHandlers{store: store}

	mux := http.NewServeMux()
	mux.HandleFunc("/api/orders", withCORS(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
			return
		}
		orderH.create(w, r)
	}))
	mux.HandleFunc("/api/stations", withCORS(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
			return
		}
		stationH.list(w, r)
	}))

	log.Printf("myteslahubs-backend listening on 127.0.0.1:%s", cfg.Port)
	if err := http.ListenAndServe("127.0.0.1:"+cfg.Port, mux); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
```

- [ ] **Step 3: Build the binary**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-backend
go build -o myteslahubs-backend .
```

Expected: builds with no errors, produces a `myteslahubs-backend` binary in the current directory.

- [ ] **Step 4: Run it against a local Postgres to verify end-to-end (requires a local Postgres with a `teslahubs` database — if none exists locally, create one for this test)**

```bash
createdb teslahubs 2>/dev/null || true
PORT=8099 DATABASE_URL='postgres://localhost:5432/teslahubs?sslmode=disable&options=-csearch_path%3D%22main-story%22' ./myteslahubs-backend &
sleep 1

curl -s -X POST http://127.0.0.1:8099/api/orders \
  -H "Content-Type: application/json" \
  -d '{"category":"order-magaza","name":"Test User","contact":"test@example.com","message":"test message","productName":"Gemini Advanced"}'
echo

curl -s http://127.0.0.1:8099/api/stations
echo

kill %1
```

Expected: the POST returns `{"id":1}` (or similar), the GET returns a JSON array of exactly 4 stations including `"Park Hill Residence - 2"`.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: add HTTP handlers and main.go wiring for /api/orders and /api/stations"
```

---

### Task 5: Frontend — ContactForm reads category/product from URL and posts to the backend

**Files:**
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/app/components/ContactForm.jsx`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/app/components/ContactForm.module.css`

**Interfaces:**
- Consumes: `POST /api/orders` (Task 4) — request body `{category, name, contact, message, productName}`, response `{id}` on success or `{error}` on failure
- Produces: `ContactForm` component behavior unchanged for callers (still `<ContactForm />`, no new props) — it now reads `?category=` and `?product=` from the current URL via `next/navigation`'s `useSearchParams`

- [ ] **Step 1: Replace `app/components/ContactForm.jsx` in full**

```jsx
"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import styles from "./ContactForm.module.css";

export default function ContactForm() {
  const searchParams = useSearchParams();
  const category = searchParams.get("category") || "order-elaqe";
  const product = searchParams.get("product") || "";

  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          name,
          contact,
          message,
          productName: product,
        }),
      });

      if (!response.ok) {
        setError("Mesaj göndərilmədi. Zəhmət olmasa yenidən cəhd edin.");
        return;
      }

      setSubmitted(true);
      setName("");
      setContact("");
      setMessage("");
    } catch {
      setError("Mesaj göndərilmədi. İnternet bağlantınızı yoxlayın.");
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      {product && (
        <div className={styles.productNotice}>{product} üçün sifariş</div>
      )}
      {submitted && (
        <div className={styles.confirmation}>
          Mesajınız göndərildi. Komandamız ən qısa müddətdə sizinlə əlaqə saxlayacaq.
        </div>
      )}
      {error && <div className={styles.errorNotice}>{error}</div>}
      <label htmlFor="contact-name">Ad Soyad</label>
      <input
        id="contact-name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Adınız"
      />
      <label htmlFor="contact-info">Email / Telefon</label>
      <input
        id="contact-info"
        value={contact}
        onChange={(event) => setContact(event.target.value)}
        placeholder="Əlaqə məlumatı"
      />
      <label htmlFor="contact-message">Mesajınız</label>
      <textarea
        id="contact-message"
        rows={4}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        placeholder="Qısa təsvir yazın..."
      />
      <button className="btn-primary" type="submit">
        Göndər
      </button>
    </form>
  );
}
```

- [ ] **Step 2: Add the two new CSS classes to `app/components/ContactForm.module.css`** (append, don't remove existing rules)

```css
.productNotice {
  background: var(--bg-soft);
  color: var(--ink);
  padding: 10px 14px;
  border-radius: 8px;
  font-size: .85rem;
  font-weight: 600;
  margin-bottom: 16px;
  border: 1px solid var(--line);
}

.errorNotice {
  background: #fdeaea;
  color: #a11c1c;
  padding: 14px 18px;
  border-radius: 8px;
  font-size: .9rem;
  font-weight: 600;
  margin-bottom: 16px;
}
```

- [ ] **Step 3: `useSearchParams` requires the page tree to have a Suspense boundary in Next.js App Router when the page itself is a Server Component. Check whether `/elaqe` and `/it-heller` (the two pages rendering `ContactForm`) need a `<Suspense>` wrapper**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run build
```

If the build fails with an error mentioning `useSearchParams() should be wrapped in a suspense boundary`, wrap `<ContactForm />` in both `app/elaqe/page.js` and `app/it-heller/page.js` like this:

```jsx
import { Suspense } from "react";
// ...
<Suspense fallback={null}>
  <ContactForm />
</Suspense>
```

- [ ] **Step 4: Run the dev server and manually verify**

```bash
npm run dev
```

Visit `http://localhost:3000/elaqe?category=order-magaza&product=Gemini%20Advanced` — confirm a notice box reading "Gemini Advanced üçün sifariş" appears above the form. Visit plain `http://localhost:3000/elaqe` (no query params) — confirm no notice box appears. Fill in the form and submit on the plain `/elaqe` page — since the Go backend isn't running yet, expect the red error notice ("Mesaj göndərilmədi...") to appear, NOT a silent success. This confirms the fetch call is real and wired correctly (it will start succeeding once Task 8 wires up Caddy in production, or once you run the Go backend locally on port 8099 with a proxy — full end-to-end local testing happens in Task 7).

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add -A
git commit -m "feat: ContactForm reads category/product from URL and posts to /api/orders"
```

---

### Task 6: Frontend — wire every "Sifariş Ver" CTA to pass category and product

**Files:**
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/app/magaza/page.js`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/app/xidmet/page.js`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/app/it-heller/page.js`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/app/sarj-menteqeleri/page.js`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/app/page.js` (Home)

**Interfaces:**
- Consumes: nothing new — just changes existing `href="/elaqe"` values to `href="/elaqe?category=...&product=..."`
- Produces: no change to any component's props/exports — this task only edits link targets

- [ ] **Step 1: In `app/magaza/page.js`, change each product's "Sifariş Ver" button to carry category+product**

Find this line (it appears once, inside the `.map` over `visibleProducts`):

```jsx
                    <a className={styles.buyButton} href="/elaqe">
                      Sifariş Ver
                    </a>
```

Replace with (uses the existing `product.name` from the `PRODUCTS` array already in this file — do NOT use `product.category`, which is the display filter category like "AI Alətləri"; the DB category must always be the literal string `order-magaza` for every product on this page, regardless of which filter category it displays under):

```jsx
                    <a
                      className={styles.buyButton}
                      href={`/elaqe?category=order-magaza&product=${encodeURIComponent(product.name)}`}
                    >
                      Sifariş Ver
                    </a>
```

- [ ] **Step 2: In `app/xidmet/page.js`, update the `PageHero`'s CTA**

Find:
```jsx
        ctaLabel="Servis Sifariş Et"
        ctaHref="/elaqe"
```
Replace with:
```jsx
        ctaLabel="Servis Sifariş Et"
        ctaHref="/elaqe?category=order-xidmet"
```

Also find the CTA band near the bottom of the same file:
```jsx
          <a className="btn-primary" href="/elaqe">
            İndi Sifariş Ver
          </a>
```
Replace with:
```jsx
          <a className="btn-primary" href="/elaqe?category=order-xidmet">
            İndi Sifariş Ver
          </a>
```

- [ ] **Step 3: In `app/it-heller/page.js`, update the `PageHero`'s CTA**

Find:
```jsx
        ctaLabel="Layihəni Müzakirə Et"
        ctaHref="/elaqe"
```
Replace with:
```jsx
        ctaLabel="Layihəni Müzakirə Et"
        ctaHref="/elaqe?category=order-it-heller"
```

- [ ] **Step 4: In `app/sarj-menteqeleri/page.js`, update the `PageHero`'s CTA and the CTA band**

Find:
```jsx
        ctaLabel="Layihə Sifariş Et"
        ctaHref="/elaqe"
```
Replace with:
```jsx
        ctaLabel="Layihə Sifariş Et"
        ctaHref="/elaqe?category=order-sarj"
```

Also find:
```jsx
          <a className="btn-primary" href="/elaqe">
            İndi Sifariş Ver
          </a>
```
Replace with:
```jsx
          <a className="btn-primary" href="/elaqe?category=order-sarj">
            İndi Sifariş Ver
          </a>
```

- [ ] **Step 5: `app/page.js` (Home) — leave the hero's "Bizimlə Əlaqə" button and the closing CTA band's button pointing at plain `/elaqe` (no category)**

These two links represent a general "get in touch," not an order tied to a specific section, so they correctly fall back to `order-elaqe` server-side (Task 4's `createOrderRequest` defaulting logic) with no query param needed. No change required in this file — this step exists only to make explicit that skipping Home is intentional, not an oversight.

- [ ] **Step 6: Verify the IT Həllər page's own "Layihəni Müzakirə Et" CTA is the only order-it-heller entry point — but IT Həllər ALSO embeds `<ContactForm />` directly on the page** (see the existing `app/it-heller/page.js`). Confirm that a visitor arriving at `/it-heller` and filling the embedded form directly (never having clicked a query-param link) still submits with `category=order-elaqe` by default (from `ContactForm`'s own fallback in Task 5), not `order-it-heller` — this is expected/acceptable per the design spec, since the spec only requires the explicit CTA buttons to carry category, not every possible path to the form. No code change needed here — this step is a verification note, not an edit.

- [ ] **Step 7: Run the dev server and click through every CTA**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run dev
```

Visit `/magaza`, click any product's "Sifariş Ver" — confirm the URL bar shows `/elaqe?category=order-magaza&product=<that%20product's%20name>` and the ContactForm shows the "... üçün sifariş" notice with the correct product name. Repeat for `/xidmet` (both the hero button and the bottom CTA band button), `/it-heller`, and `/sarj-menteqeleri` (both buttons) — confirm each lands on `/elaqe` with the correct `category` value in the URL (no `product` param for these four, since they're not tied to a specific line item).

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat: wire every Sifariş Ver CTA to pass category and product to /elaqe"
```

---

### Task 7: Frontend — ChargingMap fetches stations from the backend

**Files:**
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/app/sarj-menteqeleri/xerite/ChargingMap.jsx`

**Interfaces:**
- Consumes: `GET /api/stations` (Task 4) — response `[{id, stationName, stationAddress, lat, lng}, ...]`
- Produces: no change to `ChargingMap`'s own export (still `export default function ChargingMap()`, no props) — internal data source changes from a hardcoded array to a fetched one

- [ ] **Step 1: Replace `app/sarj-menteqeleri/xerite/ChargingMap.jsx` in full**

```jsx
"use client";

import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import styles from "./ChargingMap.module.css";

// Leaflet's default marker icon paths resolve relative to the current
// route under bundlers like Webpack/Turbopack, causing 404s. Point them
// at copies served from /public instead.
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "/leaflet/marker-icon-2x.png",
  iconUrl: "/leaflet/marker-icon.png",
  shadowUrl: "/leaflet/marker-shadow.png",
});

const BAKU_CENTER = [40.3841, 49.8894];

function FocusOnStation({ station }) {
  const map = useMap();
  useEffect(() => {
    if (station) {
      map.setView([station.lat, station.lng], 15);
    }
  }, [map, station]);
  return null;
}

export default function ChargingMap() {
  const [stations, setStations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetch("/api/stations")
      .then((response) => {
        if (!response.ok) throw new Error("bad response");
        return response.json();
      })
      .then((data) => {
        if (cancelled) return;
        setStations(data);
        if (data.length > 0) {
          setActiveId(data[0].id);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const activeStation = stations.find((s) => s.id === activeId);

  if (loadError) {
    return (
      <p>Şarj stansiyaları siyahısı yüklənə bilmədi. Zəhmət olmasa səhifəni yeniləyin.</p>
    );
  }

  return (
    <div className={styles.layout}>
      <div className={styles.stationList}>
        {stations.map((station) => (
          <button
            type="button"
            key={station.id}
            className={
              station.id === activeId
                ? `${styles.stationItem} ${styles.stationItemActive}`
                : styles.stationItem
            }
            onClick={() => setActiveId(station.id)}
          >
            <h4>
              <i className="fa-solid fa-charging-station"></i> {station.stationName}
            </h4>
            <p>{station.stationAddress}</p>
            <span className={styles.badge}>Aktiv</span>
          </button>
        ))}
      </div>
      <div className={styles.mapFrame}>
        <MapContainer
          center={BAKU_CENTER}
          zoom={12}
          style={{ height: "100%", width: "100%" }}
        >
          <TileLayer
            url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
            attribution="&copy; OpenStreetMap &copy; CARTO"
            subdomains="abcd"
            maxZoom={19}
          />
          {stations.map((station) => (
            <Marker key={station.id} position={[station.lat, station.lng]}>
              <Popup>{station.stationName}</Popup>
            </Marker>
          ))}
          <FocusOnStation station={activeStation} />
        </MapContainer>
      </div>
    </div>
  );
}
```

Note: this also fixes the pre-existing `FocusOnStation` anti-pattern (calling `map.setView` directly in the render body instead of inside a `useEffect`) that was flagged in this project's final review — folded into this task since the component is being rewritten anyway.

- [ ] **Step 2: Verify locally end-to-end (requires both the Go backend AND the Next.js dev server running, with a way for the frontend to reach the backend)**

Start the Go backend locally (from Task 4's Step 4 setup, reuse the same local Postgres):
```bash
cd /Users/frontend/workspace/me-github/myteslahubs-backend
PORT=8099 DATABASE_URL='postgres://localhost:5432/teslahubs?sslmode=disable&options=-csearch_path%3D%22main-story%22' ./myteslahubs-backend &
```

Add a temporary rewrite so the Next.js dev server proxies `/api/*` to the local Go backend (mirrors what Caddy does in production) — add this to `myteslahubs-web/next.config.mjs` (create the file if it doesn't exist, or add the `rewrites` key to the existing config object):

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://127.0.0.1:8099/api/:path*",
      },
    ];
  },
};

export default nextConfig;
```

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run dev
```

Visit `http://localhost:3000/sarj-menteqeleri/xerite` — confirm the same 4 stations appear as before (now fetched from the API, not hardcoded), clicking a station still re-centers the map and opens its marker's popup.

Also re-test Task 5/6's contact form flow now that the backend is actually reachable: visit `/elaqe`, submit the form, confirm the GREEN confirmation message appears (not the red error) and check the database directly:
```bash
psql postgresql://localhost:5432/teslahubs -c 'SELECT id, category, name, contact, product_name, created_at FROM "main-story".main_story WHERE category LIKE '"'"'order-%'"'"' ORDER BY created_at DESC LIMIT 5;'
```
Expected: your test submission appears as the most recent row.

- [ ] **Step 3: Commit both the ChargingMap change and the next.config.mjs rewrite (the rewrite is dev-only convenience but harmless/inert in production since Caddy handles the real routing there — keep it in the repo)**

```bash
git add -A
git commit -m "feat: ChargingMap fetches stations from /api/stations; add dev-time API rewrite"
```

---

### Task 8: Server setup — Postgres schema privileges and systemd service

**Files:** none in either repo — this task operates directly on the production server via SSH

- [ ] **Step 1: Confirm the `teslahubs` role can create the new schema (it should already be able to — verify rather than blindly grant)**

The confirmed `\l` output shows `teslahubs=CTc/teslahubs` on the `teslahubs` database — the `C` flag means the `teslahubs` role already has CREATE privilege at the database level, which is exactly what's needed to run `CREATE SCHEMA "main-story"` (Task 2's migration 0001). No explicit grant should be needed. Verify this assumption before running the real migration, so a permissions problem surfaces here rather than mid-deploy in Task 8's Step 7:

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 \
  "sudo -u postgres psql -d teslahubs -c \"SET ROLE teslahubs; CREATE SCHEMA IF NOT EXISTS \\\"main-story-permcheck\\\"; DROP SCHEMA \\\"main-story-permcheck\\\";\""
```

Expected: no permission-denied error. If this fails with "permission denied for database teslahubs", grant explicitly before continuing:
```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 \
  "sudo -u postgres psql -d teslahubs -c 'GRANT CREATE ON DATABASE teslahubs TO teslahubs;'"
```

- [ ] **Step 2: Retrieve or reset the `teslahubs` role's password** (no cached password exists in this session's memory — check with the user first whether a password is already known, e.g. in a local `.env` for another `teslahubs`-DB-using project, before resetting)

If a password must be reset:
```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 \
  "sudo -u postgres psql -c \"ALTER ROLE teslahubs WITH PASSWORD 'GENERATE_A_STRONG_RANDOM_PASSWORD_HERE';\""
```

Record the real password ONLY in the server's `/opt/myteslahubs-backend/.env` (Step 5 below) — never in this repo, never in chat history beyond what's needed to type it once during setup.

- [ ] **Step 3: Create the deploy directory and a dedicated low-privilege system user**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 << 'EOF'
mkdir -p /opt/myteslahubs-backend
id -u myteslahubs-backend &>/dev/null || useradd --system --no-create-home --shell /usr/sbin/nologin myteslahubs-backend
chown myteslahubs-backend:myteslahubs-backend /opt/myteslahubs-backend
EOF
```

- [ ] **Step 4: Build the Go binary locally for Linux and copy it to the server**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-backend
GOOS=linux GOARCH=amd64 go build -o myteslahubs-backend .
scp -i ~/.ssh/youtube-remote-webrtc_ed25519 myteslahubs-backend root@157.180.73.79:/opt/myteslahubs-backend/myteslahubs-backend
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "chown myteslahubs-backend:myteslahubs-backend /opt/myteslahubs-backend/myteslahubs-backend && chmod 755 /opt/myteslahubs-backend/myteslahubs-backend"
```

- [ ] **Step 5: Write the real `.env` on the server (mode 600, using the real password from Step 2)**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 << 'EOF'
cat > /opt/myteslahubs-backend/.env << 'ENVEOF'
PORT=8099
DATABASE_URL=postgres://teslahubs:REPLACE_WITH_REAL_PASSWORD@127.0.0.1:5432/teslahubs?sslmode=disable&options=-csearch_path%3D%22main-story%22
ENVEOF
chown myteslahubs-backend:myteslahubs-backend /opt/myteslahubs-backend/.env
chmod 600 /opt/myteslahubs-backend/.env
EOF
```

Replace `REPLACE_WITH_REAL_PASSWORD` with the actual password from Step 2 before running — do not leave the placeholder in the real file.

- [ ] **Step 6: Create the systemd unit**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 << 'EOF'
cat > /etc/systemd/system/myteslahubs-backend.service << 'UNITEOF'
[Unit]
Description=MyTeslaHubs Go backend (orders + stations API)
After=network.target postgresql.service

[Service]
Type=simple
WorkingDirectory=/opt/myteslahubs-backend
EnvironmentFile=/opt/myteslahubs-backend/.env
ExecStart=/opt/myteslahubs-backend/myteslahubs-backend
Restart=on-failure
RestartSec=5
User=myteslahubs-backend

[Install]
WantedBy=multi-user.target
UNITEOF
systemctl daemon-reload
systemctl enable myteslahubs-backend
systemctl start myteslahubs-backend
sleep 2
systemctl status myteslahubs-backend --no-pager | head -15
EOF
```

Expected: `Active: active (running)`.

- [ ] **Step 7: Verify the migration applied and the service responds locally on the server**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 << 'EOF'
curl -s http://127.0.0.1:8099/api/stations
echo
sudo -u postgres psql -d teslahubs -c 'SELECT category, station_name FROM "main-story".main_story WHERE category = '"'"'station'"'"';'
EOF
```

Expected: the curl returns a JSON array of 4 stations; the psql query shows 4 rows with the correct station names.

- [ ] **Step 8: No commit needed for this task (server-side operational steps only)** — but note the real password and any manual steps taken in a private, gitignored ops note if this project keeps one (do not add it to any file tracked by either repo's git).

---

### Task 9: Caddy path-split and production frontend deploy

**Files:** none in either repo — this task operates on the production server via SSH, plus a redeploy of the already-updated `myteslahubs-web` frontend

- [ ] **Step 1: Backup the current Caddyfile**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 \
  "cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-\$(date +%Y%m%d-%H%M%S)-myteslahubs-backend-api-split"
```

- [ ] **Step 2: Edit the `myteslahubs.com` block to split `/api/*` to the new Go backend**

The current block (set up in a prior session) is:
```
myteslahubs.com {
	encode gzip

	reverse_proxy 127.0.0.1:3010

	log {
		output file /var/log/caddy/myteslahubs.com-access.log {
			mode 644
			roll_size 20mb
			roll_keep 10
		}
		format json
	}
}
```

Replace the body so `/api/*` goes to the Go backend and everything else keeps going to Next.js:
```
myteslahubs.com {
	encode gzip

	handle /api/* {
		reverse_proxy 127.0.0.1:8099
	}
	handle {
		reverse_proxy 127.0.0.1:3010
	}

	log {
		output file /var/log/caddy/myteslahubs.com-access.log {
			mode 644
			roll_size 20mb
			roll_keep 10
		}
		format json
	}
}
```

Apply this via SSH (use the same python3 in-place replace pattern used for the original apex migration, or edit with a heredoc + validate):

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 << 'EOF'
python3 << 'PYEOF'
with open('/etc/caddy/Caddyfile') as f:
    content = f.read()

old_block = '''myteslahubs.com {
	encode gzip

	reverse_proxy 127.0.0.1:3010

	log {
		output file /var/log/caddy/myteslahubs.com-access.log {
			mode 644
			roll_size 20mb
			roll_keep 10
		}
		format json
	}
}'''

new_block = '''myteslahubs.com {
	encode gzip

	handle /api/* {
		reverse_proxy 127.0.0.1:8099
	}
	handle {
		reverse_proxy 127.0.0.1:3010
	}

	log {
		output file /var/log/caddy/myteslahubs.com-access.log {
			mode 644
			roll_size 20mb
			roll_keep 10
		}
		format json
	}
}'''

assert old_block in content, 'old block not found verbatim — check current Caddyfile manually'
content = content.replace(old_block, new_block)

with open('/etc/caddy/Caddyfile', 'w') as f:
    f.write(content)

print('replaced OK')
PYEOF
EOF
```

- [ ] **Step 3: Validate and reload Caddy**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "caddy validate --config /etc/caddy/Caddyfile"
```

Expected: `Valid configuration`. Only proceed to reload if this succeeds.

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "systemctl reload caddy && sleep 2 && systemctl status caddy --no-pager | head -6"
```

Expected: `Active: active (running)`.

- [ ] **Step 4: Redeploy the updated Next.js frontend (Tasks 5-7 changed it) to the server**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
rsync -avz --exclude 'node_modules' --exclude '.git' --exclude '.next' \
  -e "ssh -i ~/.ssh/youtube-remote-webrtc_ed25519" \
  ./ root@157.180.73.79:/opt/myteslahubs-web/

ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 << 'EOF'
cd /opt/myteslahubs-web
npm install
npm run build
systemctl restart myteslahubs-web
sleep 2
systemctl status myteslahubs-web --no-pager | head -8
EOF
```

- [ ] **Step 5: Verify live, through Cloudflare, from outside**

```bash
curl -s -o /dev/null -w "Home: %{http_code}\n" https://myteslahubs.com/
curl -s -o /dev/null -w "Elaqe: %{http_code}\n" https://myteslahubs.com/elaqe
curl -s https://myteslahubs.com/api/stations
echo
curl -s -X POST https://myteslahubs.com/api/orders \
  -H "Content-Type: application/json" \
  -d '{"category":"order-magaza","name":"Live Verification","contact":"verify@example.com","message":"deploy check","productName":"Gemini Advanced"}'
echo
```

Expected: Home and Elaqe both `200`. The `/api/stations` call returns the 4-station JSON array. The `/api/orders` POST returns `{"id": <some number>}`.

- [ ] **Step 6: Confirm the order actually landed in the database**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 \
  "sudo -u postgres psql -d teslahubs -c 'SELECT id, category, name, product_name, created_at FROM \"main-story\".main_story WHERE category = '"'"'order-magaza'"'"' ORDER BY created_at DESC LIMIT 1;'"
```

Expected: one row showing `name = 'Live Verification'`, `product_name = 'Gemini Advanced'`.

- [ ] **Step 7: Visit the live site in a real browser and click through the full flow**

Visit `https://myteslahubs.com/magaza`, click any product's "Sifariş Ver", confirm the `/elaqe` page shows the correct product notice, submit the form, confirm the green success message appears (not a red error). Visit `https://myteslahubs.com/sarj-menteqeleri/xerite` and confirm the 4 stations still render and are clickable exactly as before.

- [ ] **Step 8: No git commit for this task** — it is a deploy/ops task with no repo file changes beyond what Tasks 5-7 already committed. If the Caddy edit or any server-side config needs a record, note it in whichever local ops-tracking file this project already uses (e.g. `my-servers` cache in `react-practice`, if the user maintains one) — do not commit secrets there.
