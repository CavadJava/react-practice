# Job Listings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a second, independent sub-project (job listings catalog: Go backend + RN app) alongside `kargo-directory` inside the `muqayise-az` repo, seeded with real boss.az postings.

**Architecture:** First, restructure the repo so `kargo-directory`'s existing `backend/`/`app/` move into a `kargo-directory/` subfolder (preserving git history via `git mv`), making room for a sibling `job-listings/` subfolder with its own `backend/`+`app/` pair — same Go/Postgres/RN-bare-CLI stack, same code shape (`internal/job` mirrors `internal/company`), but a completely separate database, server port, and RN app (no shared code, no navigation between the two apps).

**Tech Stack:** Go 1.26 (`net/http`, `database/sql`, `lib/pq`), Postgres (new database `job_listings` on the same 157.180.73.79 host), React Native (bare CLI, TypeScript) — matching `kargo-directory`'s existing stack exactly.

## Global Constraints

- `job-listings/` is fully independent of `kargo-directory/` — no shared
  Go modules, no shared npm packages beyond what a fresh RN CLI scaffold
  pulls in, own Postgres database, own port, own systemd service.
- No auth anywhere in this sub-project (per spec — public, read-only API,
  no login screens in the RN app).
- `salary_min`/`salary_max` are independently nullable — a posting can
  have neither (negotiable), one only, or both (a range).
- `GET /jobs`'s `search`, `category`, and `city` filters combine with AND
  when more than one is given (same convention as `kargo-directory`'s
  `search`+`category` on `GET /companies`).

---

### Task 1: Restructure the repo — move kargo-directory into its own subfolder

**Files:**
- Move: `backend/` → `kargo-directory/backend/`
- Move: `app/` → `kargo-directory/app/`
- Modify: `README.md` (paths referenced in it)

**Interfaces:**
- Produces: a repo root with `kargo-directory/` (existing project,
  relocated, otherwise unchanged) and room for a sibling `job-listings/`.

- [ ] **Step 1: Move the directories with git mv (preserves history)**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
mkdir -p kargo-directory
git mv backend kargo-directory/backend
git mv app kargo-directory/app
```

- [ ] **Step 2: Update README.md's directory references**

The current `README.md` (at the repo root) describes `backend/` and
`app/` as if they were at the root. Update every such reference to
`kargo-directory/backend/` and `kargo-directory/app/` — read the file
first to find all occurrences (there are several: the top-level
structure diagram, "Running the app", "Deploying the backend").

- [ ] **Step 3: Verify the moved project still builds and tests pass from its new location**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/kargo-directory/backend
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
go build ./...
go test ./...
```

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/kargo-directory/app
npx jest
```

Expected: both PASS, unaffected by the move (no import paths reference
the filesystem location, only the Go module path / npm package name,
neither of which changed).

- [ ] **Step 4: Verify run-device.sh still works from its new location**

Open `kargo-directory/app/run-device.sh` and confirm it still resolves
paths via `$(dirname "${BASH_SOURCE[0]}")` (relative to itself, not an
absolute path) — if so, no change needed; if it has any hardcoded
absolute path referencing the old `/Users/frontend/workspace/me-github/muqayise-az/app`
or similar, update it to the new nested path.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add -A
git commit -m "chore: move kargo-directory into its own subfolder to make room for job-listings"
```

---

### Task 2: Scaffold job-listings backend (Go module, DB, schema)

**Files:**
- Create: `job-listings/backend/go.mod`
- Create: `job-listings/backend/internal/db/db.go`
- Create: `job-listings/backend/internal/db/schema.sql`
- Create: `job-listings/backend/.env.example`

**Interfaces:**
- Produces: `db.Connect(databaseURL string) (*sql.DB, error)` (identical
  shape to `kargo-directory/backend/internal/db/db.go` — copy, don't
  import, since these are separate Go modules).

- [ ] **Step 1: Initialize the Go module**

```bash
mkdir -p /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend
go mod init github.com/cavadjava/job-listings-backend
go get github.com/lib/pq@v1.10.9
```

- [ ] **Step 2: Write the schema**

Create `job-listings/backend/internal/db/schema.sql`:

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    company_name TEXT NOT NULL,
    city TEXT,
    salary_min NUMERIC,
    salary_max NUMERIC,
    salary_currency TEXT NOT NULL DEFAULT 'AZN',
    category TEXT,
    description TEXT,
    source_url TEXT,
    posted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jobs_title_lower ON jobs (lower(title));
CREATE INDEX IF NOT EXISTS idx_jobs_company_lower ON jobs (lower(company_name));
```

- [ ] **Step 3: Write the DB connection helper**

Create `job-listings/backend/internal/db/db.go` — identical to
`kargo-directory/backend/internal/db/db.go`:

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

- [ ] **Step 4: Write the env example file**

Create `job-listings/backend/.env.example`:

```
DATABASE_URL=postgres://job_listings:changeme@localhost:5432/job_listings?sslmode=disable
PORT=8103
```

(Port `8103` — the next free port after `kargo-directory-backend`'s
`8102`; re-verify with `ss -ltnp` on the server at deploy time in case
another project has since taken it, per the pattern already established
in `kargo-directory`'s own deploy history.)

- [ ] **Step 5: Verify the module builds**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend
go build ./...
```

Expected: no output, exit code 0.

- [ ] **Step 6: Create the local test database**

```bash
createdb job_listings_test
psql job_listings_test -c "CREATE EXTENSION IF NOT EXISTS pgcrypto;"
psql job_listings_test -f /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend/internal/db/schema.sql
```

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add job-listings/backend/go.mod job-listings/backend/go.sum job-listings/backend/internal/db job-listings/backend/.env.example
git commit -m "feat(job-listings): scaffold backend Go module, db helper, jobs schema"
```

---

### Task 3: Job model + repository with tests

**Files:**
- Create: `job-listings/backend/internal/job/job.go`
- Create: `job-listings/backend/internal/job/repository.go`
- Test: `job-listings/backend/internal/job/repository_test.go`

**Interfaces:**
- Produces:
  ```go
  type Job struct {
  	ID              string   `json:"id"`
  	Title           string   `json:"title"`
  	CompanyName     string   `json:"company_name"`
  	City            *string  `json:"city"`
  	SalaryMin       *float64 `json:"salary_min"`
  	SalaryMax       *float64 `json:"salary_max"`
  	SalaryCurrency  string   `json:"salary_currency"`
  	Category        *string  `json:"category"`
  	Description     *string  `json:"description"`
  	SourceURL       *string  `json:"source_url"`
  	PostedAt        *string  `json:"posted_at"`
  	CreatedAt       string   `json:"created_at"`
  }

  type Repository struct{ db *sql.DB }
  func NewRepository(db *sql.DB) *Repository
  func (r *Repository) List(ctx context.Context, search, category, city string) ([]Job, error)
  func (r *Repository) GetByID(ctx context.Context, id string) (*Job, error) // nil, nil if not found
  ```

- [ ] **Step 1: Write the model**

Create `job-listings/backend/internal/job/job.go`:

```go
package job

