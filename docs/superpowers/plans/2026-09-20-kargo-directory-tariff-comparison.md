# Kargo Directory Tariff Comparison Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a customer pick a country and weight and see every cargo company's price for that shipment, cheapest first — via a new backend comparison endpoint and a new RN screen.

**Architecture:** A data fix-up normalizes Expargo's split Türkiyə region rows to a single country name. The Go `tariff` package gains a `Compare` repository method (parameterized SQL query, joined with `companies` for the name, sorted by price) and a new handler route. The RN app gains a `compareTariffs()` API client function, a new `CompareTariffsScreen` (country picker, weight input, optional service/delivery filters, sorted results list), and a new `CompareTariffs` route reachable from the Catalog screen's header.

**Tech Stack:** Go (`database/sql`), Postgres (data UPDATE, no schema change), React Native/TypeScript, `@react-navigation/native-stack` (already in use).

All work happens in `/Users/frontend/workspace/me-github/kargo-directory`
(`backend/` and `app/`), plus a data fix and deploy step against
157.180.73.79:8102 / DB `kargo_directory` (see
`my-servers/kargo-directory-deploy.md`).

## Global Constraints

- `service_type` and `delivery_location` filters both default to
  "standard" when the user doesn't specify one: matching rows where the
  column is `NULL` or equals `'standart'` (service_type) /
  `'filiala'` (delivery_location) respectively — not an unfiltered match
  across all service types/locations.
- A tariff row matches a given `weight` when `weight_min_kg <= weight AND
  (weight_max_kg IS NULL OR weight_max_kg >= weight)` — this is the single
  matching rule for both `fixed_range` and `per_kg_above` rows, no special
  casing needed for `row_type`.
- Comparison is always in AZN (`price_azn`), no currency conversion.
- No changes to the existing `GET /companies/{id}/tariffs` endpoint,
  `CompanyDetailScreen`, or its buttons — this plan only adds new
  endpoints/screens alongside them.

---

### Task 1: Fix Expargo's split Türkiyə country values

**Files:**
- Create: `backend/scripts/0004_fix_expargo_turkiye_country.sql`

**Interfaces:**
- Produces: Expargo's 12 existing `Türkiyə (İstanbul)` /
  `Türkiyə (Iğdır)` tariff rows renamed to plain `Türkiyə` (both rows kept,
  only the `country` column value changes).

- [ ] **Step 1: Confirm the current state**

```bash
DB_PASS='<from my-servers/kargo-directory-deploy.md>'
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory \
  -c "SELECT country, count(*) FROM tariffs WHERE company_id = '2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e' GROUP BY country ORDER BY country;"
```

