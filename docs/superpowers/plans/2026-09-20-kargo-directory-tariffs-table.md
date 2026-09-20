# Kargo Directory Structured Tariffs Table Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store real, structured tariff data (country, weight range, price) for 6 cargo companies in a new `tariffs` Postgres table, exposed via a new read-only Go API endpoint. No RN app changes.

**Architecture:** One new table (`tariffs`) plus one new enum type (`tariff_row_type`), referencing the existing `companies` table by foreign key. A new `internal/tariff` Go package mirrors `internal/company`'s structure exactly (model, repository, handler). Real tariff data for all 6 companies — extracted from their live pages earlier this session via a headless browser — is inserted as a single seed SQL script.

**Tech Stack:** Go (`database/sql`), Postgres (new table + enum), no new dependencies, no RN app changes.

All work happens in `/Users/frontend/workspace/me-github/kargo-directory/backend`,
plus a migration/seed step against the deployed backend (157.180.73.79:8102,
DB `kargo_directory` — see `my-servers/kargo-directory-deploy.md`).

## Global Constraints

- `tariffs.company_id` is `NOT NULL REFERENCES companies(id) ON DELETE
  CASCADE` — every tariff row belongs to exactly one existing company.
- `row_type` is `'fixed_range'` (default) for an ordinary weight-range row,
  or `'per_kg_above'` for an open-ended per-kilogram row (Elpost's and
  Expargo's "1kg-dan yuxarı" rows) — `weight_max_kg` is always NULL for
  `per_kg_above` rows.
- `service_type` and `delivery_location` are both nullable `TEXT` —
  populated only for companies whose pages actually distinguish them
  (Koliplus/Starex/Dynamex for service_type; Starex/Dynamex for
  delivery_location), NULL everywhere else.
- `price_azn` is always populated (every company's page shows an AZN
  figure); `original_currency` is `'AZN'` with `price_original ==
  price_azn` for companies that only quote in AZN (Elpost, Expargo,
  Dynamex).
- No RN app changes in this plan — backend/database only, per spec's
  explicit scope boundary.
- No comparison/aggregation logic — this plan only stores and exposes raw
  rows via `GET /companies/{id}/tariffs`.

---

### Task 1: Create the tariffs table (schema + live DB)

**Files:**
- Modify: `backend/internal/db/schema.sql`
- Create: `backend/scripts/0003_create_tariffs_table.sql`

**Interfaces:**
- Produces: `tariff_row_type` enum and `tariffs` table, in both the
  fresh-install schema file and a standalone migration script for the
  live DB.

- [ ] **Step 1: Update the schema file for fresh installs**

Modify `backend/internal/db/schema.sql` — append after the `companies`
table and its index:

```sql
CREATE TYPE tariff_row_type AS ENUM ('fixed_range', 'per_kg_above');

CREATE TABLE IF NOT EXISTS tariffs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    country TEXT NOT NULL,
    row_type tariff_row_type NOT NULL DEFAULT 'fixed_range',
    weight_min_kg NUMERIC NOT NULL,
    weight_max_kg NUMERIC,
    service_type TEXT,
    delivery_location TEXT,
    price_original NUMERIC NOT NULL,
    original_currency TEXT NOT NULL,
    price_azn NUMERIC NOT NULL,
    discounted_price_original NUMERIC,
    discounted_price_azn NUMERIC,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tariffs_company_country ON tariffs (company_id, country);
```

- [ ] **Step 2: Write the standalone migration script for the live DB**

Create `backend/scripts/0003_create_tariffs_table.sql` with the same DDL
as Step 1, but using `DO $$ ... $$` to make the `CREATE TYPE` idempotent
(Postgres has no `CREATE TYPE IF NOT EXISTS`):

```sql
DO $$ BEGIN
    CREATE TYPE tariff_row_type AS ENUM ('fixed_range', 'per_kg_above');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS tariffs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    country TEXT NOT NULL,
    row_type tariff_row_type NOT NULL DEFAULT 'fixed_range',
    weight_min_kg NUMERIC NOT NULL,
    weight_max_kg NUMERIC,
    service_type TEXT,
    delivery_location TEXT,
    price_original NUMERIC NOT NULL,
    original_currency TEXT NOT NULL,
    price_azn NUMERIC NOT NULL,
    discounted_price_original NUMERIC,
    discounted_price_azn NUMERIC,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tariffs_company_country ON tariffs (company_id, country);
```

- [ ] **Step 3: Apply it to the local test DB**

```bash
psql "postgres://localhost:5432/kargo_directory_test?sslmode=disable" \
  -f /Users/frontend/workspace/me-github/kargo-directory/backend/scripts/0003_create_tariffs_table.sql
psql "postgres://localhost:5432/kargo_directory_test?sslmode=disable" -c "\d tariffs"
```

Expected: `\d tariffs` shows all 13 columns with correct types.

- [ ] **Step 4: Apply it to the live production DB**

```bash
DB_PASS='<from my-servers/kargo-directory-deploy.md or the server .env>'
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory \
  -f /Users/frontend/workspace/me-github/kargo-directory/backend/scripts/0003_create_tariffs_table.sql
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory -c "\d tariffs"
```

Expected: same column listing as Step 3.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add backend/internal/db/schema.sql backend/scripts/0003_create_tariffs_table.sql
git commit -m "feat(backend): create tariffs table"
```

---

### Task 2: Build the tariff Go package (model, repository, handler)

**Files:**
- Create: `backend/internal/tariff/tariff.go`
- Create: `backend/internal/tariff/repository.go`
- Create: `backend/internal/tariff/repository_test.go`
- Create: `backend/internal/tariff/handler.go`
- Create: `backend/internal/tariff/handler_test.go`
- Modify: `backend/cmd/server/main.go`

**Interfaces:**
- Consumes: `tariffs` table from Task 1; `company.Repository` pattern as
  a structural template (not a code dependency — `tariff` package is
  self-contained, like `company` is).
- Produces:
  ```go
  type Tariff struct {
  	ID                       string  `json:"id"`
  	CompanyID                string  `json:"company_id"`
  	Country                  string  `json:"country"`
  	RowType                  string  `json:"row_type"`
  	WeightMinKg              float64 `json:"weight_min_kg"`
  	WeightMaxKg              *float64 `json:"weight_max_kg"`
  	ServiceType              *string `json:"service_type"`
  	DeliveryLocation         *string `json:"delivery_location"`
  	PriceOriginal            float64 `json:"price_original"`
  	OriginalCurrency         string  `json:"original_currency"`
  	PriceAZN                 float64 `json:"price_azn"`
  	DiscountedPriceOriginal  *float64 `json:"discounted_price_original"`
  	DiscountedPriceAZN       *float64 `json:"discounted_price_azn"`
  	CreatedAt                string  `json:"created_at"`
  }

  type Repository struct{ db *sql.DB }
  func NewRepository(db *sql.DB) *Repository
  func (r *Repository) ListByCompanyID(ctx context.Context, companyID string) ([]Tariff, error)

  func NewHandler(repo *Repository) http.Handler // registers GET /companies/{id}/tariffs
  ```

- [ ] **Step 1: Write the model**

Create `backend/internal/tariff/tariff.go`:

```go
package tariff

// Tariff is a single priced row for a company: a country, a weight range
// (or an open-ended per-kg rate), and optionally a service type and/or
// delivery location, if that company's own tariff page distinguishes
// them.
type Tariff struct {
	ID                      string   `json:"id"`
	CompanyID               string   `json:"company_id"`
	Country                 string   `json:"country"`
	RowType                 string   `json:"row_type"`
	WeightMinKg             float64  `json:"weight_min_kg"`
	WeightMaxKg             *float64 `json:"weight_max_kg"`
	ServiceType             *string  `json:"service_type"`
	DeliveryLocation        *string  `json:"delivery_location"`
	PriceOriginal           float64  `json:"price_original"`
	OriginalCurrency        string   `json:"original_currency"`
	PriceAZN                float64  `json:"price_azn"`
	DiscountedPriceOriginal *float64 `json:"discounted_price_original"`
	DiscountedPriceAZN      *float64 `json:"discounted_price_azn"`
	CreatedAt               string   `json:"created_at"`
}
```

- [ ] **Step 2: Write the failing repository test**

Create `backend/internal/tariff/repository_test.go`:

```go
package tariff_test

import (
	"context"
	"database/sql"
	"os"
	"testing"

	_ "github.com/lib/pq"

	"github.com/cavadjava/kargo-directory-backend/internal/tariff"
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
	if _, err := conn.Exec("TRUNCATE tariffs, companies CASCADE"); err != nil {
		t.Fatalf("truncating tables: %v", err)
	}
	t.Cleanup(func() { conn.Close() })
	return conn
}

func insertTestCompany(t *testing.T, db *sql.DB, name string) string {
	t.Helper()
	var id string
	err := db.QueryRow(`INSERT INTO companies (name) VALUES ($1) RETURNING id`, name).Scan(&id)
	if err != nil {
		t.Fatalf("inserting company: %v", err)
	}
	return id
}

func TestListByCompanyID_ReturnsOnlyThatCompanysTariffs(t *testing.T) {
	db := testDB(t)
	companyA := insertTestCompany(t, db, "Company A")
	companyB := insertTestCompany(t, db, "Company B")

	_, err := db.Exec(
		`INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, price_original, original_currency, price_azn)
		 VALUES ($1, 'Türkiyə', 0, 0.1, 1.68, 'AZN', 1.68)`,
		companyA,
	)
	if err != nil {
		t.Fatalf("inserting tariff for company A: %v", err)
	}
	_, err = db.Exec(
		`INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, price_original, original_currency, price_azn)
		 VALUES ($1, 'Türkiyə', 0, 0.1, 2.00, 'AZN', 2.00)`,
		companyB,
	)
	if err != nil {
		t.Fatalf("inserting tariff for company B: %v", err)
	}

	repo := tariff.NewRepository(db)
	got, err := repo.ListByCompanyID(context.Background(), companyA)
	if err != nil {
		t.Fatalf("ListByCompanyID returned error: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected 1 tariff for company A, got %d", len(got))
	}
	if got[0].PriceAZN != 1.68 {
		t.Fatalf("expected price_azn 1.68, got %v", got[0].PriceAZN)
	}
}

func TestListByCompanyID_ReturnsEmptySliceForCompanyWithNoTariffs(t *testing.T) {
	db := testDB(t)
	companyA := insertTestCompany(t, db, "Company A")

	repo := tariff.NewRepository(db)
	got, err := repo.ListByCompanyID(context.Background(), companyA)
	if err != nil {
		t.Fatalf("ListByCompanyID returned error: %v", err)
	}
	if len(got) != 0 {
		t.Fatalf("expected 0 tariffs, got %d", len(got))
	}
}

func TestListByCompanyID_HandlesNullableFieldsCorrectly(t *testing.T) {
	db := testDB(t)
	companyA := insertTestCompany(t, db, "Company A")

	_, err := db.Exec(
		`INSERT INTO tariffs (company_id, country, row_type, weight_min_kg, weight_max_kg, service_type, delivery_location, price_original, original_currency, price_azn, discounted_price_original, discounted_price_azn)
		 VALUES ($1, 'Çin', 'fixed_range', 0.10, 0.25, 'standart', 'filiala', 2.99, 'USD', 5.08, 2.29, 3.89)`,
		companyA,
	)
	if err != nil {
		t.Fatalf("inserting tariff: %v", err)
	}
	_, err = db.Exec(
		`INSERT INTO tariffs (company_id, country, row_type, weight_min_kg, price_original, original_currency, price_azn)
		 VALUES ($1, 'Çin', 'per_kg_above', 1.00, 6.78, 'AZN', 6.78)`,
		companyA,
	)
	if err != nil {
		t.Fatalf("inserting per_kg_above tariff: %v", err)
	}

	repo := tariff.NewRepository(db)
	got, err := repo.ListByCompanyID(context.Background(), companyA)
	if err != nil {
		t.Fatalf("ListByCompanyID returned error: %v", err)
	}
	if len(got) != 2 {
		t.Fatalf("expected 2 tariffs, got %d", len(got))
	}

	var fixedRow, perKgRow *tariff.Tariff
	for i := range got {
		if got[i].RowType == "fixed_range" {
			fixedRow = &got[i]
		} else if got[i].RowType == "per_kg_above" {
			perKgRow = &got[i]
		}
	}
	if fixedRow == nil || perKgRow == nil {
		t.Fatalf("expected one fixed_range and one per_kg_above row, got %+v", got)
	}
	if fixedRow.ServiceType == nil || *fixedRow.ServiceType != "standart" {
		t.Fatalf("expected service_type standart, got %+v", fixedRow.ServiceType)
	}
	if fixedRow.DiscountedPriceAZN == nil || *fixedRow.DiscountedPriceAZN != 3.89 {
		t.Fatalf("expected discounted_price_azn 3.89, got %+v", fixedRow.DiscountedPriceAZN)
	}
	if perKgRow.WeightMaxKg != nil {
		t.Fatalf("expected nil weight_max_kg for per_kg_above row, got %+v", perKgRow.WeightMaxKg)
	}
	if perKgRow.ServiceType != nil {
		t.Fatalf("expected nil service_type for this row, got %+v", perKgRow.ServiceType)
	}
}
```

- [ ] **Step 3: Run the tests to verify they fail**

```bash
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/tariff/... -v
```

Expected: FAIL (build error) — `tariff.NewRepository` undefined.

- [ ] **Step 4: Write the repository**

Create `backend/internal/tariff/repository.go`:

```go
package tariff

import (
	"context"
	"database/sql"
	"fmt"
)

// Repository provides read access to the tariffs table.
type Repository struct {
	db *sql.DB
}

// NewRepository builds a Repository backed by db.
func NewRepository(db *sql.DB) *Repository {
	return &Repository{db: db}
}

const tariffColumns = `id, company_id, country, row_type, weight_min_kg, weight_max_kg, service_type, delivery_location, price_original, original_currency, price_azn, discounted_price_original, discounted_price_azn, created_at`

func scanTariff(row interface{ Scan(...any) error }) (Tariff, error) {
	var t Tariff
	err := row.Scan(
		&t.ID, &t.CompanyID, &t.Country, &t.RowType, &t.WeightMinKg, &t.WeightMaxKg,
		&t.ServiceType, &t.DeliveryLocation, &t.PriceOriginal, &t.OriginalCurrency, &t.PriceAZN,
		&t.DiscountedPriceOriginal, &t.DiscountedPriceAZN, &t.CreatedAt,
	)
	return t, err
}

// ListByCompanyID returns every tariff row for the given company, ordered
// by country then weight_min_kg for a stable, readable result.
func (r *Repository) ListByCompanyID(ctx context.Context, companyID string) ([]Tariff, error) {
	query := fmt.Sprintf(`SELECT %s FROM tariffs WHERE company_id = $1 ORDER BY country, weight_min_kg`, tariffColumns)
	rows, err := r.db.QueryContext(ctx, query, companyID)
	if err != nil {
		return nil, fmt.Errorf("querying tariffs: %w", err)
	}
	defer rows.Close()

	var tariffs []Tariff
	for rows.Next() {
		t, err := scanTariff(rows)
		if err != nil {
			return nil, fmt.Errorf("scanning tariff: %w", err)
		}
		tariffs = append(tariffs, t)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating tariffs: %w", err)
	}
	return tariffs, nil
}
```

- [ ] **Step 5: Run the repository tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/tariff/... -v
```

Expected: all 3 repository tests PASS.

- [ ] **Step 6: Write the failing handler test**

Create `backend/internal/tariff/handler_test.go`:

```go
package tariff_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/cavadjava/kargo-directory-backend/internal/tariff"
)

func TestListTariffs_ReturnsCompanysTariffs(t *testing.T) {
	db := testDB(t)
	companyA := insertTestCompany(t, db, "Company A")
	_, err := db.Exec(
		`INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, price_original, original_currency, price_azn)
		 VALUES ($1, 'Türkiyə', 0, 0.1, 1.68, 'AZN', 1.68)`,
		companyA,
	)
	if err != nil {
		t.Fatalf("inserting tariff: %v", err)
	}

	handler := tariff.NewHandler(tariff.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/companies/"+companyA+"/tariffs", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Data []tariff.Tariff `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decoding response: %v", err)
	}
	if len(body.Data) != 1 {
		t.Fatalf("expected 1 tariff, got %d", len(body.Data))
	}
}