// Job is a single job posting.
type Job struct {
	ID             string   `json:"id"`
	Title          string   `json:"title"`
	CompanyName    string   `json:"company_name"`
	City           *string  `json:"city"`
	SalaryMin      *float64 `json:"salary_min"`
	SalaryMax      *float64 `json:"salary_max"`
	SalaryCurrency string   `json:"salary_currency"`
	Category       *string  `json:"category"`
	Description    *string  `json:"description"`
	SourceURL      *string  `json:"source_url"`
	PostedAt       *string  `json:"posted_at"`
	CreatedAt      string   `json:"created_at"`
}
```

- [ ] **Step 2: Write the failing repository test**

Create `job-listings/backend/internal/job/repository_test.go`:

```go
package job_test

import (
	"context"
	"database/sql"
	"os"
	"testing"

	_ "github.com/lib/pq"

	"github.com/cavadjava/job-listings-backend/internal/job"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("JOB_LISTINGS_TEST_DB")
	if dsn == "" {
		t.Skip("JOB_LISTINGS_TEST_DB not set, skipping repository tests")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatalf("opening test db: %v", err)
	}
	if _, err := conn.Exec("TRUNCATE jobs"); err != nil {
		t.Fatalf("truncating jobs: %v", err)
	}
	t.Cleanup(func() { conn.Close() })
	return conn
}

func insertJob(t *testing.T, db *sql.DB, title, companyName, city, category string) string {
	t.Helper()
	var id string
	err := db.QueryRow(
		`INSERT INTO jobs (title, company_name, city, category) VALUES ($1, $2, $3, $4) RETURNING id`,
		title, companyName, city, category,
	).Scan(&id)
	if err != nil {
		t.Fatalf("inserting job: %v", err)
	}
	return id
}

func TestList_ReturnsAllJobs(t *testing.T) {
	db := testDB(t)
	insertJob(t, db, "SMM-menecer", "IGNIS ELECTRONICS", "Bakı", "Marketinq")
	insertJob(t, db, "Mühasib", "LifeGuard", "Bakı", "Maliyyə")

	repo := job.NewRepository(db)
	got, err := repo.List(context.Background(), "", "", "")
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(got) != 2 {
		t.Fatalf("expected 2 jobs, got %d", len(got))
	}
}

func TestList_FiltersBySearchAcrossTitleAndCompany(t *testing.T) {
	db := testDB(t)
	insertJob(t, db, "SMM-menecer", "IGNIS ELECTRONICS", "Bakı", "Marketinq")
	insertJob(t, db, "Mühasib", "LifeGuard", "Bakı", "Maliyyə")

	repo := job.NewRepository(db)
	got, err := repo.List(context.Background(), "smm", "", "")
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(got) != 1 || got[0].Title != "SMM-menecer" {
		t.Fatalf("expected only SMM-menecer, got %+v", got)
	}
}

func TestList_FiltersByCategoryAndCity(t *testing.T) {
	db := testDB(t)
	insertJob(t, db, "SMM-menecer", "IGNIS ELECTRONICS", "Bakı", "Marketinq")
	insertJob(t, db, "Mühasib", "LifeGuard", "Sumqayıt", "Maliyyə")
	insertJob(t, db, "Kopirayter", "Company", "Bakı", "Marketinq")

	repo := job.NewRepository(db)
	got, err := repo.List(context.Background(), "", "Marketinq", "Bakı")
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(got) != 2 {
		t.Fatalf("expected 2 jobs (Marketinq + Bakı), got %d: %+v", len(got), got)
	}
}

func TestGetByID_ReturnsMatchingJob(t *testing.T) {
	db := testDB(t)
	id := insertJob(t, db, "SMM-menecer", "IGNIS ELECTRONICS", "Bakı", "Marketinq")

	repo := job.NewRepository(db)
	got, err := repo.GetByID(context.Background(), id)
	if err != nil {
		t.Fatalf("GetByID returned error: %v", err)
	}
	if got == nil {
		t.Fatal("expected a job, got nil")
	}
	if got.Title != "SMM-menecer" {
		t.Fatalf("expected title SMM-menecer, got %s", got.Title)
	}
}

func TestGetByID_ReturnsNilWhenNotFound(t *testing.T) {
	db := testDB(t)

	repo := job.NewRepository(db)
	got, err := repo.GetByID(context.Background(), "00000000-0000-0000-0000-000000000000")
	if err != nil {
		t.Fatalf("GetByID returned error: %v", err)
	}
	if got != nil {
		t.Fatalf("expected nil for missing job, got %+v", got)
	}
}
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
export JOB_LISTINGS_TEST_DB="postgres://localhost:5432/job_listings_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend
go test ./internal/job/... -v
```

Expected: FAIL — `job.NewRepository` undefined.

- [ ] **Step 4: Write the repository**

Create `job-listings/backend/internal/job/repository.go`:

```go
package job

import (
	"context"
	"database/sql"
	"fmt"
)

// Repository provides read access to the jobs table.
type Repository struct {
	db *sql.DB
}

// NewRepository builds a Repository backed by db.
func NewRepository(db *sql.DB) *Repository {
	return &Repository{db: db}
}

const jobColumns = `id, title, company_name, city, salary_min, salary_max, salary_currency, category, description, source_url, posted_at, created_at`

func scanJob(row interface{ Scan(...any) error }) (Job, error) {
	var j Job
	err := row.Scan(
		&j.ID, &j.Title, &j.CompanyName, &j.City, &j.SalaryMin, &j.SalaryMax,
		&j.SalaryCurrency, &j.Category, &j.Description, &j.SourceURL, &j.PostedAt,
		&j.CreatedAt,
	)
	return j, err
}

// List returns jobs matching all given filters. An empty string for any
// filter means "don't filter on that dimension." search matches a
// case-insensitive substring of either title or company_name.
func (r *Repository) List(ctx context.Context, search, category, city string) ([]Job, error) {
	query := fmt.Sprintf(`
		SELECT %s FROM jobs
		WHERE ($1 = '' OR lower(title) LIKE '%%' || lower($1) || '%%' OR lower(company_name) LIKE '%%' || lower($1) || '%%')
		  AND ($2 = '' OR category = $2)
		  AND ($3 = '' OR city = $3)
		ORDER BY posted_at DESC NULLS LAST, created_at DESC
	`, jobColumns)
	rows, err := r.db.QueryContext(ctx, query, search, category, city)
	if err != nil {
		return nil, fmt.Errorf("querying jobs: %w", err)
	}
	defer rows.Close()

	var jobs []Job
	for rows.Next() {
		j, err := scanJob(rows)
		if err != nil {
			return nil, fmt.Errorf("scanning job: %w", err)
		}
		jobs = append(jobs, j)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating jobs: %w", err)
	}
	return jobs, nil
}