Expected: `Türkiyə (İstanbul)` = 6, `Türkiyə (Iğdır)` = 6, plus Çin/
İspaniya/Amerika at 6 each (30 total for Expargo, per the tariffs-table
plan's seed).

- [ ] **Step 2: Write the fix script**

Create `backend/scripts/0004_fix_expargo_turkiye_country.sql`:

```sql
UPDATE tariffs
SET country = 'Türkiyə'
WHERE company_id = '2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e'
  AND country IN ('Türkiyə (İstanbul)', 'Türkiyə (Iğdır)');
```

- [ ] **Step 3: Apply it to the local test DB**

```bash
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
# Re-seed if the test DB's tariffs table is currently empty (earlier company
# test runs TRUNCATE CASCADE it) — re-run the company insert + seed_tariffs.sql
# from the tariffs-table plan if needed before this UPDATE has anything to affect.
psql "$KARGO_DIRECTORY_TEST_DB" -f /Users/frontend/workspace/me-github/kargo-directory/backend/scripts/0004_fix_expargo_turkiye_country.sql
psql "$KARGO_DIRECTORY_TEST_DB" -c "SELECT country, count(*) FROM tariffs WHERE company_id = '2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e' GROUP BY country ORDER BY country;"
```

Expected: `Türkiyə` = 12 (both regions merged under the one name), no more
`Türkiyə (İstanbul)` / `Türkiyə (Iğdır)` rows. Skip this step's assertion
if the test DB has no Expargo rows at all (acceptable — this step's real
target is production; the test DB's seed state is not load-bearing for
Task 2's repository tests, which insert their own fixtures).

- [ ] **Step 4: Apply it to the live production DB**

```bash
DB_PASS='<from my-servers/kargo-directory-deploy.md>'
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory \
  -f /Users/frontend/workspace/me-github/kargo-directory/backend/scripts/0004_fix_expargo_turkiye_country.sql
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory \
  -c "SELECT country, count(*) FROM tariffs WHERE company_id = '2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e' GROUP BY country ORDER BY country;"
```

Expected: `Türkiyə` = 12, confirming the fix landed in production.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add backend/scripts/0004_fix_expargo_turkiye_country.sql
git commit -m "fix(backend): normalize Expargo's split Türkiyə region rows to one country name"
```

---

### Task 2: Add the Compare repository method and endpoint

**Files:**
- Modify: `backend/internal/tariff/tariff.go`
- Modify: `backend/internal/tariff/repository.go`
- Modify: `backend/internal/tariff/repository_test.go`
- Modify: `backend/internal/tariff/handler.go`
- Modify: `backend/internal/tariff/handler_test.go`
- Modify: `backend/cmd/server/main.go`

**Interfaces:**
- Consumes: `tariffs` and `companies` tables.
- Produces:
  ```go
  type ComparisonResult struct {
  	CompanyID   string  `json:"company_id"`
  	CompanyName string  `json:"company_name"`
  	Tariff      Tariff  `json:"tariff"`
  }

  type CompareParams struct {
  	Country           string
  	WeightKg          float64
  	ServiceType       *string // nil = default-to-standard behavior
  	DeliveryLocation  *string // nil = default-to-standard behavior
  }

  func (r *Repository) Compare(ctx context.Context, params CompareParams) ([]ComparisonResult, error)
  ```
  Handler registers `GET /tariffs/compare`.

- [ ] **Step 1: Add the ComparisonResult and CompareParams types**

Add to `backend/internal/tariff/tariff.go`:

```go
// ComparisonResult pairs a matched tariff row with the company it belongs
// to, for the /tariffs/compare endpoint.
type ComparisonResult struct {
	CompanyID   string `json:"company_id"`
	CompanyName string `json:"company_name"`
	Tariff      Tariff `json:"tariff"`
}

// CompareParams are the inputs to Repository.Compare. ServiceType and
// DeliveryLocation are nil when the caller didn't specify one, which
// means "match rows where that column is NULL or the default value"
// (see Repository.Compare's query for the exact default values).
type CompareParams struct {
	Country          string
	WeightKg         float64
	ServiceType      *string
	DeliveryLocation *string
}
```

- [ ] **Step 2: Write the failing repository test**

Add to `backend/internal/tariff/repository_test.go`:

```go
func TestCompare_ReturnsMatchingRowsSortedByPriceAscending(t *testing.T) {
	db := testDB(t)
	companyA := insertTestCompany(t, db, "Cheap Co")
	companyB := insertTestCompany(t, db, "Pricey Co")

	_, err := db.Exec(
		`INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, price_original, original_currency, price_azn)
		 VALUES ($1, 'Çin', 0, 1, 10.00, 'AZN', 10.00)`,
		companyA,
	)
	if err != nil {
		t.Fatalf("inserting tariff for company A: %v", err)
	}
	_, err = db.Exec(
		`INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, price_original, original_currency, price_azn)
		 VALUES ($1, 'Çin', 0, 1, 5.00, 'AZN', 5.00)`,
		companyB,
	)
	if err != nil {
		t.Fatalf("inserting tariff for company B: %v", err)
	}

	repo := tariff.NewRepository(db)
	got, err := repo.Compare(context.Background(), tariff.CompareParams{
		Country:  "Çin",
		WeightKg: 0.5,
	})
	if err != nil {
		t.Fatalf("Compare returned error: %v", err)
	}
	if len(got) != 2 {
		t.Fatalf("expected 2 results, got %d", len(got))
	}
	if got[0].CompanyName != "Pricey Co" || got[0].Tariff.PriceAZN != 5.00 {
		t.Fatalf("expected cheapest (Pricey Co, 5.00) first, got %+v", got[0])
	}
	if got[1].CompanyName != "Cheap Co" || got[1].Tariff.PriceAZN != 10.00 {
		t.Fatalf("expected second result Cheap Co 10.00, got %+v", got[1])
	}
}

func TestCompare_ExcludesRowsWhereWeightIsOutOfRange(t *testing.T) {
	db := testDB(t)
	companyA := insertTestCompany(t, db, "Company A")

	_, err := db.Exec(
		`INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, price_original, original_currency, price_azn)
		 VALUES ($1, 'Çin', 0, 1, 10.00, 'AZN', 10.00)`,
		companyA,
	)
	if err != nil {
		t.Fatalf("inserting tariff: %v", err)
	}

	repo := tariff.NewRepository(db)
	got, err := repo.Compare(context.Background(), tariff.CompareParams{
		Country:  "Çin",
		WeightKg: 5.0, // outside the 0-1kg range
	})
	if err != nil {
		t.Fatalf("Compare returned error: %v", err)
	}
	if len(got) != 0 {
		t.Fatalf("expected 0 results for out-of-range weight, got %d", len(got))
	}
}

func TestCompare_IncludesPerKgAboveRowsOnceWeightExceedsMin(t *testing.T) {
	db := testDB(t)
	companyA := insertTestCompany(t, db, "Company A")

	_, err := db.Exec(
		`INSERT INTO tariffs (company_id, country, row_type, weight_min_kg, weight_max_kg, price_original, original_currency, price_azn)
		 VALUES ($1, 'Çin', 'per_kg_above', 1.0, NULL, 6.78, 'AZN', 6.78)`,
		companyA,
	)
	if err != nil {
		t.Fatalf("inserting per_kg_above tariff: %v", err)
	}

	repo := tariff.NewRepository(db)
	got, err := repo.Compare(context.Background(), tariff.CompareParams{
		Country:  "Çin",
		WeightKg: 3.0, // above the 1.0kg min, no max to exceed
	})
	if err != nil {
		t.Fatalf("Compare returned error: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected 1 result (the per_kg_above row), got %d", len(got))
	}
}

func TestCompare_DefaultsToStandardServiceTypeWhenNotSpecified(t *testing.T) {
	db := testDB(t)
	companyA := insertTestCompany(t, db, "Company A")

	standart := "standart"
	tehlukeli := "tehlukeli"
	_, err := db.Exec(
		`INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, service_type, price_original, original_currency, price_azn)
		 VALUES ($1, 'Çin', 0, 1, $2, 5.00, 'AZN', 5.00)`,
		companyA, standart,
	)
	if err != nil {
		t.Fatalf("inserting standart tariff: %v", err)
	}
	_, err = db.Exec(
		`INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, service_type, price_original, original_currency, price_azn)
		 VALUES ($1, 'Çin', 0, 1, $2, 8.00, 'AZN', 8.00)`,
		companyA, tehlukeli,
	)
	if err != nil {
		t.Fatalf("inserting tehlukeli tariff: %v", err)
	}

	repo := tariff.NewRepository(db)
	got, err := repo.Compare(context.Background(), tariff.CompareParams{
		Country:  "Çin",
		WeightKg: 0.5,
		// ServiceType left nil — should default to matching 'standart' only
	})
	if err != nil {
		t.Fatalf("Compare returned error: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected 1 result (only the standart row), got %d", len(got))
	}
	if got[0].Tariff.PriceAZN != 5.00 {
		t.Fatalf("expected the standart row's price 5.00, got %v", got[0].Tariff.PriceAZN)
	}
}

func TestCompare_ExplicitServiceTypeOverridesDefault(t *testing.T) {
	db := testDB(t)
	companyA := insertTestCompany(t, db, "Company A")

	tehlukeli := "tehlukeli"
	_, err := db.Exec(
		`INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, service_type, price_original, original_currency, price_azn)
		 VALUES ($1, 'Çin', 0, 1, $2, 8.00, 'AZN', 8.00)`,
		companyA, tehlukeli,
	)
	if err != nil {
		t.Fatalf("inserting tehlukeli tariff: %v", err)
	}

	repo := tariff.NewRepository(db)
	requestedType := "tehlukeli"
	got, err := repo.Compare(context.Background(), tariff.CompareParams{
		Country:     "Çin",
		WeightKg:    0.5,
		ServiceType: &requestedType,
	})
	if err != nil {
		t.Fatalf("Compare returned error: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected 1 result, got %d", len(got))
	}
}
```

- [ ] **Step 3: Run the tests to verify they fail**

```bash
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/tariff/... -run TestCompare -v
```

Expected: FAIL (build error) — `tariff.CompareParams` / `repo.Compare`
undefined.

- [ ] **Step 4: Implement Compare in the repository**

Add to `backend/internal/tariff/repository.go`:

```go
// Compare returns every company's tariff row matching the given country
// and weight, joined with the company name, sorted by price_azn
// ascending (cheapest first). ServiceType/DeliveryLocation, when nil,
// default to matching NULL or the "standard" value for that column
// ('standart' for service_type, 'filiala' for delivery_location) — when
// provided, they filter to an exact match instead.
func (r *Repository) Compare(ctx context.Context, params CompareParams) ([]ComparisonResult, error) {
	query := fmt.Sprintf(`
		SELECT c.id, c.name, %s
		FROM tariffs t
		JOIN companies c ON c.id = t.company_id
		WHERE t.country = $1
		  AND t.weight_min_kg <= $2
		  AND (t.weight_max_kg IS NULL OR t.weight_max_kg >= $2)
		  AND (
		    ($3::text IS NULL AND (t.service_type IS NULL OR t.service_type = 'standart'))
		    OR ($3::text IS NOT NULL AND t.service_type = $3)
		  )
		  AND (
		    ($4::text IS NULL AND (t.delivery_location IS NULL OR t.delivery_location = 'filiala'))
		    OR ($4::text IS NOT NULL AND t.delivery_location = $4)
		  )
		ORDER BY t.price_azn ASC
	`, prefixedTariffColumns("t"))

	rows, err := r.db.QueryContext(ctx, query, params.Country, params.WeightKg, params.ServiceType, params.DeliveryLocation)
	if err != nil {
		return nil, fmt.Errorf("querying tariff comparison: %w", err)
	}
	defer rows.Close()

	var results []ComparisonResult
	for rows.Next() {
		var res ComparisonResult
		err := rows.Scan(
			&res.CompanyID, &res.CompanyName,
			&res.Tariff.ID, &res.Tariff.CompanyID, &res.Tariff.Country, &res.Tariff.RowType,
			&res.Tariff.WeightMinKg, &res.Tariff.WeightMaxKg, &res.Tariff.ServiceType, &res.Tariff.DeliveryLocation,
			&res.Tariff.PriceOriginal, &res.Tariff.OriginalCurrency, &res.Tariff.PriceAZN,
			&res.Tariff.DiscountedPriceOriginal, &res.Tariff.DiscountedPriceAZN, &res.Tariff.CreatedAt,
		)
		if err != nil {
			return nil, fmt.Errorf("scanning comparison result: %w", err)
		}
		results = append(results, res)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating comparison results: %w", err)
	}
	return results, nil
}

// prefixedTariffColumns returns tariffColumns with each column prefixed
// by alias, for use in a query that joins tariffs with another table.
func prefixedTariffColumns(alias string) string {
	cols := []string{
		"id", "company_id", "country", "row_type", "weight_min_kg", "weight_max_kg",
		"service_type", "delivery_location", "price_original", "original_currency",
		"price_azn", "discounted_price_original", "discounted_price_azn", "created_at",
	}
	prefixed := make([]string, len(cols))
	for i, c := range cols {
		prefixed[i] = alias + "." + c
	}
	return strings.Join(prefixed, ", ")
}
```

Add `"strings"` to the import block at the top of `repository.go`.

- [ ] **Step 5: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/tariff/... -v
```

Expected: all tests PASS (existing 5 + 5 new = 10 total).

- [ ] **Step 6: Write the failing handler test**

Add to `backend/internal/tariff/handler_test.go`:

```go
func TestCompareTariffs_ReturnsSortedResults(t *testing.T) {
	db := testDB(t)
	companyA := insertTestCompany(t, db, "Cheap Co")
	companyB := insertTestCompany(t, db, "Pricey Co")
	db.Exec(`INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, price_original, original_currency, price_azn) VALUES ($1, 'Çin', 0, 1, 10.00, 'AZN', 10.00)`, companyA)
	db.Exec(`INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, price_original, original_currency, price_azn) VALUES ($1, 'Çin', 0, 1, 5.00, 'AZN', 5.00)`, companyB)

	handler := tariff.NewHandler(tariff.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/tariffs/compare?country=Çin&weight=0.5", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Data []tariff.ComparisonResult `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decoding response: %v", err)
	}
	if len(body.Data) != 2 {
		t.Fatalf("expected 2 results, got %d", len(body.Data))
	}
	if body.Data[0].CompanyName != "Pricey Co" {
		t.Fatalf("expected cheapest first (Pricey Co), got %s", body.Data[0].CompanyName)
	}
}

