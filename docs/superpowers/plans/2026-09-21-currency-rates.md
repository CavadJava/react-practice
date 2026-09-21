# Currency Rates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a third, independent sub-project (daily CBAR currency rates + a visitor-stats panel + static "coming soon" cards, per `docs/superpowers/specs/2026-09-21-currency-rates-design.md`) alongside `kargo-directory` and `job-listings` inside the `muqayise-az` repo.

**Architecture:** A new sibling `currency-rates/` folder with its own `backend/` (Go, `net/http`, Postgres) and `app/` (React Native bare CLI) — same shape as `job-listings`. The backend has two binaries: `cmd/server` (the HTTP API) and `cmd/sync` (a daily job that fetches CBAR's public XML feed and UPSERTs today's rates). No shared code, database, or navigation with the other two sub-projects.

**Tech Stack:** Go 1.26 (`net/http`, `database/sql`, `lib/pq`, `encoding/xml`), Postgres (new database `currency_rates` on the same 157.180.73.79 host), React Native (bare CLI, TypeScript) — matching the existing two sub-projects' stack exactly.

## Global Constraints

- `currency-rates/` is fully independent of `kargo-directory/` and
  `job-listings/` — no shared Go modules, no shared npm packages beyond
  what a fresh RN CLI scaffold pulls in, own Postgres database, own
  port, own systemd services.
- No auth anywhere in this sub-project (per spec — public, read-only
  API, `POST /views` is public too).
- Exactly 5 tracked currencies, hardcoded: `USD`, `EUR`, `RUB`, `GBP`,
  `TRY`. Not data-driven from CBAR's full currency list.
- CBAR's XML feed reports each currency's rate for a `Nominal` quantity
  that is **not always 1** — RUB is quoted per 100 units. Every rate
  must be normalized to "AZN per 1 unit" via `rate = Value / Nominal`
  before storage, so `currency_rates.rate` is always a consistent
  per-1-unit value regardless of source quirks.
- The 5 "coming soon" placeholder cards in the RN app are fully static
  (hardcoded JSX, no API call, no backend data) — never wire them to
  real data in this plan.

---

### Task 1: Scaffold currency-rates backend (Go module, DB, schema)

**Files:**
- Create: `currency-rates/backend/go.mod`
- Create: `currency-rates/backend/internal/db/db.go`
- Create: `currency-rates/backend/internal/db/schema.sql`
- Create: `currency-rates/backend/.env.example`

**Interfaces:**
- Produces: `db.Connect(databaseURL string) (*sql.DB, error)` (identical
  shape to `job-listings/backend/internal/db/db.go` — copy, don't
  import, since these are separate Go modules).

- [ ] **Step 1: Initialize the Go module**

```bash
mkdir -p /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go mod init github.com/cavadjava/currency-rates-backend
go get github.com/lib/pq@v1.10.9
```

- [ ] **Step 2: Write the schema**

Create `currency-rates/backend/internal/db/schema.sql`:

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS currency_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    currency_code TEXT NOT NULL,
    rate NUMERIC NOT NULL,
    rate_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (currency_code, rate_date)
);