// GetByID returns the job with the given id, or (nil, nil) if no such
// job exists.
func (r *Repository) GetByID(ctx context.Context, id string) (*Job, error) {
	query := fmt.Sprintf(`SELECT %s FROM jobs WHERE id = $1`, jobColumns)
	row := r.db.QueryRowContext(ctx, query, id)
	j, err := scanJob(row)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("querying job: %w", err)
	}
	return &j, nil
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend
go test ./internal/job/... -v
```

Expected: all 5 tests PASS.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add job-listings/backend/internal/job
git commit -m "feat(job-listings): add job model and repository"
```

---

### Task 4: HTTP handlers + server entrypoint

**Files:**
- Create: `job-listings/backend/internal/job/handler.go`
- Test: `job-listings/backend/internal/job/handler_test.go`
- Create: `job-listings/backend/cmd/server/main.go`

**Interfaces:**
- Consumes: `job.Repository`, `job.Job` from Task 3.
- Produces: `func NewHandler(repo *Repository) http.Handler`, registering
  `GET /jobs` and `GET /jobs/{id}`. Same response envelope convention as
  `kargo-directory`: `{"data": ...}` / `{"error": "message"}`.

- [ ] **Step 1: Write the failing handler test**

Create `job-listings/backend/internal/job/handler_test.go`:

```go
package job_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/cavadjava/job-listings-backend/internal/job"
)

func TestListJobs_ReturnsAllJobs(t *testing.T) {
	db := testDB(t)
	insertJob(t, db, "SMM-menecer", "IGNIS ELECTRONICS", "Bakı", "Marketinq")
	insertJob(t, db, "Mühasib", "LifeGuard", "Bakı", "Maliyyə")

	handler := job.NewHandler(job.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/jobs", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Data []job.Job `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decoding response: %v", err)
	}
	if len(body.Data) != 2 {
		t.Fatalf("expected 2 jobs, got %d", len(body.Data))
	}
}

func TestListJobs_FiltersByQueryParams(t *testing.T) {
	db := testDB(t)
	insertJob(t, db, "SMM-menecer", "IGNIS ELECTRONICS", "Bakı", "Marketinq")
	insertJob(t, db, "Mühasib", "LifeGuard", "Sumqayıt", "Maliyyə")

	handler := job.NewHandler(job.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/jobs?category=Marketinq", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	var body struct {
		Data []job.Job `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &body)
	if len(body.Data) != 1 || body.Data[0].Title != "SMM-menecer" {
		t.Fatalf("expected only SMM-menecer, got %+v", body.Data)
	}
}

func TestGetJob_ReturnsJobByID(t *testing.T) {
	db := testDB(t)
	id := insertJob(t, db, "SMM-menecer", "IGNIS ELECTRONICS", "Bakı", "Marketinq")

	handler := job.NewHandler(job.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/jobs/"+id, nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Data job.Job `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &body)
	if body.Data.Title != "SMM-menecer" {
		t.Fatalf("expected SMM-menecer, got %+v", body.Data)
	}
}

func TestGetJob_ReturnsNotFoundForMissingID(t *testing.T) {
	db := testDB(t)

	handler := job.NewHandler(job.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/jobs/00000000-0000-0000-0000-000000000000", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d: %s", rec.Code, rec.Body.String())
	}
}
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend
go test ./internal/job/... -v
```

Expected: FAIL — `job.NewHandler` undefined.

- [ ] **Step 3: Write the handler**

Create `job-listings/backend/internal/job/handler.go`:

```go
package job

import (
	"encoding/json"
	"net/http"
	"strings"
)

// NewHandler builds an http.Handler serving the job listings directory:
//   GET /jobs          -> list all (optional ?search=&category=&city=)
//   GET /jobs/{id}      -> single job by id
func NewHandler(repo *Repository) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /jobs", func(w http.ResponseWriter, r *http.Request) {
		search := r.URL.Query().Get("search")
		category := r.URL.Query().Get("category")
		city := r.URL.Query().Get("city")
		jobs, err := repo.List(r.Context(), search, category, city)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to list jobs")
			return
		}
		if jobs == nil {
			jobs = []Job{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"data": jobs})
	})

	mux.HandleFunc("GET /jobs/{id}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		if strings.TrimSpace(id) == "" {
			writeError(w, http.StatusBadRequest, "missing job id")
			return
		}
		j, err := repo.GetByID(r.Context(), id)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to fetch job")
			return
		}
		if j == nil {
			writeError(w, http.StatusNotFound, "job not found")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"data": j})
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
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend
go test ./internal/job/... -v
```

Expected: all tests PASS (5 repository + 4 handler = 9 total).

- [ ] **Step 5: Write the server entrypoint**

Create `job-listings/backend/cmd/server/main.go`:

```go
package main

import (
	"log"
	"net/http"
	"os"

	"github.com/cavadjava/job-listings-backend/internal/db"
	"github.com/cavadjava/job-listings-backend/internal/job"
)

func main() {
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		log.Fatal("DATABASE_URL is required")
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8103"
	}

	conn, err := db.Connect(databaseURL)
	if err != nil {
		log.Fatalf("connecting to database: %v", err)
	}
	defer conn.Close()

	repo := job.NewRepository(conn)
	handler := job.NewHandler(repo)

	log.Printf("job-listings-backend listening on :%s", port)
	if err := http.ListenAndServe(":"+port, handler); err != nil {
		log.Fatal(err)
	}
}
```

- [ ] **Step 6: Verify the server builds and boots against the test DB**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend
go build ./...
DATABASE_URL="$JOB_LISTINGS_TEST_DB" PORT=8103 go run ./cmd/server &
sleep 1
curl -s http://localhost:8103/jobs
kill %1
```

