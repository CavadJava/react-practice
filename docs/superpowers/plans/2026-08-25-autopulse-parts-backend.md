# AutoPulse Parts Marketplace — Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `parts` module to `avtopulse-backend` that accepts a `.xlsx` upload (Tesla parts catalog, one sheet per model, embedded images), parses it into a `seller_parts` table (with images pushed to MinIO+S3), and exposes read endpoints for the frontend catalog.

**Architecture:** New `internal/parts/` package following the existing `internal/shop/` structure (`model.go`, `repository.go`, `handler.go`). A new migration adds `sellers` and `avto444.seller_parts` tables. Excel parsing uses the `excelize` library; upload runs as a background job (in-memory job map) since files can be 100MB+ and take time to process, with a status-polling endpoint.

**Tech Stack:** Go, chi router, pgx/pgxpool, `github.com/xuri/excelize/v2`, existing `internal/storage` dual-upload client (MinIO+S3).

## Global Constraints

- All new tables live in the `avto444` schema (matches every existing table — see `migrations/0001_init_schema.sql`), NOT `public`.
- After any manual `psql -f` migration apply, insert a matching row into `public.schema_migrations(filename, applied_at)` — otherwise the app's own migration runner crash-loops on restart (see project migration gotcha). Prefer letting the app's own `db.RunMigrations` apply it via rsync + restart instead of manual `psql -f`.
- Repository interfaces are consumed via a Go `interface`, with a `fakeRepo` for handler unit tests (see `internal/shop/handler_test.go` pattern) and a real-Postgres integration test gated on `AVTOPULSE_TEST_DSN` env var (see `internal/shop/repository_pg_test.go` pattern) for anything needing real SQL behavior.
- New routes mount under `r.Mount("/api/parts", parts.NewHandler(...))` in `cmd/server/main.go`, following the existing `r.Mount("/api/shops", ...)` pattern.
- Upload endpoint requires an authenticated shop session (`requireSession` helper in `internal/auth/handler.go`), same as existing product-image upload.
- JSON responses use the existing `writeJSON(w, status, v)` helper pattern (each package defines its own copy currently — follow that, don't try to share it).

---

### Task 1: Migration — `sellers` and `seller_parts` tables

**Files:**
- Create: `migrations/0013_parts.sql`
- Test: manual verification via `psql` (migrations have no Go unit tests in this codebase; `db.RunMigrations` integration-tests them implicitly through `repository_pg_test.go`-style tests in later tasks)

**Interfaces:**
- Produces: tables `avto444.sellers(id, name, created_at)` and `avto444.seller_parts(id, seller_id, model, row_no, oem, description, year_range, price_raw, price_made_in_china, price_original_new, price_original_used, image_url, image_url_s3, created_at)`, used by Task 2's repository.

- [ ] **Step 1: Write the migration file**

```sql
-- migrations/0013_parts.sql
CREATE TABLE avto444.sellers (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE avto444.seller_parts (
  id                    BIGSERIAL PRIMARY KEY,
  seller_id             BIGINT NOT NULL REFERENCES avto444.sellers(id),
  model                 TEXT NOT NULL CHECK (model IN ('model3','modely','models','modelx','cybertruck')),
  row_no                INT,
  oem                   TEXT,
  description           TEXT,
  year_range            TEXT,
  price_raw             TEXT,
  price_made_in_china   NUMERIC,
  price_original_new    NUMERIC,
  price_original_used   NUMERIC,
  image_url             TEXT,
  image_url_s3          TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_seller_parts_model ON avto444.seller_parts(model);
CREATE INDEX idx_seller_parts_seller ON avto444.seller_parts(seller_id);
```

- [ ] **Step 2: Verify migration runner picks it up**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go build ./...` (confirms nothing else references a missing symbol yet; the migration file itself is picked up automatically by `db.RunMigrations`'s directory scan — no Go code change needed to register it).

Expected: build succeeds (no Go files changed yet, this is a sanity check that the repo still compiles).

- [ ] **Step 3: Commit**

```bash
cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend
git add migrations/0013_parts.sql
git commit -m "feat(parts): add sellers and seller_parts tables"
```

---

### Task 2: `internal/parts` package — models and repository

**Files:**
- Create: `internal/parts/model.go`
- Create: `internal/parts/repository.go`
- Test: `internal/parts/repository_pg_test.go`

**Interfaces:**
- Consumes: `avto444.sellers` and `avto444.seller_parts` tables from Task 1; `github.com/jackc/pgx/v5/pgxpool` (`*pgxpool.Pool`).
- Produces:
  ```go
  type Seller struct {
      ID   int64  `json:"id"`
      Name string `json:"name"`
  }

  type Part struct {
      ID                 int64    `json:"id"`
      SellerID           int64    `json:"sellerId"`
      SellerName         string   `json:"sellerName"`
      Model              string   `json:"model"`
      RowNo              *int     `json:"rowNo,omitempty"`
      OEM                *string  `json:"oem,omitempty"`
      Description        *string  `json:"description,omitempty"`
      YearRange          *string  `json:"yearRange,omitempty"`
      PriceRaw           *string  `json:"priceRaw,omitempty"`
      PriceMadeInChina   *float64 `json:"priceMadeInChina,omitempty"`
      PriceOriginalNew   *float64 `json:"priceOriginalNew,omitempty"`
      PriceOriginalUsed  *float64 `json:"priceOriginalUsed,omitempty"`
      ImageURL           *string  `json:"imageUrl,omitempty"`
  }

  type NewPart struct {
      SellerID           int64
      Model              string
      RowNo              *int
      OEM                *string
      Description        *string
      YearRange          *string
      PriceRaw           *string
      PriceMadeInChina   *float64
      PriceOriginalNew   *float64
      PriceOriginalUsed  *float64
      ImageURL           *string
      ImageURLS3         *string
  }

  type PartFilter struct {
      Model     string  // empty = all models
      SellerIDs []int64 // empty = all sellers
      Page      int     // 1-based, 0 or negative treated as 1
      Limit     int     // 0 or negative treated as 50
  }

  type Repository interface {
      ListSellers(ctx context.Context) ([]Seller, error)
      GetOrCreateSeller(ctx context.Context, name string) (*Seller, error)
      InsertParts(ctx context.Context, parts []NewPart) error
      ListParts(ctx context.Context, filter PartFilter) ([]Part, int, error) // returns (parts, totalCount, error)
  }
  ```
  These exact names/types are consumed by Task 3 (handler), Task 4 (excel parser), Task 5 (upload job).

- [ ] **Step 1: Write `model.go`**

```go
package parts

type Seller struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

type Part struct {
	ID                int64    `json:"id"`
	SellerID          int64    `json:"sellerId"`
	SellerName        string   `json:"sellerName"`
	Model             string   `json:"model"`
	RowNo             *int     `json:"rowNo,omitempty"`
	OEM               *string  `json:"oem,omitempty"`
	Description       *string  `json:"description,omitempty"`
	YearRange         *string  `json:"yearRange,omitempty"`
	PriceRaw          *string  `json:"priceRaw,omitempty"`
	PriceMadeInChina  *float64 `json:"priceMadeInChina,omitempty"`
	PriceOriginalNew  *float64 `json:"priceOriginalNew,omitempty"`
	PriceOriginalUsed *float64 `json:"priceOriginalUsed,omitempty"`
	ImageURL          *string  `json:"imageUrl,omitempty"`
}

type NewPart struct {
	SellerID          int64
	Model             string
	RowNo             *int
	OEM               *string
	Description       *string
	YearRange         *string
	PriceRaw          *string
	PriceMadeInChina  *float64
	PriceOriginalNew  *float64
	PriceOriginalUsed *float64
	ImageURL          *string
	ImageURLS3        *string
}

type PartFilter struct {
	Model     string
	SellerIDs []int64
	Page      int
	Limit     int
}

var ValidModels = map[string]bool{
	"model3":      true,
	"modely":      true,
	"models":      true,
	"modelx":      true,
	"cybertruck":  true,
}
```

- [ ] **Step 2: Write `repository.go`**

```go
package parts

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrNotFound = errors.New("parts: not found")

type Repository interface {
	ListSellers(ctx context.Context) ([]Seller, error)
	GetOrCreateSeller(ctx context.Context, name string) (*Seller, error)
	InsertParts(ctx context.Context, parts []NewPart) error
	ListParts(ctx context.Context, filter PartFilter) ([]Part, int, error)
}

type pgRepository struct {
	pool *pgxpool.Pool
}

func NewRepository(pool *pgxpool.Pool) Repository {
	return &pgRepository{pool: pool}
}

func (r *pgRepository) ListSellers(ctx context.Context) ([]Seller, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, name FROM avto444.sellers ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var sellers []Seller
	for rows.Next() {
		var s Seller
		if err := rows.Scan(&s.ID, &s.Name); err != nil {
			return nil, err
		}
		sellers = append(sellers, s)
	}
	return sellers, rows.Err()
}

func (r *pgRepository) GetOrCreateSeller(ctx context.Context, name string) (*Seller, error) {
	var s Seller
	err := r.pool.QueryRow(ctx, `SELECT id, name FROM avto444.sellers WHERE name = $1`, name).Scan(&s.ID, &s.Name)
	if err == nil {
		return &s, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}

	err = r.pool.QueryRow(ctx,
		`INSERT INTO avto444.sellers (name) VALUES ($1) RETURNING id, name`, name,
	).Scan(&s.ID, &s.Name)
	if err != nil {
		return nil, err
	}
	return &s, nil
}

func (r *pgRepository) InsertParts(ctx context.Context, newParts []NewPart) error {
	if len(newParts) == 0 {
		return nil
	}

	batch := &pgx.Batch{}
	for _, p := range newParts {
		batch.Queue(`
			INSERT INTO avto444.seller_parts
				(seller_id, model, row_no, oem, description, year_range, price_raw,
				 price_made_in_china, price_original_new, price_original_used,
				 image_url, image_url_s3)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
		`, p.SellerID, p.Model, p.RowNo, p.OEM, p.Description, p.YearRange, p.PriceRaw,
			p.PriceMadeInChina, p.PriceOriginalNew, p.PriceOriginalUsed, p.ImageURL, p.ImageURLS3)
	}

	br := r.pool.SendBatch(ctx, batch)
	defer br.Close()

	for range newParts {
		if _, err := br.Exec(); err != nil {
			return fmt.Errorf("parts: batch insert: %w", err)
		}
	}
	return nil
}

func (r *pgRepository) ListParts(ctx context.Context, filter PartFilter) ([]Part, int, error) {
	page := filter.Page
	if page < 1 {
		page = 1
	}
	limit := filter.Limit
	if limit < 1 {
		limit = 50
	}
	offset := (page - 1) * limit

	where := "WHERE 1=1"
	args := []any{}
	argN := 1

	if filter.Model != "" {
		where += fmt.Sprintf(" AND sp.model = $%d", argN)
		args = append(args, filter.Model)
		argN++
	}
	if len(filter.SellerIDs) > 0 {
		where += fmt.Sprintf(" AND sp.seller_id = ANY($%d)", argN)
		args = append(args, filter.SellerIDs)
		argN++
	}

	var total int
	countQuery := "SELECT count(*) FROM avto444.seller_parts sp " + where
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	query := fmt.Sprintf(`
		SELECT sp.id, sp.seller_id, s.name, sp.model, sp.row_no, sp.oem, sp.description,
		       sp.year_range, sp.price_raw, sp.price_made_in_china, sp.price_original_new,
		       sp.price_original_used, sp.image_url
		FROM avto444.seller_parts sp
		JOIN avto444.sellers s ON s.id = sp.seller_id
		%s
		ORDER BY sp.id
		LIMIT $%d OFFSET $%d
	`, where, argN, argN+1)
	args = append(args, limit, offset)

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var results []Part
	for rows.Next() {
		var p Part
		if err := rows.Scan(&p.ID, &p.SellerID, &p.SellerName, &p.Model, &p.RowNo, &p.OEM,
			&p.Description, &p.YearRange, &p.PriceRaw, &p.PriceMadeInChina,
			&p.PriceOriginalNew, &p.PriceOriginalUsed, &p.ImageURL); err != nil {
			return nil, 0, err
		}
		results = append(results, p)
	}
	return results, total, rows.Err()
}
```

- [ ] **Step 3: Write the integration test**

```go
// internal/parts/repository_pg_test.go
package parts

import (
	"context"
	"os"
	"testing"

	"github.com/CavadJava/avtopulse-backend/internal/db"
)

func TestRepository_InsertAndListParts(t *testing.T) {
	dsn := os.Getenv("AVTOPULSE_TEST_DSN")
	if dsn == "" {
		t.Skip("AVTOPULSE_TEST_DSN not set, skipping integration test")
	}

	ctx := context.Background()
	pool, err := db.Connect(ctx, dsn)
	if err != nil {
		t.Fatalf("Connect failed: %v", err)
	}
	defer pool.Close()

	if err := db.RunMigrations(ctx, pool, "../../migrations"); err != nil {
		t.Fatalf("RunMigrations failed: %v", err)
	}

	repo := NewRepository(pool)

	seller, err := repo.GetOrCreateSeller(ctx, "test-seller-parts")
	if err != nil {
		t.Fatalf("GetOrCreateSeller failed: %v", err)
	}
	defer pool.Exec(ctx, `DELETE FROM avto444.seller_parts WHERE seller_id = $1`, seller.ID)
	defer pool.Exec(ctx, `DELETE FROM avto444.sellers WHERE id = $1`, seller.ID)

	// GetOrCreateSeller should be idempotent
	seller2, err := repo.GetOrCreateSeller(ctx, "test-seller-parts")
	if err != nil {
		t.Fatalf("second GetOrCreateSeller failed: %v", err)
	}
	if seller2.ID != seller.ID {
		t.Fatalf("expected same seller id, got %d vs %d", seller.ID, seller2.ID)
	}

	oem := "1494949-00-A"
	desc := "The front logo of the Tesla MD3"
	year := "2019-2021"
	price := 1.4

	err = repo.InsertParts(ctx, []NewPart{
		{SellerID: seller.ID, Model: "model3", OEM: &oem, Description: &desc, YearRange: &year, PriceMadeInChina: &price},
	})
	if err != nil {
		t.Fatalf("InsertParts failed: %v", err)
	}

	results, total, err := repo.ListParts(ctx, PartFilter{Model: "model3", SellerIDs: []int64{seller.ID}})
	if err != nil {
		t.Fatalf("ListParts failed: %v", err)
	}
	if total != 1 {
		t.Fatalf("expected total=1, got %d", total)
	}
	if len(results) != 1 {
		t.Fatalf("expected 1 result, got %d", len(results))
	}
	if results[0].OEM == nil || *results[0].OEM != oem {
		t.Fatalf("expected oem %q, got %v", oem, results[0].OEM)
	}
	if results[0].SellerName != "test-seller-parts" {
		t.Fatalf("expected seller name to be joined, got %q", results[0].SellerName)
	}
}
```

- [ ] **Step 4: Run the integration test**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && AVTOPULSE_TEST_DSN="$(cat ../../my-servers/avtopulse/credentials.md 2>/dev/null | grep -oE 'postgres://[^ ]+' | head -1)" go test ./internal/parts/... -run TestRepository_InsertAndListParts -v`

If the DSN isn't available this way, check `my-servers/avtopulse/credentials.md` for the actual connection string format, or run against a local Postgres if the project has one for dev.

Expected: PASS. If `AVTOPULSE_TEST_DSN` truly cannot be obtained in this environment, this step may show SKIP — note that in the task result but do not treat it as a passing test.

- [ ] **Step 5: Commit**

```bash
git add internal/parts/model.go internal/parts/repository.go internal/parts/repository_pg_test.go
git commit -m "feat(parts): add parts repository with seller and part queries"
```

---

### Task 3: Price-text parser

**Files:**
- Create: `internal/parts/priceparse.go`
- Test: `internal/parts/priceparse_test.go`

**Interfaces:**
- Produces:
  ```go
  type ParsedPrices struct {
      MadeInChina  *float64
      OriginalNew  *float64
      OriginalUsed *float64
  }

  func ParsePriceText(raw string) ParsedPrices
  ```
  Consumed by Task 4 (excel parser).

- [ ] **Step 1: Write the failing tests**

```go
// internal/parts/priceparse_test.go
package parts

import "testing"

func TestParsePriceText(t *testing.T) {
	cases := []struct {
		name  string
		input string
		want  ParsedPrices
	}{
		{
			name:  "simple made in china",
			input: "Made in China＝$1.4",
			want:  ParsedPrices{MadeInChina: floatPtr(1.4)},
		},
		{
			name:  "made in china plus original new",
			input: "Made in China＝$23.5                original new= $35",
			want:  ParsedPrices{MadeInChina: floatPtr(23.5), OriginalNew: floatPtr(35)},
		},
		{
			name:  "all three tiers, newline separated, mixed case",
			input: "Made in China = $60\nOriginal new = $115\nOriginal Used = $85",
			want:  ParsedPrices{MadeInChina: floatPtr(60), OriginalNew: floatPtr(115), OriginalUsed: floatPtr(85)},
		},
		{
			name:  "no stock, no numeric match",
			input: "No stock now",
			want:  ParsedPrices{},
		},
		{
			name:  "empty string",
			input: "",
			want:  ParsedPrices{},
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := ParsePriceText(c.input)
			if !floatPtrEq(got.MadeInChina, c.want.MadeInChina) {
				t.Errorf("MadeInChina: got %v, want %v", derefF(got.MadeInChina), derefF(c.want.MadeInChina))
			}
			if !floatPtrEq(got.OriginalNew, c.want.OriginalNew) {
				t.Errorf("OriginalNew: got %v, want %v", derefF(got.OriginalNew), derefF(c.want.OriginalNew))
			}
			if !floatPtrEq(got.OriginalUsed, c.want.OriginalUsed) {
				t.Errorf("OriginalUsed: got %v, want %v", derefF(got.OriginalUsed), derefF(c.want.OriginalUsed))
			}
		})
	}
}

func floatPtr(f float64) *float64 { return &f }

func floatPtrEq(a, b *float64) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

func derefF(f *float64) any {
	if f == nil {
		return nil
	}
	return *f
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go test ./internal/parts/... -run TestParsePriceText -v`

Expected: FAIL (compile error — `ParsePriceText` and `ParsedPrices` not defined yet).

- [ ] **Step 3: Write the implementation**

```go
// internal/parts/priceparse.go
package parts

import (
	"regexp"
	"strconv"
)

type ParsedPrices struct {
	MadeInChina  *float64
	OriginalNew  *float64
	OriginalUsed *float64
}

var (
	madeInChinaRe  = regexp.MustCompile(`(?i)made\s*in\s*china\s*[＝=]\s*\$?\s*([\d.]+)`)
	originalNewRe  = regexp.MustCompile(`(?i)original\s*new\s*[＝=]\s*\$?\s*([\d.]+)`)
	originalUsedRe = regexp.MustCompile(`(?i)original\s*used\s*[＝=]\s*\$?\s*([\d.]+)`)
)

// ParsePriceText extracts up to three price tiers from the free-text PRICE
// column of the source spreadsheet. Any tier not found in the text is left
// nil. Text that matches none of the patterns (e.g. "No stock now") returns
// a zero-value ParsedPrices — callers should keep the original raw string
// separately (see NewPart.PriceRaw) since this parser is best-effort.
func ParsePriceText(raw string) ParsedPrices {
	var result ParsedPrices

	if m := madeInChinaRe.FindStringSubmatch(raw); m != nil {
		if v, err := strconv.ParseFloat(m[1], 64); err == nil {
			result.MadeInChina = &v
		}
	}
	if m := originalNewRe.FindStringSubmatch(raw); m != nil {
		if v, err := strconv.ParseFloat(m[1], 64); err == nil {
			result.OriginalNew = &v
		}
	}
	if m := originalUsedRe.FindStringSubmatch(raw); m != nil {
		if v, err := strconv.ParseFloat(m[1], 64); err == nil {
			result.OriginalUsed = &v
		}
	}

	return result
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go test ./internal/parts/... -run TestParsePriceText -v`

Expected: PASS, all 5 subtests green.

- [ ] **Step 5: Commit**

```bash
git add internal/parts/priceparse.go internal/parts/priceparse_test.go
git commit -m "feat(parts): add free-text price parser"
```

---

### Task 4: Excel parser (sheet → rows, image extraction)

**Files:**
- Create: `internal/parts/excelparse.go`
- Test: `internal/parts/excelparse_test.go`
- Modify: `go.mod`, `go.sum` (add `github.com/xuri/excelize/v2`)

**Interfaces:**
- Consumes: `ParsePriceText` from Task 3.
- Produces:
  ```go
  type ParsedRow struct {
      Model       string
      RowNo       *int
      OEM         *string
      Description *string
      YearRange   *string
      PriceRaw    *string
      Prices      ParsedPrices
      ImageBytes  []byte // nil if no image anchored to this row
      ImageExt    string // e.g. ".png", ".jpeg" — empty if ImageBytes is nil
  }

  var SheetNameToModel = map[string]string{...} // trimmed sheet name -> model key

  func ParseWorkbook(r io.Reader) ([]ParsedRow, error)
  ```
  Consumed by Task 5 (upload handler/job).

- [ ] **Step 1: Add the excelize dependency**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go get github.com/xuri/excelize/v2@latest`

Expected: `go.mod` and `go.sum` updated with the new dependency, command exits 0.

- [ ] **Step 2: Write the failing test using a tiny generated fixture workbook**

```go
// internal/parts/excelparse_test.go
package parts

import (
	"bytes"
	"testing"

	"github.com/xuri/excelize/v2"
)

// buildFixtureWorkbook creates a minimal in-memory .xlsx with one sheet
// ("MODEL 3"), a header row, and two data rows — one with an embedded
// image, one without — mirroring the real source file's layout
// (data starts at row 3; columns A=NO, B=IMAGE, C=OEM, D=DESC, E=YEAR, F=PRICE).
func buildFixtureWorkbook(t *testing.T) []byte {
	t.Helper()
	f := excelize.NewFile()
	sheet := "MODEL 3"
	f.SetSheetName(f.GetSheetName(0), sheet)

	f.SetCellValue(sheet, "A1", "Tesla Model 3 parts")
	f.SetCellValue(sheet, "A2", "NO.")
	f.SetCellValue(sheet, "B2", "IMAGE")
	f.SetCellValue(sheet, "C2", "OEM")
	f.SetCellValue(sheet, "D2", "DESC.")
	f.SetCellValue(sheet, "E2", "YEAR")
	f.SetCellValue(sheet, "F2", "PRICE USD/PCS")

	f.SetCellValue(sheet, "A3", 1)
	f.SetCellValue(sheet, "C3", "1494949-00-A")
	f.SetCellValue(sheet, "D3", "The front logo of the Tesla MD3")
	f.SetCellValue(sheet, "E3", "2019-2021")
	f.SetCellValue(sheet, "F3", "Made in China＝$1.4")
	// 1x1 transparent PNG bytes, minimal valid image
	pngBytes := []byte{
		0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D,
		0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
		0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00,
		0x0A, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
		0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00, 0x00, 0x00, 0x00, 0x49,
		0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
	}
	if err := f.AddPictureFromBytes(sheet, "B3", &excelize.Picture{
		Extension: ".png",
		File:      pngBytes,
		Format:    &excelize.GraphicOptions{},
	}); err != nil {
		t.Fatalf("AddPictureFromBytes failed: %v", err)
	}

	f.SetCellValue(sheet, "A4", 2)
	f.SetCellValue(sheet, "C4", "/")
	f.SetCellValue(sheet, "D4", "Tesla MD3 rear logo, no image")
	f.SetCellValue(sheet, "E4", "2019-2021")
	f.SetCellValue(sheet, "F4", "No stock now")

	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		t.Fatalf("workbook write failed: %v", err)
	}
	return buf.Bytes()
}