func TestCompareTariffs_MissingCountryReturns400(t *testing.T) {
	db := testDB(t)
	handler := tariff.NewHandler(tariff.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/tariffs/compare?weight=0.5", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestCompareTariffs_MissingWeightReturns400(t *testing.T) {
	db := testDB(t)
	handler := tariff.NewHandler(tariff.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/tariffs/compare?country=Çin", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestCompareTariffs_InvalidWeightReturns400(t *testing.T) {
	db := testDB(t)
	handler := tariff.NewHandler(tariff.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/tariffs/compare?country=Çin&weight=notanumber", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestCompareTariffs_ServiceTypeAndDeliveryLocationQueryParamsAreForwarded(t *testing.T) {
	db := testDB(t)
	companyA := insertTestCompany(t, db, "Company A")
	db.Exec(`INSERT INTO tariffs (company_id, country, weight_min_kg, weight_max_kg, service_type, price_original, original_currency, price_azn) VALUES ($1, 'Çin', 0, 1, 'tehlukeli', 8.00, 'AZN', 8.00)`, companyA)

	handler := tariff.NewHandler(tariff.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/tariffs/compare?country=Çin&weight=0.5&service_type=tehlukeli", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	var body struct {
		Data []tariff.ComparisonResult `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &body)
	if len(body.Data) != 1 {
		t.Fatalf("expected 1 result when service_type=tehlukeli is passed, got %d", len(body.Data))
	}
}
```

- [ ] **Step 7: Run the tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/tariff/... -run TestCompareTariffs -v
```

Expected: FAIL — route `/tariffs/compare` not registered yet (404s
instead of the expected status codes).

- [ ] **Step 8: Add the handler route**

Modify `backend/internal/tariff/handler.go` — add a second route inside
`NewHandler`'s existing `mux`:

```go
package tariff

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
)

// NewHandler builds an http.Handler serving:
//   GET /companies/{id}/tariffs  -> all tariff rows for that company
//   GET /tariffs/compare         -> cheapest-first comparison across companies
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

	mux.HandleFunc("GET /tariffs/compare", func(w http.ResponseWriter, r *http.Request) {
		country := r.URL.Query().Get("country")
		if strings.TrimSpace(country) == "" {
			writeError(w, http.StatusBadRequest, "missing country")
			return
		}
		weightStr := r.URL.Query().Get("weight")
		if strings.TrimSpace(weightStr) == "" {
			writeError(w, http.StatusBadRequest, "missing weight")
			return
		}
		weight, err := strconv.ParseFloat(weightStr, 64)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid weight")
			return
		}

		params := CompareParams{Country: country, WeightKg: weight}
		if st := r.URL.Query().Get("service_type"); st != "" {
			params.ServiceType = &st
		}
		if dl := r.URL.Query().Get("delivery_location"); dl != "" {
			params.DeliveryLocation = &dl
		}

		results, err := repo.Compare(r.Context(), params)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to compare tariffs")
			return
		}
		if results == nil {
			results = []ComparisonResult{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"data": results})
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

Expected: all tests PASS (10 repository + 6 handler + 2 pre-existing
handler = need not match exact prior count, just confirm 0 failures).

- [ ] **Step 10: Register the new route in main.go**

Modify `backend/cmd/server/main.go` — add one line to the existing `mux`
setup:

```go
	mux := http.NewServeMux()
	mux.Handle("GET /companies", company.NewHandler(companyRepo))
	mux.Handle("GET /companies/{id}", company.NewHandler(companyRepo))
	mux.Handle("GET /companies/{id}/tariffs", tariff.NewHandler(tariffRepo))
	mux.Handle("GET /tariffs/compare", tariff.NewHandler(tariffRepo))
```

(`tariff.NewHandler(tariffRepo)` builds a fresh sub-mux each call, but
both mount lines reference the same `tariffRepo` — this mirrors the
existing pattern for `company.NewHandler` being mounted at two different
paths already in this file, and Go's `net/http` `ServeMux` still routes
each incoming request to whichever mount's pattern matches most
specifically.)

- [ ] **Step 11: Verify locally**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go build ./...
DATABASE_URL="$KARGO_DIRECTORY_TEST_DB" PORT=8102 go run ./cmd/server &
sleep 1
curl -s "http://localhost:8102/tariffs/compare?country=%C3%87in&weight=0.5" | head -c 300
echo
kill %1 2>/dev/null
```

Expected: JSON response (may be empty `{"data":[]}` if the test DB's
tariffs table is currently empty from an earlier `TRUNCATE CASCADE` — not
an error either way, just confirms the endpoint responds).

- [ ] **Step 12: Deploy**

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
curl -s "https://kargo-directory-api.myteslahubs.com/tariffs/compare?country=%C3%87in&weight=0.5" | python3 -m json.tool | head -30
```

Expected: real comparison results across the 6 seeded companies for Çin
at 0.5kg, cheapest first.

- [ ] **Step 13: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add backend/internal/tariff backend/cmd/server/main.go
git commit -m "feat(backend): add GET /tariffs/compare endpoint"
```

---

### Task 3: Add the compareTariffs API client function to the RN app

**Files:**
- Create: `app/src/api/tariffClient.ts`
- Create: `app/src/api/tariffClient.test.ts`

**Interfaces:**
- Consumes: `GET /tariffs/compare` from Task 2.
- Produces:
  ```ts
  export interface ComparisonResult {
    companyId: string;
    companyName: string;
    priceAzn: number;
    country: string;
    weightMinKg: number;
    weightMaxKg: number | null;
    serviceType: string | null;
    deliveryLocation: string | null;
  }

  export interface CompareOptions {
    serviceType?: string;
    deliveryLocation?: string;
  }

  export async function compareTariffs(country: string, weightKg: number, options?: CompareOptions): Promise<ComparisonResult[]>;
  ```

- [ ] **Step 1: Write the failing test**

Create `app/src/api/tariffClient.test.ts`:

```ts
import { compareTariffs } from './tariffClient';
import { COMPANY_API_BASE } from './companyClient';

describe('compareTariffs', () => {
  afterEach(() => {
    (global.fetch as jest.Mock).mockReset();
  });

  it('fetches comparison results and maps them to camelCase', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            company_id: '1',
            company_name: 'Cheap Co',
            tariff: {
              id: 't1',
              company_id: '1',
              country: 'Çin',
              row_type: 'fixed_range',
              weight_min_kg: 0,
              weight_max_kg: 1,
              service_type: null,
              delivery_location: null,
              price_original: 5,
              original_currency: 'AZN',
              price_azn: 5,
              discounted_price_original: null,
              discounted_price_azn: null,
              created_at: '2026-09-20T00:00:00Z',
            },
          },
        ],
      }),
    });

    const result = await compareTariffs('Çin', 0.5);

    expect(result).toEqual([
      {
        companyId: '1',
        companyName: 'Cheap Co',
        priceAzn: 5,
        country: 'Çin',
        weightMinKg: 0,
        weightMaxKg: 1,
        serviceType: null,
        deliveryLocation: null,
      },
    ]);
    expect(global.fetch).toHaveBeenCalledWith(
      `${COMPANY_API_BASE}/tariffs/compare?country=${encodeURIComponent('Çin')}&weight=0.5`
    );
  });

  it('appends service_type and delivery_location when provided', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [] }) });

    await compareTariffs('Çin', 0.5, { serviceType: 'tehlukeli', deliveryLocation: 'adrese' });

    expect(global.fetch).toHaveBeenCalledWith(
      `${COMPANY_API_BASE}/tariffs/compare?country=${encodeURIComponent('Çin')}&weight=0.5&service_type=tehlukeli&delivery_location=adrese`
    );
  });

  it('throws when the response is not ok', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'boom' }) });

    await expect(compareTariffs('Çin', 0.5)).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/api/tariffClient.test.ts