Expected: `curl` prints `{"data":[...]}`.

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add job-listings/backend/internal/job/handler.go job-listings/backend/internal/job/handler_test.go job-listings/backend/cmd/server/main.go
git commit -m "feat(job-listings): add HTTP handlers and server entrypoint"
```

---

### Task 5: Scrape real boss.az postings and write the seed script

**Files:**
- Create: `job-listings/backend/scripts/seed_jobs.sql`

**Interfaces:**
- Consumes: `jobs` table schema from Task 2.
- Produces: a manually-run SQL script with ~20-30 real job postings.

- [ ] **Step 1: Fetch boss.az's listing page with a headless browser**

Same method already used in this repo's history for `kargo-directory`'s
tariff data (Playwright via a scratch script, since boss.az's listing
content is not fully present in a plain HTTP fetch's static HTML):

```bash
mkdir -p /tmp/job-listings-scrape
cd /tmp/job-listings-scrape
npm init -y > /dev/null 2>&1
npm install playwright
cat > fetch_boss.mjs << 'EOF'
import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('https://boss.az/vacancies', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(2000);

const jobs = await page.evaluate(() => {
  // Adjust selectors based on actual DOM structure found by inspecting
  // the page — this is a starting point, not guaranteed exact markup.
  const cards = Array.from(document.querySelectorAll('a[href*="/vacancies/"]'));
  return cards.map(card => ({
    href: card.href,
    text: card.innerText.trim(),
  })).filter(j => j.text.length > 0);
});

console.log(JSON.stringify(jobs, null, 2));
await browser.close();
EOF
node fetch_boss.mjs > listing.json
cat listing.json | head -100
```

Expected: a JSON array of job card links/text. Inspect the actual output
to determine the real DOM structure — boss.az's markup may differ from
what the selector above assumes; adjust `document.querySelectorAll(...)`
based on what's actually in the page (use the browser's own dev tools or
`page.content()` to inspect if the above selector returns nothing useful).

- [ ] **Step 2: Visit a sample of individual job posting pages for full detail**

For ~20-30 of the postings found in Step 1, visit each posting's own
page (the `href` from Step 1) and extract: title, company name, city,
salary (if stated), category, description, and the page's own URL as
`source_url`. Write a second Playwright script for this, iterating the
URLs collected in Step 1 — same pattern as the country-by-country tariff
page visits already done for `kargo-directory`'s data (e.g.
`fetch_colibri.mjs`/`fetch_ase.mjs` in that project's history).

- [ ] **Step 3: Convert the salary text to salary_min/salary_max**

boss.az shows salary as one of: a single figure ("600 ₼ / ayda" →
`salary_min = salary_max = 600`), a range ("700 - 1000 ₼" →
`salary_min = 700, salary_max = 1000`), or absent (no salary line →
both NULL). Parse accordingly when building the INSERT statements.

- [ ] **Step 4: Convert posted_at from relative to absolute timestamps**

boss.az shows "Bu gün, HH:MM" (today) or "Dünən, HH:MM" (yesterday) or an
explicit date for older postings. Convert each to an ISO timestamp
relative to the scrape date/time — this is a best-effort approximation
per the spec, not required to be exact to the second.

- [ ] **Step 5: Write the seed SQL script**

Create `job-listings/backend/scripts/seed_jobs.sql` with real `INSERT`
statements built from Steps 2-4's extracted data — 20-30 rows, real
titles/companies/cities/categories/salaries/URLs, no placeholder or
fabricated values (per this project's own established standard from the
`kargo-directory` tariff work — every row must trace back to an actual
scraped posting, not an invented example).

- [ ] **Step 6: Apply to the local test DB and verify**

```bash
psql "postgres://localhost:5432/job_listings_test?sslmode=disable" \
  -f /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend/scripts/seed_jobs.sql
psql "postgres://localhost:5432/job_listings_test?sslmode=disable" -c "SELECT title, company_name, city FROM jobs LIMIT 10;"
```

Expected: real postings listed, matching what Step 2 extracted.

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add job-listings/backend/scripts/seed_jobs.sql
git commit -m "feat(job-listings): seed real job postings scraped from boss.az"
```

---

### Task 6: Deploy the backend

**Files:**
- Create: `/Users/frontend/workspace/me-github/my-servers/job-listings-deploy.md` (server doc, per this workspace's established `my-servers` cache convention)

**Interfaces:**
- Consumes: `job-listings/backend/cmd/server/main.go` (Task 4),
  `seed_jobs.sql` (Task 5).
- Produces: a live backend reachable from the internet, mirroring
  `kargo-directory-api.myteslahubs.com`'s deploy shape.

This task involves real infrastructure changes on a shared production
server. Confirm with the user before running irreversible steps (new
systemd service, new Postgres role/database, new DNS/Caddy config, per
this session's standing operating rules — same caution already exercised
for every `kargo-directory` deploy step).

- [ ] **Step 1: Check for a free port on the server**

```bash
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "ss -ltnp 2>/dev/null | grep -E ':81[0-9][0-9]'"
```

Confirm `8103` (this plan's placeholder default) is actually free; if
not, pick the next open port and update `.env.example`/the systemd unit
accordingly.

- [ ] **Step 2: Create the Postgres role and database**

```bash
DB_PASS=$(openssl rand -base64 24 | tr -d '/+=' | head -c 24)
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 \
  "sudo -u postgres psql -c \"CREATE ROLE job_listings WITH LOGIN PASSWORD '$DB_PASS';\" && sudo -u postgres psql -c \"CREATE DATABASE job_listings OWNER job_listings;\""
```

Save `$DB_PASS` to the session scratchpad (not committed anywhere), same
pattern as `kargo-directory`'s own deploy.

- [ ] **Step 3: Apply the schema and seed data**

```bash
scp -i ~/.ssh/avtopulse_ed25519 /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend/internal/db/schema.sql root@157.180.73.79:/tmp/job_listings_schema.sql
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "PGPASSWORD='$DB_PASS' psql -U job_listings -h localhost -d job_listings -f /tmp/job_listings_schema.sql && rm /tmp/job_listings_schema.sql"

scp -i ~/.ssh/avtopulse_ed25519 /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend/scripts/seed_jobs.sql root@157.180.73.79:/tmp/seed_jobs.sql
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "PGPASSWORD='$DB_PASS' psql -U job_listings -h localhost -d job_listings -f /tmp/seed_jobs.sql && rm /tmp/seed_jobs.sql"
```

- [ ] **Step 4: Build and deploy the Go binary as a systemd service**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend
GOOS=linux GOARCH=amd64 go build -o /tmp/job-listings-backend ./cmd/server
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "useradd --no-create-home --shell /usr/sbin/nologin job-listings 2>&1 || true"
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "mkdir -p /opt/job-listings-backend"
scp -i ~/.ssh/avtopulse_ed25519 /tmp/job-listings-backend root@157.180.73.79:/opt/job-listings-backend/job-listings-backend
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "chmod +x /opt/job-listings-backend/job-listings-backend && chown -R job-listings:job-listings /opt/job-listings-backend"
```

Write and upload a `.env` file (`DATABASE_URL` with the real `$DB_PASS`,
`PORT=8103`) and a systemd unit file mirroring
`kargo-directory-backend.service`'s shape (see
`my-servers/kargo-directory-deploy.md` for the exact unit file template
used there), then:

```bash
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "systemctl daemon-reload && systemctl enable --now job-listings-backend && sleep 1 && systemctl status job-listings-backend --no-pager"
```

- [ ] **Step 5: Add a Caddy block**

```
job-listings-api.myteslahubs.com {
	reverse_proxy 127.0.0.1:8103
}
```

Append to `/etc/caddy/Caddyfile` (backup first), `caddy validate`, then
`systemctl reload caddy`. Requires a Cloudflare DNS A record for
`job-listings-api.myteslahubs.com` pointing at the same IPs used for
`kargo-directory-api` — **this step needs the user to add that DNS
record** (same as `kargo-directory-api`'s own deploy history — Claude has
no Cloudflare panel access).

- [ ] **Step 6: Verify end-to-end**

```bash
curl -s https://job-listings-api.myteslahubs.com/jobs | head -c 300
```

Expected: real seeded job postings returned as JSON.

- [ ] **Step 7: Write the server doc**

Create `/Users/frontend/workspace/me-github/my-servers/job-listings-deploy.md`,
mirroring `kargo-directory-deploy.md`'s structure (DB name/role, port,
systemd unit name, Caddy block, verified-live confirmation) — do not
record the real `$DB_PASS` in this file.

- [ ] **Step 8: Commit the app-side/repo-side changes**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add -A
git commit -m "chore(job-listings): deploy backend to production"
```

(The `my-servers` doc lives in a separate, non-git-tracked cache
directory per this workspace's established convention — no commit needed
there.)

---

### Task 7: Scaffold job-listings RN app

**Files:**
- Create: `job-listings/app/` (generated by RN CLI)

**Interfaces:**
- Produces: a runnable bare RN TypeScript project at `job-listings/app/`.

- [ ] **Step 1: Scaffold with the RN community CLI**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings
npx @react-native-community/cli@latest init JobListingsApp --directory app --package-name com.joblistings.app
rm -rf app/.git
```

- [ ] **Step 2: Install iOS pods**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app/ios
pod install
```

- [ ] **Step 3: Install navigation dependencies**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npm install @react-navigation/native @react-navigation/native-stack react-native-screens react-native-safe-area-context
cd ios && pod install
```

- [ ] **Step 4: Set up jest config for known ESM-transform issues**

Based on `kargo-directory/app`'s established fixes for the same
dependencies, create/modify `job-listings/app/jest.config.js`:

```js
module.exports = {
  preset: '@react-native/jest-preset',
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|react-native-screens|react-native-safe-area-context)/)',
  ],
};
```

(No `@react-native-async-storage` entry needed here — this app has no
auth/token persistence, per spec, so that dependency is never installed.)

- [ ] **Step 5: Verify Metro starts and the app builds**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npx react-native start --port 8191 &
sleep 3
npx react-native run-ios --port 8191
```