func TestParseWorkbook(t *testing.T) {
	data := buildFixtureWorkbook(t)

	rows, err := ParseWorkbook(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("ParseWorkbook failed: %v", err)
	}
	if len(rows) != 2 {
		t.Fatalf("expected 2 rows, got %d", len(rows))
	}

	r1 := rows[0]
	if r1.Model != "model3" {
		t.Errorf("row 1: expected model=model3, got %q", r1.Model)
	}
	if r1.OEM == nil || *r1.OEM != "1494949-00-A" {
		t.Errorf("row 1: unexpected OEM %v", r1.OEM)
	}
	if r1.Description == nil || *r1.Description != "The front logo of the Tesla MD3" {
		t.Errorf("row 1: unexpected description %v", r1.Description)
	}
	if r1.Prices.MadeInChina == nil || *r1.Prices.MadeInChina != 1.4 {
		t.Errorf("row 1: unexpected parsed price %v", r1.Prices.MadeInChina)
	}
	if len(r1.ImageBytes) == 0 {
		t.Errorf("row 1: expected image bytes to be extracted, got none")
	}
	if r1.ImageExt != ".png" {
		t.Errorf("row 1: expected .png extension, got %q", r1.ImageExt)
	}

	r2 := rows[1]
	if r2.OEM == nil || *r2.OEM != "/" {
		t.Errorf("row 2: expected oem '/', got %v", r2.OEM)
	}
	if len(r2.ImageBytes) != 0 {
		t.Errorf("row 2: expected no image bytes, got %d bytes", len(r2.ImageBytes))
	}
	if r2.Prices.MadeInChina != nil {
		t.Errorf("row 2: expected no parsed price for 'No stock now', got %v", *r2.Prices.MadeInChina)
	}
	if r2.PriceRaw == nil || *r2.PriceRaw != "No stock now" {
		t.Errorf("row 2: expected raw price preserved, got %v", r2.PriceRaw)
	}
}