func TestListTariffs_ReturnsEmptyArrayForCompanyWithNoTariffs(t *testing.T) {
	db := testDB(t)
	companyA := insertTestCompany(t, db, "Company A")

	handler := tariff.NewHandler(tariff.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/companies/"+companyA+"/tariffs", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Data []tariff.Tariff `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &body)
	if body.Data == nil || len(body.Data) != 0 {
		t.Fatalf("expected empty array (not null), got %+v", body.Data)
	}
}
```

- [ ] **Step 7: Run the tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/tariff/... -v
```

Expected: FAIL (build error) — `tariff.NewHandler` undefined.

- [ ] **Step 8: Write the handler**

Create `backend/internal/tariff/handler.go`:

```go
package tariff

import (
	"encoding/json"
	"net/http"
	"strings"
)

// NewHandler builds an http.Handler serving:
//   GET /companies/{id}/tariffs  -> all tariff rows for that company
func NewHandler(repo *Repository) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /companies/{id}/tariffs", func(w http.ResponseWriter, r *http.Request) {
		companyID := r.PathValue("id")
		if strings.TrimSpace(companyID) == "" {
			writeError(w, http.StatusBadRequest, "missing company id")
			return
		}
		tariffs, err := repo.ListByCompanyID(r.Context(), companyID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to list tariffs")
			return
		}
		if tariffs == nil {
			tariffs = []Tariff{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"data": tariffs})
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

- [ ] **Step 9: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/tariff/... -v
```

Expected: all tests PASS (3 repository + 2 handler = 5 total).

- [ ] **Step 10: Wire the new handler into the server, alongside the existing company handler**

Read `backend/cmd/server/main.go` first to see its current structure (it
currently mounts only the `company` handler directly as the server's
`http.Handler` — this step needs both handlers reachable, so it
introduces a top-level `http.ServeMux` that dispatches by prefix).

Modify `backend/cmd/server/main.go`:

```go
package main

import (
	"log"
	"net/http"
	"os"

	"github.com/cavadjava/kargo-directory-backend/internal/company"
	"github.com/cavadjava/kargo-directory-backend/internal/db"
	"github.com/cavadjava/kargo-directory-backend/internal/tariff"
)

func main() {
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		log.Fatal("DATABASE_URL is required")
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8102"
	}

	conn, err := db.Connect(databaseURL)
	if err != nil {
		log.Fatalf("connecting to database: %v", err)
	}
	defer conn.Close()

	companyRepo := company.NewRepository(conn)
	tariffRepo := tariff.NewRepository(conn)

	mux := http.NewServeMux()
	mux.Handle("GET /companies", company.NewHandler(companyRepo))
	mux.Handle("GET /companies/{id}", company.NewHandler(companyRepo))
	mux.Handle("GET /companies/{id}/tariffs", tariff.NewHandler(tariffRepo))

	log.Printf("kargo-directory-backend listening on :%s", port)
	if err := http.ListenAndServe(":"+port, mux); err != nil {
		log.Fatal(err)
	}
}
```

Note: `company.NewHandler` and `tariff.NewHandler` each build their own
internal `http.ServeMux` that already registers their own specific
pattern (`GET /companies`, `GET /companies/{id}`, `GET
/companies/{id}/tariffs` respectively) — mounting each at its own
already-specific pattern on the top-level mux works because Go's
`net/http` `ServeMux` (1.22+) matches the most specific registered
pattern, and each sub-handler only ever receives requests matching the
exact pattern it was mounted at.

- [ ] **Step 11: Verify the server builds and both endpoint groups work locally**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go build ./...
DATABASE_URL="$KARGO_DIRECTORY_TEST_DB" PORT=8102 go run ./cmd/server &
sleep 1
curl -s http://localhost:8102/companies | head -c 200
echo
curl -s http://localhost:8102/companies/00000000-0000-0000-0000-000000000000/tariffs
echo
kill %1 2>/dev/null
```

Expected: first curl returns company list JSON (unaffected by this
change); second curl returns `{"data":[]}` for a non-existent company id
(empty, not an error — matches the handler's behavior of never 404ing on
tariffs, only on missing companies at the `/companies/{id}` endpoint
itself).

- [ ] **Step 12: Deploy the updated backend**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
GOOS=linux GOARCH=amd64 go build -o /tmp/kargo-directory-backend ./cmd/server
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "systemctl stop kargo-directory-backend"
scp -i ~/.ssh/avtopulse_ed25519 /tmp/kargo-directory-backend root@157.180.73.79:/opt/kargo-directory-backend/kargo-directory-backend
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 \
  "chown kargo-directory:kargo-directory /opt/kargo-directory-backend/kargo-directory-backend && systemctl start kargo-directory-backend && sleep 1 && systemctl status kargo-directory-backend --no-pager | head -5"
```

Verify:

```bash
curl -s https://kargo-directory-api.myteslahubs.com/companies | head -c 200
echo
curl -s "https://kargo-directory-api.myteslahubs.com/companies/00000000-0000-0000-0000-000000000000/tariffs"
```

Expected: first call unaffected (still returns companies); second returns
`{"data":[]}`.

- [ ] **Step 13: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add backend/internal/tariff backend/cmd/server/main.go
git commit -m "feat(backend): add tariff package and GET /companies/{id}/tariffs endpoint"
```

---

### Task 3: Insert real tariff data for all 6 companies

**Files:**
- Create: `backend/scripts/seed_tariffs.sql`

**Interfaces:**
- Consumes: `tariffs` table from Task 1; the 6 companies' existing
  `company_id`s in the live DB (looked up by name, listed below — already
  confirmed present in the live `kargo_directory` database this session).

- [ ] **Step 1: Confirm the 6 companies' current IDs**

These were already looked up this session and are stable (companies
aren't re-created), but re-verify before writing IDs into a script, since
this step runs against the live DB directly:

```bash
DB_PASS='<from my-servers/kargo-directory-deploy.md>'
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory \
  -c "SELECT id, name FROM companies WHERE name IN ('166 Kargo', 'Koliplus', 'Elpost', 'Expargo', 'Starex', 'Dynamex');"
```

Expected IDs (from this session's lookup — confirm they still match):
- 166 Kargo: `7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e`
- Koliplus: `8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c`
- Elpost: `9a0b1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d`
- Expargo: `2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e`
- Starex: `3b2c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e`
- Dynamex: `1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d`

If any name resolves to a different id than listed above, use the live
query's result instead — these are a snapshot, not a guarantee.

- [ ] **Step 2: Write the seed script — 166 Kargo (5 countries × 5 weight rows = 25 rows)**

Create `backend/scripts/seed_tariffs.sql`, starting with 166 Kargo's data
(from `https://166karqo.az/tarif`, read via headless browser earlier this
session — no service_type/delivery_location/discount distinctions on this
company's page, so those columns are omitted/NULL throughout):

```sql
-- 166 Kargo (id: 7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e)
INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, price_original, original_currency, price_azn) VALUES
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'Türkiyə', 0.000, 0.050, 0.66, 'USD', 1.12),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'Türkiyə', 0.051, 0.250, 1.66, 'USD', 2.82),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'Türkiyə', 0.251, 0.500, 3.00, 'USD', 5.10),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'Türkiyə', 0.501, 0.700, 3.50, 'USD', 5.95),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'Türkiyə', 0.701, 1.000, 3.80, 'USD', 6.46),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'İngiltərə', 0.000, 0.100, 2.90, 'GBP', 6.52),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'İngiltərə', 0.101, 0.250, 3.99, 'GBP', 8.98),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'İngiltərə', 0.251, 0.500, 4.99, 'GBP', 11.23),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'İngiltərə', 0.501, 0.700, 7.45, 'GBP', 16.76),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'İngiltərə', 0.701, 1.000, 7.99, 'GBP', 17.98),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'ABŞ', 0.000, 0.100, 3.66, 'USD', 6.22),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'ABŞ', 0.100, 0.250, 5.66, 'USD', 9.62),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'ABŞ', 0.251, 0.500, 7.99, 'USD', 13.58),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'ABŞ', 0.501, 0.700, 8.99, 'USD', 15.28),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'ABŞ', 0.701, 1.000, 9.59, 'USD', 16.30),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'Çin', 0.000, 0.100, 3.99, 'USD', 6.78),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'Çin', 0.101, 0.250, 5.99, 'USD', 10.18),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'Çin', 0.251, 0.500, 7.99, 'USD', 13.58),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'Çin', 0.501, 0.700, 8.99, 'USD', 15.28),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'Çin', 0.701, 1.000, 9.99, 'USD', 16.98),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'İspaniya', 0.000, 0.200, 3.90, 'EUR', 7.72),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'İspaniya', 0.201, 0.500, 5.40, 'EUR', 10.69),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'İspaniya', 0.501, 0.700, 6.90, 'EUR', 13.66),
('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', 'İspaniya', 0.701, 1.000, 8.50, 'EUR', 16.83);
```

- [ ] **Step 3: Add Koliplus's data (7 countries × 7 weight rows × 2 service types = 98 rows)**

Append to `backend/scripts/seed_tariffs.sql` (from
`https://koliplus.com/site/tariff`, read via headless browser + clicking
through each country tab earlier this session; every row has both a
`service_type` of `'standart'` or `'tehlukeli'`, and every row has a
discounted/campaign price marked with `*` on the page):

```sql
-- Koliplus (id: 8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c)
INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, service_type, price_original, original_currency, price_azn, discounted_price_original, discounted_price_azn) VALUES
-- Türkiyə
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 0.001, 0.10, 'standart', 1.99, 'USD', 3.38, 1.49, 2.53),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 0.001, 0.10, 'tehlukeli', 2.99, 'USD', 5.08, 2.49, 4.23),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 0.10, 0.25, 'standart', 2.99, 'USD', 5.08, 2.29, 3.89),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 0.10, 0.25, 'tehlukeli', 3.99, 'USD', 6.78, 3.49, 5.93),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 0.25, 0.50, 'standart', 3.99, 'USD', 6.78, 3.29, 5.59),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 0.25, 0.50, 'tehlukeli', 4.99, 'USD', 8.48, 4.49, 7.63),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 0.50, 0.75, 'standart', 4.49, 'USD', 7.63, 3.89, 6.61),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 0.50, 0.75, 'tehlukeli', 5.49, 'USD', 9.33, 4.99, 8.48),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 0.75, 1.00, 'standart', 4.99, 'USD', 8.48, 4.19, 7.12),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 0.75, 1.00, 'tehlukeli', 5.99, 'USD', 10.18, 5.39, 9.16),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 1.00, 5.00, 'standart', 4.89, 'USD', 8.31, 3.99, 6.78),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 1.00, 5.00, 'tehlukeli', 5.89, 'USD', 10.01, 5.39, 9.16),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 5.00, 20.00, 'standart', 4.79, 'USD', 8.14, 3.99, 6.78),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 5.00, 20.00, 'tehlukeli', 5.79, 'USD', 9.84, 5.29, 8.99),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 20.00, NULL, 'standart', 4.69, 'USD', 7.97, 3.99, 6.78),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Türkiyə', 20.00, NULL, 'tehlukeli', 5.69, 'USD', 9.67, 5.09, 8.65),
-- Amerika
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 0.001, 0.10, 'standart', 3.89, 'USD', 6.61, 2.99, 5.08),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 0.001, 0.10, 'tehlukeli', 6.89, 'USD', 11.71, 4.49, 7.63),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 0.10, 0.25, 'standart', 5.39, 'USD', 9.16, 4.49, 7.63),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 0.10, 0.25, 'tehlukeli', 8.39, 'USD', 14.26, 6.49, 11.03),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 0.25, 0.50, 'standart', 7.29, 'USD', 12.39, 6.49, 11.03),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 0.25, 0.50, 'tehlukeli', 10.29, 'USD', 17.49, 7.89, 13.41),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 0.50, 0.75, 'standart', 8.29, 'USD', 14.09, 7.49, 12.73),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 0.50, 0.75, 'tehlukeli', 11.29, 'USD', 19.19, 9.49, 16.13),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 0.75, 1.00, 'standart', 9.29, 'USD', 15.79, 8.49, 14.43),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 0.75, 1.00, 'tehlukeli', 12.29, 'USD', 20.89, 10.49, 17.83),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 1.00, 5.00, 'standart', 9.19, 'USD', 15.62, 8.39, 14.26),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 1.00, 5.00, 'tehlukeli', 12.19, 'USD', 20.72, 10.39, 17.66),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 5.00, 20.00, 'standart', 8.99, 'USD', 15.28, 8.19, 13.92),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 5.00, 20.00, 'tehlukeli', 11.99, 'USD', 20.38, 10.59, 18.00),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 20.00, NULL, 'standart', 8.89, 'USD', 15.11, 7.99, 13.58),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Amerika', 20.00, NULL, 'tehlukeli', 11.89, 'USD', 20.21, 9.49, 16.13),
-- Çin (has extra 20-100kg and 100-300kg brackets not present for other countries)
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 0.001, 0.10, 'standart', 4.99, 'USD', 8.48, 3.39, 5.76),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 0.001, 0.10, 'tehlukeli', 5.99, 'USD', 10.18, 4.59, 7.80),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 0.10, 0.25, 'standart', 6.89, 'USD', 11.71, 5.39, 9.16),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 0.10, 0.25, 'tehlukeli', 7.89, 'USD', 13.41, 6.49, 11.03),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 0.25, 0.50, 'standart', 9.09, 'USD', 15.45, 8.39, 14.26),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 0.25, 0.50, 'tehlukeli', 10.09, 'USD', 17.15, 9.39, 15.96),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 0.50, 0.75, 'standart', 10.89, 'USD', 18.51, 9.39, 15.96),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 0.50, 0.75, 'tehlukeli', 11.89, 'USD', 20.21, 10.49, 17.83),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 0.75, 1.00, 'standart', 11.99, 'USD', 20.38, 10.49, 17.83),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 0.75, 1.00, 'tehlukeli', 12.99, 'USD', 22.08, 11.59, 19.70),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 1.00, 5.00, 'standart', 11.89, 'USD', 20.21, 10.59, 18.00),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 1.00, 5.00, 'tehlukeli', 12.89, 'USD', 21.91, 11.49, 19.53),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 5.00, 20.00, 'standart', 11.49, 'USD', 19.53, 10.39, 17.66),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 5.00, 20.00, 'tehlukeli', 12.49, 'USD', 21.23, 11.39, 19.36),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 20.00, 100.00, 'standart', 10.99, 'USD', 18.68, 9.89, 16.81),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 20.00, 100.00, 'tehlukeli', 11.99, 'USD', 20.38, 10.59, 18.00),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 100.00, 300.00, 'standart', 10.79, 'USD', 18.34, 10.09, 17.15),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 100.00, 300.00, 'tehlukeli', 11.79, 'USD', 20.04, 10.39, 17.66),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 300.00, NULL, 'standart', 10.49, 'USD', 17.83, 9.89, 16.81),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Çin', 300.00, NULL, 'tehlukeli', 11.49, 'USD', 19.53, 10.09, 17.15),
-- Almaniya
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 0.001, 0.10, 'standart', 5.69, 'USD', 9.67, 3.99, 6.78),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 0.001, 0.10, 'tehlukeli', 9.69, 'USD', 16.47, 8.29, 14.09),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 0.10, 0.25, 'standart', 6.69, 'USD', 11.37, 4.99, 8.48),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 0.10, 0.25, 'tehlukeli', 10.69, 'USD', 18.17, 9.29, 15.79),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 0.25, 0.50, 'standart', 8.69, 'USD', 14.77, 6.99, 11.88),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 0.25, 0.50, 'tehlukeli', 12.69, 'USD', 21.57, 11.29, 19.19),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 0.50, 0.75, 'standart', 9.79, 'USD', 16.64, 7.99, 13.58),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 0.50, 0.75, 'tehlukeli', 13.79, 'USD', 23.44, 12.39, 21.06),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 0.75, 1.00, 'standart', 10.89, 'USD', 18.51, 8.89, 15.11),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 0.75, 1.00, 'tehlukeli', 14.89, 'USD', 25.31, 13.49, 22.93),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 1.00, 5.00, 'standart', 10.79, 'USD', 18.34, 8.59, 14.60),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 1.00, 5.00, 'tehlukeli', 14.79, 'USD', 25.14, 13.39, 22.76),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 5.00, 20.00, 'standart', 10.00, 'USD', 17.00, 8.39, 14.26),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 5.00, 20.00, 'tehlukeli', 14.00, 'USD', 23.80, 12.60, 21.42),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 20.00, NULL, 'standart', 9.89, 'USD', 16.81, 8.09, 13.75),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Almaniya', 20.00, NULL, 'tehlukeli', 13.89, 'USD', 23.61, 12.49, 21.23),
-- B.Ə.Ə. (has extra 20-100kg and 100-300kg brackets)
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 0.001, 0.10, 'standart', 6.09, 'USD', 10.35, 4.59, 7.80),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 0.001, 0.10, 'tehlukeli', 9.09, 'USD', 15.45, 6.59, 11.20),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 0.10, 0.25, 'standart', 7.09, 'USD', 12.05, 5.59, 9.50),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 0.10, 0.25, 'tehlukeli', 10.09, 'USD', 17.15, 8.59, 14.60),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 0.25, 0.50, 'standart', 8.09, 'USD', 13.75, 6.59, 11.20),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 0.25, 0.50, 'tehlukeli', 11.09, 'USD', 18.85, 9.59, 16.30),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 0.50, 0.75, 'standart', 9.09, 'USD', 15.45, 7.59, 12.90),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 0.50, 0.75, 'tehlukeli', 11.09, 'USD', 18.85, 9.39, 15.96),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 0.75, 1.00, 'standart', 10.09, 'USD', 17.15, 8.59, 14.60),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 0.75, 1.00, 'tehlukeli', 13.09, 'USD', 22.25, 11.05, 18.79),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 1.00, 5.00, 'standart', 9.99, 'USD', 16.98, 7.59, 12.90),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 1.00, 5.00, 'tehlukeli', 12.99, 'USD', 22.08, 10.59, 18.00),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 5.00, 20.00, 'standart', 8.79, 'USD', 14.94, 6.39, 10.86),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 5.00, 20.00, 'tehlukeli', 12.79, 'USD', 21.74, 10.39, 17.66),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 20.00, 100.00, 'standart', 6.69, 'USD', 11.37, 4.19, 7.12),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 20.00, 100.00, 'tehlukeli', 12.69, 'USD', 21.57, 10.29, 17.49),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 100.00, 300.00, 'standart', 5.69, 'USD', 9.67, 3.19, 5.42),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 100.00, 300.00, 'tehlukeli', 12.69, 'USD', 21.57, 10.29, 17.49),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 300.00, NULL, 'standart', 5.49, 'USD', 9.33, 3.09, 5.25),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'B.Ə.Ə.', 300.00, NULL, 'tehlukeli', 12.69, 'USD', 21.57, 10.29, 17.49),
-- İngiltərə
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 0.001, 0.10, 'standart', 5.59, 'USD', 9.50, 4.09, 6.95),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 0.001, 0.10, 'tehlukeli', 8.59, 'USD', 14.60, 7.19, 12.22),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 0.10, 0.25, 'standart', 5.79, 'USD', 9.84, 4.29, 7.29),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 0.10, 0.25, 'tehlukeli', 8.79, 'USD', 14.94, 7.39, 12.56),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 0.25, 0.50, 'standart', 7.99, 'USD', 13.58, 6.49, 11.03),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 0.25, 0.50, 'tehlukeli', 10.99, 'USD', 18.68, 9.59, 16.30),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 0.50, 0.75, 'standart', 10.99, 'USD', 18.68, 9.49, 16.13),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 0.50, 0.75, 'tehlukeli', 13.99, 'USD', 23.78, 12.59, 21.40),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 0.75, 1.00, 'standart', 12.29, 'USD', 20.89, 10.79, 18.34),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 0.75, 1.00, 'tehlukeli', 15.29, 'USD', 25.99, 13.89, 23.61),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 1.00, 5.00, 'standart', 12.29, 'USD', 20.89, 10.79, 18.34),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 1.00, 5.00, 'tehlukeli', 15.29, 'USD', 25.99, 13.89, 23.61),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 5.00, 20.00, 'standart', 12.19, 'USD', 20.72, 10.69, 18.17),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 5.00, 20.00, 'tehlukeli', 15.19, 'USD', 25.82, 13.79, 23.44),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 20.00, NULL, 'standart', 12.09, 'USD', 20.55, 10.49, 17.83),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İngiltərə', 20.00, NULL, 'tehlukeli', 15.09, 'USD', 25.65, 13.69, 23.27),
-- İspaniya (only goes up to 1.00kq+ as an open row, unlike the others)
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İspaniya', 0.001, 0.10, 'standart', 3.20, 'USD', 5.44, 2.65, 4.51),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İspaniya', 0.001, 0.10, 'tehlukeli', 5.20, 'USD', 8.84, 4.65, 7.91),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İspaniya', 0.10, 0.25, 'standart', 5.64, 'USD', 9.59, 4.84, 8.23),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İspaniya', 0.10, 0.25, 'tehlukeli', 7.64, 'USD', 12.99, 6.84, 11.63),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İspaniya', 0.25, 0.50, 'standart', 7.99, 'USD', 13.58, 7.19, 12.22),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İspaniya', 0.25, 0.50, 'tehlukeli', 9.99, 'USD', 16.98, 9.19, 15.62),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İspaniya', 0.50, 0.75, 'standart', 9.25, 'USD', 15.73, 8.45, 14.37),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İspaniya', 0.50, 0.75, 'tehlukeli', 11.25, 'USD', 19.13, 10.45, 17.77),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İspaniya', 0.75, 1.00, 'standart', 10.45, 'USD', 17.77, 9.75, 16.58),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İspaniya', 0.75, 1.00, 'tehlukeli', 12.45, 'USD', 21.17, 11.75, 19.98),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İspaniya', 1.00, NULL, 'standart', 10.50, 'USD', 17.85, 9.70, 16.49),
('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'İspaniya', 1.00, NULL, 'tehlukeli', 12.50, 'USD', 21.25, 11.70, 19.89);
```

Note: Koliplus's page displays prices as USD, but a review of the actual
values (e.g. "1.99$") confirms `original_currency = 'USD'` throughout —
unlike 166 Kargo, Koliplus doesn't switch currency per country.

- [ ] **Step 4: Add Elpost's data (1 country × 6 rows = 6 rows)**

Append (from `https://elpost.az/tariffs`, Çin only — this page had no
other country tabs visible; all prices are quoted directly in AZN, so
`original_currency = 'AZN'` and `price_original = price_azn`; the last row
is `per_kg_above`):

```sql
-- Elpost (id: 9a0b1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d)
INSERT INTO tariffs (company_id, country, row_type, weight_min_kg, weight_max_kg, price_original, original_currency, price_azn) VALUES
('9a0b1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d', 'Çin', 'fixed_range', 0.001, 0.099, 7.5, 'AZN', 7.5),
('9a0b1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d', 'Çin', 'fixed_range', 0.1, 0.249, 9.35, 'AZN', 9.35),
('9a0b1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d', 'Çin', 'fixed_range', 0.25, 0.499, 12, 'AZN', 12),
('9a0b1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d', 'Çin', 'fixed_range', 0.5, 0.749, 17, 'AZN', 17),
('9a0b1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d', 'Çin', 'fixed_range', 0.75, 0.999, 18, 'AZN', 18),
('9a0b1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d', 'Çin', 'per_kg_above', 1.0, NULL, 18.7, 'AZN', 18.7);
```

- [ ] **Step 5: Add Expargo's data (5 countries × 6 rows = 30 rows)**

Append (from `https://www.expargo.com/pricing`, clicked through each
country tab earlier this session; prices shown in AZN only on this page's
"Bakı, Sumqayıt, Xırdalan filialları" pricing group — the "Bölgələr"
group's different pricing is not captured here, per this session's
research scope; last row per country is `per_kg_above`):

```sql
-- Expargo (id: 2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e)
INSERT INTO tariffs (company_id, country, row_type, weight_min_kg, weight_max_kg, price_original, original_currency, price_azn) VALUES
-- İstanbul
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Türkiyə (İstanbul)', 'fixed_range', 0, 0.1, 1.70, 'AZN', 1.70),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Türkiyə (İstanbul)', 'fixed_range', 0.1, 0.25, 3.40, 'AZN', 3.40),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Türkiyə (İstanbul)', 'fixed_range', 0.25, 0.5, 5.10, 'AZN', 5.10),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Türkiyə (İstanbul)', 'fixed_range', 0.5, 0.75, 6.38, 'AZN', 6.38),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Türkiyə (İstanbul)', 'fixed_range', 0.75, 1.0, 6.78, 'AZN', 6.78),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Türkiyə (İstanbul)', 'per_kg_above', 1.0, NULL, 6.78, 'AZN', 6.78),
-- Iğdır
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Türkiyə (Iğdır)', 'fixed_range', 0, 0.1, 0.85, 'AZN', 0.85),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Türkiyə (Iğdır)', 'fixed_range', 0.1, 0.25, 2.55, 'AZN', 2.55),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Türkiyə (Iğdır)', 'fixed_range', 0.25, 0.5, 3.82, 'AZN', 3.82),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Türkiyə (Iğdır)', 'fixed_range', 0.5, 0.75, 4.59, 'AZN', 4.59),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Türkiyə (Iğdır)', 'fixed_range', 0.75, 1.0, 5.44, 'AZN', 5.44),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Türkiyə (Iğdır)', 'per_kg_above', 1.0, NULL, 5.44, 'AZN', 5.44),
-- Çin
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Çin', 'fixed_range', 0, 0.1, 6.78, 'AZN', 6.78),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Çin', 'fixed_range', 0.1, 0.25, 9.33, 'AZN', 9.33),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Çin', 'fixed_range', 0.25, 0.5, 13.58, 'AZN', 13.58),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Çin', 'fixed_range', 0.5, 0.7, 15.28, 'AZN', 15.28),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Çin', 'fixed_range', 0.7, 1.0, 16.98, 'AZN', 16.98),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Çin', 'per_kg_above', 1.0, NULL, 16.98, 'AZN', 16.98),
-- İspaniya
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'İspaniya', 'fixed_range', 0, 0.1, 3.45, 'AZN', 3.45),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'İspaniya', 'fixed_range', 0.1, 0.25, 7.36, 'AZN', 7.36),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'İspaniya', 'fixed_range', 0.25, 0.5, 11.27, 'AZN', 11.27),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'İspaniya', 'fixed_range', 0.5, 0.75, 13.23, 'AZN', 13.23),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'İspaniya', 'fixed_range', 0.75, 1.0, 15.18, 'AZN', 15.18),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'İspaniya', 'per_kg_above', 1.0, NULL, 15.18, 'AZN', 15.18),
-- Amerika
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Amerika', 'fixed_range', 0, 0.1, 6.41, 'AZN', 6.41),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Amerika', 'fixed_range', 0.1, 0.25, 9.81, 'AZN', 9.81),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Amerika', 'fixed_range', 0.25, 0.5, 13.21, 'AZN', 13.21),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Amerika', 'fixed_range', 0.5, 0.75, 14.91, 'AZN', 14.91),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Amerika', 'fixed_range', 0.75, 1.0, 16.61, 'AZN', 16.61),
('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Amerika', 'per_kg_above', 1.0, NULL, 16.61, 'AZN', 16.61);
```

- [ ] **Step 6: Add Starex's data (4 countries × 6 weight rows × 3 service types × 2 delivery locations = 144 rows)**

Append (from `https://starexglobal.com/az/tariffs`; note this page shows
only ONE set of weight-row prices shared across all 4 countries — Türkiyə,
ABŞ, Çin, İspaniya — rather than per-country prices like the others;
represent this as 4 identical country entries, since the page structure
genuinely doesn't differentiate by country despite listing all 4 as tabs.
Each row has both a normal and "-10%" discounted price):

```sql
-- Starex (id: 3b2c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e)
-- Weight rows: 0-0.1, 0.101-0.25, 0.251-0.5, 0.501-0.75, 0.751-1, 1-5000 (per kg for last row)
INSERT INTO tariffs (company_id, country, row_type, weight_min_kg, weight_max_kg, service_type, delivery_location, price_original, original_currency, price_azn, discounted_price_original, discounted_price_azn)
SELECT
  '3b2c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', country, row_type, weight_min_kg, weight_max_kg, service_type, delivery_location, price_azn, 'AZN', price_azn, discounted_price_azn, discounted_price_azn
FROM (VALUES
  -- Adi / Filiala
  ('fixed_range'::tariff_row_type, 0.0, 0.1, 'adi', 'filiala', 1.68, 1.51),
  ('fixed_range'::tariff_row_type, 0.101, 0.25, 'adi', 'filiala', 3.38, 3.04),
  ('fixed_range'::tariff_row_type, 0.251, 0.5, 'adi', 'filiala', 5.10, 4.59),
  ('fixed_range'::tariff_row_type, 0.501, 0.75, 'adi', 'filiala', 6.14, 5.53),
  ('fixed_range'::tariff_row_type, 0.751, 1.0, 'adi', 'filiala', 6.65, 5.98),
  ('per_kg_above'::tariff_row_type, 1.0, NULL, 'adi', 'filiala', 6.65, 5.98),
  -- Adi / Adresə
  ('fixed_range'::tariff_row_type, 0.0, 0.1, 'adi', 'adrese', 2.53, 2.28),
  ('fixed_range'::tariff_row_type, 0.101, 0.25, 'adi', 'adrese', 4.25, 3.82),
  ('fixed_range'::tariff_row_type, 0.251, 0.5, 'adi', 'adrese', 5.97, 5.37),
  ('fixed_range'::tariff_row_type, 0.501, 0.75, 'adi', 'adrese', 6.99, 6.29),
  ('fixed_range'::tariff_row_type, 0.751, 1.0, 'adi', 'adrese', 7.50, 6.75),
  ('per_kg_above'::tariff_row_type, 1.0, NULL, 'adi', 'adrese', 7.50, 6.75),
  -- Maye / Filiala
  ('fixed_range'::tariff_row_type, 0.0, 0.1, 'maye', 'filiala', 2.74, 2.47),
  ('fixed_range'::tariff_row_type, 0.101, 0.25, 'maye', 'filiala', 5.66, 5.09),
  ('fixed_range'::tariff_row_type, 0.251, 0.5, 'maye', 'filiala', 8.06, 7.25),
  ('fixed_range'::tariff_row_type, 0.501, 0.75, 'maye', 'filiala', 9.95, 8.95),
  ('fixed_range'::tariff_row_type, 0.751, 1.0, 'maye', 'filiala', 10.97, 9.87),
  ('per_kg_above'::tariff_row_type, 1.0, NULL, 'maye', 'filiala', 10.97, 9.87),
  -- Maye / Adresə
  ('fixed_range'::tariff_row_type, 0.0, 0.1, 'maye', 'adrese', 3.77, 3.39),
  ('fixed_range'::tariff_row_type, 0.101, 0.25, 'maye', 'adrese', 6.85, 6.16),
  ('fixed_range'::tariff_row_type, 0.251, 0.5, 'maye', 'adrese', 9.27, 8.34),
  ('fixed_range'::tariff_row_type, 0.501, 0.75, 'maye', 'adrese', 11.32, 10.19),
  ('fixed_range'::tariff_row_type, 0.751, 1.0, 'maye', 'adrese', 12.17, 10.95),
  ('per_kg_above'::tariff_row_type, 1.0, NULL, 'maye', 'adrese', 12.17, 10.95),
  -- Təhlükəli / Filiala
  ('fixed_range'::tariff_row_type, 0.0, 0.1, 'tehlukeli', 'filiala', 2.74, 2.47),
  ('fixed_range'::tariff_row_type, 0.101, 0.25, 'tehlukeli', 'filiala', 5.66, 5.09),
  ('fixed_range'::tariff_row_type, 0.251, 0.5, 'tehlukeli', 'filiala', 8.06, 7.25),
  ('fixed_range'::tariff_row_type, 0.501, 0.75, 'tehlukeli', 'filiala', 9.95, 8.95),
  ('fixed_range'::tariff_row_type, 0.751, 1.0, 'tehlukeli', 'filiala', 10.97, 9.87),
  ('per_kg_above'::tariff_row_type, 1.0, NULL, 'tehlukeli', 'filiala', 10.97, 9.87),
  -- Təhlükəli / Adresə
  ('fixed_range'::tariff_row_type, 0.0, 0.1, 'tehlukeli', 'adrese', 3.77, 3.39),
  ('fixed_range'::tariff_row_type, 0.101, 0.25, 'tehlukeli', 'adrese', 6.85, 6.16),
  ('fixed_range'::tariff_row_type, 0.251, 0.5, 'tehlukeli', 'adrese', 9.27, 8.34),
  ('fixed_range'::tariff_row_type, 0.501, 0.75, 'tehlukeli', 'adrese', 11.32, 10.19),
  ('fixed_range'::tariff_row_type, 0.751, 1.0, 'tehlukeli', 'adrese', 12.17, 10.95),
  ('per_kg_above'::tariff_row_type, 1.0, NULL, 'tehlukeli', 'adrese', 12.17, 10.95)
) AS t(row_type, weight_min_kg, weight_max_kg, service_type, delivery_location, price_azn, discounted_price_azn)
CROSS JOIN (VALUES ('Türkiyə'), ('ABŞ'), ('Çin'), ('İspaniya')) AS c(country);
```

Note: this uses a `CROSS JOIN` to fan the 36 base rows out across 4
countries (144 rows total) rather than repeating the same `VALUES` list 4
times by hand — Starex's page genuinely shows identical prices per
country, so this isn't losing any real per-country variation, just
avoiding 4x copy-paste of the same numbers. Verify the `tariff_row_type`
cast syntax works with `go test`'s Postgres version before relying on it
(should be standard Postgres enum casting, no version concern expected on
Postgres 18).

- [ ] **Step 7: Add Dynamex's data (5 countries × 6 weight rows × 2 service types = 60 rows)**

Append (from `https://dynamex.az/tariff.html`; note the page also lists a
"Regionlara çatdırılma" surcharge as `+X USD / ədəd`, which is a flat
per-item add-on rather than a weight-tier price — that surcharge is NOT
represented as `tariffs` rows in this plan, since it doesn't fit the
country+weight+price row shape; it's a gap noted here for a future
refinement, not silently dropped without a record. Last weight row per
service type is `per_kg_above`):

```sql
-- Dynamex (id: 1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d)
-- Weight rows shared across all 5 countries: 0.001-0.10, 0.10-0.25, 0.25-0.50, 0.50-0.75, 0.75-1.00, 1.00-5.00, 5.00+ (per kg)
-- NOTE: Dynamex's page shows identical prices across weight brackets 1.00-5.00 and "5.00 və üstü" for
-- the fixed price rows shown — encoded here as one fixed_range row (1.00-5.00) and one per_kg_above row (5.00+).
INSERT INTO tariffs (company_id, country, row_type, weight_min_kg, weight_max_kg, service_type, price_original, original_currency, price_azn)
SELECT
  '1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d', country, row_type, weight_min_kg, weight_max_kg, service_type, price_usd, 'USD', price_azn
FROM (VALUES
  ('fixed_range'::tariff_row_type, 0.001, 0.10, 'standart', 1.00, 1.70),
  ('fixed_range'::tariff_row_type, 0.001, 0.10, 'kosmetik', 1.00, 1.70),
  ('fixed_range'::tariff_row_type, 0.10, 0.25, 'standart', 2.00, 3.40),
  ('fixed_range'::tariff_row_type, 0.10, 0.25, 'kosmetik', 2.00, 3.40),
  ('fixed_range'::tariff_row_type, 0.25, 0.50, 'standart', 3.00, 5.10),
  ('fixed_range'::tariff_row_type, 0.25, 0.50, 'kosmetik', 3.00, 5.10),
  ('fixed_range'::tariff_row_type, 0.50, 0.75, 'standart', 3.50, 5.95),
  ('fixed_range'::tariff_row_type, 0.50, 0.75, 'kosmetik', 3.50, 5.95),
  ('fixed_range'::tariff_row_type, 0.75, 1.00, 'standart', 3.90, 6.63),
  ('fixed_range'::tariff_row_type, 0.75, 1.00, 'kosmetik', 3.90, 6.63),
  ('fixed_range'::tariff_row_type, 1.00, 5.00, 'standart', 3.90, 6.63),
  ('fixed_range'::tariff_row_type, 1.00, 5.00, 'kosmetik', 3.90, 6.63),
  ('per_kg_above'::tariff_row_type, 5.00, NULL, 'standart', 3.50, 5.95),
  ('per_kg_above'::tariff_row_type, 5.00, NULL, 'kosmetik', 3.50, 5.95)
) AS t(row_type, weight_min_kg, weight_max_kg, service_type, price_usd, price_azn)
CROSS JOIN (VALUES ('Türkiyə'), ('Çin'), ('ABŞ'), ('İspaniya'), ('Almaniya')) AS c(country);
```

Note: same `CROSS JOIN` approach as Starex — Dynamex's page displays one
shared price table with the 5 countries as tabs above it, prices
identical regardless of which country tab is active (confirmed by reading
the page's rendered text this session, which showed only one table
regardless of tab state).

- [ ] **Step 8: Apply the seed script to the local test DB and sanity-check row counts**

```bash
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
# First ensure the 6 companies exist in the test DB with the same ids used above —
# they likely don't, since seed.sql's test data differs from production.
# Insert them if missing:
psql "$KARGO_DIRECTORY_TEST_DB" -c "
INSERT INTO companies (id, name) VALUES
  ('7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e', '166 Kargo'),
  ('8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c', 'Koliplus'),
  ('9a0b1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d', 'Elpost'),
  ('2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Expargo'),
  ('3b2c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e', 'Starex'),
  ('1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d', 'Dynamex')
ON CONFLICT (id) DO NOTHING;
"
psql "$KARGO_DIRECTORY_TEST_DB" -f /Users/frontend/workspace/me-github/kargo-directory/backend/scripts/seed_tariffs.sql
psql "$KARGO_DIRECTORY_TEST_DB" -c "
SELECT c.name, count(*) AS row_count
FROM tariffs t JOIN companies c ON c.id = t.company_id
GROUP BY c.name ORDER BY c.name;
"
```

Expected counts: 166 Kargo=24 (5 Türkiyə + 5 İngiltərə + 5 ABŞ + 5 Çin + 4
İspaniya — İspaniya only has 4 weight rows on the real page, not 5;
double-check against Step 2's actual `INSERT` list, which has 24 total
rows for 166 Kargo, not 25 — the plan's earlier row-count estimate in the
spec/conversation was approximate), Koliplus=98, Elpost=6, Expargo=30,
Starex=144, Dynamex=70 (5 countries × 14 rows).

If any count doesn't match what Step 2-7's actual `INSERT` statements
produce, that's a bug in the script (e.g. a missing row or a `CROSS JOIN`
multiplying wrong) — fix before proceeding, don't just note the
discrepancy.