```

Expected: FAIL — `Cannot find module './tariffClient'`.

- [ ] **Step 3: Write the implementation**

Create `app/src/api/tariffClient.ts`:

```ts
import { COMPANY_API_BASE } from './companyClient';

export interface ComparisonResult {
  companyId: string;
  companyName: string;
  priceAzn: number;
  country: string;
  weightMinKg: number;
  weightMaxKg: number | null;
  serviceType: string | null;
  deliveryLocation: string | null;
}

export interface CompareOptions {
  serviceType?: string;
  deliveryLocation?: string;
}

interface TariffDTO {
  country: string;
  weight_min_kg: number;
  weight_max_kg: number | null;
  service_type: string | null;
  delivery_location: string | null;
  price_azn: number;
}

interface ComparisonResultDTO {
  company_id: string;
  company_name: string;
  tariff: TariffDTO;
}

function toComparisonResult(dto: ComparisonResultDTO): ComparisonResult {
  return {
    companyId: dto.company_id,
    companyName: dto.company_name,
    priceAzn: dto.tariff.price_azn,
    country: dto.tariff.country,
    weightMinKg: dto.tariff.weight_min_kg,
    weightMaxKg: dto.tariff.weight_max_kg,
    serviceType: dto.tariff.service_type,
    deliveryLocation: dto.tariff.delivery_location,
  };
}