Port `8191` — the next free port after `kargo-directory/app`'s `8190`
(only matters if both Metro instances might run simultaneously during
development; verify free with `lsof -ti:8191` first).

Expected: default RN welcome screen boots with no red error screen. Stop
Metro afterward.

- [ ] **Step 6: Set the DEVELOPMENT_TEAM for real-device builds**

Following the same fix already needed for `kargo-directory/app` (see its
git history: `chore(app/ios): set DEVELOPMENT_TEAM for real-device
builds`), add the same team id to
`job-listings/app/ios/JobListingsApp.xcodeproj/project.pbxproj`'s Debug
and Release build configurations:

```
DEVELOPMENT_TEAM = F85DANC8Z4;
```

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add job-listings/app
git commit -m "chore(job-listings): scaffold bare React Native app"
```

---

### Task 8: jobClient API client with tests

**Files:**
- Create: `job-listings/app/src/api/jobClient.ts`
- Test: `job-listings/app/src/api/jobClient.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const JOB_API_BASE = 'https://job-listings-api.myteslahubs.com';

  export interface Job {
    id: string;
    title: string;
    companyName: string;
    city: string | null;
    salaryMin: number | null;
    salaryMax: number | null;
    salaryCurrency: string;
    category: string | null;
    description: string | null;
    sourceUrl: string | null;
    postedAt: string | null;
  }

  export async function listJobs(search?: string, category?: string, city?: string): Promise<Job[]>;
  export async function getJob(id: string): Promise<Job>;
  ```

- [ ] **Step 1: Write the failing test**

Create `job-listings/app/src/api/jobClient.test.ts`:

```ts
import { listJobs, getJob, JOB_API_BASE } from './jobClient';

describe('listJobs', () => {
  afterEach(() => {
    (global.fetch as jest.Mock).mockReset();
  });

  it('fetches all jobs and maps snake_case to camelCase', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            id: '1',
            title: 'SMM-menecer',
            company_name: 'IGNIS ELECTRONICS',
            city: 'Bakı',
            salary_min: 700,
            salary_max: 700,
            salary_currency: 'AZN',
            category: 'Marketinq',
            description: null,
            source_url: 'https://boss.az/vacancies/123',
            posted_at: '2026-09-21T09:57:00Z',
          },
        ],
      }),
    });

    const result = await listJobs();

    expect(result).toEqual([
      {
        id: '1',
        title: 'SMM-menecer',
        companyName: 'IGNIS ELECTRONICS',
        city: 'Bakı',
        salaryMin: 700,
        salaryMax: 700,
        salaryCurrency: 'AZN',
        category: 'Marketinq',
        description: null,
        sourceUrl: 'https://boss.az/vacancies/123',
        postedAt: '2026-09-21T09:57:00Z',
      },
    ]);
    expect(global.fetch).toHaveBeenCalledWith(`${JOB_API_BASE}/jobs`);
  });

  it('combines search, category, and city in the query string', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [] }) });

    await listJobs('menecer', 'Marketinq', 'Bakı');

    expect(global.fetch).toHaveBeenCalledWith(
      `${JOB_API_BASE}/jobs?search=menecer&category=Marketinq&city=Bak%C4%B1`
    );
  });

  it('throws when the response is not ok', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'boom' }) });

    await expect(listJobs()).rejects.toThrow();
  });
});

describe('getJob', () => {
  afterEach(() => {
    (global.fetch as jest.Mock).mockReset();
  });

  it('fetches a single job by id', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          id: '1',
          title: 'SMM-menecer',
          company_name: 'IGNIS ELECTRONICS',
          city: 'Bakı',
          salary_min: 700,
          salary_max: 700,
          salary_currency: 'AZN',
          category: 'Marketinq',
          description: 'Tam iş günü',
          source_url: 'https://boss.az/vacancies/123',
          posted_at: '2026-09-21T09:57:00Z',
        },
      }),
    });

    const result = await getJob('1');

    expect(result.title).toBe('SMM-menecer');
    expect(global.fetch).toHaveBeenCalledWith(`${JOB_API_BASE}/jobs/1`);
  });

  it('throws when the job is not found', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'job not found' }) });

    await expect(getJob('missing')).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npx jest src/api/jobClient.test.ts
