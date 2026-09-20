# Kargo Directory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a React Native app where a user can register/log in (via platform-identity-service) and browse a searchable directory of cargo companies served by a small new Go backend.

**Architecture:** Two independently-runnable pieces in one monorepo. `backend/` is a Go + Postgres read-only REST API serving `companies`. `app/` is a bare React Native app that (a) talks directly to the existing `platform-identity-service` at `https://identity.myteslahubs.com/api/v1` for register/login, storing the returned JWT in AsyncStorage, and (b) talks to our own backend for the company catalog. The two backends are never proxied through each other.

**Tech Stack:** Go 1.22+ (`net/http` + `http.ServeMux`, `database/sql` + `lib/pq` or `pgx`), Postgres, React Native (bare CLI, TypeScript), `@react-native-async-storage/async-storage`, `@react-navigation/native` (stack navigator).

## Global Constraints

- Backend has no auth of its own — all endpoints in `backend/` are public GETs (per spec: "No write endpoints in this iteration").
- Auth goes exclusively through `platform-identity-service`; do not write any local password/JWT logic (per spec: "Authentication is not implemented in this app's own backend").
- Identity API base URL: `https://identity.myteslahubs.com/api/v1` (matches auto-parts' `identityclient.go` default), called directly from the RN app, no proxy.
- Login request body: `{ "identifier": string, "password": string }` → `POST {base}/auth/login`.
- Registration request body: `{ "name": string, "username": string, "email": string, "phone": string, "password": string }` → `POST {base}/products/{KARGO_DIRECTORY_PRODUCT_ID}/register`.
- Both responses share shape `{ "success": bool, "data": { "token": string, "expires_at": string }, "error"?: { "code": string, "message": string } }`. Conflict on register → `error.code === "conflict"`, disambiguate email vs username by substring-matching `error.message` for `"email"`.
- JWT persisted in `AsyncStorage` under a single key, attached as `Authorization: Bearer <token>` on future identity-service calls (forward compatibility only — our own backend doesn't require it yet).
- Companies table fields (exact names): `id` (uuid), `name` (text), `logo_url` (text, nullable), `description` (text, nullable), `phone` (text, nullable), `email` (text, nullable), `website` (text, nullable), `created_at` (timestamptz).
- No admin panel/write endpoints in this iteration — companies are inserted via a seed SQL script.

---

## Repo Setup

### Task 0: Create the monorepo skeleton

**Files:**
- Create: `README.md`
- Create: `.gitignore`
- Create: `backend/go.mod`
- Create: `app/` (RN project, scaffolded via CLI — see step 3)

**Interfaces:**
- Produces: repo root at `/Users/frontend/workspace/me-github/kargo-directory` with `backend/` and `app/` subfolders, git-initialized, first commit made.

- [ ] **Step 1: Create the directory and initialize git**

```bash
mkdir -p /Users/frontend/workspace/me-github/kargo-directory
cd /Users/frontend/workspace/me-github/kargo-directory
git init
```

- [ ] **Step 2: Write the root README**

Create `README.md`:

```markdown
# Kargo Directory

A directory of cargo/shipping companies. Users register/log in (via
Teslahubs' platform-identity-service) and browse a searchable catalog.

- `backend/` — Go + Postgres REST API serving the company catalog (read-only).
- `app/` — React Native app (bare CLI).

See `docs/` for the design spec and implementation plan (kept in the
react-practice repo: `docs/superpowers/specs/2026-09-20-kargo-directory-design.md`).
```

- [ ] **Step 3: Write the root .gitignore**

Create `.gitignore`:

```
# Go
backend/kargo-directory
backend/*.env

# Node / RN
app/node_modules/
app/ios/Pods/
app/ios/build/
app/android/build/
app/android/app/build/
app/.env
*.log
.DS_Store
```

- [ ] **Step 4: Commit the skeleton**

```bash
git add README.md .gitignore
git commit -m "chore: initialize kargo-directory monorepo"
```

---

## Backend

### Task 1: Go module + Postgres schema + config

**Files:**
- Create: `backend/go.mod`
- Create: `backend/internal/db/db.go`
- Create: `backend/internal/db/schema.sql`
- Create: `backend/.env.example`

**Interfaces:**
- Produces: `db.Connect(databaseURL string) (*sql.DB, error)` — opens and pings a Postgres connection.
- Produces: `schema.sql` — the `companies` table DDL, applied manually with `psql` (no migration framework needed for one table).

- [ ] **Step 1: Initialize the Go module**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go mod init github.com/cavadjava/kargo-directory-backend
```

- [ ] **Step 2: Add the Postgres driver dependency**

```bash
go get github.com/lib/pq@v1.10.9
```

- [ ] **Step 3: Write the schema file**

Create `backend/internal/db/schema.sql`:

```sql
CREATE TABLE IF NOT EXISTS companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    logo_url TEXT,
    description TEXT,
    phone TEXT,
    email TEXT,
    website TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_companies_name_lower ON companies (lower(name));
```

Note: `gen_random_uuid()` requires the `pgcrypto` extension. Add this line
above the `CREATE TABLE`:

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;
```

- [ ] **Step 4: Write the DB connection helper**

Create `backend/internal/db/db.go`:

```go
package db

import (
	"database/sql"
	"fmt"

	_ "github.com/lib/pq"
)

// Connect opens a Postgres connection pool using databaseURL (a standard
// postgres:// DSN) and verifies it with a Ping.
func Connect(databaseURL string) (*sql.DB, error) {
	conn, err := sql.Open("postgres", databaseURL)
	if err != nil {
		return nil, fmt.Errorf("opening db: %w", err)
	}
	if err := conn.Ping(); err != nil {
		return nil, fmt.Errorf("pinging db: %w", err)
	}
	return conn, nil
}
```

- [ ] **Step 5: Write the env example file**

Create `backend/.env.example`:

```
DATABASE_URL=postgres://kargo_directory:changeme@localhost:5432/kargo_directory?sslmode=disable
PORT=8098
```

- [ ] **Step 6: Verify the module builds**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go build ./...
```

Expected: no output, exit code 0 (there's no `main` yet, but `go build ./...`
on a package-only tree succeeds silently).

- [ ] **Step 7: Commit**

```bash
git add go.mod go.sum internal/db .env.example
git commit -m "feat(backend): add db connection helper and companies schema"
```

### Task 2: Company model + repository with tests

**Files:**
- Create: `backend/internal/company/company.go`
- Create: `backend/internal/company/repository.go`
- Test: `backend/internal/company/repository_test.go`

**Interfaces:**
- Consumes: `db.Connect` from Task 1 (test uses a real local Postgres instance — see Step 1).
- Produces:
  ```go
  type Company struct {
  	ID          string  `json:"id"`
  	Name        string  `json:"name"`
  	LogoURL     *string `json:"logo_url"`
  	Description *string `json:"description"`
  	Phone       *string `json:"phone"`
  	Email       *string `json:"email"`
  	Website     *string `json:"website"`
  	CreatedAt   string  `json:"created_at"`
  }

  type Repository struct{ db *sql.DB }
  func NewRepository(db *sql.DB) *Repository
  func (r *Repository) List(ctx context.Context, search string) ([]Company, error)
  func (r *Repository) GetByID(ctx context.Context, id string) (*Company, error) // nil, nil if not found
  ```

- [ ] **Step 1: Set up a local test database**

This test suite talks to a real Postgres (no mocking a single-table
repository). Create a local test DB once:

```bash
createdb kargo_directory_test
psql kargo_directory_test -c "CREATE EXTENSION IF NOT EXISTS pgcrypto;"
psql kargo_directory_test -f /Users/frontend/workspace/me-github/kargo-directory/backend/internal/db/schema.sql
```

Export the test DSN for this session:

```bash
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
```

- [ ] **Step 2: Write the model file**

Create `backend/internal/company/company.go`:

```go
package company

// Company is a single cargo company entry in the directory.
type Company struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	LogoURL     *string `json:"logo_url"`
	Description *string `json:"description"`
	Phone       *string `json:"phone"`
	Email       *string `json:"email"`
	Website     *string `json:"website"`
	CreatedAt   string  `json:"created_at"`
}
```

- [ ] **Step 3: Write the failing repository test**

Create `backend/internal/company/repository_test.go`:

```go
package company_test

import (
	"context"
	"database/sql"
	"os"
	"testing"

	_ "github.com/lib/pq"

	"github.com/cavadjava/kargo-directory-backend/internal/company"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("KARGO_DIRECTORY_TEST_DB")
	if dsn == "" {
		t.Skip("KARGO_DIRECTORY_TEST_DB not set, skipping repository tests")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatalf("opening test db: %v", err)
	}
	if _, err := conn.Exec("TRUNCATE companies"); err != nil {
		t.Fatalf("truncating companies: %v", err)
	}
	t.Cleanup(func() { conn.Close() })
	return conn
}

func insertCompany(t *testing.T, db *sql.DB, name string) string {
	t.Helper()
	var id string
	err := db.QueryRow(
		`INSERT INTO companies (name, description) VALUES ($1, $2) RETURNING id`,
		name, "test description",
	).Scan(&id)
	if err != nil {
		t.Fatalf("inserting company: %v", err)
	}
	return id
}

func TestList_ReturnsAllCompanies(t *testing.T) {
	db := testDB(t)
	insertCompany(t, db, "Bakı Kargo")
	insertCompany(t, db, "Express Logistics")

	repo := company.NewRepository(db)
	got, err := repo.List(context.Background(), "")
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(got) != 2 {
		t.Fatalf("expected 2 companies, got %d", len(got))
	}
}

func TestList_FiltersByCaseInsensitiveNameSubstring(t *testing.T) {
	db := testDB(t)
	insertCompany(t, db, "Bakı Kargo")
	insertCompany(t, db, "Express Logistics")

	repo := company.NewRepository(db)
	got, err := repo.List(context.Background(), "bakı")
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(got) != 1 || got[0].Name != "Bakı Kargo" {
		t.Fatalf("expected only Bakı Kargo, got %+v", got)
	}
}

func TestGetByID_ReturnsMatchingCompany(t *testing.T) {
	db := testDB(t)
	id := insertCompany(t, db, "Bakı Kargo")

	repo := company.NewRepository(db)
	got, err := repo.GetByID(context.Background(), id)
	if err != nil {
		t.Fatalf("GetByID returned error: %v", err)
	}
	if got == nil {
		t.Fatal("expected a company, got nil")
	}
	if got.Name != "Bakı Kargo" {
		t.Fatalf("expected name Bakı Kargo, got %s", got.Name)
	}
}

func TestGetByID_ReturnsNilWhenNotFound(t *testing.T) {
	db := testDB(t)

	repo := company.NewRepository(db)
	got, err := repo.GetByID(context.Background(), "00000000-0000-0000-0000-000000000000")
	if err != nil {
		t.Fatalf("GetByID returned error: %v", err)
	}
	if got != nil {
		t.Fatalf("expected nil for missing company, got %+v", got)
	}
}
```

- [ ] **Step 4: Run the tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/company/... -v
```

Expected: FAIL with `undefined: company.NewRepository` (repository.go doesn't exist yet).

- [ ] **Step 5: Write the repository implementation**

Create `backend/internal/company/repository.go`:

```go
package company

import (
	"context"
	"database/sql"
	"fmt"
)

// Repository provides read access to the companies table.
type Repository struct {
	db *sql.DB
}

// NewRepository builds a Repository backed by db.
func NewRepository(db *sql.DB) *Repository {
	return &Repository{db: db}
}

const companyColumns = `id, name, logo_url, description, phone, email, website, created_at`

func scanCompany(row interface{ Scan(...any) error }) (Company, error) {
	var c Company
	err := row.Scan(&c.ID, &c.Name, &c.LogoURL, &c.Description, &c.Phone, &c.Email, &c.Website, &c.CreatedAt)
	return c, err
}

// List returns all companies, optionally filtered by a case-insensitive
// substring match on name. An empty search returns every company.
func (r *Repository) List(ctx context.Context, search string) ([]Company, error) {
	query := fmt.Sprintf(`SELECT %s FROM companies WHERE ($1 = '' OR lower(name) LIKE '%%' || lower($1) || '%%') ORDER BY name`, companyColumns)
	rows, err := r.db.QueryContext(ctx, query, search)
	if err != nil {
		return nil, fmt.Errorf("querying companies: %w", err)
	}
	defer rows.Close()

	var companies []Company
	for rows.Next() {
		c, err := scanCompany(rows)
		if err != nil {
			return nil, fmt.Errorf("scanning company: %w", err)
		}
		companies = append(companies, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating companies: %w", err)
	}
	return companies, nil
}

// GetByID returns the company with the given id, or (nil, nil) if no such
// company exists.
func (r *Repository) GetByID(ctx context.Context, id string) (*Company, error) {
	query := fmt.Sprintf(`SELECT %s FROM companies WHERE id = $1`, companyColumns)
	row := r.db.QueryRowContext(ctx, query, id)
	c, err := scanCompany(row)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("querying company: %w", err)
	}
	return &c, nil
}
```

- [ ] **Step 6: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/company/... -v
```

Expected: all 4 tests PASS (or SKIP if `KARGO_DIRECTORY_TEST_DB` isn't set —
in that case, set it per Step 1 and re-run before moving on).

- [ ] **Step 7: Commit**

```bash
git add internal/company
git commit -m "feat(backend): add company model and repository"
```

### Task 3: HTTP handlers + server wiring

**Files:**
- Create: `backend/internal/company/handler.go`
- Test: `backend/internal/company/handler_test.go`
- Create: `backend/cmd/server/main.go`

**Interfaces:**
- Consumes: `company.Repository`, `company.Company` from Task 2.
- Produces:
  ```go
  func NewHandler(repo *Repository) http.Handler // mux with /companies and /companies/{id} routes registered
  ```
  Response envelope for both endpoints: `{"data": ...}` on success, `{"error": "message"}` with appropriate status on failure (400 for bad input, 404 for missing company, 500 for unexpected errors).

- [ ] **Step 1: Write the failing handler test**

Create `backend/internal/company/handler_test.go`:

```go
package company_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/cavadjava/kargo-directory-backend/internal/company"
)

func TestListCompanies_ReturnsSeededCompanies(t *testing.T) {
	db := testDB(t)
	insertCompany(t, db, "Bakı Kargo")
	insertCompany(t, db, "Express Logistics")

	handler := company.NewHandler(company.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/companies", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Data []company.Company `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decoding response: %v", err)
	}
	if len(body.Data) != 2 {
		t.Fatalf("expected 2 companies, got %d", len(body.Data))
	}
}