export async function compareTariffs(
  country: string,
  weightKg: number,
  options?: CompareOptions
): Promise<ComparisonResult[]> {
  let url = `${COMPANY_API_BASE}/tariffs/compare?country=${encodeURIComponent(country)}&weight=${weightKg}`;
  if (options?.serviceType) {
    url += `&service_type=${encodeURIComponent(options.serviceType)}`;
  }
  if (options?.deliveryLocation) {
    url += `&delivery_location=${encodeURIComponent(options.deliveryLocation)}`;
  }

  const res = await fetch(url);
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.error ?? 'Müqayisə uğursuz oldu.');
  }
  return (body.data as ComparisonResultDTO[]).map(toComparisonResult);
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/api/tariffClient.test.ts
```

Expected: all 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/api/tariffClient.ts app/src/api/tariffClient.test.ts
git commit -m "feat(app): add compareTariffs API client"
```

---

### Task 4: Build CompareTariffsScreen

**Files:**
- Create: `app/src/screens/CompareTariffsScreen.tsx`
- Create: `app/src/screens/CompareTariffsScreen.test.tsx`

**Interfaces:**
- Consumes: `compareTariffs`, `ComparisonResult` from `../api/tariffClient`
  (Task 3).
- Produces: `CompareTariffsScreen` component, no props (self-contained —
  no navigation callback needed, since results don't navigate anywhere
  per spec).