func TestSheetNameToModel_TrimsWhitespace(t *testing.T) {
	if SheetNameToModel["MODEL Y"] != "modely" {
		t.Errorf("expected trimmed 'MODEL Y' to map to modely, got %q", SheetNameToModel["MODEL Y"])
	}
}
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go test ./internal/parts/... -run TestParseWorkbook -v`

Expected: FAIL (compile error — `ParseWorkbook`, `ParsedRow`, `SheetNameToModel` not defined).

- [ ] **Step 4: Write the implementation**

```go
// internal/parts/excelparse.go
package parts

import (
	"fmt"
	"io"
	"strconv"
	"strings"

	"github.com/xuri/excelize/v2"
)

type ParsedRow struct {
	Model       string
	RowNo       *int
	OEM         *string
	Description *string
	YearRange   *string
	PriceRaw    *string
	Prices      ParsedPrices
	ImageBytes  []byte
	ImageExt    string
}

// SheetNameToModel maps a trimmed sheet name (as found in the source
// workbook) to the model key used throughout the API and DB. Sheet names
// in the source file can have trailing spaces (e.g. "MODEL Y "); always
// trim before lookup.
var SheetNameToModel = map[string]string{
	"MODEL 3":     "model3",
	"MODEL Y":     "modely",
	"MODEL S":     "models",
	"MODEL X":     "modelx",
	"CYBER TRUCK": "cybertruck",
}