func TestListCompanies_SearchFiltersResults(t *testing.T) {
	db := testDB(t)
	insertCompany(t, db, "Bakı Kargo")
	insertCompany(t, db, "Express Logistics")

	handler := company.NewHandler(company.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/companies?search=express", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	var body struct {
		Data []company.Company `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &body)
	if len(body.Data) != 1 || body.Data[0].Name != "Express Logistics" {
		t.Fatalf("expected only Express Logistics, got %+v", body.Data)
	}
}

func TestGetCompany_ReturnsCompanyByID(t *testing.T) {
	db := testDB(t)
	id := insertCompany(t, db, "Bakı Kargo")

	handler := company.NewHandler(company.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/companies/"+id, nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Data company.Company `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &body)
	if body.Data.Name != "Bakı Kargo" {
		t.Fatalf("expected Bakı Kargo, got %+v", body.Data)
	}
}

func TestGetCompany_ReturnsNotFoundForMissingID(t *testing.T) {
	db := testDB(t)

	handler := company.NewHandler(company.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/companies/00000000-0000-0000-0000-000000000000", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d: %s", rec.Code, rec.Body.String())
	}
}
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/company/... -v
```

Expected: FAIL with `undefined: company.NewHandler`.

- [ ] **Step 3: Write the handler implementation**

Create `backend/internal/company/handler.go`:

```go
package company