- [ ] **Step 1: Write the failing tests**

Create `app/src/screens/CompareTariffsScreen.test.tsx`:

```tsx
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { CompareTariffsScreen } from './CompareTariffsScreen';
import * as tariffClient from '../api/tariffClient';

jest.mock('../api/tariffClient');

describe('CompareTariffsScreen', () => {
  afterEach(() => jest.resetAllMocks());

  it('shows sorted comparison results after selecting a country, entering weight, and submitting', async () => {
    (tariffClient.compareTariffs as jest.Mock).mockResolvedValue([
      { companyId: '1', companyName: 'Cheap Co', priceAzn: 5, country: 'Çin', weightMinKg: 0, weightMaxKg: 1, serviceType: null, deliveryLocation: null },
      { companyId: '2', companyName: 'Pricey Co', priceAzn: 10, country: 'Çin', weightMinKg: 0, weightMaxKg: 1, serviceType: null, deliveryLocation: null },
    ]);

    const { getByText, getByPlaceholderText, findByText } = await render(<CompareTariffsScreen />);

    await fireEvent.press(getByText('Çin'));
    await fireEvent.changeText(getByPlaceholderText('Çəki (kq)'), '0.5');
    await fireEvent.press(getByText('Müqayisə et'));

    expect(await findByText('Cheap Co')).toBeTruthy();
    expect(await findByText('Pricey Co')).toBeTruthy();
    expect(tariffClient.compareTariffs).toHaveBeenCalledWith('Çin', 0.5, {});
  });

  it('shows an empty-results message when nothing matches', async () => {
    (tariffClient.compareTariffs as jest.Mock).mockResolvedValue([]);

    const { getByText, getByPlaceholderText, findByText } = await render(<CompareTariffsScreen />);

    await fireEvent.press(getByText('Çin'));
    await fireEvent.changeText(getByPlaceholderText('Çəki (kq)'), '0.5');
    await fireEvent.press(getByText('Müqayisə et'));

    expect(await findByText('Nəticə tapılmadı.')).toBeTruthy();
  });

  it('passes serviceType and deliveryLocation filters when toggled', async () => {
    (tariffClient.compareTariffs as jest.Mock).mockResolvedValue([]);

    const { getByText, getByPlaceholderText } = await render(<CompareTariffsScreen />);

    await fireEvent.press(getByText('Çin'));
    await fireEvent.changeText(getByPlaceholderText('Çəki (kq)'), '0.5');
    await fireEvent.press(getByText('Təhlükəli'));
    await fireEvent.press(getByText('Adresə'));
    await fireEvent.press(getByText('Müqayisə et'));

    await waitFor(() => {
      expect(tariffClient.compareTariffs).toHaveBeenCalledWith('Çin', 0.5, {
        serviceType: 'tehlukeli',
        deliveryLocation: 'adrese',
      });
    });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CompareTariffsScreen.test.tsx
```

Expected: FAIL — `Cannot find module './CompareTariffsScreen'`.