```

Expected: FAIL — `Cannot find module './jobClient'`.

- [ ] **Step 3: Write the implementation**

Create `job-listings/app/src/api/jobClient.ts`:

```ts
export const JOB_API_BASE = 'https://job-listings-api.myteslahubs.com';

export interface Job {
  id: string;
  title: string;
  companyName: string;
  city: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string;
  category: string | null;
  description: string | null;
  sourceUrl: string | null;
  postedAt: string | null;
}

interface JobDTO {
  id: string;
  title: string;
  company_name: string;
  city: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string;
  category: string | null;
  description: string | null;
  source_url: string | null;
  posted_at: string | null;
}

function toJob(dto: JobDTO): Job {
  return {
    id: dto.id,
    title: dto.title,
    companyName: dto.company_name,
    city: dto.city,
    salaryMin: dto.salary_min,
    salaryMax: dto.salary_max,
    salaryCurrency: dto.salary_currency,
    category: dto.category,
    description: dto.description,
    sourceUrl: dto.source_url,
    postedAt: dto.posted_at,
  };
}

export async function listJobs(search?: string, category?: string, city?: string): Promise<Job[]> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (category) params.set('category', category);
  if (city) params.set('city', city);
  const query = params.toString();
  const url = query ? `${JOB_API_BASE}/jobs?${query}` : `${JOB_API_BASE}/jobs`;
  const res = await fetch(url);
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.error ?? 'Elanlar yüklənə bilmədi.');
  }
  return (body.data as JobDTO[]).map(toJob);
}

export async function getJob(id: string): Promise<Job> {
  const res = await fetch(`${JOB_API_BASE}/jobs/${id}`);
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.error ?? 'Elan tapılmadı.');
  }
  return toJob(body.data as JobDTO);
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npx jest src/api/jobClient.test.ts
```

Expected: all 5 tests PASS.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add job-listings/app/src/api/jobClient.ts job-listings/app/src/api/jobClient.test.ts
git commit -m "feat(job-listings): add jobClient API client"
```

---

### Task 9: JobListScreen with tests

**Files:**
- Create: `job-listings/app/src/screens/JobListScreen.tsx`
- Test: `job-listings/app/src/screens/JobListScreen.test.tsx`
- Modify: `job-listings/app/package.json` (add `@testing-library/react-native`)

**Interfaces:**
- Consumes: `listJobs`, `Job` from `../api/jobClient` (Task 8).
- Produces: `JobListScreen` component with props
  `{ onSelectJob: (id: string) => void }`.

- [ ] **Step 1: Install the RN testing library**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npm install --save-dev @testing-library/react-native
```

- [ ] **Step 2: Write the failing tests**

Create `job-listings/app/src/screens/JobListScreen.test.tsx`:

```tsx
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { JobListScreen } from './JobListScreen';
import * as jobClient from '../api/jobClient';

jest.mock('../api/jobClient');

const sampleJobs: jobClient.Job[] = [
  {
    id: '1',
    title: 'SMM-menecer',
    companyName: 'IGNIS ELECTRONICS',
    city: 'Bakı',
    salaryMin: 700,
    salaryMax: 700,
    salaryCurrency: 'AZN',
    category: 'Marketinq',
    description: null,
    sourceUrl: null,
    postedAt: null,
  },
  {
    id: '2',
    title: 'Mühasib',
    companyName: 'LifeGuard',
    city: 'Bakı',
    salaryMin: 1000,
    salaryMax: 1200,
    salaryCurrency: 'AZN',
    category: 'Maliyyə',
    description: null,
    sourceUrl: null,
    postedAt: null,
  },
];