import (
	"encoding/json"
	"net/http"
	"strings"
)

// NewHandler builds an http.Handler serving the company directory:
//   GET /companies          -> list all (or ?search=<name substring>)
//   GET /companies/{id}     -> single company by id
func NewHandler(repo *Repository) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /companies", func(w http.ResponseWriter, r *http.Request) {
		search := r.URL.Query().Get("search")
		companies, err := repo.List(r.Context(), search)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to list companies")
			return
		}
		if companies == nil {
			companies = []Company{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"data": companies})
	})

	mux.HandleFunc("GET /companies/{id}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		if strings.TrimSpace(id) == "" {
			writeError(w, http.StatusBadRequest, "missing company id")
			return
		}
		c, err := repo.GetByID(r.Context(), id)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to fetch company")
			return
		}
		if c == nil {
			writeError(w, http.StatusNotFound, "company not found")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"data": c})
	})

	return mux
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(body)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]any{"error": message})
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/company/... -v
```

Expected: all 8 tests (4 repository + 4 handler) PASS.

- [ ] **Step 5: Write the server entrypoint**

Create `backend/cmd/server/main.go`:

```go
package main

import (
	"log"
	"net/http"
	"os"

	"github.com/cavadjava/kargo-directory-backend/internal/company"
	"github.com/cavadjava/kargo-directory-backend/internal/db"
)

func main() {
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		log.Fatal("DATABASE_URL is required")
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8098"
	}

	conn, err := db.Connect(databaseURL)
	if err != nil {
		log.Fatalf("connecting to database: %v", err)
	}
	defer conn.Close()

	repo := company.NewRepository(conn)
	handler := company.NewHandler(repo)

	log.Printf("kargo-directory-backend listening on :%s", port)
	if err := http.ListenAndServe(":"+port, handler); err != nil {
		log.Fatal(err)
	}
}
```

- [ ] **Step 6: Verify the server builds and boots against the test DB**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go build ./...
DATABASE_URL="$KARGO_DIRECTORY_TEST_DB" PORT=8098 go run ./cmd/server &
sleep 1
curl -s http://localhost:8098/companies
kill %1
```

Expected: `curl` prints `{"data":[...]}` (whatever rows are currently in the
test DB from earlier tests — non-empty JSON, not a connection error).

- [ ] **Step 7: Commit**

```bash
git add internal/company/handler.go internal/company/handler_test.go cmd/server/main.go
git commit -m "feat(backend): add HTTP handlers and server entrypoint"
```

### Task 4: Seed script for real companies

**Files:**
- Create: `backend/scripts/seed.sql`

**Interfaces:**
- Consumes: `companies` table schema from Task 1.
- Produces: a manually-run SQL script — no code dependency for later tasks.

- [ ] **Step 1: Write a placeholder-free starter seed with a few well-known Azerbaijani cargo companies**

Create `backend/scripts/seed.sql`:

```sql
INSERT INTO companies (name, description, phone, email, website) VALUES
    ('Azerpost', 'Azərbaycanın milli poçt operatoru, ölkə daxili və beynəlxalq göndərişlər.', '+994125983434', NULL, 'https://azerpost.az'),
    ('Bakı Kuryer', 'Bakı daxili sürətli kuryer xidməti.', NULL, NULL, NULL),
    ('DHL Azerbaijan', 'Beynəlxalq ekspress çatdırılma xidməti.', '+994125983535', NULL, 'https://www.dhl.com/az-en/home.html')
ON CONFLICT DO NOTHING;
```

Note: this is a starting set to prove the pipeline end-to-end. The user
will supply the real, verified company list separately (contact details
gathered outside this plan) — re-run this script (or a revised version of
it) after deploy, per the design spec's "Data Seeding" section.

- [ ] **Step 2: Verify it applies cleanly against the test DB**

```bash
psql "$KARGO_DIRECTORY_TEST_DB" -f /Users/frontend/workspace/me-github/kargo-directory/backend/scripts/seed.sql
psql "$KARGO_DIRECTORY_TEST_DB" -c "SELECT name FROM companies;"
```

Expected: 3 rows printed (plus any left over from earlier test runs, which
is fine — `TRUNCATE` in `testDB()` only runs inside `go test`, not here).

- [ ] **Step 3: Commit**

```bash
git add scripts/seed.sql
git commit -m "feat(backend): add starter seed script for cargo companies"
```

---

## React Native App

### Task 5: Scaffold the RN project

**Files:**
- Create: `app/` (generated by RN CLI)

**Interfaces:**
- Produces: a runnable bare RN TypeScript project at `app/`, buildable for iOS and/or Android.

- [ ] **Step 1: Scaffold with the RN community CLI**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
npx @react-native-community/cli@latest init KargoDirectoryApp --directory app --package-name com.kargodirectory.app
```

- [ ] **Step 2: Install iOS pods (macOS only)**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app/ios
pod install
```

- [ ] **Step 3: Verify Metro starts and the default app builds**

Per project memory: Metro's default port 8081-8090 range is often busy in
this environment — start Metro explicitly on an open port rather than
relying on `run-ios`'s auto-launch.

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx react-native start --port 8189 &
sleep 3
npx react-native run-ios --port 8189
```

Expected: the default RN welcome screen boots in the simulator with no red
error screen. Stop Metro afterward: `kill %1`.

- [ ] **Step 4: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app
git commit -m "chore(app): scaffold bare React Native project"
```

### Task 6: Install navigation + storage dependencies

**Files:**
- Modify: `app/package.json`

**Interfaces:**
- Produces: `@react-navigation/native`, `@react-navigation/native-stack`, `react-native-screens`, `react-native-safe-area-context`, `@react-native-async-storage/async-storage` installed and linked.

- [ ] **Step 1: Install the packages**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npm install @react-navigation/native @react-navigation/native-stack react-native-screens react-native-safe-area-context @react-native-async-storage/async-storage
```

- [ ] **Step 2: Install iOS pods for the new native modules**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app/ios
pod install
```

- [ ] **Step 3: Verify the app still builds**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx react-native start --port 8189 &
sleep 3
npx react-native run-ios --port 8189
kill %1
```

Expected: still boots to the (unmodified) welcome screen, no build errors
from the new native modules.

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json ios/Podfile.lock
git commit -m "chore(app): add navigation and async-storage dependencies"
```

### Task 7: Auth API client with tests

**Files:**
- Create: `app/src/api/identityClient.ts`
- Test: `app/src/api/identityClient.test.ts`
- Create: `app/jest.config.js` (if not already present from RN scaffold — check first)

**Interfaces:**
- Produces:
  ```ts
  export const IDENTITY_API_BASE = 'https://identity.myteslahubs.com/api/v1';
  export const KARGO_DIRECTORY_PRODUCT_ID = '<placeholder-set-in-task-notes>';

  export class IdentityAuthError extends Error {}
  export class EmailTakenError extends Error {}
  export class UsernameTakenError extends Error {}

  export interface AuthTokenResult { token: string; expiresAt: string; }

  export async function login(identifier: string, password: string): Promise<AuthTokenResult>;
  export async function register(input: {
    name: string; username: string; email: string; phone: string; password: string;
  }): Promise<AuthTokenResult>;
  ```