- [ ] **Step 3: Write the implementation**

Create `app/src/screens/CompareTariffsScreen.tsx`:

```tsx
import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, FlatList, StyleSheet } from 'react-native';
import { compareTariffs, ComparisonResult } from '../api/tariffClient';

const COUNTRIES = ['Türkiyə', 'Çin', 'ABŞ', 'İngiltərə', 'İspaniya', 'Almaniya', 'B.Ə.Ə.'];

export function CompareTariffsScreen() {
  const [country, setCountry] = useState<string | null>(null);
  const [weight, setWeight] = useState('');
  const [serviceType, setServiceType] = useState<string | null>(null);
  const [deliveryLocation, setDeliveryLocation] = useState<string | null>(null);
  const [results, setResults] = useState<ComparisonResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleCompare() {
    if (!country) return;
    const weightKg = parseFloat(weight);
    if (Number.isNaN(weightKg)) return;

    setError(null);
    try {
      const options: { serviceType?: string; deliveryLocation?: string } = {};
      if (serviceType) options.serviceType = serviceType;
      if (deliveryLocation) options.deliveryLocation = deliveryLocation;
      const res = await compareTariffs(country, weightKg, options);
      setResults(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Müqayisə uğursuz oldu.');
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Ölkə</Text>
      <View style={styles.chipRow}>
        {COUNTRIES.map((c) => (
          <Pressable
            key={c}
            style={[styles.chip, country === c && styles.chipSelected]}
            onPress={() => setCountry(c)}
          >
            <Text style={[styles.chipText, country === c && styles.chipTextSelected]}>{c}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Çəki</Text>
      <TextInput
        style={styles.input}
        placeholder="Çəki (kq)"
        placeholderTextColor="#888"
        keyboardType="decimal-pad"
        value={weight}
        onChangeText={setWeight}
      />

      <Text style={styles.label}>Xidmət növü (istəyə görə)</Text>
      <View style={styles.chipRow}>
        <Pressable
          style={[styles.chip, serviceType === 'tehlukeli' && styles.chipSelected]}
          onPress={() => setServiceType(serviceType === 'tehlukeli' ? null : 'tehlukeli')}
        >
          <Text style={[styles.chipText, serviceType === 'tehlukeli' && styles.chipTextSelected]}>Təhlükəli</Text>
        </Pressable>
      </View>

      <Text style={styles.label}>Çatdırılma yeri (istəyə görə)</Text>
      <View style={styles.chipRow}>
        <Pressable
          style={[styles.chip, deliveryLocation === 'adrese' && styles.chipSelected]}
          onPress={() => setDeliveryLocation(deliveryLocation === 'adrese' ? null : 'adrese')}
        >
          <Text style={[styles.chipText, deliveryLocation === 'adrese' && styles.chipTextSelected]}>Adresə</Text>
        </Pressable>
      </View>

      <Pressable style={styles.compareButton} onPress={handleCompare}>
        <Text style={styles.compareButtonText}>Müqayisə et</Text>
      </Pressable>

      {error && <Text style={styles.error}>{error}</Text>}

      {results !== null && results.length === 0 && (
        <Text style={styles.empty}>Nəticə tapılmadı.</Text>
      )}

      {results !== null && results.length > 0 && (
        <FlatList
          data={results}
          keyExtractor={(item, index) => `${item.companyId}-${index}`}
          renderItem={({ item }) => (
            <View style={styles.resultRow}>
              <Text style={styles.resultName}>{item.companyName}</Text>
              <Text style={styles.resultPrice}>{item.priceAzn.toFixed(2)} ₼</Text>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  label: { fontSize: 14, fontWeight: '600', marginTop: 12, marginBottom: 6, color: '#333' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: '#2563eb',
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginRight: 8,
    marginBottom: 8,
  },
  chipSelected: { backgroundColor: '#2563eb' },
  chipText: { color: '#2563eb' },
  chipTextSelected: { color: 'white' },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    padding: 12,
    color: '#111',
    backgroundColor: '#fff',
  },
  compareButton: {
    backgroundColor: '#2563eb',
    borderRadius: 8,
    padding: 14,
    alignItems: 'center',
    marginTop: 20,
  },
  compareButtonText: { color: 'white', fontWeight: '600' },
  error: { color: 'red', marginTop: 12 },
  empty: { marginTop: 20, textAlign: 'center', color: '#555' },
  resultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 8,
    backgroundColor: '#f3f4f6',
    marginTop: 8,
  },
  resultName: { fontSize: 15, fontWeight: '600' },
  resultPrice: { fontSize: 15, color: '#2563eb', fontWeight: '600' },
});
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CompareTariffsScreen.test.tsx
```