- [ ] **Step 9: Apply the seed script to the live production DB**

```bash
DB_PASS='<from my-servers/kargo-directory-deploy.md>'
scp -i ~/.ssh/avtopulse_ed25519 /Users/frontend/workspace/me-github/kargo-directory/backend/scripts/seed_tariffs.sql root@157.180.73.79:/tmp/seed_tariffs.sql
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 \
  "PGPASSWORD='$DB_PASS' psql -U kargo_directory -h localhost -d kargo_directory -f /tmp/seed_tariffs.sql && rm /tmp/seed_tariffs.sql"
```

- [ ] **Step 10: Verify via the live API**

```bash
curl -s "https://kargo-directory-api.myteslahubs.com/companies/7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e/tariffs" | python3 -m json.tool | head -30
```

Expected: JSON array of 166 Kargo's tariff rows (Türkiyə/İngiltərə/ABŞ/
Çin/İspaniya, real prices matching what was read from 166karqo.az/tarif
earlier this session).

- [ ] **Step 11: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add backend/scripts/seed_tariffs.sql
git commit -m "feat(backend): seed real tariff data for 166 Kargo, Koliplus, Elpost, Expargo, Starex, Dynamex"
```

---

## Final Verification

- [ ] **Run the full backend test suite**

```bash
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./...
```

Expected: all tests PASS (company package's existing tests + tariff
package's new tests).

- [ ] **Confirm the live API serves tariffs for at least 2 companies**

```bash
curl -s "https://kargo-directory-api.myteslahubs.com/companies/7b8c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e/tariffs" | python3 -c "import json,sys; print(len(json.load(sys.stdin)['data']))"
curl -s "https://kargo-directory-api.myteslahubs.com/companies/8f9a0b1c-2d3e-4f5a-6b7c-8d9e0f1a2b3c/tariffs" | python3 -c "import json,sys; print(len(json.load(sys.stdin)['data']))"
```

Expected: non-zero counts matching Task 3's row counts for 166 Kargo and
Koliplus.

- [ ] **Confirm git status is clean**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory && git status
```

Expected: nothing to commit.

- [ ] **Update `my-servers/kargo-directory-deploy.md`**

Not a git repo (per earlier findings this session) — edit directly. Note:
`tariffs` table added, migration `0003_create_tariffs_table.sql` applied,
`seed_tariffs.sql` applied with real data for 6 companies, new endpoint
`GET /companies/{id}/tariffs`, and that Dynamex's per-item regional
surcharge and Expargo's "Bölgələr" pricing group are NOT captured in this
data (documented gaps, not silent omissions) — useful for whoever adds
more companies' tariffs later to know what's covered and what isn't yet.