- Consumes: global `fetch` (mocked in tests).

Note on `KARGO_DIRECTORY_PRODUCT_ID`: platform-identity-service requires a
registered Product UUID before `/products/{id}/register` will work. This
plan does not perform that server-side registration (it's an operational
step against a live service, not code). Before Task 9 (Register screen) is
exercised against the real server, run the registration step documented in
Task 10, Step 1, then replace the placeholder value in this file with the
real UUID it returns.

- [ ] **Step 1: Check whether RN's Jest preset is already configured**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
cat jest.config.js 2>/dev/null || cat package.json | grep -A5 '"jest"'
```

The RN CLI template ships a working `jest.config.js` with
`preset: 'react-native'` — if that's present, skip Step 2. (Project memory
notes a *different* project, teslahubs-v1, had a broken Jest setup from
being hand-modified; a fresh CLI scaffold should be fine out of the box.)

- [ ] **Step 2: (Only if missing) create jest.config.js**

```js
module.exports = {
  preset: 'react-native',
};
```

- [ ] **Step 3: Write the failing test**

Create `app/src/api/identityClient.test.ts`:

```ts
import { login, register, IdentityAuthError, EmailTakenError, UsernameTakenError } from './identityClient';

describe('login', () => {
  afterEach(() => {
    (global.fetch as jest.Mock).mockReset();
  });

  it('returns the token on success', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { token: 'abc123', expires_at: '2027-01-01T00:00:00Z' } }),
    });

    const result = await login('user@example.com', 'password123');

    expect(result).toEqual({ token: 'abc123', expiresAt: '2027-01-01T00:00:00Z' });
    expect(global.fetch).toHaveBeenCalledWith(
      'https://identity.myteslahubs.com/api/v1/auth/login',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'user@example.com', password: 'password123' }),
      })
    );
  });

  it('throws IdentityAuthError on failure', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ success: false }),
    });

    await expect(login('user@example.com', 'wrong')).rejects.toThrow(IdentityAuthError);
  });
});

describe('register', () => {
  afterEach(() => {
    (global.fetch as jest.Mock).mockReset();
  });

  const input = {
    name: 'Test User',
    username: 'testuser',
    email: 'test@example.com',
    phone: '',
    password: 'password123',
  };

  it('returns the token on success', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { token: 'xyz789', expires_at: '2027-01-01T00:00:00Z' } }),
    });

    const result = await register(input);

    expect(result).toEqual({ token: 'xyz789', expiresAt: '2027-01-01T00:00:00Z' });
  });

  it('throws EmailTakenError when the conflict message mentions email', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ success: false, error: { code: 'conflict', message: 'email already exists' } }),
    });

    await expect(register(input)).rejects.toThrow(EmailTakenError);
  });

  it('throws UsernameTakenError when the conflict message does not mention email', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ success: false, error: { code: 'conflict', message: 'username already exists' } }),
    });

    await expect(register(input)).rejects.toThrow(UsernameTakenError);
  });
});
```

- [ ] **Step 4: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/api/identityClient.test.ts
```

Expected: FAIL — `Cannot find module './identityClient'`.

- [ ] **Step 5: Write the implementation**

Create `app/src/api/identityClient.ts`:

```ts
export const IDENTITY_API_BASE = 'https://identity.myteslahubs.com/api/v1';

// Set after registering "KargoDirectory" as a Product in
// platform-identity-service (see docs/superpowers/plans/2026-09-20-kargo-directory.md,
// Task 10, Step 1).
export const KARGO_DIRECTORY_PRODUCT_ID = 'REPLACE_WITH_REAL_PRODUCT_ID';

export class IdentityAuthError extends Error {}
export class EmailTakenError extends Error {}
export class UsernameTakenError extends Error {}

export interface AuthTokenResult {
  token: string;
  expiresAt: string;
}

interface IdentityErrorBody {
  code?: string;
  message?: string;
}

interface IdentityResponseBody {
  success: boolean;
  data?: { token: string; expires_at: string };
  error?: IdentityErrorBody;
}

export async function login(identifier: string, password: string): Promise<AuthTokenResult> {
  const res = await fetch(`${IDENTITY_API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  const body: IdentityResponseBody = await res.json();

  if (!res.ok || !body.success || !body.data) {
    throw new IdentityAuthError('İstifadəçi adı və ya parol yanlışdır.');
  }
  return { token: body.data.token, expiresAt: body.data.expires_at };
}

export interface RegisterInput {
  name: string;
  username: string;
  email: string;
  phone: string;
  password: string;
}