Expected: all 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/screens/CompareTariffsScreen.tsx app/src/screens/CompareTariffsScreen.test.tsx
git commit -m "feat(app): add tariff comparison screen"
```

---

### Task 5: Wire CompareTariffsScreen into navigation

**Files:**
- Modify: `app/src/navigation/RootNavigator.tsx`

**Interfaces:**
- Consumes: `CompareTariffsScreen` (Task 4).
- Produces: new `CompareTariffs` route on `AppStack`; new header button on
  `Catalog`.

- [ ] **Step 1: Add the route and header button**

Modify `app/src/navigation/RootNavigator.tsx`:

```tsx
import React, { useEffect, useState, useCallback } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { View, Pressable, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { LoginScreen } from '../screens/LoginScreen';
import { RegisterScreen } from '../screens/RegisterScreen';
import { CatalogScreen } from '../screens/CatalogScreen';
import { CompanyDetailScreen } from '../screens/CompanyDetailScreen';
import { CompanyWebViewScreen } from '../screens/CompanyWebViewScreen';
import { CompareTariffsScreen } from '../screens/CompareTariffsScreen';
import { loadToken, clearToken } from '../auth/tokenStorage';

type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};

type AppStackParamList = {
  Catalog: undefined;
  CompanyDetail: { companyId: string };
  CompanyWebView: { url: string; title: string };
  CompareTariffs: undefined;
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
              <View style={styles.headerButtons}>
                <HeaderCompareButton />
                <Pressable onPress={handleLogout}>
                  <Text style={styles.logout}>Çıxış</Text>
                </Pressable>
              </View>
            ),
          }}>
            {({ navigation }) => (
              <CatalogScreen onSelectCompany={(id) => navigation.navigate('CompanyDetail', { companyId: id })} />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="CompanyDetail" options={{ title: 'Şirkət Detalı' }}>
            {({ navigation, route }) => (
              <CompanyDetailScreen
                companyId={route.params.companyId}
                onVisitWebsite={(url) =>
                  navigation.navigate('CompanyWebView', { url, title: 'Sayt' })
                }
              />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="CompanyWebView" options={({ route }) => ({ title: route.params.title })}>
            {({ route }) => <CompanyWebViewScreen url={route.params.url} />}
          </AppStack.Screen>
          <AppStack.Screen name="CompareTariffs" options={{ title: 'Tarif Müqayisəsi' }}>
            {() => <CompareTariffsScreen />}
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

// A small helper so the header button can reach navigation via the hook,
// without needing the outer Catalog Screen's render-prop `navigation` to
// be threaded through a second nested component definition inline.
function HeaderCompareButton() {
  const navigation = require('@react-navigation/native').useNavigation();
  return (
    <Pressable onPress={() => navigation.navigate('CompareTariffs')} style={styles.compareLink}>
      <Text style={styles.compareLinkText}>Müqayisə</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  headerButtons: { flexDirection: 'row', alignItems: 'center' },
  logout: { color: '#2563eb', marginRight: 12 },
  compareLink: { marginRight: 16 },
  compareLinkText: { color: '#2563eb', fontWeight: '600' },
});
```

Note: `HeaderCompareButton` uses `useNavigation()` (via `require`, to
avoid adding a second top-level `useNavigation` import that could be
confused with the render-prop `navigation` already used elsewhere in this
file — this keeps this one helper's dependency visually local to where
it's used) because `headerRight` is evaluated outside the `Catalog`
screen's own render-prop scope, so it has no direct access to that
screen's `navigation` object. This is the standard React Navigation
pattern for a header button that needs to navigate.

- [ ] **Step 2: Run the full test suite**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest
npx tsc --noEmit 2>&1 | grep -v "test.ts.*global"
```

Expected: all tests PASS, no new type errors.

- [ ] **Step 3: Manual smoke test on device**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
./run-device.sh
```

Manually verify (against the live backend, real 6-company data):
1. From the Catalog screen, confirm a "Müqayisə" link appears in the
   header, next to "Çıxış".
2. Tap it — confirm it navigates to the comparison screen.
3. Select "Çin", enter weight "0.5", tap "Müqayisə et" — confirm a sorted
   list of real companies appears, cheapest first (166 Kargo, Koliplus,
   Elpost, Expargo, Starex, and Dynamex should all have Çin data at this
   weight per Task 3 of the tariffs-table plan).
4. Confirm Expargo appears as a single "Türkiyə" entry (not split into
   İstanbul/Iğdır) when selecting "Türkiyə" instead — verifies Task 1's
   fix took effect for the RN-visible result, not just at the DB level.
5. Toggle "Təhlükəli" and re-compare — confirm the result set changes
   (fewer or different companies, since only Koliplus/Starex/Dynamex have
   that service type).
6. Select a country/weight combination with no matches — confirm "Nəticə
   tapılmadı." appears.

Stop Metro afterward if started manually (or leave `run-device.sh`'s
background Metro running, per its own printed instructions).

- [ ] **Step 4: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/navigation/RootNavigator.tsx
git commit -m "feat(app): wire tariff comparison screen into navigation"
```

---

## Final Verification

- [ ] **Run the full backend test suite**

```bash
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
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

- [ ] **Confirm the live comparison endpoint works end-to-end**

```bash
curl -s "https://kargo-directory-api.myteslahubs.com/tariffs/compare?country=T%C3%BCrkiy%C9%99&weight=0.5" | python3 -m json.tool
```

Expected: multiple real companies listed, cheapest first, Expargo
appearing as plain "Türkiyə" (confirming Task 1's fix persisted through
to this endpoint).

- [ ] **Confirm git status is clean**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory && git status
```

Expected: nothing to commit.