// ParseWorkbook reads an .xlsx file (Tesla parts catalog format: one sheet
// per model, header rows 1-2, data starting row 3, columns A=NO, B=IMAGE,
// C=OEM, D=DESC, E=YEAR, F=PRICE) and returns one ParsedRow per data row
// across all recognized sheets. Sheets whose trimmed name isn't in
// SheetNameToModel are skipped. Rows with no OEM, description, and price
// text are skipped (treated as blank trailing rows).
func ParseWorkbook(r io.Reader) ([]ParsedRow, error) {
	f, err := excelize.OpenReader(r)
	if err != nil {
		return nil, fmt.Errorf("parts: opening workbook: %w", err)
	}
	defer f.Close()

	var allRows []ParsedRow

	for _, sheetName := range f.GetSheetList() {
		model, ok := SheetNameToModel[strings.TrimSpace(sheetName)]
		if !ok {
			continue
		}

		rows, err := f.GetRows(sheetName)
		if err != nil {
			return nil, fmt.Errorf("parts: reading sheet %q: %w", sheetName, err)
		}

		pictureCells := map[string][]byte{} // cell ref, e.g. "B3" -> image bytes
		pictureExts := map[string]string{}
		for rowIdx := range rows {
			cellRef := fmt.Sprintf("B%d", rowIdx+1)
			pics, err := f.GetPictures(sheetName, cellRef)
			if err != nil || len(pics) == 0 {
				continue
			}
			pictureCells[cellRef] = pics[0].File
			pictureExts[cellRef] = "." + strings.TrimPrefix(pics[0].Extension, ".")
		}

		for i, row := range rows {
			rowNum := i + 1
			if rowNum < 3 {
				continue // rows 1-2 are title/header
			}
			get := func(colIdx int) string {
				if colIdx < len(row) {
					return strings.TrimSpace(row[colIdx])
				}
				return ""
			}

			noStr := get(0)
			oem := get(2)
			desc := get(3)
			year := get(4)
			price := get(5)

			if noStr == "" && oem == "" && desc == "" && price == "" {
				continue
			}

			var rowNo *int
			if n, err := strconv.Atoi(noStr); err == nil {
				rowNo = &n
			}

			pr := ParsedRow{
				Model:       model,
				RowNo:       rowNo,
				OEM:         strPtrOrNil(oem),
				Description: strPtrOrNil(desc),
				YearRange:   strPtrOrNil(year),
				PriceRaw:    strPtrOrNil(price),
				Prices:      ParsePriceText(price),
			}

			cellRef := fmt.Sprintf("B%d", rowNum)
			if imgBytes, ok := pictureCells[cellRef]; ok {
				pr.ImageBytes = imgBytes
				pr.ImageExt = pictureExts[cellRef]
			}

			allRows = append(allRows, pr)
		}
	}

	return allRows, nil
}