CREATE TABLE IF NOT EXISTS app_views (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    viewer_id TEXT NOT NULL,
    viewed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_views_viewed_at ON app_views (viewed_at);
CREATE INDEX IF NOT EXISTS idx_app_views_viewer_id ON app_views (viewer_id);
```

- [ ] **Step 3: Write the DB connection helper**

Create `currency-rates/backend/internal/db/db.go`:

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

Create `currency-rates/backend/.env.example`:

```
DATABASE_URL=postgres://currency_rates:changeme@localhost:5432/currency_rates?sslmode=disable
PORT=8104
```

(Port `8104` — the next free port after `job-listings-backend`'s `8103`;
re-verify with `ss -ltnp` on the server at deploy time.)

- [ ] **Step 5: Verify the module builds**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go build ./...
```

Expected: no output, exit code 0.

- [ ] **Step 6: Create the local test database**

```bash
createdb currency_rates_test
psql currency_rates_test -c "CREATE EXTENSION IF NOT EXISTS pgcrypto;"
psql currency_rates_test -f /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend/internal/db/schema.sql
```

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/backend/go.mod currency-rates/backend/go.sum currency-rates/backend/internal/db currency-rates/backend/.env.example
git commit -m "feat(currency-rates): scaffold backend Go module, db helper, schema"
```

---

### Task 2: CBAR XML client with tests

**Files:**
- Create: `currency-rates/backend/internal/cbar/cbar.go`
- Create: `currency-rates/backend/internal/cbar/testdata/sample.xml`
- Test: `currency-rates/backend/internal/cbar/cbar_test.go`

**Interfaces:**
- Produces:
  ```go
  type Rate struct {
  	CurrencyCode string
  	Rate         float64 // normalized to AZN per 1 unit
  }

  func FetchRates(ctx context.Context, date time.Time) ([]Rate, error)
  func ParseRates(xmlBytes []byte) ([]Rate, error)
  ```
  `FetchRates` builds the CBAR URL for `date` and calls `ParseRates` on
  the response body. `ParseRates` is the pure, independently-testable
  parsing logic — it filters to just the 5 tracked currencies
  (`USD`/`EUR`/`RUB`/`GBP`/`TRY`) and normalizes `rate = Value / Nominal`.

- [ ] **Step 1: Save a real CBAR XML fixture**

Create `currency-rates/backend/internal/cbar/testdata/sample.xml` with
this exact content (a real CBAR response, captured 2026-09-21 — trimmed
to the `Bank metalları` section plus the `Xarici valyutalar` section
entries for `USD`, `EUR`, `AUD`, `GBP`, `KRW`, `RUB`, `TRY`, so the test
fixture includes both a `Nominal=1` and `Nominal=100` case per tracked
currency, plus untracked currencies to verify filtering):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<ValCurs Date="21.09.2026" Name="AZN məzənnələri" Description="Azərbaycan Respublikası Mərkəzi Bankının 21.09.2026 tarixdən etibarən xarici valyutaların və bank metallarının Azərbaycan manatına qarşı rəsmi məzənnələri bülleteni">
    <ValType Type="Bank metalları">
        <Valute Code="XAU">
            <Nominal>1 t.u.</Nominal>
            <Name>Qızıl</Name>
            <Value>7404.741</Value>
        </Valute>
    </ValType>
    <ValType Type="Xarici valyutalar">
        <Valute Code="USD">
            <Nominal>1</Nominal>
            <Name>1 ABŞ dolları</Name>
            <Value>1.7</Value>
        </Valute>
        <Valute Code="EUR">
            <Nominal>1</Nominal>
            <Name>1 Avro</Name>
            <Value>1.9507</Value>
        </Valute>
        <Valute Code="AUD">
            <Nominal>1</Nominal>
            <Name>1 Avstraliya dolları</Name>
            <Value>1.2117</Value>
        </Valute>
        <Valute Code="GBP">
            <Nominal>1</Nominal>
            <Name>1 İngilis funt sterlinqi</Name>
            <Value>2.2742</Value>
        </Valute>
        <Valute Code="KRW">
            <Nominal>100</Nominal>
            <Name>100 Cənubi Koreya vonu</Name>
            <Value>0.1229</Value>
        </Valute>
        <Valute Code="RUB">
            <Nominal>100</Nominal>
            <Name>100 Rusiya rublu</Name>
            <Value>2.017</Value>
        </Valute>
        <Valute Code="TRY">
            <Nominal>1</Nominal>
            <Name>1 Türk lirəsi</Name>
            <Value>0.0348</Value>
        </Valute>
    </ValType>
</ValCurs>
```

- [ ] **Step 2: Write the failing test**

Create `currency-rates/backend/internal/cbar/cbar_test.go`:

```go
package cbar_test

import (
	"os"
	"testing"

	"github.com/cavadjava/currency-rates-backend/internal/cbar"
)

func TestParseRates_ReturnsOnlyTrackedCurrencies(t *testing.T) {
	xmlBytes, err := os.ReadFile("testdata/sample.xml")
	if err != nil {
		t.Fatalf("reading fixture: %v", err)
	}

	rates, err := cbar.ParseRates(xmlBytes)
	if err != nil {
		t.Fatalf("ParseRates returned error: %v", err)
	}

	if len(rates) != 5 {
		t.Fatalf("expected 5 tracked currencies, got %d: %+v", len(rates), rates)
	}

	byCode := make(map[string]float64)
	for _, r := range rates {
		byCode[r.CurrencyCode] = r.Rate
	}

	for _, code := range []string{"USD", "EUR", "RUB", "GBP", "TRY"} {
		if _, ok := byCode[code]; !ok {
			t.Errorf("expected tracked currency %s in results, got %+v", code, rates)
		}
	}

	if _, ok := byCode["AUD"]; ok {
		t.Error("AUD is not a tracked currency and should be filtered out")
	}
	if _, ok := byCode["XAU"]; ok {
		t.Error("XAU (a bank metal, not a currency) should be filtered out")
	}
	if _, ok := byCode["KRW"]; ok {
		t.Error("KRW is not a tracked currency and should be filtered out")
	}
}

func TestParseRates_NormalizesByNominal(t *testing.T) {
	xmlBytes, err := os.ReadFile("testdata/sample.xml")
	if err != nil {
		t.Fatalf("reading fixture: %v", err)
	}

	rates, err := cbar.ParseRates(xmlBytes)
	if err != nil {
		t.Fatalf("ParseRates returned error: %v", err)
	}

	byCode := make(map[string]float64)
	for _, r := range rates {
		byCode[r.CurrencyCode] = r.Rate
	}

	// USD has Nominal=1, Value=1.7 -> rate stays 1.7
	if got, want := byCode["USD"], 1.7; got != want {
		t.Errorf("USD rate = %v, want %v", got, want)
	}

	// RUB has Nominal=100, Value=2.017 -> normalized rate is 2.017/100
	if got, want := byCode["RUB"], 2.017/100; got != want {
		t.Errorf("RUB rate = %v, want %v (normalized by Nominal=100)", got, want)
	}
}

func TestParseRates_ReturnsErrorForMalformedXML(t *testing.T) {
	_, err := cbar.ParseRates([]byte("not valid xml"))
	if err == nil {
		t.Fatal("expected an error for malformed XML, got nil")
	}
}
```

- [ ] **Step 3: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/cbar/... -v
```

Expected: FAIL — `cbar.ParseRates` undefined (package doesn't exist yet).

- [ ] **Step 4: Write the implementation**

Create `currency-rates/backend/internal/cbar/cbar.go`:

```go
package cbar

import (
	"context"
	"encoding/xml"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// trackedCurrencies is the fixed, hardcoded set of currencies this
// sub-project shows — not the full list CBAR publishes.
var trackedCurrencies = map[string]bool{
	"USD": true,
	"EUR": true,
	"RUB": true,
	"GBP": true,
	"TRY": true,
}

// Rate is one currency's official CBAR rate, normalized to AZN per 1
// unit of foreign currency (CBAR quotes some currencies, like RUB, per
// 100 units — ParseRates divides through by Nominal so callers never
// need to know about that quirk).
type Rate struct {
	CurrencyCode string
	Rate         float64
}

type valCurs struct {
	ValType []struct {
		Type   string `xml:"Type,attr"`
		Valute []struct {
			Code    string `xml:"Code,attr"`
			Nominal string `xml:"Nominal"`
			Value   string `xml:"Value"`
		} `xml:"Valute"`
	} `xml:"ValType"`
}

// ParseRates parses a CBAR ValCurs XML document and returns the
// tracked currencies' rates, normalized to AZN per 1 unit.
func ParseRates(xmlBytes []byte) ([]Rate, error) {
	var parsed valCurs
	if err := xml.Unmarshal(xmlBytes, &parsed); err != nil {
		return nil, fmt.Errorf("parsing CBAR XML: %w", err)
	}

	var rates []Rate
	for _, valType := range parsed.ValType {
		for _, v := range valType.Valute {
			if !trackedCurrencies[v.Code] {
				continue
			}
			nominal, err := strconv.ParseFloat(strings.TrimSpace(v.Nominal), 64)
			if err != nil || nominal == 0 {
				return nil, fmt.Errorf("parsing nominal for %s: %q: %w", v.Code, v.Nominal, err)
			}
			value, err := strconv.ParseFloat(strings.TrimSpace(v.Value), 64)
			if err != nil {
				return nil, fmt.Errorf("parsing value for %s: %q: %w", v.Code, v.Value, err)
			}
			rates = append(rates, Rate{
				CurrencyCode: v.Code,
				Rate:         value / nominal,
			})
		}
	}
	return rates, nil
}

// FetchRates fetches and parses CBAR's rates for the given date.
func FetchRates(ctx context.Context, date time.Time) ([]Rate, error) {
	url := fmt.Sprintf("https://www.cbar.az/currencies/%s.xml", date.Format("02.01.2006"))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, fmt.Errorf("building request: %w", err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("fetching CBAR rates: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("CBAR returned status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("reading CBAR response: %w", err)
	}
	return ParseRates(body)
}
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/cbar/... -v
```

Expected: all 3 tests PASS.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/backend/internal/cbar
git commit -m "feat(currency-rates): add CBAR XML client with Nominal normalization"
```

---

### Task 3: Rate model + repository with tests

**Files:**
- Create: `currency-rates/backend/internal/rate/rate.go`
- Create: `currency-rates/backend/internal/rate/repository.go`
- Test: `currency-rates/backend/internal/rate/repository_test.go`

**Interfaces:**
- Consumes: `cbar.Rate` from Task 2 (for the `Upsert` method's input
  shape).
- Produces:
  ```go
  type CurrencyRate struct {
  	ID           string  `json:"id"`
  	CurrencyCode string  `json:"currency_code"`
  	Rate         float64 `json:"rate"`
  	RateDate     string  `json:"rate_date"`
  	CreatedAt    string  `json:"created_at"`
  }

  type Repository struct{ db *sql.DB }
  func NewRepository(db *sql.DB) *Repository
  func (r *Repository) List(ctx context.Context) ([]CurrencyRate, error) // today's 5 rates, latest per currency
  func (r *Repository) Upsert(ctx context.Context, currencyCode string, rateValue float64, rateDate time.Time) error
  ```

- [ ] **Step 1: Write the model**

Create `currency-rates/backend/internal/rate/rate.go`:

```go
package rate

// CurrencyRate is one currency's official rate for a given date.
type CurrencyRate struct {
	ID           string  `json:"id"`
	CurrencyCode string  `json:"currency_code"`
	Rate         float64 `json:"rate"`
	RateDate     string  `json:"rate_date"`
	CreatedAt    string  `json:"created_at"`
}
```

- [ ] **Step 2: Write the failing repository test**

Create `currency-rates/backend/internal/rate/repository_test.go`:

```go
package rate_test

import (
	"context"
	"database/sql"
	"os"
	"testing"
	"time"

	_ "github.com/lib/pq"

	"github.com/cavadjava/currency-rates-backend/internal/rate"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("CURRENCY_RATES_TEST_DB")
	if dsn == "" {
		t.Skip("CURRENCY_RATES_TEST_DB not set, skipping repository tests")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatalf("opening test db: %v", err)
	}
	if _, err := conn.Exec("TRUNCATE currency_rates"); err != nil {
		t.Fatalf("truncating currency_rates: %v", err)
	}
	t.Cleanup(func() { conn.Close() })
	return conn
}

func TestUpsert_InsertsNewRate(t *testing.T) {
	db := testDB(t)
	repo := rate.NewRepository(db)
	today := time.Date(2026, 9, 21, 0, 0, 0, 0, time.UTC)

	err := repo.Upsert(context.Background(), "USD", 1.7, today)
	if err != nil {
		t.Fatalf("Upsert returned error: %v", err)
	}

	rates, err := repo.List(context.Background())
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(rates) != 1 || rates[0].CurrencyCode != "USD" || rates[0].Rate != 1.7 {
		t.Fatalf("expected 1 USD rate of 1.7, got %+v", rates)
	}
}

func TestUpsert_ReplacesExistingRateForSameDate(t *testing.T) {
	db := testDB(t)
	repo := rate.NewRepository(db)
	today := time.Date(2026, 9, 21, 0, 0, 0, 0, time.UTC)

	if err := repo.Upsert(context.Background(), "USD", 1.7, today); err != nil {
		t.Fatalf("first Upsert returned error: %v", err)
	}
	if err := repo.Upsert(context.Background(), "USD", 1.71, today); err != nil {
		t.Fatalf("second Upsert returned error: %v", err)
	}

	rates, err := repo.List(context.Background())
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(rates) != 1 {
		t.Fatalf("expected exactly 1 row after re-upserting same currency+date, got %d: %+v", len(rates), rates)
	}
	if rates[0].Rate != 1.71 {
		t.Fatalf("expected updated rate 1.71, got %v", rates[0].Rate)
	}
}

func TestList_ReturnsOnlyMostRecentDatePerCurrency(t *testing.T) {
	db := testDB(t)
	repo := rate.NewRepository(db)
	yesterday := time.Date(2026, 9, 20, 0, 0, 0, 0, time.UTC)
	today := time.Date(2026, 9, 21, 0, 0, 0, 0, time.UTC)

	if err := repo.Upsert(context.Background(), "USD", 1.69, yesterday); err != nil {
		t.Fatalf("Upsert yesterday returned error: %v", err)
	}
	if err := repo.Upsert(context.Background(), "USD", 1.7, today); err != nil {
		t.Fatalf("Upsert today returned error: %v", err)
	}
	if err := repo.Upsert(context.Background(), "EUR", 1.95, today); err != nil {
		t.Fatalf("Upsert EUR returned error: %v", err)
	}

	rates, err := repo.List(context.Background())
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(rates) != 2 {
		t.Fatalf("expected 2 rates (one per currency, most recent date only), got %d: %+v", len(rates), rates)
	}
	for _, r := range rates {
		if r.CurrencyCode == "USD" && r.Rate != 1.7 {
			t.Errorf("expected USD's most recent rate (1.7, today), got %v", r.Rate)
		}
	}
}
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
export CURRENCY_RATES_TEST_DB="postgres://localhost:5432/currency_rates_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/rate/... -v
```

Expected: FAIL — `rate.NewRepository` undefined.

- [ ] **Step 4: Write the repository**

Create `currency-rates/backend/internal/rate/repository.go`:

```go
package rate

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

// Repository provides read/write access to the currency_rates table.
type Repository struct {
	db *sql.DB
}

// NewRepository builds a Repository backed by db.
func NewRepository(db *sql.DB) *Repository {
	return &Repository{db: db}
}

// List returns each tracked currency's most recent rate (one row per
// currency_code, the latest rate_date available for it).
func (r *Repository) List(ctx context.Context) ([]CurrencyRate, error) {
	query := `
		SELECT DISTINCT ON (currency_code) id, currency_code, rate, rate_date, created_at
		FROM currency_rates
		ORDER BY currency_code, rate_date DESC
	`
	rows, err := r.db.QueryContext(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("querying currency_rates: %w", err)
	}
	defer rows.Close()

	var rates []CurrencyRate
	for rows.Next() {
		var cr CurrencyRate
		var rateDate time.Time
		var createdAt time.Time
		if err := rows.Scan(&cr.ID, &cr.CurrencyCode, &cr.Rate, &rateDate, &createdAt); err != nil {
			return nil, fmt.Errorf("scanning currency_rate: %w", err)
		}
		cr.RateDate = rateDate.Format("2006-01-02")
		cr.CreatedAt = createdAt.Format(time.RFC3339)
		rates = append(rates, cr)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating currency_rates: %w", err)
	}
	return rates, nil
}

// Upsert inserts or updates the rate for currencyCode on rateDate. Safe
// to call repeatedly for the same (currencyCode, rateDate) pair — the
// UNIQUE constraint makes this idempotent.
func (r *Repository) Upsert(ctx context.Context, currencyCode string, rateValue float64, rateDate time.Time) error {
	query := `
		INSERT INTO currency_rates (currency_code, rate, rate_date)
		VALUES ($1, $2, $3)
		ON CONFLICT (currency_code, rate_date)
		DO UPDATE SET rate = EXCLUDED.rate
	`
	_, err := r.db.ExecContext(ctx, query, currencyCode, rateValue, rateDate.Format("2006-01-02"))
	if err != nil {
		return fmt.Errorf("upserting currency_rate: %w", err)
	}
	return nil
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/rate/... -v
```

Expected: all 3 tests PASS.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/backend/internal/rate
git commit -m "feat(currency-rates): add currency rate model and repository"
```

---

### Task 4: Rate HTTP handler + tests

**Files:**
- Create: `currency-rates/backend/internal/rate/handler.go`
- Test: `currency-rates/backend/internal/rate/handler_test.go`

**Interfaces:**
- Consumes: `rate.Repository`, `rate.CurrencyRate` from Task 3.
- Produces: `func NewHandler(repo *Repository) http.Handler`, registering
  `GET /rates`. Same `{"data": ...}` envelope convention as the other
  two sub-projects.

- [ ] **Step 1: Write the failing handler test**

Create `currency-rates/backend/internal/rate/handler_test.go`:

```go
package rate_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/cavadjava/currency-rates-backend/internal/rate"
)

func TestGetRates_ReturnsAllTrackedRates(t *testing.T) {
	db := testDB(t)
	repo := rate.NewRepository(db)
	today := time.Date(2026, 9, 21, 0, 0, 0, 0, time.UTC)
	if err := repo.Upsert(nil, "USD", 1.7, today); err != nil { //nolint:staticcheck
		t.Fatalf("seeding USD: %v", err)
	}

	handler := rate.NewHandler(repo)
	req := httptest.NewRequest(http.MethodGet, "/rates", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Data []rate.CurrencyRate `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decoding response: %v", err)
	}
	if len(body.Data) != 1 || body.Data[0].CurrencyCode != "USD" {
		t.Fatalf("expected 1 USD rate, got %+v", body.Data)
	}
}

func TestGetRates_ReturnsEmptyArrayWhenNoRatesSynced(t *testing.T) {
	db := testDB(t)
	repo := rate.NewRepository(db)

	handler := rate.NewHandler(repo)
	req := httptest.NewRequest(http.MethodGet, "/rates", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Data []rate.CurrencyRate `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &body)
	if body.Data == nil || len(body.Data) != 0 {
		t.Fatalf("expected an empty array, got %+v", body.Data)
	}
}
```

Note: `repo.Upsert(nil, ...)` passes a nil `context.Context`, which
works with `database/sql`'s `ExecContext` in practice but is not
idiomatic — replace `nil` with `context.Background()` and add the
`"context"` import when writing this file for real; the plan shows the
call shape, the implementer wires up the import.

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/rate/... -v
```

Expected: FAIL — `rate.NewHandler` undefined.

- [ ] **Step 3: Write the handler**

Create `currency-rates/backend/internal/rate/handler.go`:

```go
package rate

import (
	"encoding/json"
	"net/http"
)

// NewHandler builds an http.Handler serving:
//   GET /rates -> today's rate for each of the 5 tracked currencies
func NewHandler(repo *Repository) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /rates", func(w http.ResponseWriter, r *http.Request) {
		rates, err := repo.List(r.Context())
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to list rates")
			return
		}
		if rates == nil {
			rates = []CurrencyRate{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"data": rates})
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
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/rate/... -v
```

Expected: all 5 tests PASS (3 repository + 2 handler).

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/backend/internal/rate/handler.go currency-rates/backend/internal/rate/handler_test.go
git commit -m "feat(currency-rates): add GET /rates HTTP handler"
```

---

### Task 5: Stats model + repository with tests

**Files:**
- Create: `currency-rates/backend/internal/stats/stats.go`
- Create: `currency-rates/backend/internal/stats/repository.go`
- Test: `currency-rates/backend/internal/stats/repository_test.go`

**Interfaces:**
- Produces:
  ```go
  type WindowCount struct {
  	Views  int `json:"views"`
  	Unique int `json:"unique"`
  }

  type Stats struct {
  	Last31Days  WindowCount `json:"last_31_days"`
  	Last7Days   WindowCount `json:"last_7_days"`
  	Last24Hours WindowCount `json:"last_24_hours"`
  	Today       WindowCount `json:"today"`
  	OnlineNow   int         `json:"online_now"`
  }

  type Repository struct{ db *sql.DB }
  func NewRepository(db *sql.DB) *Repository
  func (r *Repository) RecordView(ctx context.Context, viewerID string) error
  func (r *Repository) GetStats(ctx context.Context, now time.Time) (Stats, error)
  ```
  `now` is passed in explicitly (not read from `time.Now()` inside the
  method) so tests can control "now" deterministically.

- [ ] **Step 1: Write the model**

Create `currency-rates/backend/internal/stats/stats.go`:

```go
package stats

// WindowCount is the view/unique-viewer count for one time window.
type WindowCount struct {
	Views  int `json:"views"`
	Unique int `json:"unique"`
}

// Stats is the full visitor-stats panel payload.
type Stats struct {
	Last31Days  WindowCount `json:"last_31_days"`
	Last7Days   WindowCount `json:"last_7_days"`
	Last24Hours WindowCount `json:"last_24_hours"`
	Today       WindowCount `json:"today"`
	OnlineNow   int         `json:"online_now"`
}
```

- [ ] **Step 2: Write the failing repository test**

Create `currency-rates/backend/internal/stats/repository_test.go`:

```go
package stats_test

import (
	"context"
	"database/sql"
	"os"
	"testing"
	"time"

	_ "github.com/lib/pq"

	"github.com/cavadjava/currency-rates-backend/internal/stats"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("CURRENCY_RATES_TEST_DB")
	if dsn == "" {
		t.Skip("CURRENCY_RATES_TEST_DB not set, skipping repository tests")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatalf("opening test db: %v", err)
	}
	if _, err := conn.Exec("TRUNCATE app_views"); err != nil {
		t.Fatalf("truncating app_views: %v", err)
	}
	t.Cleanup(func() { conn.Close() })
	return conn
}

func insertView(t *testing.T, db *sql.DB, viewerID string, viewedAt time.Time) {
	t.Helper()
	_, err := db.Exec(`INSERT INTO app_views (viewer_id, viewed_at) VALUES ($1, $2)`, viewerID, viewedAt)
	if err != nil {
		t.Fatalf("inserting view: %v", err)
	}
}

func TestRecordView_InsertsAViewRow(t *testing.T) {
	db := testDB(t)
	repo := stats.NewRepository(db)

	if err := repo.RecordView(context.Background(), "viewer-1"); err != nil {
		t.Fatalf("RecordView returned error: %v", err)
	}

	var count int
	if err := db.QueryRow(`SELECT count(*) FROM app_views WHERE viewer_id = 'viewer-1'`).Scan(&count); err != nil {
		t.Fatalf("counting views: %v", err)
	}
	if count != 1 {
		t.Fatalf("expected 1 view row, got %d", count)
	}
}

func TestGetStats_CountsViewsAndUniqueViewersPerWindow(t *testing.T) {
	db := testDB(t)
	repo := stats.NewRepository(db)
	now := time.Date(2026, 9, 21, 12, 0, 0, 0, time.UTC)

	// Same viewer, 3 views today (within last_24_hours and today).
	insertView(t, db, "viewer-A", now.Add(-1*time.Hour))
	insertView(t, db, "viewer-A", now.Add(-2*time.Hour))
	insertView(t, db, "viewer-B", now.Add(-3*time.Hour))
	// A view 3 days ago (within last_7_days and last_31_days, not last_24_hours/today).
	insertView(t, db, "viewer-C", now.Add(-3*24*time.Hour))
	// A view 20 days ago (within last_31_days only).
	insertView(t, db, "viewer-D", now.Add(-20*24*time.Hour))
	// A view 40 days ago (outside all windows).
	insertView(t, db, "viewer-E", now.Add(-40*24*time.Hour))

	got, err := repo.GetStats(context.Background(), now)
	if err != nil {
		t.Fatalf("GetStats returned error: %v", err)
	}

	if got.Today.Views != 3 || got.Today.Unique != 2 {
		t.Errorf("today: got views=%d unique=%d, want views=3 unique=2", got.Today.Views, got.Today.Unique)
	}
	if got.Last24Hours.Views != 3 || got.Last24Hours.Unique != 2 {
		t.Errorf("last24h: got views=%d unique=%d, want views=3 unique=2", got.Last24Hours.Views, got.Last24Hours.Unique)
	}
	if got.Last7Days.Views != 4 || got.Last7Days.Unique != 3 {
		t.Errorf("last7d: got views=%d unique=%d, want views=4 unique=3", got.Last7Days.Views, got.Last7Days.Unique)
	}
	if got.Last31Days.Views != 5 || got.Last31Days.Unique != 4 {
		t.Errorf("last31d: got views=%d unique=%d, want views=5 unique=4", got.Last31Days.Views, got.Last31Days.Unique)
	}
}

func TestGetStats_OnlineNowCountsLast5Minutes(t *testing.T) {
	db := testDB(t)
	repo := stats.NewRepository(db)
	now := time.Date(2026, 9, 21, 12, 0, 0, 0, time.UTC)

	insertView(t, db, "viewer-A", now.Add(-2*time.Minute))
	insertView(t, db, "viewer-B", now.Add(-4*time.Minute))
	insertView(t, db, "viewer-C", now.Add(-10*time.Minute)) // outside the 5-minute window

	got, err := repo.GetStats(context.Background(), now)
	if err != nil {
		t.Fatalf("GetStats returned error: %v", err)
	}

	if got.OnlineNow != 2 {
		t.Errorf("online_now = %d, want 2", got.OnlineNow)
	}
}
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
export CURRENCY_RATES_TEST_DB="postgres://localhost:5432/currency_rates_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/stats/... -v
```

Expected: FAIL — `stats.NewRepository` undefined.

- [ ] **Step 4: Write the repository**

Create `currency-rates/backend/internal/stats/repository.go`:

```go
package stats

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

// Repository provides read/write access to the app_views table.
type Repository struct {
	db *sql.DB
}

// NewRepository builds a Repository backed by db.
func NewRepository(db *sql.DB) *Repository {
	return &Repository{db: db}
}

// RecordView inserts one view event for viewerID at the current time.
func (r *Repository) RecordView(ctx context.Context, viewerID string) error {
	_, err := r.db.ExecContext(ctx, `INSERT INTO app_views (viewer_id) VALUES ($1)`, viewerID)
	if err != nil {
		return fmt.Errorf("recording view: %w", err)
	}
	return nil
}

func (r *Repository) windowCount(ctx context.Context, since time.Time) (WindowCount, error) {
	var wc WindowCount
	err := r.db.QueryRowContext(ctx,
		`SELECT count(*), count(DISTINCT viewer_id) FROM app_views WHERE viewed_at >= $1`,
		since,
	).Scan(&wc.Views, &wc.Unique)
	if err != nil {
		return WindowCount{}, fmt.Errorf("querying window count: %w", err)
	}
	return wc, nil
}

// GetStats computes the visitor-stats panel payload as of now.
func (r *Repository) GetStats(ctx context.Context, now time.Time) (Stats, error) {
	last31Days, err := r.windowCount(ctx, now.AddDate(0, 0, -31))
	if err != nil {
		return Stats{}, err
	}
	last7Days, err := r.windowCount(ctx, now.AddDate(0, 0, -7))
	if err != nil {
		return Stats{}, err
	}
	last24Hours, err := r.windowCount(ctx, now.Add(-24*time.Hour))
	if err != nil {
		return Stats{}, err
	}
	startOfToday := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	today, err := r.windowCount(ctx, startOfToday)
	if err != nil {
		return Stats{}, err
	}

	var onlineNow int
	err = r.db.QueryRowContext(ctx,
		`SELECT count(DISTINCT viewer_id) FROM app_views WHERE viewed_at >= $1`,
		now.Add(-5*time.Minute),
	).Scan(&onlineNow)
	if err != nil {
		return Stats{}, fmt.Errorf("querying online_now: %w", err)
	}

	return Stats{
		Last31Days:  last31Days,
		Last7Days:   last7Days,
		Last24Hours: last24Hours,
		Today:       today,
		OnlineNow:   onlineNow,
	}, nil
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/stats/... -v
```

Expected: all 3 tests PASS.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/backend/internal/stats/stats.go currency-rates/backend/internal/stats/repository.go currency-rates/backend/internal/stats/repository_test.go
git commit -m "feat(currency-rates): add visitor stats model and repository"
```

---

### Task 6: Stats HTTP handler + server entrypoint

**Files:**
- Create: `currency-rates/backend/internal/stats/handler.go`
- Test: `currency-rates/backend/internal/stats/handler_test.go`
- Create: `currency-rates/backend/cmd/server/main.go`

**Interfaces:**
- Consumes: `stats.Repository`, `rate.Repository` (Tasks 3 & 5).
- Produces: `func NewHandler(repo *Repository) http.Handler`, registering
  `POST /views` and `GET /stats`.

- [ ] **Step 1: Write the failing handler test**

Create `currency-rates/backend/internal/stats/handler_test.go`:

```go
package stats_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/cavadjava/currency-rates-backend/internal/stats"
)

func TestPostViews_RecordsAView(t *testing.T) {
	db := testDB(t)
	repo := stats.NewRepository(db)
	handler := stats.NewHandler(repo)

	body, _ := json.Marshal(map[string]string{"viewer_id": "viewer-xyz"})
	req := httptest.NewRequest(http.MethodPost, "/views", bytes.NewReader(body))
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", rec.Code, rec.Body.String())
	}

	var count int
	if err := db.QueryRow(`SELECT count(*) FROM app_views WHERE viewer_id = 'viewer-xyz'`).Scan(&count); err != nil {
		t.Fatalf("counting views: %v", err)
	}
	if count != 1 {
		t.Fatalf("expected 1 recorded view, got %d", count)
	}
}

func TestPostViews_RejectsMissingViewerID(t *testing.T) {
	db := testDB(t)
	repo := stats.NewRepository(db)
	handler := stats.NewHandler(repo)

	body, _ := json.Marshal(map[string]string{})
	req := httptest.NewRequest(http.MethodPost, "/views", bytes.NewReader(body))
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestGetStats_ReturnsComputedStats(t *testing.T) {
	db := testDB(t)
	repo := stats.NewRepository(db)
	insertView(t, db, "viewer-1", timeNow())

	handler := stats.NewHandler(repo)
	req := httptest.NewRequest(http.MethodGet, "/stats", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Data stats.Stats `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decoding response: %v", err)
	}
	if body.Data.Today.Views < 1 {
		t.Fatalf("expected at least 1 view counted today, got %+v", body.Data)
	}
}
```

This test file needs a `timeNow()` helper for the third test — add this
to the bottom of `repository_test.go` (same package, `stats_test`) in
this step:

```go
func timeNow() time.Time {
	return time.Now()
}
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/stats/... -v
```

Expected: FAIL — `stats.NewHandler` undefined.

- [ ] **Step 3: Write the handler**

Create `currency-rates/backend/internal/stats/handler.go`:

```go
package stats

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

// NewHandler builds an http.Handler serving:
//   POST /views -> record one view event, body {"viewer_id": "<uuid>"}
//   GET  /stats -> the visitor-stats panel payload
func NewHandler(repo *Repository) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("POST /views", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			ViewerID string `json:"viewer_id"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeError(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if strings.TrimSpace(body.ViewerID) == "" {
			writeError(w, http.StatusBadRequest, "viewer_id is required")
			return
		}
		if err := repo.RecordView(r.Context(), body.ViewerID); err != nil {
			writeError(w, http.StatusInternalServerError, "failed to record view")
			return
		}
		writeJSON(w, http.StatusCreated, map[string]any{"data": "ok"})
	})

	mux.HandleFunc("GET /stats", func(w http.ResponseWriter, r *http.Request) {
		s, err := repo.GetStats(r.Context(), time.Now())
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to compute stats")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"data": s})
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
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/stats/... -v
```

Expected: all 6 tests PASS (3 repository + 3 handler).

- [ ] **Step 5: Write the server entrypoint**

Create `currency-rates/backend/cmd/server/main.go` — this server
combines both `internal/rate`'s and `internal/stats`'s handlers into
one mux, since both live under the same HTTP port:

```go
package main

import (
	"log"
	"net/http"
	"os"

	"github.com/cavadjava/currency-rates-backend/internal/db"
	"github.com/cavadjava/currency-rates-backend/internal/rate"
	"github.com/cavadjava/currency-rates-backend/internal/stats"
)

func main() {
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		log.Fatal("DATABASE_URL is required")
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8104"
	}

	conn, err := db.Connect(databaseURL)
	if err != nil {
		log.Fatalf("connecting to database: %v", err)
	}
	defer conn.Close()

	rateRepo := rate.NewRepository(conn)
	statsRepo := stats.NewRepository(conn)

	mux := http.NewServeMux()
	mux.Handle("/", rate.NewHandler(rateRepo))
	mux.Handle("/views", stats.NewHandler(statsRepo))
	mux.Handle("/stats", stats.NewHandler(statsRepo))

	log.Printf("currency-rates-backend listening on :%s", port)
	if err := http.ListenAndServe(":"+port, mux); err != nil {
		log.Fatal(err)
	}
}
```

- [ ] **Step 6: Verify the server builds and boots against the test DB**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go build ./...
DATABASE_URL="$CURRENCY_RATES_TEST_DB" PORT=8104 go run ./cmd/server &
sleep 1
curl -s http://localhost:8104/rates
echo
curl -s http://localhost:8104/stats
echo
kill %1
```

Expected: `/rates` prints `{"data":[]}` (empty, nothing synced yet
locally), `/stats` prints a `Stats` JSON object with all zero counts.

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/backend/internal/stats/handler.go currency-rates/backend/internal/stats/handler_test.go currency-rates/backend/cmd/server/main.go
git commit -m "feat(currency-rates): add stats HTTP handlers and server entrypoint"
```

---

### Task 7: Daily sync job with tests

**Files:**
- Create: `currency-rates/backend/cmd/sync/main.go`
- Test: `currency-rates/backend/cmd/sync/main_test.go`

**Interfaces:**
- Consumes: `cbar.ParseRates` (Task 2 — `cbar.FetchRates` itself is
  not used here; this task reimplements the HTTP fetch with a
  parameterized `baseURL` so it's testable against a fake server, then
  calls `cbar.ParseRates` on the response body, same as `FetchRates`
  does internally), `rate.Repository.Upsert` (Task 3).
- Produces: a `sync` binary that, run once, fetches today's CBAR rates
  and upserts all 5 into the database.

- [ ] **Step 1: Write the failing integration-style test**

Create `currency-rates/backend/cmd/sync/main_test.go` — this tests the
core `syncRates` function (extracted so it's testable without actually
invoking `main()`'s `os.Exit` paths), using a fake HTTP server instead
of the real CBAR endpoint:

```go
package main

import (
	"context"
	"database/sql"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	_ "github.com/lib/pq"

	"github.com/cavadjava/currency-rates-backend/internal/rate"
)

const fixtureXML = `<?xml version="1.0" encoding="UTF-8"?>
<ValCurs Date="21.09.2026" Name="AZN məzənnələri" Description="test">
    <ValType Type="Xarici valyutalar">
        <Valute Code="USD"><Nominal>1</Nominal><Name>1 ABŞ dolları</Name><Value>1.7</Value></Valute>
        <Valute Code="EUR"><Nominal>1</Nominal><Name>1 Avro</Name><Value>1.9507</Value></Valute>
        <Valute Code="RUB"><Nominal>100</Nominal><Name>100 Rusiya rublu</Name><Value>2.017</Value></Valute>
        <Valute Code="GBP"><Nominal>1</Nominal><Name>1 İngilis funt sterlinqi</Name><Value>2.2742</Value></Valute>
        <Valute Code="TRY"><Nominal>1</Nominal><Name>1 Türk lirəsi</Name><Value>0.0348</Value></Valute>
    </ValType>
</ValCurs>`

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("CURRENCY_RATES_TEST_DB")
	if dsn == "" {
		t.Skip("CURRENCY_RATES_TEST_DB not set, skipping sync test")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatalf("opening test db: %v", err)
	}
	if _, err := conn.Exec("TRUNCATE currency_rates"); err != nil {
		t.Fatalf("truncating currency_rates: %v", err)
	}
	t.Cleanup(func() { conn.Close() })
	return conn
}

func TestSyncRates_UpsertsAllFiveTrackedCurrencies(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(fixtureXML))
	}))
	defer server.Close()

	db := testDB(t)
	repo := rate.NewRepository(db)

	err := syncRates(context.Background(), repo, server.URL, time.Date(2026, 9, 21, 0, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatalf("syncRates returned error: %v", err)
	}

	rates, err := repo.List(context.Background())
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(rates) != 5 {
		t.Fatalf("expected 5 synced rates, got %d: %+v", len(rates), rates)
	}
}
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
export CURRENCY_RATES_TEST_DB="postgres://localhost:5432/currency_rates_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./cmd/sync/... -v
```

Expected: FAIL — `syncRates` undefined.

- [ ] **Step 3: Write the sync implementation**

Create `currency-rates/backend/cmd/sync/main.go`. The `syncRates`
function takes a `baseURL` parameter so it's testable against a fake
server (Task 7's test) while `main()` calls it with CBAR's real base
URL:

```go
package main

import (
	"context"
	"encoding/xml"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/cavadjava/currency-rates-backend/internal/cbar"
	"github.com/cavadjava/currency-rates-backend/internal/db"
	"github.com/cavadjava/currency-rates-backend/internal/rate"
)

func main() {
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		log.Fatal("DATABASE_URL is required")
	}

	conn, err := db.Connect(databaseURL)
	if err != nil {
		log.Fatalf("connecting to database: %v", err)
	}
	defer conn.Close()

	repo := rate.NewRepository(conn)
	if err := syncRates(context.Background(), repo, "https://www.cbar.az/currencies", time.Now()); err != nil {
		log.Fatalf("sync failed: %v", err)
	}
	log.Println("sync completed successfully")
}

// syncRates fetches CBAR's rates for date from baseURL and upserts them
// via repo. baseURL is parameterized so tests can point it at a fake
// server instead of the real cbar.az endpoint.
func syncRates(ctx context.Context, repo *rate.Repository, baseURL string, date time.Time) error {
	url := fmt.Sprintf("%s/%s.xml", baseURL, date.Format("02.01.2006"))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return fmt.Errorf("building request: %w", err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("fetching CBAR rates: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return fmt.Errorf("reading CBAR response: %w", err)
	}

	rates, err := cbar.ParseRates(body)
	if err != nil {
		return fmt.Errorf("parsing CBAR rates: %w", err)
	}

	for _, r := range rates {
		if err := repo.Upsert(ctx, r.CurrencyCode, r.Rate, date); err != nil {
			return fmt.Errorf("upserting %s: %w", r.CurrencyCode, err)
		}
	}
	return nil
}

var _ = xml.Header // keep encoding/xml imported for future use if needed; remove if unused
```

Note: the trailing `var _ = xml.Header` line exists only to avoid an
unused-import error if `encoding/xml` isn't otherwise referenced —
remove both the import and this line if `go vet`/`go build` shows it's
genuinely unused once written (it likely is, since `cbar.ParseRates`
handles all XML parsing; this file only calls it).

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go build ./... 2>&1
```

If `go build` reports `"encoding/xml" imported and not used`, remove
the `"encoding/xml"` import and the `var _ = xml.Header` line from
`cmd/sync/main.go`, then rebuild.

```bash
go test ./cmd/sync/... -v
```

Expected: PASS.

- [ ] **Step 5: Verify the sync binary runs against the real CBAR endpoint**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
DATABASE_URL="$CURRENCY_RATES_TEST_DB" go run ./cmd/sync
psql "$CURRENCY_RATES_TEST_DB" -c "SELECT currency_code, rate, rate_date FROM currency_rates ORDER BY currency_code;"
```

Expected: 5 rows (USD, EUR, RUB, GBP, TRY) with real, current AZN
rates — spot-check the USD rate against what's shown on cbar.az's own
site for today.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/backend/cmd/sync
git commit -m "feat(currency-rates): add daily CBAR sync job"
```

---

### Task 8: Deploy the backend + set up the daily sync timer

**Files:**
- Create: `/Users/frontend/workspace/me-github/my-servers/currency-rates-deploy.md`

**Interfaces:**
- Consumes: `cmd/server` (Task 6), `cmd/sync` (Task 7).
- Produces: a live backend + a systemd timer running the sync daily.

This task involves real infrastructure changes on a shared production
server — confirm with the user before running irreversible steps (new
systemd services/timer, new Postgres role/database, new DNS/Caddy
config), per this workspace's established operating rules.

- [ ] **Step 1: Check for a free port on the server**

```bash
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "ss -ltnp 2>/dev/null | grep -E ':81[0-9][0-9]'"
```

Confirm `8104` is free; if not, pick the next open port and update
`.env.example`/the systemd unit accordingly.

- [ ] **Step 2: Create the Postgres role and database**

```bash
DB_PASS=$(openssl rand -base64 24 | tr -d '/+=' | head -c 24)
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 \
  "sudo -u postgres psql -c \"CREATE ROLE currency_rates WITH LOGIN PASSWORD '$DB_PASS';\" && sudo -u postgres psql -c \"CREATE DATABASE currency_rates OWNER currency_rates;\""
```

Save `$DB_PASS` to the session scratchpad (not committed anywhere).

- [ ] **Step 3: Apply the schema**

```bash
scp -i ~/.ssh/avtopulse_ed25519 /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend/internal/db/schema.sql root@157.180.73.79:/tmp/currency_rates_schema.sql
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "PGPASSWORD='$DB_PASS' psql -U currency_rates -h localhost -d currency_rates -f /tmp/currency_rates_schema.sql && rm /tmp/currency_rates_schema.sql"
```

- [ ] **Step 4: Build and deploy the server binary as a systemd service**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
GOOS=linux GOARCH=amd64 go build -o /tmp/currency-rates-backend ./cmd/server
GOOS=linux GOARCH=amd64 go build -o /tmp/currency-rates-sync ./cmd/sync
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "useradd --no-create-home --shell /usr/sbin/nologin currency-rates 2>&1 || true"
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "mkdir -p /opt/currency-rates-backend"
scp -i ~/.ssh/avtopulse_ed25519 /tmp/currency-rates-backend root@157.180.73.79:/opt/currency-rates-backend/currency-rates-backend
scp -i ~/.ssh/avtopulse_ed25519 /tmp/currency-rates-sync root@157.180.73.79:/opt/currency-rates-backend/currency-rates-sync
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "chmod +x /opt/currency-rates-backend/currency-rates-backend /opt/currency-rates-backend/currency-rates-sync && chown -R currency-rates:currency-rates /opt/currency-rates-backend"
```

Write and upload a `.env` file (`DATABASE_URL` with the real
`$DB_PASS`, `PORT=8104`) and a systemd unit for the server, mirroring
`job-listings-backend.service`'s shape:

```
[Unit]
Description=Currency Rates backend
After=network.target postgresql.service

[Service]
Type=simple
User=currency-rates
Group=currency-rates
WorkingDirectory=/opt/currency-rates-backend
EnvironmentFile=/opt/currency-rates-backend/.env
ExecStart=/opt/currency-rates-backend/currency-rates-backend
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "systemctl daemon-reload && systemctl enable --now currency-rates-backend && sleep 1 && systemctl status currency-rates-backend --no-pager"
```

- [ ] **Step 5: Set up the daily sync as a systemd service + timer**

Write and upload a oneshot systemd service for the sync job:

```
[Unit]
Description=Currency Rates daily CBAR sync
After=network.target postgresql.service

[Service]
Type=oneshot
User=currency-rates
Group=currency-rates
WorkingDirectory=/opt/currency-rates-backend
EnvironmentFile=/opt/currency-rates-backend/.env
ExecStart=/opt/currency-rates-backend/currency-rates-sync
```

And a timer that runs it daily at 18:00 Baku time (after CBAR
publishes the day's rate, per the spec's ~17:00 publish estimate):

```
[Unit]
Description=Run Currency Rates sync daily

[Timer]
OnCalendar=*-*-* 18:00:00
Persistent=true

[Install]
WantedBy=timers.target
```

```bash
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "systemctl daemon-reload && systemctl enable --now currency-rates-sync.timer && systemctl start currency-rates-sync.service"
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "systemctl status currency-rates-sync.service --no-pager && journalctl -u currency-rates-sync.service --no-pager -n 20"
```

The manual `systemctl start currency-rates-sync.service` runs the sync
immediately once (not waiting for 18:00), so there's real data to
verify against right away.

- [ ] **Step 6: Verify rates were synced**

```bash
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "curl -s http://localhost:8104/rates | head -c 500"
```

Expected: 5 currencies with real, current AZN rates.

- [ ] **Step 7: Add a Caddy block**

```
currency-rates-api.myteslahubs.com {
	reverse_proxy 127.0.0.1:8104
}
```

Append to `/etc/caddy/Caddyfile` (backup first), `caddy validate`, then
`systemctl reload caddy`. Requires a Cloudflare DNS A record for
`currency-rates-api.myteslahubs.com` — **this step needs the user to
add that DNS record** (same as `job-listings-api`'s own deploy — no
Cloudflare panel access from this session). Per this project's own
established pattern, DNS may take time to propagate; if the first
Caddy reload's ACME certificate attempt fails with NXDOMAIN because DNS
hadn't propagated yet, reload Caddy again once `dig +short
currency-rates-api.myteslahubs.com @1.1.1.1` returns a real IP, rather
than waiting for Caddy's own ~600s retry backoff.

- [ ] **Step 8: Verify end-to-end**

```bash
curl -s https://currency-rates-api.myteslahubs.com/rates | head -c 500
curl -s https://currency-rates-api.myteslahubs.com/stats
```

Expected: real synced rates, and a stats object (all zero counts until
the RN app starts sending `POST /views`).

- [ ] **Step 9: Write the server doc**

Create `/Users/frontend/workspace/me-github/my-servers/currency-rates-deploy.md`,
mirroring `job-listings-deploy.md`'s structure (DB name/role, port,
systemd unit + timer names, Caddy block, verified-live confirmation,
the sync timer's schedule) — do not record the real `$DB_PASS`.

- [ ] **Step 10: Commit any repo-side changes**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git status
```

(No repo files change in this task beyond what Tasks 1-7 already
committed — this step is a final check that deploy work left no
uncommitted local changes.)

---

### Task 9: Scaffold currency-rates RN app

**Files:**
- Create: `currency-rates/app/` (generated by RN CLI)

**Interfaces:**
- Produces: a runnable bare RN TypeScript project at
  `currency-rates/app/`.

- [ ] **Step 1: Scaffold with the RN community CLI**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates
npx @react-native-community/cli@latest init CurrencyRatesApp --directory app --package-name com.currencyrates.app --skip-install
rm -rf app/.git
```

- [ ] **Step 2: Install npm dependencies**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npm install
```

- [ ] **Step 3: Install iOS pods**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app/ios
pod install
```

- [ ] **Step 4: Install AsyncStorage (for persisting the viewer_id)**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npm install @react-native-async-storage/async-storage
cd ios && pod install
```

No navigation library is needed — per the spec, this app has exactly
one screen, so `@react-navigation/*` is not installed (unlike
`kargo-directory`/`job-listings`, which each have multiple screens).

- [ ] **Step 5: Set up jest config for known ESM-transform issues**

Based on the other two sub-projects' established fixes, create/modify
`currency-rates/app/jest.config.js`:

```js
module.exports = {
  preset: '@react-native/jest-preset',
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-async-storage)/)',
  ],
};
```

- [ ] **Step 6: Verify the default test passes**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest
```

Expected: `__tests__/App.test.tsx` PASSes.

- [ ] **Step 7: Set the DEVELOPMENT_TEAM for real-device builds**

Following the same fix already needed for the other two sub-projects
(see their git history), add the team id to
`currency-rates/app/ios/CurrencyRatesApp.xcodeproj/project.pbxproj`'s
Debug and Release build configurations, inserted right after
`CURRENT_PROJECT_VERSION = 1;` in each:

```
DEVELOPMENT_TEAM = F85DANC8Z4;
```

- [ ] **Step 8: Write a run-device.sh script**

Create `currency-rates/app/run-device.sh`, mirroring
`job-listings/app/run-device.sh` exactly (same device UDID, same
Metro-port-8081 lesson learned from that project — **do not** use a
custom Metro port; the native build's dev-server URL is hardcoded to
8081 unless `RCT_METRO_PORT` is set at build time, which this project
doesn't do):

```bash
#!/bin/bash
# Build, install, and launch the currency-rates app on the real device
# "Javad" (UDID 00008140-000668801E8B001C).
#
# Usage: ./run-device.sh
#
# Uses Metro's default port 8081 — the native build's embedded
# dev-server URL is hardcoded to 8081 unless RCT_METRO_PORT is set at
# build time, which this project doesn't do. Don't run this at the
# same time as another RN app's dev server that also uses 8081.

set -e

DEVICE_UDID="00008140-000668801E8B001C"
BUNDLE_ID="com.currencyrates.app"
METRO_PORT="8081"
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

cd "$APP_DIR"

echo "==> Checking device connectivity..."
xcrun xctrace list devices 2>&1 | grep -q "$DEVICE_UDID" || {
  echo "Device $DEVICE_UDID not found via xctrace — check the cable/pairing." >&2
  exit 1
}

echo "==> Freeing Metro port $METRO_PORT if busy..."
EXISTING_PID=$(lsof -ti:"$METRO_PORT" 2>/dev/null || true)
if [ -n "$EXISTING_PID" ]; then
  kill "$EXISTING_PID" 2>/dev/null || true
  sleep 1
fi

echo "==> Starting Metro on port $METRO_PORT..."
nohup npx react-native start --port "$METRO_PORT" > /tmp/currency-rates-metro.log 2>&1 &
METRO_PID=$!
echo "Metro PID: $METRO_PID (log: /tmp/currency-rates-metro.log)"
sleep 5

echo "==> Building and installing on device..."
if npx react-native run-ios --udid "$DEVICE_UDID" --port "$METRO_PORT"; then
  echo "==> Done — app built, installed, and launched."
else
  echo "==> Build/install succeeded but launch may have failed (commonly: device locked)."
  echo "==> Retrying launch alone (unlock the device first if it's locked)..."
  xcrun devicectl device process launch --device "$DEVICE_UDID" "$BUNDLE_ID"
fi

echo "==> Metro is still running in the background (PID $METRO_PID)."
echo "==> Stop it with: kill $METRO_PID"
```

```bash
chmod +x /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app/run-device.sh
```

- [ ] **Step 9: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/app
git commit -m "chore(currency-rates): scaffold bare React Native app"
```

---

### Task 10: rateClient + statsClient + viewerId with tests

**Files:**
- Create: `currency-rates/app/src/api/rateClient.ts`
- Test: `currency-rates/app/src/api/rateClient.test.ts`
- Create: `currency-rates/app/src/api/statsClient.ts`
- Test: `currency-rates/app/src/api/statsClient.test.ts`
- Create: `currency-rates/app/src/utils/viewerId.ts`
- Test: `currency-rates/app/src/utils/viewerId.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // rateClient.ts
  export const CURRENCY_API_BASE = 'https://currency-rates-api.myteslahubs.com';
  export interface CurrencyRate {
    id: string;
    currencyCode: string;
    rate: number;
    rateDate: string;
  }
  export async function listRates(): Promise<CurrencyRate[]>;

  // statsClient.ts
  export interface WindowCount { views: number; unique: number; }
  export interface Stats {
    last31Days: WindowCount;
    last7Days: WindowCount;
    last24Hours: WindowCount;
    today: WindowCount;
    onlineNow: number;
  }
  export async function recordView(viewerId: string): Promise<void>;
  export async function getStats(): Promise<Stats>;

  // viewerId.ts
  export async function getOrCreateViewerId(): Promise<string>;
  ```

- [ ] **Step 1: Write the failing rateClient test**

Create `currency-rates/app/src/api/rateClient.test.ts`:

```ts
import { listRates, CURRENCY_API_BASE } from './rateClient';

describe('listRates', () => {
  afterEach(() => {
    (global.fetch as jest.Mock).mockReset();
  });

  it('fetches all rates and maps snake_case to camelCase', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          { id: '1', currency_code: 'USD', rate: 1.7, rate_date: '2026-09-21', created_at: '2026-09-21T18:00:00Z' },
        ],
      }),
    });

    const result = await listRates();

    expect(result).toEqual([
      { id: '1', currencyCode: 'USD', rate: 1.7, rateDate: '2026-09-21' },
    ]);
    expect(global.fetch).toHaveBeenCalledWith(`${CURRENCY_API_BASE}/rates`);
  });

  it('throws when the response is not ok', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'boom' }) });

    await expect(listRates()).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest src/api/rateClient.test.ts
```

Expected: FAIL — `Cannot find module './rateClient'`.

- [ ] **Step 3: Write rateClient.ts**

Create `currency-rates/app/src/api/rateClient.ts`:

```ts
export const CURRENCY_API_BASE = 'https://currency-rates-api.myteslahubs.com';

export interface CurrencyRate {
  id: string;
  currencyCode: string;
  rate: number;
  rateDate: string;
}

interface CurrencyRateDTO {
  id: string;
  currency_code: string;
  rate: number;
  rate_date: string;
  created_at: string;
}

export async function listRates(): Promise<CurrencyRate[]> {
  const res = await fetch(`${CURRENCY_API_BASE}/rates`);
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.error ?? 'Məzənnələr yüklənə bilmədi.');
  }
  return (body.data as CurrencyRateDTO[]).map((dto) => ({
    id: dto.id,
    currencyCode: dto.currency_code,
    rate: dto.rate,
    rateDate: dto.rate_date,
  }));
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest src/api/rateClient.test.ts
```

Expected: both tests PASS.

- [ ] **Step 5: Write the failing statsClient test**

Create `currency-rates/app/src/api/statsClient.test.ts`:

```ts
import { getStats, recordView, CURRENCY_API_BASE } from './statsClient';

describe('getStats', () => {
  afterEach(() => {
    (global.fetch as jest.Mock).mockReset();
  });

  it('fetches and maps the stats payload', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          last_31_days: { views: 10453, unique: 6575 },
          last_7_days: { views: 2395, unique: 1561 },
          last_24_hours: { views: 331, unique: 248 },
          today: { views: 161, unique: 122 },
          online_now: 9,
        },
      }),
    });

    const result = await getStats();

    expect(result).toEqual({
      last31Days: { views: 10453, unique: 6575 },
      last7Days: { views: 2395, unique: 1561 },
      last24Hours: { views: 331, unique: 248 },
      today: { views: 161, unique: 122 },
      onlineNow: 9,
    });
    expect(global.fetch).toHaveBeenCalledWith(`${CURRENCY_API_BASE}/stats`);
  });
});

describe('recordView', () => {
  afterEach(() => {
    (global.fetch as jest.Mock).mockReset();
  });

  it('posts the viewer id', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: 'ok' }) });

    await recordView('viewer-123');

    expect(global.fetch).toHaveBeenCalledWith(`${CURRENCY_API_BASE}/views`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ viewer_id: 'viewer-123' }),
    });
  });

  it('does not throw when the request fails (fire-and-forget)', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('network error'));

    await expect(recordView('viewer-123')).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 6: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest src/api/statsClient.test.ts
```

Expected: FAIL — `Cannot find module './statsClient'`.

- [ ] **Step 7: Write statsClient.ts**

Create `currency-rates/app/src/api/statsClient.ts`:

```ts
export const CURRENCY_API_BASE = 'https://currency-rates-api.myteslahubs.com';

export interface WindowCount {
  views: number;
  unique: number;
}

export interface Stats {
  last31Days: WindowCount;
  last7Days: WindowCount;
  last24Hours: WindowCount;
  today: WindowCount;
  onlineNow: number;
}

interface StatsDTO {
  last_31_days: WindowCount;
  last_7_days: WindowCount;
  last_24_hours: WindowCount;
  today: WindowCount;
  online_now: number;
}

export async function getStats(): Promise<Stats> {
  const res = await fetch(`${CURRENCY_API_BASE}/stats`);
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.error ?? 'Statistika yüklənə bilmədi.');
  }
  const dto = body.data as StatsDTO;
  return {
    last31Days: dto.last_31_days,
    last7Days: dto.last_7_days,
    last24Hours: dto.last_24_hours,
    today: dto.today,
    onlineNow: dto.online_now,
  };
}

// recordView is fire-and-forget from the caller's perspective — a
// failed view-recording call should never block or break the rest of
// the screen, so this swallows errors rather than throwing.
export async function recordView(viewerId: string): Promise<void> {
  try {
    await fetch(`${CURRENCY_API_BASE}/views`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ viewer_id: viewerId }),
    });
  } catch {
    // Intentionally ignored — see comment above.
  }
}
```

- [ ] **Step 8: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest src/api/statsClient.test.ts
```

Expected: all 3 tests PASS.

- [ ] **Step 9: Write the failing viewerId test**

Create `currency-rates/app/src/utils/viewerId.test.ts`:

```ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getOrCreateViewerId } from './viewerId';

describe('getOrCreateViewerId', () => {
  afterEach(async () => {
    await AsyncStorage.clear();
  });

  it('creates and persists a new viewer id on first call', async () => {
    const id = await getOrCreateViewerId();

    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const stored = await AsyncStorage.getItem('viewerId');
    expect(stored).toBe(id);
  });

  it('returns the same id on subsequent calls', async () => {
    const first = await getOrCreateViewerId();
    const second = await getOrCreateViewerId();

    expect(second).toBe(first);
  });
});
```

- [ ] **Step 10: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest src/utils/viewerId.test.ts
```

Expected: FAIL — `Cannot find module './viewerId'`.

- [ ] **Step 11: Write viewerId.ts**

Create `currency-rates/app/src/utils/viewerId.ts`. React Native's
runtime doesn't have `crypto.randomUUID()` available by default, so
this uses a small manual UUID v4 generator:

```ts
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'viewerId';

function generateUUIDv4(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// getOrCreateViewerId returns a persistent, anonymous per-device id,
// generating and storing a new one on first call.
export async function getOrCreateViewerId(): Promise<string> {
  const existing = await AsyncStorage.getItem(STORAGE_KEY);
  if (existing) {
    return existing;
  }
  const id = generateUUIDv4();
  await AsyncStorage.setItem(STORAGE_KEY, id);
  return id;
}
```

- [ ] **Step 12: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest src/utils/viewerId.test.ts
```

Expected: both tests PASS.

- [ ] **Step 13: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/app/src/api currency-rates/app/src/utils
git commit -m "feat(currency-rates): add rateClient, statsClient, and viewerId"
```

---

### Task 11: RateListScreen with tests

**Files:**
- Create: `currency-rates/app/src/screens/RateListScreen.tsx`
- Test: `currency-rates/app/src/screens/RateListScreen.test.tsx`
- Modify: `currency-rates/app/package.json` (add
  `@testing-library/react-native`)
- Modify: `currency-rates/app/App.tsx`

**Interfaces:**
- Consumes: `listRates` (Task 10's `rateClient`), `getStats`/
  `recordView` (Task 10's `statsClient`), `getOrCreateViewerId` (Task
  10's `viewerId`).
- Produces: `RateListScreen` component, no props (it's the app's only
  screen, rendered directly by `App.tsx`).

- [ ] **Step 1: Install the RN testing library**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npm install --save-dev @testing-library/react-native
```

- [ ] **Step 2: Write the failing tests**

Create `currency-rates/app/src/screens/RateListScreen.test.tsx`:

```tsx
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { RateListScreen } from './RateListScreen';
import * as rateClient from '../api/rateClient';
import * as statsClient from '../api/statsClient';
import * as viewerId from '../utils/viewerId';

jest.mock('../api/rateClient');
jest.mock('../api/statsClient');
jest.mock('../utils/viewerId');

const sampleRates: rateClient.CurrencyRate[] = [
  { id: '1', currencyCode: 'USD', rate: 1.7, rateDate: '2026-09-21' },
  { id: '2', currencyCode: 'EUR', rate: 1.9507, rateDate: '2026-09-21' },
  { id: '3', currencyCode: 'RUB', rate: 0.02017, rateDate: '2026-09-21' },
  { id: '4', currencyCode: 'GBP', rate: 2.2742, rateDate: '2026-09-21' },
  { id: '5', currencyCode: 'TRY', rate: 0.0348, rateDate: '2026-09-21' },
];

const sampleStats: statsClient.Stats = {
  last31Days: { views: 10453, unique: 6575 },
  last7Days: { views: 2395, unique: 1561 },
  last24Hours: { views: 331, unique: 248 },
  today: { views: 161, unique: 122 },
  onlineNow: 9,
};

describe('RateListScreen', () => {
  beforeEach(() => {
    (rateClient.listRates as jest.Mock).mockResolvedValue(sampleRates);
    (statsClient.getStats as jest.Mock).mockResolvedValue(sampleStats);
    (statsClient.recordView as jest.Mock).mockResolvedValue(undefined);
    (viewerId.getOrCreateViewerId as jest.Mock).mockResolvedValue('viewer-abc');
  });

  afterEach(() => jest.resetAllMocks());

  it('renders all 5 live currency cards with their rates', async () => {
    const { findByText } = await render(<RateListScreen />);

    expect(await findByText('USD')).toBeTruthy();
    expect(await findByText('1.7')).toBeTruthy();
    expect(await findByText('EUR')).toBeTruthy();
    expect(await findByText('RUB')).toBeTruthy();
    expect(await findByText('GBP')).toBeTruthy();
    expect(await findByText('TRY')).toBeTruthy();
  });

  it('renders the stats panel with all 5 rows', async () => {
    const { findByText } = await render(<RateListScreen />);

    expect(await findByText('10453')).toBeTruthy();
    expect(await findByText('6575')).toBeTruthy();
    expect(await findByText('9')).toBeTruthy();
  });

  it('records a view on mount using the persisted viewer id', async () => {
    await render(<RateListScreen />);

    await waitFor(() => expect(viewerId.getOrCreateViewerId).toHaveBeenCalled());
    await waitFor(() => expect(statsClient.recordView).toHaveBeenCalledWith('viewer-abc'));
  });

  it('renders all 5 static placeholder cards regardless of API state', async () => {
    const { findByText } = await render(<RateListScreen />);

    expect(await findByText('Bank kursları')).toBeTruthy();
    expect(await findByText('Tarixi qrafik')).toBeTruthy();
    expect(await findByText('Valyuta konvertoru')).toBeTruthy();
    expect(await findByText('Çarpaz məzənnə')).toBeTruthy();
    expect(await findByText('Qızıl və neft qiymətləri')).toBeTruthy();
  });

  it('still renders the placeholder cards when the rates fetch fails', async () => {
    (rateClient.listRates as jest.Mock).mockRejectedValue(new Error('network error'));

    const { findByText } = await render(<RateListScreen />);

    expect(await findByText('Bank kursları')).toBeTruthy();
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest src/screens/RateListScreen.test.tsx
```

Expected: FAIL — `Cannot find module './RateListScreen'`.

- [ ] **Step 4: Write the implementation**

Create `currency-rates/app/src/screens/RateListScreen.tsx`:

```tsx
import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { listRates, CurrencyRate } from '../api/rateClient';
import { getStats, recordView, Stats } from '../api/statsClient';
import { getOrCreateViewerId } from '../utils/viewerId';

interface PlaceholderFeature {
  title: string;
  description: string;
}

const PLACEHOLDER_FEATURES: PlaceholderFeature[] = [
  { title: 'Bank kursları', description: 'Banklar üzrə alış/satış məzənnələrinin müqayisəsi' },
  { title: 'Tarixi qrafik', description: 'Hər valyuta üçün son günlərin kurs dəyişimi' },
  { title: 'Valyuta konvertoru', description: 'Məbləği bir valyutadan digərinə çevir' },
  { title: 'Çarpaz məzənnə', description: 'İki xarici valyuta arasında məzənnə' },
  { title: 'Qızıl və neft qiymətləri', description: 'Real vaxtda əmtəə qiymətləri' },
];

function StatsRow({ label, count }: { label: string; count: { views: number; unique: number } }) {
  return (
    <View style={styles.statsRow}>
      <Text style={styles.statsLabel}>{label}</Text>
      <Text style={styles.statsValue}>
        {count.views}
        {'\n'}
        {count.unique}
      </Text>
    </View>
  );
}

export function RateListScreen() {
  const [rates, setRates] = useState<CurrencyRate[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listRates()
      .then(setRates)
      .catch(() => setError('Məzənnələr yüklənə bilmədi.'));

    getStats()
      .then(setStats)
      .catch(() => {
        // Stats failing to load doesn't block the rest of the screen.
      });

    getOrCreateViewerId().then((id) => {
      recordView(id);
    });
  }, []);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      {stats && (
        <View style={styles.statsPanel}>
          <StatsRow label="31 GÜN" count={stats.last31Days} />
          <StatsRow label="7 GÜN" count={stats.last7Days} />
          <StatsRow label="24 SAAT" count={stats.last24Hours} />
          <StatsRow label="BUGÜN" count={stats.today} />
          <View style={styles.statsRow}>
            <Text style={styles.statsLabel}>ONLAYN</Text>
            <Text style={styles.statsValue}>{stats.onlineNow}</Text>
          </View>
        </View>
      )}

      {error && <Text style={styles.error}>{error}</Text>}

      {rates.map((r) => (
        <View key={r.id} style={styles.rateCard}>
          <Text style={styles.currencyCode}>{r.currencyCode}</Text>
          <Text style={styles.rateValue}>{r.rate}</Text>
          <Text style={styles.rateDate}>{r.rateDate}</Text>
        </View>
      ))}

      {PLACEHOLDER_FEATURES.map((f) => (
        <View key={f.title} style={styles.placeholderCard}>
          <Text style={styles.placeholderTitle}>{f.title}</Text>
          <Text style={styles.placeholderDescription}>{f.description}</Text>
          <Text style={styles.placeholderBadge}>Tezliklə əlavə olunacaq</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  contentContainer: { padding: 16 },
  statsPanel: { marginBottom: 20, borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12 },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  statsLabel: { fontSize: 13, color: '#888' },
  statsValue: { fontSize: 15, fontWeight: '600', textAlign: 'right' },
  error: { color: 'red', marginBottom: 12 },
  rateCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderRadius: 8,
    backgroundColor: '#f3f4f6',
    marginBottom: 12,
  },
  currencyCode: { fontSize: 16, fontWeight: '700' },
  rateValue: { fontSize: 18, color: '#2563eb', fontWeight: '600' },
  rateDate: { fontSize: 12, color: '#888' },
  placeholderCard: {
    padding: 16,
    borderRadius: 8,
    backgroundColor: '#f9fafb',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    marginBottom: 12,
    opacity: 0.7,
  },
  placeholderTitle: { fontSize: 15, fontWeight: '600', color: '#555' },
  placeholderDescription: { fontSize: 13, color: '#888', marginTop: 4 },
  placeholderBadge: { fontSize: 12, color: '#9ca3af', marginTop: 8, fontStyle: 'italic' },
});
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest src/screens/RateListScreen.test.tsx
```

Expected: all 5 tests PASS.

- [ ] **Step 6: Wire it into App.tsx**

Replace `currency-rates/app/App.tsx`'s contents:

```tsx
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RateListScreen } from './src/screens/RateListScreen';

export default function App() {
  return (
    <SafeAreaProvider>
      <RateListScreen />
    </SafeAreaProvider>
  );
}
```

- [ ] **Step 7: Run the full app test suite**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest
npx tsc --noEmit
```

Expected: all tests PASS. (A `tsc --noEmit` complaint about `global` in
test files is a known, pre-existing, harmless gap in this workspace's
RN projects' `tsconfig.json` — see `kargo-directory`'s and
`job-listings`' own history — not a regression to fix here.)

- [ ] **Step 8: Manual smoke test**

No CI/simulator UI-tap automation exists in this environment. Build and
run on the real device, verify by hand:

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
./run-device.sh
```

1. App opens directly to the rate list (no login, no navigation).
2. Stats panel at the top shows 5 rows with real numbers from the live
   `GET /stats` endpoint.
3. 5 currency cards (USD/EUR/RUB/GBP/TRY) show real rates from the live
   `GET /rates` endpoint.
4. 5 greyed-out placeholder cards appear below, each with a title, a
   description, and "Tezliklə əlavə olunacaq" — none are tappable.
5. Reload the app once more and confirm the stats panel's "BUGÜN"/
   "ONLAYN" counts increased (proving `POST /views` fired and the
   viewer id persisted rather than generating a new one each launch).

- [ ] **Step 9: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/app/src/screens/RateListScreen.tsx currency-rates/app/src/screens/RateListScreen.test.tsx currency-rates/app/App.tsx currency-rates/app/package.json currency-rates/app/package-lock.json
git commit -m "feat(currency-rates): add rate list screen with stats panel and placeholder cards"
```

---

## Final Verification

- [ ] **Run the full backend test suite**

```bash
export CURRENCY_RATES_TEST_DB="postgres://localhost:5432/currency_rates_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./...
```

- [ ] **Run the full app test suite**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest
```

- [ ] **Confirm kargo-directory and job-listings are unaffected**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/kargo-directory/backend
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
go test ./...
cd /Users/frontend/workspace/me-github/muqayise-az/kargo-directory/app
npx jest

cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend
export JOB_LISTINGS_TEST_DB="postgres://localhost:5432/job_listings_test?sslmode=disable"
go test ./...
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npx jest
```

- [ ] **Confirm the live currency-rates API works end-to-end**

```bash
curl -s https://currency-rates-api.myteslahubs.com/rates | python3 -m json.tool
curl -s https://currency-rates-api.myteslahubs.com/stats | python3 -m json.tool
```

- [ ] **Confirm the sync timer is enabled and will run daily**

```bash
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "systemctl list-timers currency-rates-sync.timer --no-pager"
```

- [ ] **Confirm git status is clean**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az && git status
```

- [ ] **Update the repo README** to document the new `currency-rates/`
  sub-project alongside `kargo-directory/` and `job-listings/`,
  mirroring the existing README sections' structure/depth.