describe('JobListScreen', () => {
  afterEach(() => jest.resetAllMocks());

  it('loads and displays jobs on mount', async () => {
    (jobClient.listJobs as jest.Mock).mockResolvedValue(sampleJobs);

    const { findByText } = await render(<JobListScreen onSelectJob={jest.fn()} />);

    expect(await findByText('SMM-menecer')).toBeTruthy();
    expect(await findByText('Mühasib')).toBeTruthy();
  });

  it('re-fetches with the search term when the user types', async () => {
    (jobClient.listJobs as jest.Mock).mockResolvedValue(sampleJobs);

    const { getByPlaceholderText } = await render(<JobListScreen onSelectJob={jest.fn()} />);
    await waitFor(() => expect(jobClient.listJobs).toHaveBeenCalledWith(undefined, undefined, undefined));

    await fireEvent.changeText(getByPlaceholderText('Vəzifə və ya şirkət axtar...'), 'menecer');

    await waitFor(() => expect(jobClient.listJobs).toHaveBeenCalledWith('menecer', undefined, undefined));
  });

  it('renders a "Hamısı" category chip plus one per distinct category in the loaded jobs', async () => {
    (jobClient.listJobs as jest.Mock).mockResolvedValue(sampleJobs);

    const { findByText } = await render(<JobListScreen onSelectJob={jest.fn()} />);

    expect(await findByText('Hamısı')).toBeTruthy();
    expect(await findByText('Marketinq')).toBeTruthy();
    expect(await findByText('Maliyyə')).toBeTruthy();
  });

  it('re-fetches with the category when a category chip is tapped', async () => {
    (jobClient.listJobs as jest.Mock).mockResolvedValue(sampleJobs);

    const { findByText } = await render(<JobListScreen onSelectJob={jest.fn()} />);
    const chip = await findByText('Marketinq');
    await fireEvent.press(chip);

    await waitFor(() => expect(jobClient.listJobs).toHaveBeenCalledWith(undefined, 'Marketinq', undefined));
  });

  it('calls onSelectJob when a job card is tapped', async () => {
    (jobClient.listJobs as jest.Mock).mockResolvedValue(sampleJobs);
    const onSelectJob = jest.fn();

    const { findByText } = await render(<JobListScreen onSelectJob={onSelectJob} />);
    const card = await findByText('SMM-menecer');
    await fireEvent.press(card);

    expect(onSelectJob).toHaveBeenCalledWith('1');
  });

  it('shows the salary range on each job card when present', async () => {
    (jobClient.listJobs as jest.Mock).mockResolvedValue(sampleJobs);

    const { findByText } = await render(<JobListScreen onSelectJob={jest.fn()} />);

    expect(await findByText('1000 - 1200 AZN')).toBeTruthy();
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npx jest src/screens/JobListScreen.test.tsx
```

Expected: FAIL — `Cannot find module './JobListScreen'`.

- [ ] **Step 4: Write the implementation**

Create `job-listings/app/src/screens/JobListScreen.tsx`:

```tsx
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { View, TextInput, Text, FlatList, Pressable, StyleSheet } from 'react-native';
import { listJobs, Job } from '../api/jobClient';

interface Props {
  onSelectJob: (id: string) => void;
}

function formatSalary(job: Job): string | null {
  if (job.salaryMin === null && job.salaryMax === null) return null;
  if (job.salaryMin === job.salaryMax) return `${job.salaryMin} ${job.salaryCurrency}`;
  return `${job.salaryMin} - ${job.salaryMax} ${job.salaryCurrency}`;
}

export function JobListScreen({ onSelectJob }: Props) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [error, setError] = useState<string | null>(null);

  const fetchJobs = useCallback(async (term: string, cat: string | null) => {
    try {
      const result = await listJobs(term === '' ? undefined : term, cat ?? undefined, undefined);
      setJobs(result);
      setError(null);
    } catch {
      setError('Elanlar yüklənə bilmədi.');
    }
  }, []);

  useEffect(() => {
    fetchJobs(search, category);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, category]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    jobs.forEach((j) => {
      if (j.category) set.add(j.category);
    });
    return Array.from(set).sort();
  }, [jobs]);

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.searchInput}
        placeholder="Vəzifə və ya şirkət axtar..."
        placeholderTextColor="#888"
        value={search}
        onChangeText={setSearch}
      />
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.categoryRow}
        data={['__all__', ...availableCategories]}
        keyExtractor={(item) => item}
        renderItem={({ item }) => {
          const isAll = item === '__all__';
          const label = isAll ? 'Hamısı' : item;
          const isSelected = isAll ? category === null : category === item;
          return (
            <Pressable
              style={[styles.chip, isSelected && styles.chipSelected]}
              onPress={() => setCategory(isAll ? null : item)}
            >
              <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>{label}</Text>
            </Pressable>
          );
        }}
      />
      {error && <Text style={styles.error}>{error}</Text>}
      <FlatList
        data={jobs}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const salary = formatSalary(item);
          return (
            <Pressable style={styles.card} onPress={() => onSelectJob(item.id)}>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.cardCompany}>{item.companyName}</Text>
              {item.city && <Text style={styles.cardMeta}>{item.city}</Text>}
              {salary && <Text style={styles.cardSalary}>{salary}</Text>}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  searchInput: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
    color: '#111',
    backgroundColor: '#fff',
  },
  categoryRow: { marginBottom: 16, flexGrow: 0 },
  chip: {
    borderWidth: 1,
    borderColor: '#2563eb',
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginRight: 8,
  },
  chipSelected: { backgroundColor: '#2563eb' },
  chipText: { color: '#2563eb' },
  chipTextSelected: { color: 'white' },
  error: { color: 'red', marginBottom: 12 },
  card: { padding: 16, borderRadius: 8, backgroundColor: '#f3f4f6', marginBottom: 12 },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  cardCompany: { fontSize: 14, color: '#555', marginTop: 2 },
  cardMeta: { fontSize: 13, color: '#888', marginTop: 2 },
  cardSalary: { fontSize: 14, color: '#2563eb', fontWeight: '600', marginTop: 4 },
});
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npx jest src/screens/JobListScreen.test.tsx
```

Expected: all 6 tests PASS.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add job-listings/app/src/screens/JobListScreen.tsx job-listings/app/src/screens/JobListScreen.test.tsx job-listings/app/package.json job-listings/app/package-lock.json
git commit -m "feat(job-listings): add job list screen with search and category filter"
```

---

### Task 10: JobDetailScreen with tests

**Files:**
- Create: `job-listings/app/src/screens/JobDetailScreen.tsx`
- Test: `job-listings/app/src/screens/JobDetailScreen.test.tsx`

**Interfaces:**
- Consumes: `getJob`, `Job` from `../api/jobClient` (Task 8).
- Produces: `JobDetailScreen` component with props `{ jobId: string }`.

- [ ] **Step 1: Write the failing tests**

Create `job-listings/app/src/screens/JobDetailScreen.test.tsx`:

```tsx
import React from 'react';
import { render, waitFor, fireEvent } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { JobDetailScreen } from './JobDetailScreen';
import * as jobClient from '../api/jobClient';

jest.mock('../api/jobClient');
jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native');
  return { ...RN, Linking: { openURL: jest.fn() } };
});

describe('JobDetailScreen', () => {
  afterEach(() => jest.resetAllMocks());

  it('loads and displays the job details', async () => {
    (jobClient.getJob as jest.Mock).mockResolvedValue({
      id: '1',
      title: 'SMM-menecer',
      companyName: 'IGNIS ELECTRONICS',
      city: 'Bakı',
      salaryMin: 700,
      salaryMax: 700,
      salaryCurrency: 'AZN',
      category: 'Marketinq',
      description: 'Tam iş günü, elastik saatlar.',
      sourceUrl: 'https://boss.az/vacancies/123',
      postedAt: '2026-09-21T09:57:00Z',
    });

    const { findByText } = await render(<JobDetailScreen jobId="1" />);

    expect(await findByText('SMM-menecer')).toBeTruthy();
    expect(await findByText('IGNIS ELECTRONICS')).toBeTruthy();
    expect(await findByText('Bakı')).toBeTruthy();
    expect(await findByText('700 AZN')).toBeTruthy();
    expect(await findByText('Tam iş günü, elastik saatlar.')).toBeTruthy();
  });

  it('shows an error message when the fetch fails', async () => {
    (jobClient.getJob as jest.Mock).mockRejectedValue(new Error('Elan tapılmadı.'));

    const { findByText } = await render(<JobDetailScreen jobId="missing" />);

    expect(await findByText('Elan tapılmadı.')).toBeTruthy();
  });

  it('opens the source URL in the system browser when the link button is tapped', async () => {
    (jobClient.getJob as jest.Mock).mockResolvedValue({
      id: '1',
      title: 'SMM-menecer',
      companyName: 'IGNIS ELECTRONICS',
      city: 'Bakı',
      salaryMin: 700,
      salaryMax: 700,
      salaryCurrency: 'AZN',
      category: 'Marketinq',
      description: null,
      sourceUrl: 'https://boss.az/vacancies/123',
      postedAt: null,
    });

    const { findByText } = await render(<JobDetailScreen jobId="1" />);
    const link = await findByText('Orijinal elana bax');
    await fireEvent.press(link);

    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith('https://boss.az/vacancies/123'));
  });

  it('does not show the source link button when sourceUrl is null', async () => {
    (jobClient.getJob as jest.Mock).mockResolvedValue({
      id: '1',
      title: 'SMM-menecer',
      companyName: 'IGNIS ELECTRONICS',
      city: null,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: 'AZN',
      category: null,
      description: null,
      sourceUrl: null,
      postedAt: null,
    });

    const { findByText, queryByText } = await render(<JobDetailScreen jobId="1" />);
    await findByText('SMM-menecer');

    expect(queryByText('Orijinal elana bax')).toBeNull();
  });
});
```