export async function register(input: RegisterInput): Promise<AuthTokenResult> {
  const res = await fetch(`${IDENTITY_API_BASE}/products/${KARGO_DIRECTORY_PRODUCT_ID}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const body: IdentityResponseBody = await res.json();

  if (!res.ok || !body.success || !body.data) {
    if (body.error?.code === 'conflict') {
      if (body.error.message?.includes('email')) {
        throw new EmailTakenError('Bu e-poçt artıq istifadə olunur.');
      }
      throw new UsernameTakenError('Bu istifadəçi adı artıq istifadə olunur.');
    }
    throw new Error('Qeydiyyat zamanı xəta baş verdi.');
  }
  return { token: body.data.token, expiresAt: body.data.expires_at };
}
```

- [ ] **Step 6: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/api/identityClient.test.ts
```

Expected: all 5 tests PASS.

- [ ] **Step 7: Commit**

```bash
git add src/api/identityClient.ts src/api/identityClient.test.ts jest.config.js
git commit -m "feat(app): add identity-service auth client"
```

### Task 8: Auth storage helper with tests

**Files:**
- Create: `app/src/auth/tokenStorage.ts`
- Test: `app/src/auth/tokenStorage.test.ts`

**Interfaces:**
- Consumes: `AsyncStorage` from `@react-native-async-storage/async-storage` (auto-mocked by the package's jest preset).
- Produces:
  ```ts
  export async function saveToken(token: string): Promise<void>;
  export async function loadToken(): Promise<string | null>;
  export async function clearToken(): Promise<void>;
  ```

- [ ] **Step 1: Write the failing test**

Create `app/src/auth/tokenStorage.test.ts`:

```ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { saveToken, loadToken, clearToken } from './tokenStorage';

describe('tokenStorage', () => {
  afterEach(async () => {
    await AsyncStorage.clear();
  });

  it('saveToken then loadToken returns the saved value', async () => {
    await saveToken('my-jwt-token');
    const result = await loadToken();
    expect(result).toBe('my-jwt-token');
  });

  it('loadToken returns null when nothing is saved', async () => {
    const result = await loadToken();
    expect(result).toBeNull();
  });

  it('clearToken removes the saved value', async () => {
    await saveToken('my-jwt-token');
    await clearToken();
    const result = await loadToken();
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/auth/tokenStorage.test.ts
```

Expected: FAIL — `Cannot find module './tokenStorage'`.

- [ ] **Step 3: Write the implementation**

Create `app/src/auth/tokenStorage.ts`:

```ts
import AsyncStorage from '@react-native-async-storage/async-storage';

const TOKEN_KEY = 'kargo-directory/auth-token';

export async function saveToken(token: string): Promise<void> {
  await AsyncStorage.setItem(TOKEN_KEY, token);
}

export async function loadToken(): Promise<string | null> {
  return AsyncStorage.getItem(TOKEN_KEY);
}

export async function clearToken(): Promise<void> {
  await AsyncStorage.removeItem(TOKEN_KEY);
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/auth/tokenStorage.test.ts
```

Expected: all 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/auth/tokenStorage.ts src/auth/tokenStorage.test.ts
git commit -m "feat(app): add JWT token storage helper"
```

### Task 9: Company directory API client with tests

**Files:**
- Create: `app/src/api/companyClient.ts`
- Test: `app/src/api/companyClient.test.ts`

**Interfaces:**
- Consumes: none from earlier app tasks (independent of auth — per spec, this API is public).
- Produces:
  ```ts
  export const COMPANY_API_BASE = 'https://kargo-directory-api.myteslahubs.com'; // placeholder, see Task 10 Step 2

  export interface Company {
    id: string;
    name: string;
    logoUrl: string | null;
    description: string | null;
    phone: string | null;
    email: string | null;
    website: string | null;
  }

  export async function listCompanies(search?: string): Promise<Company[]>;
  export async function getCompany(id: string): Promise<Company>;
  ```

- [ ] **Step 1: Write the failing test**

Create `app/src/api/companyClient.test.ts`:

```ts
import { listCompanies, getCompany, COMPANY_API_BASE } from './companyClient';

describe('listCompanies', () => {
  afterEach(() => {
    (global.fetch as jest.Mock).mockReset();
  });

  it('fetches all companies and maps snake_case to camelCase', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          { id: '1', name: 'Bakı Kargo', logo_url: null, description: 'desc', phone: null, email: null, website: null },
        ],
      }),
    });

    const result = await listCompanies();

    expect(result).toEqual([
      { id: '1', name: 'Bakı Kargo', logoUrl: null, description: 'desc', phone: null, email: null, website: null },
    ]);
    expect(global.fetch).toHaveBeenCalledWith(`${COMPANY_API_BASE}/companies`);
  });

  it('appends the search query param when provided', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [] }) });

    await listCompanies('express');

    expect(global.fetch).toHaveBeenCalledWith(`${COMPANY_API_BASE}/companies?search=express`);
  });

  it('throws when the response is not ok', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'boom' }) });

    await expect(listCompanies()).rejects.toThrow();
  });
});

describe('getCompany', () => {
  afterEach(() => {
    (global.fetch as jest.Mock).mockReset();
  });

  it('fetches a single company by id', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { id: '1', name: 'Bakı Kargo', logo_url: null, description: null, phone: '+994...', email: null, website: null },
      }),
    });

    const result = await getCompany('1');

    expect(result.name).toBe('Bakı Kargo');
    expect(global.fetch).toHaveBeenCalledWith(`${COMPANY_API_BASE}/companies/1`);
  });

  it('throws when the company is not found', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'company not found' }) });

    await expect(getCompany('missing')).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/api/companyClient.test.ts
```

Expected: FAIL — `Cannot find module './companyClient'`.

- [ ] **Step 3: Write the implementation**

Create `app/src/api/companyClient.ts`:

```ts
// Base URL of our own kargo-directory backend (Task 3's server). Placeholder
// until Task 10 deploys it and records the real hostname.
export const COMPANY_API_BASE = 'https://kargo-directory-api.myteslahubs.com';

export interface Company {
  id: string;
  name: string;
  logoUrl: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
}

interface CompanyDTO {
  id: string;
  name: string;
  logo_url: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
}

function toCompany(dto: CompanyDTO): Company {
  return {
    id: dto.id,
    name: dto.name,
    logoUrl: dto.logo_url,
    description: dto.description,
    phone: dto.phone,
    email: dto.email,
    website: dto.website,
  };
}

export async function listCompanies(search?: string): Promise<Company[]> {
  const url = search ? `${COMPANY_API_BASE}/companies?search=${encodeURIComponent(search)}` : `${COMPANY_API_BASE}/companies`;
  const res = await fetch(url);
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.error ?? 'Şirkətlər yüklənə bilmədi.');
  }
  return (body.data as CompanyDTO[]).map(toCompany);
}

export async function getCompany(id: string): Promise<Company> {
  const res = await fetch(`${COMPANY_API_BASE}/companies/${id}`);
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.error ?? 'Şirkət tapılmadı.');
  }
  return toCompany(body.data as CompanyDTO);
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/api/companyClient.test.ts
```

Expected: all 5 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/api/companyClient.ts src/api/companyClient.test.ts
git commit -m "feat(app): add company directory API client"
```

### Task 10: Deploy the backend and wire real URLs

**Files:**
- Modify: `app/src/api/identityClient.ts` (replace `KARGO_DIRECTORY_PRODUCT_ID` placeholder)
- Modify: `app/src/api/companyClient.ts` (replace `COMPANY_API_BASE` placeholder)
- Create: `/Users/frontend/workspace/me-github/my-servers/kargo-directory-deploy.md` (server doc, per the `my-servers` cache convention)

**Interfaces:**
- Consumes: `backend/cmd/server/main.go` from Task 3, `backend/scripts/seed.sql` from Task 4.
- Produces: a live backend reachable from the app, and the real Product UUID for registration.

This task involves real infrastructure changes (new systemd service, Caddy
config, DNS/subdomain, a Product record in a shared production service). Do
not run destructive or irreversible steps without confirming with the user
first, per this session's standing operating rules.

- [ ] **Step 1: Register "KargoDirectory" as a Product in platform-identity-service**

Check `my-servers/platform-identity-service-deploy.md` (or equivalent) for
how prior products (ESound, AutoParts) were registered — likely a direct
DB insert or an admin endpoint on the identity service itself, run over SSH
on 157.180.73.79. Record the resulting Product UUID.

- [ ] **Step 2: Provision the Postgres database on 157.180.73.79**

Following the `auto-parts`/`teslahubs-nav` pattern (schema-per-service in a
shared Postgres instance, per project memory), create:

```sql
CREATE DATABASE kargo_directory;
```

(Or a `kargo_directory` schema in the shared `teslahubs` DB, matching the
esound migration precedent — check `my-servers` cache for the currently
preferred convention before deciding.) Apply `backend/internal/db/schema.sql`
and `backend/scripts/seed.sql` against it.

- [ ] **Step 3: Build and deploy the Go binary as a systemd service**

Pick an unused port (check `my-servers` cache first — 8098 is this plan's
placeholder default from `.env.example`, confirm it's actually free before
using it). Cross-compile, copy to the server, create a systemd unit that
sets `DATABASE_URL` and `PORT`, enable and start it.

- [ ] **Step 4: Add a Caddy reverse-proxy block for the new subdomain**

E.g. `kargo-directory-api.myteslahubs.com` (or an sslip.io fallback if a
myteslahubs.com subdomain isn't wanted for this project) → `localhost:<port>`.

- [ ] **Step 5: Update the app's placeholder constants with real values**

In `app/src/api/identityClient.ts`, replace:
```ts
export const KARGO_DIRECTORY_PRODUCT_ID = 'REPLACE_WITH_REAL_PRODUCT_ID';
```
with the UUID from Step 1.

In `app/src/api/companyClient.ts`, replace:
```ts
export const COMPANY_API_BASE = 'https://kargo-directory-api.myteslahubs.com';
```
with whatever hostname was actually configured in Step 4.

- [ ] **Step 6: Verify end-to-end from a real device/simulator network call**

```bash
curl -s https://<real-hostname>/companies
```

Expected: the seeded companies come back as JSON, matching Task 4's seed data.

- [ ] **Step 7: Write the server doc**

Create `/Users/frontend/workspace/me-github/my-servers/kargo-directory-deploy.md`
documenting: DB name/schema, port, systemd unit name, Caddy block, Product
UUID (do not record real secrets — same convention as
`platform-identity-service-deploy.md`).

- [ ] **Step 8: Commit the app-side changes**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/api/identityClient.ts app/src/api/companyClient.ts
git commit -m "chore(app): wire real identity Product ID and backend URL"
```

(The `my-servers` doc is a separate repo/cache — commit it there per that
repo's own convention.)

### Task 11: Login screen with tests

**Files:**
- Create: `app/src/screens/LoginScreen.tsx`
- Test: `app/src/screens/LoginScreen.test.tsx`
- Modify: `app/package.json` (add `@testing-library/react-native` as a dev dependency)

**Interfaces:**
- Consumes: `login` from `api/identityClient.ts` (Task 7), `saveToken` from `auth/tokenStorage.ts` (Task 8).
- Produces: `LoginScreen` component with props `{ onLoginSuccess: () => void; onNavigateToRegister: () => void }`.

- [ ] **Step 1: Install the RN testing library**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npm install --save-dev @testing-library/react-native
```

- [ ] **Step 2: Write the failing test**

Create `app/src/screens/LoginScreen.test.tsx`:

```tsx
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { LoginScreen } from './LoginScreen';
import * as identityClient from '../api/identityClient';
import * as tokenStorage from '../auth/tokenStorage';

jest.mock('../api/identityClient');
jest.mock('../auth/tokenStorage');

describe('LoginScreen', () => {
  afterEach(() => jest.resetAllMocks());

  it('logs in and saves the token on success', async () => {
    (identityClient.login as jest.Mock).mockResolvedValue({ token: 'abc', expiresAt: '2027-01-01' });
    const onLoginSuccess = jest.fn();

    const { getByPlaceholderText, getByText } = render(
      <LoginScreen onLoginSuccess={onLoginSuccess} onNavigateToRegister={jest.fn()} />
    );

    fireEvent.changeText(getByPlaceholderText('İstifadəçi adı və ya e-poçt'), 'user@example.com');
    fireEvent.changeText(getByPlaceholderText('Şifrə'), 'password123');
    fireEvent.press(getByText('Daxil ol'));

    await waitFor(() => {
      expect(tokenStorage.saveToken).toHaveBeenCalledWith('abc');
      expect(onLoginSuccess).toHaveBeenCalled();
    });
  });

  it('shows an error message when login fails', async () => {
    (identityClient.login as jest.Mock).mockRejectedValue(new identityClient.IdentityAuthError('İstifadəçi adı və ya parol yanlışdır.'));

    const { getByPlaceholderText, getByText, findByText } = render(
      <LoginScreen onLoginSuccess={jest.fn()} onNavigateToRegister={jest.fn()} />
    );

    fireEvent.changeText(getByPlaceholderText('İstifadəçi adı və ya e-poçt'), 'user@example.com');
    fireEvent.changeText(getByPlaceholderText('Şifrə'), 'wrong');
    fireEvent.press(getByText('Daxil ol'));

    expect(await findByText('İstifadəçi adı və ya parol yanlışdır.')).toBeTruthy();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/LoginScreen.test.tsx
```

Expected: FAIL — `Cannot find module './LoginScreen'`.

- [ ] **Step 4: Write the implementation**

Create `app/src/screens/LoginScreen.tsx`:

```tsx
import React, { useState } from 'react';
import { View, TextInput, Text, Pressable, StyleSheet } from 'react-native';
import { login, IdentityAuthError } from '../api/identityClient';
import { saveToken } from '../auth/tokenStorage';

interface Props {
  onLoginSuccess: () => void;
  onNavigateToRegister: () => void;
}

export function LoginScreen({ onLoginSuccess, onNavigateToRegister }: Props) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    setError(null);
    setSubmitting(true);
    try {
      const { token } = await login(identifier, password);
      await saveToken(token);
      onLoginSuccess();
    } catch (e) {
      if (e instanceof IdentityAuthError) {
        setError(e.message);
      } else {
        setError('Bir xəta baş verdi. Yenidən cəhd edin.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Kargo Directory</Text>
      <TextInput
        style={styles.input}
        placeholder="İstifadəçi adı və ya e-poçt"
        autoCapitalize="none"
        value={identifier}
        onChangeText={setIdentifier}
      />
      <TextInput
        style={styles.input}
        placeholder="Şifrə"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
      {error && <Text style={styles.error}>{error}</Text>}
      <Pressable style={styles.button} onPress={handleSubmit} disabled={submitting}>
        <Text style={styles.buttonText}>Daxil ol</Text>
      </Pressable>
      <Pressable onPress={onNavigateToRegister}>
        <Text style={styles.link}>Hesabınız yoxdur? Qeydiyyatdan keçin</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24 },
  title: { fontSize: 28, fontWeight: 'bold', marginBottom: 32, textAlign: 'center' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, marginBottom: 12 },
  error: { color: 'red', marginBottom: 12 },
  button: { backgroundColor: '#2563eb', borderRadius: 8, padding: 14, alignItems: 'center' },
  buttonText: { color: 'white', fontWeight: '600' },
  link: { color: '#2563eb', textAlign: 'center', marginTop: 16 },
});
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/LoginScreen.test.tsx
```

Expected: both tests PASS.

- [ ] **Step 6: Commit**

```bash
git add src/screens/LoginScreen.tsx src/screens/LoginScreen.test.tsx package.json package-lock.json
git commit -m "feat(app): add login screen"
```

### Task 12: Register screen with tests

**Files:**
- Create: `app/src/screens/RegisterScreen.tsx`
- Test: `app/src/screens/RegisterScreen.test.tsx`

**Interfaces:**
- Consumes: `register` from `api/identityClient.ts` (Task 7), `saveToken` from `auth/tokenStorage.ts` (Task 8).
- Produces: `RegisterScreen` component with props `{ onRegisterSuccess: () => void; onNavigateToLogin: () => void }`.

- [ ] **Step 1: Write the failing test**

Create `app/src/screens/RegisterScreen.test.tsx`:

```tsx
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { RegisterScreen } from './RegisterScreen';
import * as identityClient from '../api/identityClient';
import * as tokenStorage from '../auth/tokenStorage';

jest.mock('../api/identityClient');
jest.mock('../auth/tokenStorage');

describe('RegisterScreen', () => {
  afterEach(() => jest.resetAllMocks());

  it('registers and saves the token on success', async () => {
    (identityClient.register as jest.Mock).mockResolvedValue({ token: 'xyz', expiresAt: '2027-01-01' });
    const onRegisterSuccess = jest.fn();

    const { getByPlaceholderText, getByText } = render(
      <RegisterScreen onRegisterSuccess={onRegisterSuccess} onNavigateToLogin={jest.fn()} />
    );

    fireEvent.changeText(getByPlaceholderText('Ad Soyad'), 'Test User');
    fireEvent.changeText(getByPlaceholderText('İstifadəçi adı'), 'testuser');
    fireEvent.changeText(getByPlaceholderText('E-poçt'), 'test@example.com');
    fireEvent.changeText(getByPlaceholderText('Şifrə'), 'password123');
    fireEvent.press(getByText('Qeydiyyatdan keç'));

    await waitFor(() => {
      expect(tokenStorage.saveToken).toHaveBeenCalledWith('xyz');
      expect(onRegisterSuccess).toHaveBeenCalled();
    });
  });

  it('shows an error message when the email is taken', async () => {
    (identityClient.register as jest.Mock).mockRejectedValue(new identityClient.EmailTakenError('Bu e-poçt artıq istifadə olunur.'));

    const { getByPlaceholderText, getByText, findByText } = render(
      <RegisterScreen onRegisterSuccess={jest.fn()} onNavigateToLogin={jest.fn()} />
    );

    fireEvent.changeText(getByPlaceholderText('Ad Soyad'), 'Test User');
    fireEvent.changeText(getByPlaceholderText('İstifadəçi adı'), 'testuser');
    fireEvent.changeText(getByPlaceholderText('E-poçt'), 'taken@example.com');
    fireEvent.changeText(getByPlaceholderText('Şifrə'), 'password123');
    fireEvent.press(getByText('Qeydiyyatdan keç'));

    expect(await findByText('Bu e-poçt artıq istifadə olunur.')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/RegisterScreen.test.tsx
```

Expected: FAIL — `Cannot find module './RegisterScreen'`.

- [ ] **Step 3: Write the implementation**

Create `app/src/screens/RegisterScreen.tsx`:

```tsx
import React, { useState } from 'react';
import { View, TextInput, Text, Pressable, StyleSheet } from 'react-native';
import { register, EmailTakenError, UsernameTakenError } from '../api/identityClient';
import { saveToken } from '../auth/tokenStorage';

interface Props {
  onRegisterSuccess: () => void;
  onNavigateToLogin: () => void;
}

export function RegisterScreen({ onRegisterSuccess, onNavigateToLogin }: Props) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    setError(null);
    setSubmitting(true);
    try {
      const { token } = await register({ name, username, email, phone, password });
      await saveToken(token);
      onRegisterSuccess();
    } catch (e) {
      if (e instanceof EmailTakenError || e instanceof UsernameTakenError) {
        setError(e.message);
      } else {
        setError('Qeydiyyat zamanı xəta baş verdi.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Qeydiyyat</Text>
      <TextInput style={styles.input} placeholder="Ad Soyad" value={name} onChangeText={setName} />
      <TextInput style={styles.input} placeholder="İstifadəçi adı" autoCapitalize="none" value={username} onChangeText={setUsername} />
      <TextInput style={styles.input} placeholder="E-poçt" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={styles.input} placeholder="Telefon (istəyə görə)" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
      <TextInput style={styles.input} placeholder="Şifrə" secureTextEntry value={password} onChangeText={setPassword} />
      {error && <Text style={styles.error}>{error}</Text>}
      <Pressable style={styles.button} onPress={handleSubmit} disabled={submitting}>
        <Text style={styles.buttonText}>Qeydiyyatdan keç</Text>
      </Pressable>
      <Pressable onPress={onNavigateToLogin}>
        <Text style={styles.link}>Artıq hesabınız var? Daxil olun</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24 },
  title: { fontSize: 28, fontWeight: 'bold', marginBottom: 32, textAlign: 'center' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, marginBottom: 12 },
  error: { color: 'red', marginBottom: 12 },
  button: { backgroundColor: '#2563eb', borderRadius: 8, padding: 14, alignItems: 'center' },
  buttonText: { color: 'white', fontWeight: '600' },
  link: { color: '#2563eb', textAlign: 'center', marginTop: 16 },
});
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/RegisterScreen.test.tsx
```

Expected: both tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/screens/RegisterScreen.tsx src/screens/RegisterScreen.test.tsx
git commit -m "feat(app): add register screen"
```

### Task 13: Catalog screen with tests

**Files:**
- Create: `app/src/screens/CatalogScreen.tsx`
- Test: `app/src/screens/CatalogScreen.test.tsx`

**Interfaces:**
- Consumes: `listCompanies`, `Company` from `api/companyClient.ts` (Task 9).
- Produces: `CatalogScreen` component with props `{ onSelectCompany: (id: string) => void }`.

- [ ] **Step 1: Write the failing test**

Create `app/src/screens/CatalogScreen.test.tsx`:

```tsx
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { CatalogScreen } from './CatalogScreen';
import * as companyClient from '../api/companyClient';

jest.mock('../api/companyClient');

const sampleCompanies: companyClient.Company[] = [
  { id: '1', name: 'Bakı Kargo', logoUrl: null, description: 'Bakı daxili çatdırılma', phone: null, email: null, website: null },
  { id: '2', name: 'Express Logistics', logoUrl: null, description: 'Beynəlxalq göndəriş', phone: null, email: null, website: null },
];

describe('CatalogScreen', () => {
  afterEach(() => jest.resetAllMocks());

  it('loads and displays companies on mount', async () => {
    (companyClient.listCompanies as jest.Mock).mockResolvedValue(sampleCompanies);

    const { findByText } = render(<CatalogScreen onSelectCompany={jest.fn()} />);

    expect(await findByText('Bakı Kargo')).toBeTruthy();
    expect(await findByText('Express Logistics')).toBeTruthy();
  });

  it('re-fetches with the search term when the user types', async () => {
    (companyClient.listCompanies as jest.Mock).mockResolvedValue(sampleCompanies);

    const { getByPlaceholderText } = render(<CatalogScreen onSelectCompany={jest.fn()} />);
    await waitFor(() => expect(companyClient.listCompanies).toHaveBeenCalledWith(undefined));

    fireEvent.changeText(getByPlaceholderText('Şirkət axtar...'), 'express');

    await waitFor(() => expect(companyClient.listCompanies).toHaveBeenCalledWith('express'));
  });

  it('calls onSelectCompany when a company card is tapped', async () => {
    (companyClient.listCompanies as jest.Mock).mockResolvedValue(sampleCompanies);
    const onSelectCompany = jest.fn();

    const { findByText } = render(<CatalogScreen onSelectCompany={onSelectCompany} />);
    const card = await findByText('Bakı Kargo');
    fireEvent.press(card);

    expect(onSelectCompany).toHaveBeenCalledWith('1');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CatalogScreen.test.tsx
```

Expected: FAIL — `Cannot find module './CatalogScreen'`.

- [ ] **Step 3: Write the implementation**

Create `app/src/screens/CatalogScreen.tsx`:

```tsx
import React, { useEffect, useState, useCallback } from 'react';
import { View, TextInput, Text, FlatList, Pressable, StyleSheet } from 'react-native';
import { listCompanies, Company } from '../api/companyClient';

interface Props {
  onSelectCompany: (id: string) => void;
}

export function CatalogScreen({ onSelectCompany }: Props) {
  const [search, setSearch] = useState('');
  const [companies, setCompanies] = useState<Company[]>([]);
  const [error, setError] = useState<string | null>(null);

  const fetchCompanies = useCallback(async (term: string) => {
    try {
      const result = await listCompanies(term === '' ? undefined : term);
      setCompanies(result);
      setError(null);
    } catch {
      setError('Şirkətlər yüklənə bilmədi.');
    }
  }, []);

  useEffect(() => {
    fetchCompanies(search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.searchInput}
        placeholder="Şirkət axtar..."
        value={search}
        onChangeText={setSearch}
      />
      {error && <Text style={styles.error}>{error}</Text>}
      <FlatList
        data={companies}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => onSelectCompany(item.id)}>
            <Text style={styles.cardTitle}>{item.name}</Text>
            {item.description && <Text style={styles.cardDescription}>{item.description}</Text>}
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  searchInput: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, marginBottom: 16 },
  error: { color: 'red', marginBottom: 12 },
  card: { padding: 16, borderRadius: 8, backgroundColor: '#f3f4f6', marginBottom: 12 },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  cardDescription: { fontSize: 14, color: '#555', marginTop: 4 },
});
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CatalogScreen.test.tsx
```

Expected: all 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/screens/CatalogScreen.tsx src/screens/CatalogScreen.test.tsx
git commit -m "feat(app): add catalog screen with search"
```

### Task 14: Company detail screen with tests

**Files:**
- Create: `app/src/screens/CompanyDetailScreen.tsx`
- Test: `app/src/screens/CompanyDetailScreen.test.tsx`

**Interfaces:**
- Consumes: `getCompany`, `Company` from `api/companyClient.ts` (Task 9).
- Produces: `CompanyDetailScreen` component with props `{ companyId: string }`.

- [ ] **Step 1: Write the failing test**

Create `app/src/screens/CompanyDetailScreen.test.tsx`:

```tsx
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { CompanyDetailScreen } from './CompanyDetailScreen';
import * as companyClient from '../api/companyClient';

jest.mock('../api/companyClient');

describe('CompanyDetailScreen', () => {
  afterEach(() => jest.resetAllMocks());

  it('loads and displays the company details', async () => {
    (companyClient.getCompany as jest.Mock).mockResolvedValue({
      id: '1',
      name: 'Bakı Kargo',
      logoUrl: null,
      description: 'Bakı daxili çatdırılma',
      phone: '+994501234567',
      email: 'info@bakikargo.az',
      website: 'https://bakikargo.az',
    });

    const { findByText } = render(<CompanyDetailScreen companyId="1" />);

    expect(await findByText('Bakı Kargo')).toBeTruthy();
    expect(await findByText('Bakı daxili çatdırılma')).toBeTruthy();
    expect(await findByText('+994501234567')).toBeTruthy();
    expect(await findByText('info@bakikargo.az')).toBeTruthy();
    expect(await findByText('https://bakikargo.az')).toBeTruthy();
  });

  it('shows an error message when the fetch fails', async () => {
    (companyClient.getCompany as jest.Mock).mockRejectedValue(new Error('Şirkət tapılmadı.'));

    const { findByText } = render(<CompanyDetailScreen companyId="missing" />);

    expect(await findByText('Şirkət tapılmadı.')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CompanyDetailScreen.test.tsx
```

Expected: FAIL — `Cannot find module './CompanyDetailScreen'`.

- [ ] **Step 3: Write the implementation**

Create `app/src/screens/CompanyDetailScreen.tsx`:

```tsx
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { getCompany, Company } from '../api/companyClient';

interface Props {
  companyId: string;
}

export function CompanyDetailScreen({ companyId }: Props) {
  const [company, setCompany] = useState<Company | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getCompany(companyId)
      .then((result) => {
        if (!cancelled) setCompany(result);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Şirkət tapılmadı.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator />
      </View>
    );
  }

  if (error || !company) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>{error ?? 'Şirkət tapılmadı.'}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{company.name}</Text>
      {company.description && <Text style={styles.description}>{company.description}</Text>}
      {company.phone && <Text style={styles.detail}>{company.phone}</Text>}
      {company.email && <Text style={styles.detail}>{company.email}</Text>}
      {company.website && <Text style={styles.detail}>{company.website}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 16 },
  description: { fontSize: 16, marginBottom: 16, color: '#333' },
  detail: { fontSize: 15, marginBottom: 8, color: '#2563eb' },
  error: { color: 'red' },
});
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CompanyDetailScreen.test.tsx
```

Expected: both tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/screens/CompanyDetailScreen.tsx src/screens/CompanyDetailScreen.test.tsx
git commit -m "feat(app): add company detail screen"
```

### Task 15: Navigation wiring + logout

**Files:**
- Create: `app/src/navigation/RootNavigator.tsx`
- Modify: `app/App.tsx`

**Interfaces:**
- Consumes: `LoginScreen` (Task 11), `RegisterScreen` (Task 12), `CatalogScreen` (Task 13), `CompanyDetailScreen` (Task 14), `loadToken`/`clearToken` (Task 8).
- Produces: the wired app — no further tasks depend on this one's exports, so no interface contract beyond "the app renders and navigates correctly," verified manually (navigation stacks with conditional auth state are impractical to unit test meaningfully without heavy mocking, and the spec calls for manual smoke testing of the RN app overall).

- [ ] **Step 1: Write the root navigator**

Create `app/src/navigation/RootNavigator.tsx`:

```tsx
import React, { useEffect, useState, useCallback } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { View, Pressable, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { LoginScreen } from '../screens/LoginScreen';
import { RegisterScreen } from '../screens/RegisterScreen';
import { CatalogScreen } from '../screens/CatalogScreen';
import { CompanyDetailScreen } from '../screens/CompanyDetailScreen';
import { loadToken, clearToken } from '../auth/tokenStorage';

type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};

type AppStackParamList = {
  Catalog: undefined;
  CompanyDetail: { companyId: string };
};

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();

export function RootNavigator() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const checkAuth = useCallback(async () => {
    const token = await loadToken();
    setIsAuthenticated(token !== null);
    setCheckingAuth(false);
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const handleLogout = useCallback(async () => {
    await clearToken();
    setIsAuthenticated(false);
  }, []);

  if (checkingAuth) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <NavigationContainer>
      {isAuthenticated ? (
        <AppStack.Navigator>
          <AppStack.Screen name="Catalog" options={{
            title: 'Kargo Şirkətləri',
            headerRight: () => (
              <Pressable onPress={handleLogout}>
                <Text style={styles.logout}>Çıxış</Text>
              </Pressable>
            ),
          }}>
            {({ navigation }) => (
              <CatalogScreen onSelectCompany={(id) => navigation.navigate('CompanyDetail', { companyId: id })} />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="CompanyDetail" options={{ title: 'Şirkət Detalı' }}>
            {({ route }) => <CompanyDetailScreen companyId={route.params.companyId} />}
          </AppStack.Screen>
        </AppStack.Navigator>
      ) : (
        <AuthStack.Navigator screenOptions={{ headerShown: false }}>
          <AuthStack.Screen name="Login">
            {({ navigation }) => (
              <LoginScreen
                onLoginSuccess={checkAuth}
                onNavigateToRegister={() => navigation.navigate('Register')}
              />
            )}
          </AuthStack.Screen>
          <AuthStack.Screen name="Register">
            {({ navigation }) => (
              <RegisterScreen
                onRegisterSuccess={checkAuth}
                onNavigateToLogin={() => navigation.navigate('Login')}
              />
            )}
          </AuthStack.Screen>
        </AuthStack.Navigator>
      )}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  logout: { color: '#2563eb', marginRight: 12 },
});
```

- [ ] **Step 2: Wire it into App.tsx**

Replace the contents of `app/App.tsx` (the RN CLI scaffold's default) with:

```tsx
import React from 'react';
import { RootNavigator } from './src/navigation/RootNavigator';

export default function App() {
  return <RootNavigator />;
}
```

- [ ] **Step 3: Manual smoke test on simulator**

Per project memory, this environment has no UI-tap automation — verify by
running the app and tapping through by hand.

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx react-native start --port 8189 &
sleep 3
npx react-native run-ios --port 8189
```

Manually verify:
1. App opens to Login screen (not authenticated yet).
2. Tapping "Hesabınız yoxdur? Qeydiyyatdan keçin" navigates to Register.
3. Registering with valid details (against the real deployed backend from
   Task 10) logs in and shows the Catalog screen with seeded companies.
4. Typing in the search bar filters the list.
5. Tapping a company card navigates to its detail screen with correct info.
6. Tapping "Çıxış" in the header logs out and returns to Login.
7. Force-quitting and reopening the app while logged in skips straight to
   Catalog (token persisted).

Stop Metro afterward: `kill %1`.

- [ ] **Step 4: Run the full test suite one more time**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest
```

Expected: all tests across all files PASS.

- [ ] **Step 5: Commit**

```bash
git add src/navigation/RootNavigator.tsx App.tsx
git commit -m "feat(app): wire navigation between auth and catalog flows"
```

---

## Final Verification

- [ ] **Run the full backend test suite**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./...
```

Expected: all tests PASS.

- [ ] **Run the full app test suite**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest
```

Expected: all tests PASS.

- [ ] **Confirm git status is clean in both the kargo-directory repo and any modified cache repos (my-servers)**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory && git status
cd /Users/frontend/workspace/me-github/my-servers && git status
```

Expected: nothing to commit in either, or only expected untracked files
(e.g. `.env` files excluded by `.gitignore`).