func strPtrOrNil(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go test ./internal/parts/... -run 'TestParseWorkbook|TestSheetNameToModel' -v`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add go.mod go.sum internal/parts/excelparse.go internal/parts/excelparse_test.go
git commit -m "feat(parts): add excel workbook parser with image extraction"
```

---

### Task 5: Upload job runner (background processing + status polling)

**Files:**
- Create: `internal/parts/uploadjob.go`
- Test: `internal/parts/uploadjob_test.go`

**Interfaces:**
- Consumes: `ParseWorkbook` (Task 4), `Repository.InsertParts`/`GetOrCreateSeller` (Task 2), `storage.Client.UploadDual` (existing `internal/storage` package).
- Produces:
  ```go
  type JobStatus string

  const (
      JobPending    JobStatus = "pending"
      JobProcessing JobStatus = "processing"
      JobDone       JobStatus = "done"
      JobFailed     JobStatus = "failed"
  )

  type Job struct {
      ID        string
      Status    JobStatus
      Processed int
      Total     int
      Error     string
  }

  type JobRunner struct { ... }

  func NewJobRunner(repo Repository, storageClient storage.Client) *JobRunner
  func (jr *JobRunner) StartUpload(ctx context.Context, sellerName string, fileBytes []byte) string // returns jobID
  func (jr *JobRunner) GetJob(jobID string) (*Job, bool)
  ```
  Consumed by Task 6 (handler).

- [ ] **Step 1: Write the failing test**

```go
// internal/parts/uploadjob_test.go
package parts

import (
	"bytes"
	"context"
	"io"
	"testing"
	"time"

	"github.com/xuri/excelize/v2"
)

type fakePartsRepo struct {
	sellers   map[string]*Seller
	nextID    int64
	inserted  []NewPart
}

func newFakePartsRepo() *fakePartsRepo {
	return &fakePartsRepo{sellers: map[string]*Seller{}, nextID: 1}
}

func (f *fakePartsRepo) ListSellers(ctx context.Context) ([]Seller, error) { return nil, nil }

func (f *fakePartsRepo) GetOrCreateSeller(ctx context.Context, name string) (*Seller, error) {
	if s, ok := f.sellers[name]; ok {
		return s, nil
	}
	s := &Seller{ID: f.nextID, Name: name}
	f.nextID++
	f.sellers[name] = s
	return s, nil
}

func (f *fakePartsRepo) InsertParts(ctx context.Context, newParts []NewPart) error {
	f.inserted = append(f.inserted, newParts...)
	return nil
}

func (f *fakePartsRepo) ListParts(ctx context.Context, filter PartFilter) ([]Part, int, error) {
	return nil, 0, nil
}

type fakeStorageClient struct{}

func (f *fakeStorageClient) Upload(ctx context.Context, path string, data io.Reader, size int64, contentType string) (string, error) {
	return "http://fake/" + path, nil
}

func (f *fakeStorageClient) UploadDual(ctx context.Context, path string, data io.Reader, size int64, contentType string) (string, string, error) {
	return "http://fake-minio/" + path, "http://fake-s3/" + path, nil
}

func buildOneRowWorkbook(t *testing.T) []byte {
	t.Helper()
	f := excelize.NewFile()
	sheet := "MODEL 3"
	f.SetSheetName(f.GetSheetName(0), sheet)
	f.SetCellValue(sheet, "A3", 1)
	f.SetCellValue(sheet, "C3", "OEM-1")
	f.SetCellValue(sheet, "D3", "desc")
	f.SetCellValue(sheet, "E3", "2020")
	f.SetCellValue(sheet, "F3", "Made in China＝$5")
	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		t.Fatalf("write failed: %v", err)
	}
	return buf.Bytes()
}

func TestJobRunner_StartUploadProcessesAndCompletes(t *testing.T) {
	repo := newFakePartsRepo()
	jr := NewJobRunner(repo, &fakeStorageClient{})

	fileBytes := buildOneRowWorkbook(t)
	jobID := jr.StartUpload(context.Background(), "test-seller", fileBytes)
	if jobID == "" {
		t.Fatal("expected non-empty job id")
	}

	var job *Job
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		j, ok := jr.GetJob(jobID)
		if !ok {
			t.Fatal("job not found immediately after StartUpload")
		}
		if j.Status == JobDone || j.Status == JobFailed {
			job = j
			break
		}
		time.Sleep(10 * time.Millisecond)
	}

	if job == nil {
		t.Fatal("job did not complete within timeout")
	}
	if job.Status != JobDone {
		t.Fatalf("expected status done, got %s (error: %s)", job.Status, job.Error)
	}
	if job.Total != 1 || job.Processed != 1 {
		t.Fatalf("expected total=1 processed=1, got total=%d processed=%d", job.Total, job.Processed)
	}
	if len(repo.inserted) != 1 {
		t.Fatalf("expected 1 part inserted, got %d", len(repo.inserted))
	}
	if repo.inserted[0].OEM == nil || *repo.inserted[0].OEM != "OEM-1" {
		t.Fatalf("unexpected inserted part: %+v", repo.inserted[0])
	}
}

func TestJobRunner_GetJob_UnknownID(t *testing.T) {
	jr := NewJobRunner(newFakePartsRepo(), &fakeStorageClient{})
	_, ok := jr.GetJob("does-not-exist")
	if ok {
		t.Fatal("expected ok=false for unknown job id")
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go test ./internal/parts/... -run TestJobRunner -v`

Expected: FAIL (compile error — `JobRunner`, `NewJobRunner`, `Job`, `JobStatus` etc. not defined).

- [ ] **Step 3: Write the implementation**

```go
// internal/parts/uploadjob.go
package parts

import (
	"bytes"
	"context"
	"fmt"
	"sync"

	"github.com/CavadJava/avtopulse-backend/internal/storage"
	"github.com/google/uuid"
)

type JobStatus string

const (
	JobPending    JobStatus = "pending"
	JobProcessing JobStatus = "processing"
	JobDone       JobStatus = "done"
	JobFailed     JobStatus = "failed"
)

type Job struct {
	ID        string
	Status    JobStatus
	Processed int
	Total     int
	Error     string
}

// JobRunner processes uploaded workbooks in the background and tracks
// progress in an in-memory map, keyed by job ID. Jobs are not persisted
// across process restarts — acceptable for this admin-only, low-volume
// upload flow.
type JobRunner struct {
	repo    Repository
	storage storage.Client

	mu   sync.Mutex
	jobs map[string]*Job
}

func NewJobRunner(repo Repository, storageClient storage.Client) *JobRunner {
	return &JobRunner{
		repo:    repo,
		storage: storageClient,
		jobs:    map[string]*Job{},
	}
}

// StartUpload kicks off parsing and DB insertion in a background goroutine
// and returns immediately with a job ID for status polling.
func (jr *JobRunner) StartUpload(ctx context.Context, sellerName string, fileBytes []byte) string {
	jobID := uuid.NewString()
	job := &Job{ID: jobID, Status: JobPending}

	jr.mu.Lock()
	jr.jobs[jobID] = job
	jr.mu.Unlock()

	go jr.process(context.Background(), job, sellerName, fileBytes)

	return jobID
}

func (jr *JobRunner) GetJob(jobID string) (*Job, bool) {
	jr.mu.Lock()
	defer jr.mu.Unlock()
	j, ok := jr.jobs[jobID]
	if !ok {
		return nil, false
	}
	cp := *j
	return &cp, true
}

func (jr *JobRunner) setStatus(job *Job, status JobStatus) {
	jr.mu.Lock()
	job.Status = status
	jr.mu.Unlock()
}

func (jr *JobRunner) setError(job *Job, err error) {
	jr.mu.Lock()
	job.Status = JobFailed
	job.Error = err.Error()
	jr.mu.Unlock()
}

func (jr *JobRunner) incrementProcessed(job *Job) {
	jr.mu.Lock()
	job.Processed++
	jr.mu.Unlock()
}

func (jr *JobRunner) process(ctx context.Context, job *Job, sellerName string, fileBytes []byte) {
	jr.setStatus(job, JobProcessing)

	rows, err := ParseWorkbook(bytes.NewReader(fileBytes))
	if err != nil {
		jr.setError(job, fmt.Errorf("parsing workbook: %w", err))
		return
	}

	jr.mu.Lock()
	job.Total = len(rows)
	jr.mu.Unlock()

	seller, err := jr.repo.GetOrCreateSeller(ctx, sellerName)
	if err != nil {
		jr.setError(job, fmt.Errorf("resolving seller: %w", err))
		return
	}

	// Process in batches so a single bad image doesn't fail the whole
	// upload, and so a very large file (1500+ rows) isn't held entirely
	// in one giant INSERT statement.
	const batchSize = 50
	var batch []NewPart

	flush := func() error {
		if len(batch) == 0 {
			return nil
		}
		if err := jr.repo.InsertParts(ctx, batch); err != nil {
			return err
		}
		jr.mu.Lock()
		job.Processed += len(batch)
		jr.mu.Unlock()
		batch = batch[:0]
		return nil
	}

	for i, row := range rows {
		newPart := NewPart{
			SellerID:          seller.ID,
			Model:             row.Model,
			RowNo:             row.RowNo,
			OEM:               row.OEM,
			Description:       row.Description,
			YearRange:         row.YearRange,
			PriceRaw:          row.PriceRaw,
			PriceMadeInChina:  row.Prices.MadeInChina,
			PriceOriginalNew:  row.Prices.OriginalNew,
			PriceOriginalUsed: row.Prices.OriginalUsed,
		}

		if len(row.ImageBytes) > 0 {
			objectPath := fmt.Sprintf("parts/%s/%d_%s%s", row.Model, seller.ID, uuid.NewString(), row.ImageExt)
			minioURL, s3URL, err := jr.storage.UploadDual(ctx, objectPath, bytes.NewReader(row.ImageBytes), int64(len(row.ImageBytes)), "image/"+row.ImageExt[1:])
			if err == nil {
				newPart.ImageURL = &minioURL
				newPart.ImageURLS3 = &s3URL
			}
			// Image upload failure is non-fatal for the row — the part
			// still gets inserted without an image rather than losing the
			// whole row's catalog data.
		}

		batch = append(batch, newPart)

		if len(batch) >= batchSize || i == len(rows)-1 {
			if err := flush(); err != nil {
				jr.setError(job, fmt.Errorf("inserting parts batch: %w", err))
				return
			}
		}
	}

	jr.setStatus(job, JobDone)
}
```

- [ ] **Step 4: Add the `google/uuid` dependency if not already present**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && grep -q "github.com/google/uuid" go.mod && echo "already present" || go get github.com/google/uuid@latest`

Expected: either "already present" is printed (it's already an indirect dependency per `go.mod`), or `go get` succeeds and promotes it to a direct dependency.

- [ ] **Step 5: Run test to verify it passes**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go test ./internal/parts/... -run TestJobRunner -v`

Expected: PASS, both subtests green.

- [ ] **Step 6: Commit**

```bash
git add go.mod go.sum internal/parts/uploadjob.go internal/parts/uploadjob_test.go
git commit -m "feat(parts): add background upload job runner with status tracking"
```

---

### Task 6: HTTP handler and route mounting

**Files:**
- Create: `internal/parts/handler.go`
- Test: `internal/parts/handler_test.go`
- Modify: `cmd/server/main.go`

**Interfaces:**
- Consumes: `Repository` (Task 2), `JobRunner` (Task 5), `requireSession` pattern from `internal/auth` (session cookie check — this task defines its own copy since `parts` doesn't import `auth` to avoid a cycle; see Step 3 for the exact reused logic), `storage.Client`.
- Produces: `func NewHandler(repo Repository, jobRunner *JobRunner, sessions auth.SessionStore) http.Handler`, mounted at `/api/parts` in `main.go`.

- [ ] **Step 1: Check how `SessionStore` is defined and exported, to reuse it without an import cycle**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && grep -n "type SessionStore" internal/auth/*.go`

Read the result before continuing — `parts.NewHandler` takes `auth.SessionStore` and `auth.RequireSession`-equivalent logic as a plain function parameter (passed in from `main.go`, which already imports both `auth` and will import `parts`), so `internal/parts` does NOT import `internal/auth` directly. Confirm `SessionStore` is an interface (not a struct) so `internal/parts` can accept it as a parameter type via a small local copy of the interface, OR takes a `func(*http.Request) (int64, error)` callback instead — prefer the callback to avoid any dependency at all. Use the callback approach below.

- [ ] **Step 2: Write the failing test**

```go
// internal/parts/handler_test.go
package parts

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

type fakeHandlerRepo struct {
	sellers []Seller
	parts   []Part
	total   int
}

func (f *fakeHandlerRepo) ListSellers(ctx context.Context) ([]Seller, error) { return f.sellers, nil }
func (f *fakeHandlerRepo) GetOrCreateSeller(ctx context.Context, name string) (*Seller, error) {
	return &Seller{ID: 1, Name: name}, nil
}
func (f *fakeHandlerRepo) InsertParts(ctx context.Context, newParts []NewPart) error { return nil }
func (f *fakeHandlerRepo) ListParts(ctx context.Context, filter PartFilter) ([]Part, int, error) {
	return f.parts, f.total, nil
}

func alwaysAuthorized(req *http.Request) (int64, error) { return 99, nil }
func alwaysUnauthorized(req *http.Request) (int64, error) { return 0, errUnauthorizedTest }

var errUnauthorizedTest = fmtErrorfTest("unauthorized")

func fmtErrorfTest(s string) error { return &testErr{s} }

type testErr struct{ s string }

func (e *testErr) Error() string { return e.s }

func TestHandler_ListSellers(t *testing.T) {
	repo := &fakeHandlerRepo{sellers: []Seller{{ID: 1, Name: "Seller A"}}}
	h := NewHandler(repo, NewJobRunner(repo, &fakeStorageClient{}), alwaysAuthorized)

	req := httptest.NewRequest(http.MethodGet, "/sellers", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	var got []Seller
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("bad JSON response: %v", err)
	}
	if len(got) != 1 || got[0].Name != "Seller A" {
		t.Fatalf("unexpected sellers: %+v", got)
	}
}

func TestHandler_ListParts_WithModelFilter(t *testing.T) {
	repo := &fakeHandlerRepo{
		parts: []Part{{ID: 1, Model: "model3", SellerName: "Seller A"}},
		total: 1,
	}
	h := NewHandler(repo, NewJobRunner(repo, &fakeStorageClient{}), alwaysAuthorized)

	req := httptest.NewRequest(http.MethodGet, "/?model=model3", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	var body struct {
		Parts []Part `json:"parts"`
		Total int    `json:"total"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("bad JSON response: %v", err)
	}
	if body.Total != 1 || len(body.Parts) != 1 || body.Parts[0].Model != "model3" {
		t.Fatalf("unexpected response: %+v", body)
	}
}

func TestHandler_Upload_RequiresAuth(t *testing.T) {
	repo := &fakeHandlerRepo{}
	h := NewHandler(repo, NewJobRunner(repo, &fakeStorageClient{}), alwaysUnauthorized)

	req := httptest.NewRequest(http.MethodPost, "/upload", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}
}

func TestHandler_UploadStatus_UnknownJob(t *testing.T) {
	repo := &fakeHandlerRepo{}
	h := NewHandler(repo, NewJobRunner(repo, &fakeStorageClient{}), alwaysAuthorized)

	req := httptest.NewRequest(http.MethodGet, "/upload/does-not-exist/status", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", rec.Code)
	}
}
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go test ./internal/parts/... -run TestHandler -v`

Expected: FAIL (compile error — `NewHandler` not defined).

- [ ] **Step 4: Write the implementation**

```go
// internal/parts/handler.go
package parts

import (
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
)

// AuthFunc extracts the authenticated shop/seller ID from a request (e.g.
// via a session cookie), matching the shape of internal/auth's session
// check. Passed as a plain function so this package doesn't need to import
// internal/auth.
type AuthFunc func(req *http.Request) (int64, error)

type partsHandlers struct {
	repo      Repository
	jobRunner *JobRunner
	authFunc  AuthFunc
}

func NewHandler(repo Repository, jobRunner *JobRunner, authFunc AuthFunc) http.Handler {
	h := &partsHandlers{repo: repo, jobRunner: jobRunner, authFunc: authFunc}
	r := chi.NewRouter()

	r.Get("/sellers", h.ListSellers)
	r.Get("/", h.ListParts)
	r.Post("/upload", h.Upload)
	r.Get("/upload/{jobId}/status", h.UploadStatus)

	return r
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func (h *partsHandlers) ListSellers(w http.ResponseWriter, req *http.Request) {
	sellers, err := h.repo.ListSellers(req.Context())
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, sellers)
}

func (h *partsHandlers) ListParts(w http.ResponseWriter, req *http.Request) {
	q := req.URL.Query()

	filter := PartFilter{
		Model: q.Get("model"),
	}
	if sellerIDsStr := q.Get("sellerIds"); sellerIDsStr != "" {
		for _, s := range strings.Split(sellerIDsStr, ",") {
			id, err := strconv.ParseInt(strings.TrimSpace(s), 10, 64)
			if err == nil {
				filter.SellerIDs = append(filter.SellerIDs, id)
			}
		}
	}
	if page, err := strconv.Atoi(q.Get("page")); err == nil {
		filter.Page = page
	}
	if limit, err := strconv.Atoi(q.Get("limit")); err == nil {
		filter.Limit = limit
	}

	parts, total, err := h.repo.ListParts(req.Context(), filter)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"parts": parts,
		"total": total,
	})
}

func (h *partsHandlers) Upload(w http.ResponseWriter, req *http.Request) {
	shopID, err := h.authFunc(req)
	if err != nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	if err := req.ParseMultipartForm(256 << 20); err != nil { // 256MB limit — source files run ~195MB
		http.Error(w, "invalid multipart form", http.StatusBadRequest)
		return
	}
	f, _, err := req.FormFile("file")
	if err != nil {
		http.Error(w, "no file provided", http.StatusBadRequest)
		return
	}
	defer f.Close()

	fileBytes, err := io.ReadAll(f)
	if err != nil {
		http.Error(w, "failed reading upload", http.StatusInternalServerError)
		return
	}

	sellerName := req.FormValue("sellerName")
	if sellerName == "" {
		sellerName = "seller-" + strconv.FormatInt(shopID, 10)
	}

	jobID := h.jobRunner.StartUpload(req.Context(), sellerName, fileBytes)
	writeJSON(w, http.StatusAccepted, map[string]string{"jobId": jobID})
}

func (h *partsHandlers) UploadStatus(w http.ResponseWriter, req *http.Request) {
	jobID := chi.URLParam(req, "jobId")
	job, ok := h.jobRunner.GetJob(jobID)
	if !ok {
		http.Error(w, "job not found", http.StatusNotFound)
		return
	}
	writeJSON(w, http.StatusOK, job)
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go test ./internal/parts/... -v`

Expected: PASS — every test across all parts files (priceparse, excelparse, uploadjob, handler; repository_pg_test will SKIP without a DSN, which is fine here).

- [ ] **Step 6: Mount the route in `main.go`**

Read `cmd/server/main.go` around line 170 (the existing `r.Mount("/api/shops", ...)` line) and the top of `main()` where `shopRepo`, `storage` client, and `authSessions` (or equivalent) are constructed, to match variable names exactly. Add:

```go
partsRepo := parts.NewRepository(pool)
partsJobRunner := parts.NewJobRunner(partsRepo, storageClient)
r.Mount("/api/parts", parts.NewHandler(partsRepo, partsJobRunner, func(req *http.Request) (int64, error) {
	return requireSession(req, shopSessions) // reuse existing session-check helper/vars — match actual names found in main.go
}))
```
placed directly after the existing `r.Mount("/api/shops", shop.NewHandler(shopRepo))` line, and add `"github.com/CavadJava/avtopulse-backend/internal/parts"` to the import block.

Note: the exact variable names for the pgx pool, storage client, and session store must be read from the real `main.go` first — do not guess; use `grep -n "shopRepo :=\|storageClient\|shopSessions\|requireSession" cmd/server/main.go` to find them before editing.

- [ ] **Step 7: Verify the whole project builds**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go build ./...`

Expected: exits 0, no errors.

- [ ] **Step 8: Commit**

```bash
git add internal/parts/handler.go internal/parts/handler_test.go cmd/server/main.go
git commit -m "feat(parts): add HTTP handler and mount /api/parts routes"
```

---

### Task 7: Apply migration to the live database

**Files:**
- None (operational task — no code changes)

**Interfaces:**
- Consumes: `migrations/0013_parts.sql` from Task 1.
- Produces: live `avto444.sellers` / `avto444.seller_parts` tables on the production DB, ready for Task 6's endpoints to use once deployed.

- [ ] **Step 1: Rsync the new migration file and restart the service**

Following the project's documented safe path (letting the app's own startup migration runner apply it, per the migration gotcha in project memory — do NOT run `psql -f` manually unless this step is unavailable):

```bash
# from local avtopulse-backend checkout
rsync -avz migrations/0013_parts.sql root@<server>:/path/to/avtopulse-backend/migrations/
ssh root@<server> "systemctl restart avtopulse-backend"  # exact service name/path from my-servers/avtopulse docs
```

Check `me-github/my-servers/avtopulse/` for the exact server path, service name, and deploy process already documented there before running this.

- [ ] **Step 2: Verify the tables exist and the service is healthy**

```bash
ssh root@<server> "psql -U <user> -d <db> -c '\dt avto444.seller_parts'"
curl -s https://autopulse.157.180.73.79.sslip.io/api/parts/sellers
```

Expected: table listed, and the sellers endpoint returns `[]` (empty array, no sellers uploaded yet) with HTTP 200 rather than an error.

- [ ] **Step 3: No commit needed — operational step only.** If any server-specific gotchas are discovered during this step (e.g. deploy path differs from what's documented), update `me-github/my-servers/avtopulse/` with the finding.

---

## Plan Self-Review Notes

- **Spec coverage:** migration ✓ (Task 1), excel parsing incl. sheet-name mapping and image extraction ✓ (Task 4), price free-text parsing ✓ (Task 3), background job + status polling ✓ (Task 5), upload endpoint with auth ✓ (Task 6), list/sellers endpoints with model+seller filtering and pagination ✓ (Task 2 repo + Task 6 handler), live DB rollout following the documented migration gotcha ✓ (Task 7).
- **Not covered here (frontend plan handles it):** `/parts` catalog UI, `/parts/upload` admin form, `src/api/parts.ts`.
- **Type consistency check:** `Part`, `NewPart`, `PartFilter`, `Seller`, `ParsedRow`, `ParsedPrices`, `Job`/`JobStatus` are defined once each (Tasks 2/3/4/5) and referenced with matching field names in every later task.