Note on WebView reuse (per the spec's deferred decision): this plan uses
`Linking.openURL` (system browser), not the `kargo-directory` in-app
WebView component — `job-listings/app` is a separate RN project with its
own `node_modules` and no dependency on `kargo-directory/app`'s source
tree, so importing that component isn't straightforward without either
duplicating the file or introducing a shared package, and the spec
explicitly allows falling back to `Linking.openURL` when reuse isn't
straightforward. If a shared component library across both apps becomes
valuable later, that's a separate, bigger restructuring — not done here.

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npx jest src/screens/JobDetailScreen.test.tsx
```

Expected: FAIL — `Cannot find module './JobDetailScreen'`.

- [ ] **Step 3: Write the implementation**

Create `job-listings/app/src/screens/JobDetailScreen.tsx`:

```tsx
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, Linking } from 'react-native';
import { getJob, Job } from '../api/jobClient';

interface Props {
  jobId: string;
}

function formatSalary(job: Job): string | null {
  if (job.salaryMin === null && job.salaryMax === null) return null;
  if (job.salaryMin === job.salaryMax) return `${job.salaryMin} ${job.salaryCurrency}`;
  return `${job.salaryMin} - ${job.salaryMax} ${job.salaryCurrency}`;
}

export function JobDetailScreen({ jobId }: Props) {
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getJob(jobId)
      .then((result) => {
        if (!cancelled) setJob(result);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Elan tapılmadı.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator />
      </View>
    );
  }

  if (error || !job) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>{error ?? 'Elan tapılmadı.'}</Text>
      </View>
    );
  }

  const salary = formatSalary(job);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{job.title}</Text>
      <Text style={styles.company}>{job.companyName}</Text>
      {job.city && <Text style={styles.detail}>{job.city}</Text>}
      {salary && <Text style={styles.salary}>{salary}</Text>}
      {job.category && <Text style={styles.detail}>{job.category}</Text>}
      {job.description && <Text style={styles.description}>{job.description}</Text>}
      {job.sourceUrl && (
        <Pressable style={styles.linkButton} onPress={() => Linking.openURL(job.sourceUrl!)}>
          <Text style={styles.linkButtonText}>Orijinal elana bax</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 22, fontWeight: 'bold', marginBottom: 4 },
  company: { fontSize: 16, color: '#333', marginBottom: 12 },
  detail: { fontSize: 15, marginBottom: 8, color: '#555' },
  salary: { fontSize: 16, color: '#2563eb', fontWeight: '600', marginBottom: 8 },
  description: { fontSize: 15, marginTop: 12, marginBottom: 16, color: '#333' },
  linkButton: {
    backgroundColor: '#2563eb',
    borderRadius: 8,
    padding: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  linkButtonText: { color: 'white', fontWeight: '600' },
  error: { color: 'red' },
});
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npx jest src/screens/JobDetailScreen.test.tsx
```

Expected: all 4 tests PASS.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add job-listings/app/src/screens/JobDetailScreen.tsx job-listings/app/src/screens/JobDetailScreen.test.tsx
git commit -m "feat(job-listings): add job detail screen"
```

---

### Task 11: Navigation wiring

**Files:**
- Create: `job-listings/app/src/navigation/RootNavigator.tsx`
- Modify: `job-listings/app/App.tsx`

**Interfaces:**
- Consumes: `JobListScreen` (Task 9), `JobDetailScreen` (Task 10).
- Produces: the wired app.

- [ ] **Step 1: Write the navigator**

Create `job-listings/app/src/navigation/RootNavigator.tsx`:

```tsx
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { JobListScreen } from '../screens/JobListScreen';
import { JobDetailScreen } from '../screens/JobDetailScreen';

type RootStackParamList = {
  JobList: undefined;
  JobDetail: { jobId: string };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen name="JobList" options={{ title: 'İş Elanları' }}>
          {({ navigation }) => (
            <JobListScreen onSelectJob={(id) => navigation.navigate('JobDetail', { jobId: id })} />
          )}
        </Stack.Screen>
        <Stack.Screen name="JobDetail" options={{ title: 'Elan Detalı' }}>
          {({ route }) => <JobDetailScreen jobId={route.params.jobId} />}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
}
```

- [ ] **Step 2: Wire it into App.tsx**

Replace `job-listings/app/App.tsx`'s contents:

```tsx
import React from 'react';
import { RootNavigator } from './src/navigation/RootNavigator';

export default function App() {
  return <RootNavigator />;
}
```

- [ ] **Step 3: Run the full app test suite**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npx jest
npx tsc --noEmit
```

Expected: all tests PASS, no type errors.

- [ ] **Step 4: Manual smoke test**

No CI/simulator UI-tap automation exists in this environment (same
established limitation as `kargo-directory`). Build and run on the real
device or simulator, verify by hand:

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npx react-native start --port 8191 &
sleep 3
npx react-native run-ios --port 8191
```

1. App opens to the job list, real seeded postings visible.
2. Category chips appear below the search bar; tapping one filters the
   list.
3. Typing in the search bar filters by title/company.
4. Tapping a job card navigates to its detail screen with the right
   title/company/city/salary/description.
5. Tapping "Orijinal elana bax" opens the source URL in the system
   browser (Safari), not an in-app view.

Stop Metro afterward.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add job-listings/app/src/navigation/RootNavigator.tsx job-listings/app/App.tsx
git commit -m "feat(job-listings): wire navigation between job list and detail screens"
```

---

## Final Verification

- [ ] **Run the full backend test suite**

```bash
export JOB_LISTINGS_TEST_DB="postgres://localhost:5432/job_listings_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend
go test ./...
```

- [ ] **Run the full app test suite**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npx jest
```

- [ ] **Confirm kargo-directory is unaffected by the restructuring**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/kargo-directory/backend
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
go test ./...
cd /Users/frontend/workspace/me-github/muqayise-az/kargo-directory/app
npx jest
```

- [ ] **Confirm the live job-listings API works end-to-end**

```bash
curl -s https://job-listings-api.myteslahubs.com/jobs | python3 -m json.tool | head -30
```

- [ ] **Confirm git status is clean**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az && git status
```

- [ ] **Update the repo README** to document the new `job-listings/`
  sub-project alongside `kargo-directory/`, mirroring the existing
  README's structure/depth for the kargo-directory section.
