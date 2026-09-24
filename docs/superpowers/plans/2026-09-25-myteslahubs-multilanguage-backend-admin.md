# MyTeslaHubs Multi-language — Plan 1: Backend + Mobile Admin

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the operator write each product's text per language from the mobile admin app, expose translated products through `GET /api/products?lang=`, and record each order's language — so the English site (Plan 2) has data to show.

**Architecture:** A `product_translations` table holds non-base-language text; `az` stays on `products`. `GET /api/products?lang=en` INNER JOINs it, so a product with no translation is simply absent. Admin-only endpoints manage translations; the admin product list also carries `translatedLocales` so the app can show coverage dots without extra calls. The language list lives in one place per side (`locales.go`, `mobile-admin/src/locales.js`). Backend behavior is covered by Go integration tests that run against a throwaway Postgres.

**Tech Stack:** Go 1.26 + pgx v5 (existing `backend/`), PostgreSQL, React Native 0.87 (`mobile-admin/`), `scripts/deploy.sh` for rollout.

> **Execution notes (2026-09-25, plan shipped):** three things differed from the text below and are already fixed in the code — (1) `ListProducts` had a **second caller** in `productHandlers.update` (the discount-activation check); it now passes `defaultLocale`. (2) `TranslationEditor` calls `onChanged(product.id, locale, present)` (three arguments) to match `handleTranslationChanged`. (3) **Production already had a `product_translations` table** from the rolled-back 2026-09-16 attempt (no `unit`/`badge`), so the plain `CREATE TABLE` in migration 0013 failed the first deploy (auto-rolled back, ~2 s). 0013 now uses `CREATE TABLE IF NOT EXISTS` + `ADD COLUMN IF NOT EXISTS`, with `TestTranslationsMigrationAdoptsLegacyTable` as the regression test. Lesson for Plan 2: check what the previous attempt left in production before adding schema.

**Spec:** `docs/superpowers/specs/2026-09-25-myteslahubs-multilanguage-design.md` (sections 1, 4, 5, 6). Section 2, 3 and 7 (the site) are **Plan 2**, written after this plan ships.

## Global Constraints

- `az` is the base language and never gets a row in `product_translations`. The list of supported languages is `["az", "en"]`, defined once in `backend/locales.go` and once in `mobile-admin/src/locales.js`.
- A product with no translation for the requested language is not returned for that language. There is no fallback to Azerbaijani text.
- A translation is present when `name` and `category` are non-empty after trimming; `duration`, `unit`, `badge` are optional.
- Translatable fields are exactly: `name`, `category`, `duration` (the description line), `unit`, `badge`. `price`, `currency`, `icon`, `gradient`, `image_url`, `is_active`, `slug`, `sort_order` and the discount fields are not translated.
- `GET /api/products` without `lang` (or with `lang=az`) returns what it returns today; an unsupported `lang` is a 400.
- Translation write endpoints (`PUT`, `DELETE`, and the `GET` used by the app) are admin-only via `adminAuth.require`; an unsupported or `az` locale is a 400; a missing product is a 404.
- The mobile admin always lists every product in Azerbaijani; its own interface stays Azerbaijani.
- Migration ids continue the existing sequence: `0013_create_product_translations`, `0014_add_order_locale` (the last applied is `0012_add_order_number`).
- Orders: `locale` defaults to `az`, is validated against the supported list, and is returned by `GET /api/orders`.
- No real credentials in this repo or in commands written into it: use `$ADMIN_PASSWORD` from the shell.

---

## File Structure

**Backend (`backend/`)**
- Create: `locales.go` — supported-language list and helpers
- Create: `translations.go` — `ProductTranslation`, its four Store methods, request/response types, three handlers
- Create: `translations_test.go` — integration tests (skipped without `TEST_DATABASE_URL`)
- Modify: `migrations.go` — add 0013, 0014
- Modify: `store.go` — `ListProducts` gains a `locale` argument; `Order`/`OrderRecord` gain `Locale`; `CreateOrder`/`ListOrders` carry it
- Modify: `handlers.go` — `list` reads `?lang=`; `productResponse` gains `TranslatedLocales`; order create/list carry `locale`
- Modify: `main.go` — register the two translation routes

**Repo**
- Create: `scripts/test-backend.sh` — runs `go test` against a temporary Postgres

**Mobile (`mobile-admin/src/`)**
- Create: `locales.js`, `LocaleTabs.js`, `TranslationEditor.js`
- Modify: `ProductsScreen.js` — language tabs inside the expanded card
- Modify: `OrdersScreen.js` — `EN` badge on non-Azerbaijani orders

---

## Task 1: Test harness, language list, migrations

**Files:**
- Create: `scripts/test-backend.sh`
- Create: `backend/locales.go`
- Create: `backend/translations_test.go` (harness + first test)
- Modify: `backend/migrations.go`

**Interfaces:**
- Produces: `supportedLocales []string`, `const defaultLocale = "az"`, `isSupportedLocale(string) bool`, `isTranslationLocale(string) bool`; test helpers `newTestEnv(t) *testEnv` with fields `ctx`, `store *Store`, `products *productHandlers`, `orders *orderHandlers`; tables `product_translations` and column `main_story.locale`.

- [ ] **Step 0: Branch**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git checkout main && git checkout -b feature/multilanguage-backend-admin
```

- [ ] **Step 1: Write the test runner script**

Create `scripts/test-backend.sh`:

```bash
#!/usr/bin/env bash
# Runs the Go tests against a throwaway local Postgres (needs initdb, pg_ctl
# and createdb on PATH, e.g. Homebrew postgresql). Extra args go to `go test`.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PGPORT="${TEST_PGPORT:-55433}"
PGDATA="$(mktemp -d -t mth-pgdata.XXXXXX)"
SOCK="$(mktemp -d /tmp/mth-sock.XXXXXX)"

cleanup() {
  pg_ctl -D "$PGDATA" -m fast stop >/dev/null 2>&1 || true
  rm -rf "$PGDATA" "$SOCK"
}
trap cleanup EXIT

initdb -U tester -A trust -D "$PGDATA" >/dev/null
pg_ctl -D "$PGDATA" -o "-p $PGPORT -k $SOCK" -l "$PGDATA/log" -w start >/dev/null
createdb -h "$SOCK" -p "$PGPORT" -U tester teslahubs

export TEST_DATABASE_URL="postgres://tester@127.0.0.1:$PGPORT/teslahubs?sslmode=disable&options=-csearch_path%3D%22main-story%22"
cd "$ROOT/backend"
go test ./... -count=1 "$@"
```

```bash
chmod +x scripts/test-backend.sh
```

- [ ] **Step 2: Write the failing test (harness + locale helpers)**

Create `backend/translations_test.go`:

```go
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestLocaleHelpers(t *testing.T) {
	cases := []struct {
		locale      string
		supported   bool
		translation bool
	}{
		{"az", true, false},
		{"en", true, true},
		{"ru", false, false},
		{"", false, false},
		{"EN", false, false},
	}
	for _, c := range cases {
		if got := isSupportedLocale(c.locale); got != c.supported {
			t.Errorf("isSupportedLocale(%q) = %v, want %v", c.locale, got, c.supported)
		}
		if got := isTranslationLocale(c.locale); got != c.translation {
			t.Errorf("isTranslationLocale(%q) = %v, want %v", c.locale, got, c.translation)
		}
	}
}

// ---- integration harness (needs a real Postgres) ----

type testEnv struct {
	ctx      context.Context
	store    *Store
	products *productHandlers
	orders   *orderHandlers
}

// newTestEnv connects to TEST_DATABASE_URL, applies every migration, and
// wires the handlers to a fake identity service that accepts the bearer token
// "admin-token" as the admin account "admin-1".
func newTestEnv(t *testing.T) *testEnv {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not set; run scripts/test-backend.sh")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatalf("connecting: %v", err)
	}
	t.Cleanup(pool.Close)
	if err := runMigrations(ctx, pool); err != nil {
		t.Fatalf("migrations: %v", err)
	}

	identity := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer admin-token" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_, _ = w.Write([]byte(`{"success":true,"data":{"id":"admin-1","status":"ACTIVE"}}`))
	}))
	t.Cleanup(identity.Close)

	store := newStore(pool)
	auth := newAdminAuth(identity.URL, "admin-1")
	return &testEnv{
		ctx:      ctx,
		store:    store,
		products: &productHandlers{store: store, auth: auth},
		orders:   &orderHandlers{store: store},
	}
}

// newProduct inserts a product with a unique slug and removes it (and, via
// ON DELETE CASCADE, its translations) when the test ends.
func (e *testEnv) newProduct(t *testing.T, name string) int {
	t.Helper()
	id, err := e.store.CreateProduct(e.ctx, Product{
		Slug:     fmt.Sprintf("test-%d", time.Now().UnixNano()),
		Category: "Kat",
		Icon:     "fa-box",
		Gradient: "linear-gradient(135deg,#000,#111)",
		Name:     name,
		Duration: "Aylıq",
		Price:    "10",
		Currency: "₼",
		Unit:     "/ ay",
	})
	if err != nil {
		t.Fatalf("creating product: %v", err)
	}
	t.Cleanup(func() { _ = e.store.DeleteProduct(e.ctx, id) })
	return id
}

// listProducts calls the public list handler and decodes the JSON array.
func (e *testEnv) listProducts(query string, admin bool) (int, []map[string]any) {
	req := httptest.NewRequest(http.MethodGet, "/api/products"+query, nil)
	if admin {
		req.Header.Set("Authorization", "Bearer admin-token")
	}
	rec := httptest.NewRecorder()
	e.products.list(rec, req)
	var out []map[string]any
	if rec.Code == http.StatusOK {
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
	}
	return rec.Code, out
}

func findByID(list []map[string]any, id int) map[string]any {
	for _, p := range list {
		if int(p["id"].(float64)) == id {
			return p
		}
	}
	return nil
}

func (e *testEnv) putTranslation(id int, locale, body string) int {
	req := httptest.NewRequest(http.MethodPut, "/x", strings.NewReader(body))
	rec := httptest.NewRecorder()
	e.products.upsertTranslation(rec, req, id, locale)
	return rec.Code
}

func (e *testEnv) deleteTranslation(id int, locale string) int {
	req := httptest.NewRequest(http.MethodDelete, "/x", nil)
	rec := httptest.NewRecorder()
	e.products.deleteTranslation(rec, req, id, locale)
	return rec.Code
}

func (e *testEnv) getTranslations(id int) (int, []map[string]any) {
	req := httptest.NewRequest(http.MethodGet, "/x", nil)
	rec := httptest.NewRecorder()
	e.products.listTranslations(rec, req, id)
	var out []map[string]any
	if rec.Code == http.StatusOK {
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
	}
	return rec.Code, out
}
```

- [ ] **Step 3: Run it to verify it fails**

Run: `./scripts/test-backend.sh -run TestLocaleHelpers -v`
Expected: FAIL to compile — `undefined: isSupportedLocale`, `undefined: isTranslationLocale`, and the harness references to `upsertTranslation`, `deleteTranslation`, `listTranslations` (added in Task 2; they are unused until then, but the package must compile, so Step 5 adds temporary compile-only stubs — see there).

- [ ] **Step 4: Add the language list**

Create `backend/locales.go`:

```go
package main

// supportedLocales is the one list of languages the API accepts. "az" is the
// base language: its text lives on the base rows (products, orders) and never
// in product_translations. Adding a language means adding its code here and
// to app/locales.js and mobile-admin/src/locales.js — nothing else.
var supportedLocales = []string{"az", "en"}

const defaultLocale = "az"

func isSupportedLocale(locale string) bool {
	for _, l := range supportedLocales {
		if l == locale {
			return true
		}
	}
	return false
}

// isTranslationLocale reports whether locale can hold a product translation
// row: it must be supported and must not be the base language.
func isTranslationLocale(locale string) bool {
	return locale != defaultLocale && isSupportedLocale(locale)
}
```

- [ ] **Step 5: Add compile-only stubs so the package builds**

Create `backend/translations.go` (Task 2 replaces the bodies):

```go
package main

import "net/http"

func (h *productHandlers) upsertTranslation(w http.ResponseWriter, r *http.Request, id int, locale string) {
	http.Error(w, "not implemented", http.StatusNotImplemented)
}

func (h *productHandlers) deleteTranslation(w http.ResponseWriter, r *http.Request, id int, locale string) {
	http.Error(w, "not implemented", http.StatusNotImplemented)
}

func (h *productHandlers) listTranslations(w http.ResponseWriter, r *http.Request, id int) {
	http.Error(w, "not implemented", http.StatusNotImplemented)
}
```

- [ ] **Step 6: Add the two migrations**

In `backend/migrations.go`, replace this exact block (the end of migration 0012 and the closing of the slice):

```go
			CREATE UNIQUE INDEX main_story_order_number_idx ON main_story (order_number);
		`,
	},
}
```

with:

```go
			CREATE UNIQUE INDEX main_story_order_number_idx ON main_story (order_number);
		`,
	},
	{
		// Non-base-language text for a product. az never appears here: its
		// text stays on products itself. name and category are required
		// because they are what makes a translation "present" (a product
		// with no row for a language is hidden in that language).
		id: "0013_create_product_translations",
		sql: `
			CREATE TABLE product_translations (
				id SERIAL PRIMARY KEY,
				product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
				locale TEXT NOT NULL,
				name TEXT NOT NULL,
				category TEXT NOT NULL,
				duration TEXT,
				unit TEXT,
				badge TEXT,
				UNIQUE (product_id, locale)
			);
		`,
	},
	{
		// Which language the customer used when ordering, so the operator
		// knows what to reply in. Existing orders were all Azerbaijani.
		id: "0014_add_order_locale",
		sql: `
			ALTER TABLE main_story ADD COLUMN locale TEXT NOT NULL DEFAULT 'az';
		`,
	},
}
```

- [ ] **Step 7: Run to verify it passes**

Run: `./scripts/test-backend.sh -run TestLocaleHelpers -v`
Expected: `--- PASS: TestLocaleHelpers`, and the log shows Postgres started and stopped cleanly. Then `cd backend && go vet ./...` prints nothing.

- [ ] **Step 8: Commit**

```bash
git add scripts/test-backend.sh backend/locales.go backend/translations.go backend/translations_test.go backend/migrations.go
git commit -m "feat(backend): language list, translation/order-locale migrations, Postgres test harness

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 2: Product translations — store, handlers, routes

**Files:**
- Modify: `backend/store.go` (`ListProducts`)
- Modify: `backend/translations.go` (replace stubs)
- Modify: `backend/handlers.go` (`productResponse`, `list`)
- Modify: `backend/main.go`
- Test: `backend/translations_test.go`

**Interfaces:**
- Consumes: `newTestEnv`, `newProduct`, `listProducts`, `findByID`, `putTranslation`, `deleteTranslation`, `getTranslations` (Task 1); `isTranslationLocale`, `isSupportedLocale`, `defaultLocale`.
- Produces: `Store.ListProducts(ctx, includeInactive bool, locale string)`; `Store.UpsertProductTranslation(ctx, ProductTranslation) error`; `Store.DeleteProductTranslation(ctx, productID int, locale string) error`; `Store.ListProductTranslations(ctx, productID int) ([]ProductTranslation, error)`; `Store.ListTranslatedLocales(ctx) (map[int][]string, error)`; HTTP: `GET /api/products?lang=`, `GET /api/products/{id}/translations`, `PUT|DELETE /api/products/{id}/translations/{locale}`; JSON field `translatedLocales` (admin only).

- [ ] **Step 1: Write the failing tests**

Append to `backend/translations_test.go`:

```go
const enBody = `{"name":"English name","category":"Digital","duration":"Monthly","unit":"/ month","badge":"Best seller"}`

func TestListLangHidesUntranslatedProducts(t *testing.T) {
	e := newTestEnv(t)
	withEN := e.newProduct(t, "With EN")
	withoutEN := e.newProduct(t, "Without EN")
	if code := e.putTranslation(withEN, "en", enBody); code != http.StatusNoContent {
		t.Fatalf("PUT translation = %d, want 204", code)
	}

	code, en := e.listProducts("?lang=en", false)
	if code != http.StatusOK {
		t.Fatalf("?lang=en = %d, want 200", code)
	}
	p := findByID(en, withEN)
	if p == nil {
		t.Fatal("translated product missing from ?lang=en")
	}
	for field, want := range map[string]string{
		"name": "English name", "category": "Digital", "duration": "Monthly",
		"unit": "/ month", "badge": "Best seller",
		"price": "10", // language-independent fields are untouched
	} {
		if p[field] != want {
			t.Errorf("?lang=en %s = %v, want %q", field, p[field], want)
		}
	}
	if findByID(en, withoutEN) != nil {
		t.Error("untranslated product must not appear in ?lang=en")
	}

	for _, query := range []string{"", "?lang=az"} {
		code, az := e.listProducts(query, false)
		if code != http.StatusOK {
			t.Fatalf("list %q = %d, want 200", query, code)
		}
		for _, id := range []int{withEN, withoutEN} {
			p := findByID(az, id)
			if p == nil {
				t.Fatalf("list %q: product %d missing", query, id)
			}
			if p["category"] != "Kat" {
				t.Errorf("list %q: category = %v, want Azerbaijani base value", query, p["category"])
			}
			if _, leaked := p["translatedLocales"]; leaked {
				t.Errorf("list %q leaked translatedLocales to an anonymous caller", query)
			}
		}
	}

	if code, _ := e.listProducts("?lang=xx", false); code != http.StatusBadRequest {
		t.Errorf("?lang=xx = %d, want 400", code)
	}
}

func TestTranslationWriteValidation(t *testing.T) {
	e := newTestEnv(t)
	id := e.newProduct(t, "Validation")

	cases := []struct {
		name   string
		id     int
		locale string
		body   string
		want   int
	}{
		{"missing name", id, "en", `{"category":"C"}`, http.StatusBadRequest},
		{"missing category", id, "en", `{"name":"N"}`, http.StatusBadRequest},
		{"whitespace name", id, "en", `{"name":"   ","category":"C"}`, http.StatusBadRequest},
		{"base language", id, "az", enBody, http.StatusBadRequest},
		{"unknown language", id, "xx", enBody, http.StatusBadRequest},
		{"invalid json", id, "en", `{`, http.StatusBadRequest},
		{"unknown product", 2147483647, "en", enBody, http.StatusNotFound},
		{"valid", id, "en", enBody, http.StatusNoContent},
	}
	for _, c := range cases {
		if got := e.putTranslation(c.id, c.locale, c.body); got != c.want {
			t.Errorf("%s: PUT = %d, want %d", c.name, got, c.want)
		}
	}

	if code := e.putTranslation(id, "en", `{"name":" Trimmed ","category":" Cat "}`); code != http.StatusNoContent {
		t.Fatalf("second PUT = %d, want 204", code)
	}
	_, rows := e.getTranslations(id)
	if len(rows) != 1 || rows[0]["name"] != "Trimmed" || rows[0]["category"] != "Cat" {
		t.Errorf("upsert should replace and trim; got %v", rows)
	}
}

func TestListAndDeleteTranslation(t *testing.T) {
	e := newTestEnv(t)
	id := e.newProduct(t, "Delete me")

	if code, rows := e.getTranslations(id); code != http.StatusOK || len(rows) != 0 {
		t.Fatalf("empty list = %d %v, want 200 []", code, rows)
	}
	if code := e.putTranslation(id, "en", enBody); code != http.StatusNoContent {
		t.Fatalf("PUT = %d", code)
	}
	code, rows := e.getTranslations(id)
	if code != http.StatusOK || len(rows) != 1 || rows[0]["locale"] != "en" || rows[0]["unit"] != "/ month" {
		t.Fatalf("list = %d %v", code, rows)
	}

	if got := e.deleteTranslation(id, "az"); got != http.StatusBadRequest {
		t.Errorf("DELETE az = %d, want 400", got)
	}
	if got := e.deleteTranslation(id, "en"); got != http.StatusNoContent {
		t.Fatalf("DELETE en = %d, want 204", got)
	}
	_, en := e.listProducts("?lang=en", false)
	if findByID(en, id) != nil {
		t.Error("product must disappear from ?lang=en after its translation is deleted")
	}
}

func TestAdminListShowsTranslatedLocales(t *testing.T) {
	e := newTestEnv(t)
	id := e.newProduct(t, "Coverage")
	_ = e.putTranslation(id, "en", enBody)

	_, admin := e.listProducts("", true)
	p := findByID(admin, id)
	if p == nil {
		t.Fatal("admin list is missing the product")
	}
	got, _ := p["translatedLocales"].([]any)
	if len(got) != 1 || got[0] != "en" {
		t.Errorf("translatedLocales = %v, want [en]", p["translatedLocales"])
	}

	_, anon := e.listProducts("", false)
	if _, leaked := findByID(anon, id)["translatedLocales"]; leaked {
		t.Error("anonymous list must not include translatedLocales")
	}
}
```

- [ ] **Step 2: Run to verify they fail**

Run: `./scripts/test-backend.sh -run 'TestListLang|TestTranslation|TestListAndDelete|TestAdminList' -v`
Expected: FAIL — compile is fine now, but the tests fail: PUT returns 501 (stub), `?lang=en` is ignored.

- [ ] **Step 3: Give `ListProducts` a language argument**

In `backend/store.go`, replace the whole `ListProducts` function (from `func (s *Store) ListProducts(` through its closing `}`) with:

```go
func (s *Store) ListProducts(ctx context.Context, includeInactive bool, locale string) ([]Product, error) {
	var query string
	var args []any
	if locale == "" || locale == defaultLocale {
		query = `
		SELECT id, slug, category, icon, gradient, badge, name, duration, price, currency, unit, is_active, image_url, sort_order, discount_price, discount_active
		FROM products
	`
		if !includeInactive {
			query += ` WHERE is_active = true`
		}
		query += ` ORDER BY sort_order`
	} else {
		// INNER JOIN on purpose: a product with no row for this language
		// drops out entirely — the site never shows a product in a language
		// it isn't translated into. name/category are NOT NULL on the
		// translation row; the optional fields are COALESCEd to '' so the
		// shared Scan below sees the same types as the base query.
		query = `
		SELECT p.id, p.slug, pt.category, p.icon, p.gradient, COALESCE(pt.badge, ''), pt.name, COALESCE(pt.duration, ''), p.price, p.currency, COALESCE(pt.unit, ''), p.is_active, p.image_url, p.sort_order, p.discount_price, p.discount_active
		FROM products p
		JOIN product_translations pt ON pt.product_id = p.id AND pt.locale = $1
	`
		args = append(args, locale)
		if !includeInactive {
			query += ` WHERE p.is_active = true`
		}
		query += ` ORDER BY p.sort_order`
	}

	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var products []Product
	for rows.Next() {
		var p Product
		var badge, imageURL, discountPrice *string
		if err := rows.Scan(&p.ID, &p.Slug, &p.Category, &p.Icon, &p.Gradient, &badge, &p.Name, &p.Duration, &p.Price, &p.Currency, &p.Unit, &p.IsActive, &imageURL, &p.SortOrder, &discountPrice, &p.DiscountActive); err != nil {
			return nil, err
		}
		if badge != nil {
			p.Badge = *badge
		}
		if imageURL != nil {
			p.ImageURL = *imageURL
		}
		p.DiscountPrice = discountPrice
		products = append(products, p)
	}
	return products, rows.Err()
}
```

- [ ] **Step 4: Implement the translation store methods and handlers**

Replace the entire contents of `backend/translations.go` with:

```go
package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"
)

// ProductTranslation is one row of product_translations: a product's text in
// one non-base language.
type ProductTranslation struct {
	ProductID int
	Locale    string
	Name      string
	Category  string
	Duration  string
	Unit      string
	Badge     string
}

func (s *Store) UpsertProductTranslation(ctx context.Context, t ProductTranslation) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO product_translations (product_id, locale, name, category, duration, unit, badge)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		ON CONFLICT (product_id, locale) DO UPDATE
		SET name = EXCLUDED.name, category = EXCLUDED.category,
			duration = EXCLUDED.duration, unit = EXCLUDED.unit, badge = EXCLUDED.badge
	`, t.ProductID, t.Locale, t.Name, t.Category, t.Duration, t.Unit, t.Badge)
	return err
}

func (s *Store) DeleteProductTranslation(ctx context.Context, productID int, locale string) error {
	_, err := s.pool.Exec(ctx,
		`DELETE FROM product_translations WHERE product_id = $1 AND locale = $2`,
		productID, locale)
	return err
}

func (s *Store) ListProductTranslations(ctx context.Context, productID int) ([]ProductTranslation, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT product_id, locale, name, category,
			COALESCE(duration, ''), COALESCE(unit, ''), COALESCE(badge, '')
		FROM product_translations
		WHERE product_id = $1
		ORDER BY locale
	`, productID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []ProductTranslation
	for rows.Next() {
		var t ProductTranslation
		if err := rows.Scan(&t.ProductID, &t.Locale, &t.Name, &t.Category, &t.Duration, &t.Unit, &t.Badge); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

// ListTranslatedLocales maps every product id to the languages it has a
// translation for — one query for the whole admin list instead of one per
// product.
func (s *Store) ListTranslatedLocales(ctx context.Context) (map[int][]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT product_id, locale FROM product_translations ORDER BY locale`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := map[int][]string{}
	for rows.Next() {
		var id int
		var locale string
		if err := rows.Scan(&id, &locale); err != nil {
			return nil, err
		}
		out[id] = append(out[id], locale)
	}
	return out, rows.Err()
}

type translationRequest struct {
	Name     string `json:"name"`
	Category string `json:"category"`
	Duration string `json:"duration"`
	Unit     string `json:"unit"`
	Badge    string `json:"badge"`
}

type translationResponse struct {
	Locale   string `json:"locale"`
	Name     string `json:"name"`
	Category string `json:"category"`
	Duration string `json:"duration"`
	Unit     string `json:"unit"`
	Badge    string `json:"badge"`
}

// upsertTranslation creates or replaces a product's text for one language.
// Every text field is trimmed; name and category must be non-empty because
// they are what makes the product visible in that language.
func (h *productHandlers) upsertTranslation(w http.ResponseWriter, r *http.Request, id int, locale string) {
	if !isTranslationLocale(locale) {
		writeError(w, http.StatusBadRequest, "locale must be a supported language other than the base language.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	var req translationRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return
	}
	t := ProductTranslation{
		ProductID: id,
		Locale:    locale,
		Name:      strings.TrimSpace(req.Name),
		Category:  strings.TrimSpace(req.Category),
		Duration:  strings.TrimSpace(req.Duration),
		Unit:      strings.TrimSpace(req.Unit),
		Badge:     strings.TrimSpace(req.Badge),
	}
	if t.Name == "" || t.Category == "" {
		writeError(w, http.StatusBadRequest, "name and category are required.")
		return
	}

	if err := h.store.UpsertProductTranslation(r.Context(), t); err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23503" { // foreign_key_violation
			writeError(w, http.StatusNotFound, "Product not found.")
			return
		}
		writeError(w, http.StatusInternalServerError, "Could not save translation.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// deleteTranslation removes one language's text; the product then stops
// appearing in that language's listing.
func (h *productHandlers) deleteTranslation(w http.ResponseWriter, r *http.Request, id int, locale string) {
	if !isTranslationLocale(locale) {
		writeError(w, http.StatusBadRequest, "locale must be a supported language other than the base language.")
		return
	}
	if err := h.store.DeleteProductTranslation(r.Context(), id, locale); err != nil {
		writeError(w, http.StatusInternalServerError, "Could not delete translation.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// listTranslations returns every translation of one product; the mobile app
// uses it to pre-fill a language tab.
func (h *productHandlers) listTranslations(w http.ResponseWriter, r *http.Request, id int) {
	rows, err := h.store.ListProductTranslations(r.Context(), id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load translations.")
		return
	}
	out := make([]translationResponse, 0, len(rows))
	for _, t := range rows {
		out = append(out, translationResponse{
			Locale: t.Locale, Name: t.Name, Category: t.Category,
			Duration: t.Duration, Unit: t.Unit, Badge: t.Badge,
		})
	}
	writeJSON(w, http.StatusOK, out)
}
```

- [ ] **Step 5: Teach the list handler about `?lang=` and coverage**

In `backend/handlers.go`, replace this exact text in `productResponse`:

```go
	DiscountPrice  *string `json:"discountPrice"`
	DiscountActive bool    `json:"discountActive"`
}
```

with:

```go
	DiscountPrice  *string `json:"discountPrice"`
	DiscountActive bool    `json:"discountActive"`

	// TranslatedLocales is filled for admin callers only (omitempty drops it
	// otherwise): which non-base languages this product has text for. The
	// mobile app uses it for the coverage dots.
	TranslatedLocales []string `json:"translatedLocales,omitempty"`
}
```

Then replace the whole `func (h *productHandlers) list(` function with:

```go
func (h *productHandlers) list(w http.ResponseWriter, r *http.Request) {
	isAdmin := h.auth.isAdmin(r)

	locale := r.URL.Query().Get("lang")
	if locale == "" {
		locale = defaultLocale
	}
	if !isSupportedLocale(locale) {
		writeError(w, http.StatusBadRequest, "Unsupported language.")
		return
	}

	products, err := h.store.ListProducts(r.Context(), isAdmin, locale)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load products.")
		return
	}

	var translated map[int][]string
	if isAdmin {
		translated, err = h.store.ListTranslatedLocales(r.Context())
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Could not load products.")
			return
		}
	}

	out := make([]productResponse, 0, len(products))
	for _, p := range products {
		resp := productResponse{
			ID:       p.ID,
			Slug:     p.Slug,
			Category: p.Category,
			Icon:     p.Icon,
			Gradient: p.Gradient,
			Badge:    p.Badge,
			Name:     p.Name,
			Duration: p.Duration,
			Price:    p.Price,
			Currency: p.Currency,
			Unit:     p.Unit,
			IsActive: p.IsActive,
			ImageURL: p.ImageURL,

			DiscountPrice:  p.DiscountPrice,
			DiscountActive: p.DiscountActive,
		}
		if isAdmin {
			sortOrder := p.SortOrder
			resp.SortOrder = &sortOrder
			resp.TranslatedLocales = translated[p.ID]
		}
		out = append(out, resp)
	}

	writeJSON(w, http.StatusOK, out)
}
```

- [ ] **Step 6: Register the routes**

In `backend/main.go`, replace this exact line:

```go
	log.Printf("myteslahubs-backend listening on 127.0.0.1:%s", cfg.Port)
```

with:

```go
	mux.HandleFunc("/api/products/{id}/translations", withCORS(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
			return
		}
		id, err := strconv.Atoi(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid product id.")
			return
		}
		adminAuth.require(func(w http.ResponseWriter, r *http.Request) {
			productH.listTranslations(w, r, id)
		})(w, r)
	}))
	mux.HandleFunc("/api/products/{id}/translations/{locale}", withCORS(func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.Atoi(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid product id.")
			return
		}
		locale := r.PathValue("locale")
		switch r.Method {
		case http.MethodPut:
			adminAuth.require(func(w http.ResponseWriter, r *http.Request) {
				productH.upsertTranslation(w, r, id, locale)
			})(w, r)
		case http.MethodDelete:
			adminAuth.require(func(w http.ResponseWriter, r *http.Request) {
				productH.deleteTranslation(w, r, id, locale)
			})(w, r)
		default:
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
		}
	}))

	log.Printf("myteslahubs-backend listening on 127.0.0.1:%s", cfg.Port)
```

- [ ] **Step 7: Run to verify they pass**

Run: `./scripts/test-backend.sh -v`
Expected: `PASS` for `TestLocaleHelpers`, `TestListLangHidesUntranslatedProducts`, `TestTranslationWriteValidation`, `TestListAndDeleteTranslation`, `TestAdminListShowsTranslatedLocales`. Then `cd backend && gofmt -l . && go vet ./...` prints nothing.

- [ ] **Step 8: Commit**

```bash
git add backend/store.go backend/translations.go backend/handlers.go backend/main.go backend/translations_test.go
git commit -m "feat(backend): product translations and ?lang= product listing

GET /api/products?lang=en inner-joins product_translations, so a product
without an English row is absent (no Azerbaijani fallback). Admin-only
endpoints manage translations; the admin list carries translatedLocales.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 3: Order language

**Files:**
- Modify: `backend/store.go`
- Modify: `backend/handlers.go`
- Test: `backend/translations_test.go`

**Interfaces:**
- Consumes: `newTestEnv`, `defaultLocale`, `isSupportedLocale` (Tasks 1–2).
- Produces: `Order.Locale`, `OrderRecord.Locale` (string, `"az"` when unset); `POST /api/orders` accepts optional `locale` (400 if unsupported); `GET /api/orders` items carry `"locale"`.

- [ ] **Step 1: Write the failing test**

Append to `backend/translations_test.go`:

```go
func TestOrderLocale(t *testing.T) {
	e := newTestEnv(t)

	post := func(body string) (int, map[string]any) {
		req := httptest.NewRequest(http.MethodPost, "/api/orders", strings.NewReader(body))
		rec := httptest.NewRecorder()
		e.orders.create(rec, req)
		var out map[string]any
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		return rec.Code, out
	}
	cleanup := func(out map[string]any) {
		if id, ok := out["id"].(float64); ok {
			t.Cleanup(func() { _ = e.store.DeleteOrder(e.ctx, int(id)) })
		}
	}

	if code, _ := post(`{"name":"A","contact":"c","locale":"zz"}`); code != http.StatusBadRequest {
		t.Errorf("unsupported locale = %d, want 400", code)
	}

	codeEN, en := post(`{"name":"English customer","contact":"c","locale":"en"}`)
	cleanup(en)
	codeAZ, az := post(`{"name":"Default customer","contact":"c"}`)
	cleanup(az)
	if codeEN != http.StatusCreated || codeAZ != http.StatusCreated {
		t.Fatalf("create = %d / %d, want 201 / 201", codeEN, codeAZ)
	}

	orders, err := e.store.ListOrders(e.ctx)
	if err != nil {
		t.Fatalf("ListOrders: %v", err)
	}
	locales := map[int]string{}
	for _, o := range orders {
		locales[o.ID] = o.Locale
	}
	if got := locales[int(en["id"].(float64))]; got != "en" {
		t.Errorf("English order locale = %q, want en", got)
	}
	if got := locales[int(az["id"].(float64))]; got != "az" {
		t.Errorf("order without locale = %q, want az", got)
	}
}
```

- [ ] **Step 2: Run to verify it fails**

Run: `./scripts/test-backend.sh -run TestOrderLocale -v`
Expected: FAIL to compile — `o.Locale undefined (type OrderRecord has no field Locale)`.

- [ ] **Step 3: Store: carry the locale**

In `backend/store.go`:

1. In `type Order struct`, replace this exact text:

```go
	ProductCategory string
	ProductDuration string
}

// Station is one row
```

with:

```go
	ProductCategory string
	ProductDuration string
	Locale          string // "" is stored as the default language
}

// Station is one row
```

2. Replace the whole `CreateOrder` function with:

```go
func (s *Store) CreateOrder(ctx context.Context, o Order) (id int, orderNumber int, err error) {
	locale := o.Locale
	if locale == "" {
		locale = defaultLocale
	}
	err = s.pool.QueryRow(ctx, `
		INSERT INTO main_story (category, name, contact, message, product_name, address, lat, lng, photo, product_price, product_category, product_duration, order_number, locale)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, nextval('order_number_seq'), $13)
		RETURNING id, order_number
	`, o.Category, o.Name, o.Contact, o.Message, o.ProductName, o.Address, o.Lat, o.Lng, o.Photo, o.ProductPrice, o.ProductCategory, o.ProductDuration, locale).Scan(&id, &orderNumber)
	return id, orderNumber, err
}
```

3. In `type OrderRecord struct`, replace `	CreatedAt       time.Time\n}` with:

```go
	CreatedAt       time.Time
	Locale          string
}
```

4. In `ListOrders`, replace `product_price, product_category, product_duration, created_at\n` (the second line of the SELECT) with `product_price, product_category, product_duration, created_at, locale\n`, and replace `&productPrice, &productCategory, &productDuration, &o.CreatedAt); err != nil {` with `&productPrice, &productCategory, &productDuration, &o.CreatedAt, &o.Locale); err != nil {`.

- [ ] **Step 4: Handlers: accept, validate, return it**

In `backend/handlers.go`:

1. In `createOrderRequest`, replace `	ProductDuration string   `json:"productDuration"`\n}` with:

```go
	ProductDuration string   `json:"productDuration"`
	Locale          string   `json:"locale"`
}
```

2. In `create`, replace:

```go
	if !validOrderCategories[req.Category] {
		writeError(w, http.StatusBadRequest, "Unknown category.")
		return
	}
```

with:

```go
	if !validOrderCategories[req.Category] {
		writeError(w, http.StatusBadRequest, "Unknown category.")
		return
	}
	if req.Locale == "" {
		req.Locale = defaultLocale
	}
	if !isSupportedLocale(req.Locale) {
		writeError(w, http.StatusBadRequest, "Unsupported language.")
		return
	}
```

3. In the `Order{...}` literal inside `create`, replace `		ProductDuration: req.ProductDuration,\n	})` with:

```go
		ProductDuration: req.ProductDuration,
		Locale:          req.Locale,
	})
```

4. In `orderResponse`, replace `	CreatedAt       string   `json:"createdAt"`` with:

```go
	CreatedAt       string   `json:"createdAt"`
	Locale          string   `json:"locale"`
```

and in `list`, replace `			CreatedAt:       o.CreatedAt.Format(time.RFC3339),` with:

```go
			CreatedAt:       o.CreatedAt.Format(time.RFC3339),
			Locale:          o.Locale,
```

- [ ] **Step 5: Run to verify everything passes**

Run: `./scripts/test-backend.sh -v`
Expected: all tests `PASS`, including `TestOrderLocale`. Then `cd backend && gofmt -l . && go vet ./...` prints nothing.

- [ ] **Step 6: Commit**

```bash
git add backend/store.go backend/handlers.go backend/translations_test.go
git commit -m "feat(backend): record the language each order was placed in

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 4: Mobile admin — language tabs and translation editor

**Files:**
- Create: `mobile-admin/src/locales.js`, `mobile-admin/src/LocaleTabs.js`, `mobile-admin/src/TranslationEditor.js`
- Modify: `mobile-admin/src/ProductsScreen.js`
- Modify: `mobile-admin/src/OrdersScreen.js`

**Interfaces:**
- Consumes: `GET /api/products` (`translatedLocales` per item), `GET /api/products/{id}/translations`, `PUT|DELETE /api/products/{id}/translations/{locale}`; order items carry `locale`; `authFetch(url, options)` from `./auth`.
- Produces: `LOCALES`, `DEFAULT_LOCALE`, `TRANSLATION_LOCALES` (`locales.js`); `<LocaleTabs product active onChange />`; `<TranslationEditor product locale label onChanged={(locale, present) => void} />`.

- [ ] **Step 1: The language list**

Create `mobile-admin/src/locales.js`:

```js
// The one list of languages the app offers. 'az' is the base language (the
// existing product editor); every other entry gets a translation tab.
// Keep in sync with backend/locales.go.
export const DEFAULT_LOCALE = 'az';

export const LOCALES = [
  {code: 'az', label: 'AZ'},
  {code: 'en', label: 'EN'},
];

export const TRANSLATION_LOCALES = LOCALES.filter(l => l.code !== DEFAULT_LOCALE);
```

- [ ] **Step 2: The tab strip**

Create `mobile-admin/src/LocaleTabs.js`:

```js
import React from 'react';
import {View, Text, TouchableOpacity, StyleSheet} from 'react-native';
import {LOCALES, DEFAULT_LOCALE} from './locales';

// One tab per language. A green dot means the product has text in that
// language; a grey dot means it is currently hidden there (the site never
// shows a product in a language it isn't translated into). AZ is the base
// and always present.
export default function LocaleTabs({product, active, onChange}) {
  const translated = product.translatedLocales || [];
  return (
    <View style={styles.row}>
      {LOCALES.map(({code, label}) => {
        const present = code === DEFAULT_LOCALE || translated.includes(code);
        const isActive = active === code;
        return (
          <TouchableOpacity
            key={code}
            style={[styles.tab, isActive && styles.tabActive]}
            onPress={() => onChange(code)}>
            <View style={[styles.dot, present && styles.dotOn]} />
            <Text style={[styles.text, isActive && styles.textActive]}>{label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {flexDirection: 'row', gap: 6, marginBottom: 10},
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e7e8ec',
    backgroundColor: '#fff',
  },
  tabActive: {backgroundColor: '#0f1115', borderColor: '#0f1115'},
  dot: {width: 7, height: 7, borderRadius: 4, backgroundColor: '#c9ccd3'},
  dotOn: {backgroundColor: '#1a7f3c'},
  text: {fontSize: 11, fontWeight: '700', color: '#0f1115'},
  textActive: {color: '#fff'},
});
```

- [ ] **Step 2b: The translation editor**

Create `mobile-admin/src/TranslationEditor.js`:

```js
import React, {useEffect, useState} from 'react';
import {View, Text, TextInput, TouchableOpacity, Alert, StyleSheet} from 'react-native';
import {authFetch} from './auth';

const BASE_URL = 'https://myteslahubs.com/api/products';
const EMPTY = {name: '', category: '', duration: '', unit: '', badge: ''};

const FIELDS = [
  {key: 'name', label: 'Ad *'},
  {key: 'category', label: 'Kateqoriya *'},
  {key: 'duration', label: 'Təsvir / Müddət'},
  {key: 'unit', label: 'Vahid (məs. / month)'},
  {key: 'badge', label: 'Nişan'},
];

// Edits one product's text in one non-base language. Ad and Kateqoriya are
// required: without them the product stays hidden on the site in that
// language.
export default function TranslationEditor({product, locale, label, onChanged}) {
  const [form, setForm] = useState(EMPTY);
  const [exists, setExists] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    authFetch(`${BASE_URL}/${product.id}/translations`)
      .then(response => {
        if (!response.ok) throw new Error('bad response');
        return response.json();
      })
      .then(rows => {
        if (cancelled) return;
        const row = (rows || []).find(r => r.locale === locale);
        setExists(!!row);
        setForm(
          row
            ? {
                name: row.name,
                category: row.category,
                duration: row.duration || '',
                unit: row.unit || '',
                badge: row.badge || '',
              }
            : EMPTY,
        );
      })
      .catch(() => {
        if (!cancelled) Alert.alert('Xəta', 'Tərcümə yüklənmədi.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [product.id, locale]);

  async function handleSave() {
    if (!form.name.trim() || !form.category.trim()) {
      Alert.alert('Xəta', 'Ad və kateqoriya mütləqdir.');
      return;
    }
    setSaving(true);
    try {
      const response = await authFetch(`${BASE_URL}/${product.id}/translations/${locale}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(form),
      });
      if (!response.ok) throw new Error('bad response');
      setExists(true);
      onChanged(locale, true);
    } catch {
      Alert.alert('Xəta', 'Tərcümə saxlanmadı. Yenidən cəhd edin.');
    } finally {
      setSaving(false);
    }
  }

  function handleRemove() {
    Alert.alert('Tərcüməni sil', `${label} tərcüməsi silinsin? Məhsul bu dildə saytda görünməyəcək.`, [
      {text: 'Ləğv et', style: 'cancel'},
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          try {
            const response = await authFetch(`${BASE_URL}/${product.id}/translations/${locale}`, {
              method: 'DELETE',
            });
            if (!response.ok) throw new Error('bad response');
            setExists(false);
            setForm(EMPTY);
            onChanged(locale, false);
          } catch {
            Alert.alert('Xəta', 'Tərcümə silinmədi. Yenidən cəhd edin.');
          }
        },
      },
    ]);
  }

  if (loading) {
    return <Text style={styles.hint}>Yüklənir...</Text>;
  }

  return (
    <View>
      <Text style={styles.hint}>
        {exists
          ? `${label} tərcüməsi mövcuddur.`
          : `${label} tərcüməsi yoxdur — məhsul bu dildə saytda görünmür.`}
      </Text>
      {FIELDS.map(({key, label: fieldLabel}) => (
        <View key={key}>
          <Text style={styles.fieldLabel}>{fieldLabel}</Text>
          <TextInput
            style={styles.input}
            value={form[key]}
            autoCapitalize="none"
            onChangeText={text => setForm(prev => ({...prev, [key]: text}))}
          />
        </View>
      ))}
      <View style={styles.actions}>
        <TouchableOpacity style={styles.saveButton} disabled={saving} onPress={handleSave}>
          <Text style={styles.saveText}>{saving ? '...' : 'Saxla'}</Text>
        </TouchableOpacity>
        {exists ? (
          <TouchableOpacity style={styles.removeButton} onPress={handleRemove}>
            <Text style={styles.removeText}>Bu dildən sil</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hint: {fontSize: 12, color: '#5b6270', marginBottom: 10},
  fieldLabel: {fontSize: 11, fontWeight: '600', color: '#5b6270', marginBottom: 4},
  input: {
    borderWidth: 1,
    borderColor: '#e7e8ec',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 15,
    color: '#0f1115',
    backgroundColor: '#fff',
    marginBottom: 8,
  },
  actions: {flexDirection: 'row', gap: 8, marginTop: 4},
  saveButton: {
    flex: 1,
    backgroundColor: '#0f1115',
    borderRadius: 6,
    paddingVertical: 10,
    alignItems: 'center',
  },
  saveText: {color: '#fff', fontWeight: '600', fontSize: 13},
  removeButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#a11c1c',
    borderRadius: 6,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  removeText: {color: '#a11c1c', fontWeight: '600', fontSize: 13},
});
```

- [ ] **Step 3: Wire the tabs into `ProductsScreen.js`**

All edits below are in `mobile-admin/src/ProductsScreen.js`.

1. Replace `import {authFetch} from './auth';` with:

```js
import {authFetch} from './auth';
import LocaleTabs from './LocaleTabs';
import TranslationEditor from './TranslationEditor';
import {LOCALES, DEFAULT_LOCALE} from './locales';
```

2. Replace `  const [expandedIds, setExpandedIds] = useState(() => new Set());\n` with:

```js
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [activeLocales, setActiveLocales] = useState({});

  // Keeps the coverage dots current after a translation is saved or removed
  // without reloading the whole list.
  function handleTranslationChanged(productId, locale, present) {
    setProducts(prev =>
      prev.map(p => {
        if (p.id !== productId) return p;
        const rest = (p.translatedLocales || []).filter(l => l !== locale);
        return {...p, translatedLocales: present ? [...rest, locale] : rest};
      }),
    );
  }
```

3. Replace `            const isExpanded = expandedIds.has(item.id);\n` with:

```js
            const isExpanded = expandedIds.has(item.id);
            const activeLocale = activeLocales[item.id] || DEFAULT_LOCALE;
```

4. Replace this exact text (the start of the expanded section):

```js
                {isExpanded ? (
                  <>
                <Text style={styles.cardCategory}>{item.category}</Text>
```

with:

```js
                {isExpanded ? (
                  <>
                <LocaleTabs
                  product={item}
                  active={activeLocale}
                  onChange={code => setActiveLocales(prev => ({...prev, [item.id]: code}))}
                />
                {activeLocale !== DEFAULT_LOCALE ? (
                  <TranslationEditor
                    key={`${item.id}-${activeLocale}`}
                    product={item}
                    locale={activeLocale}
                    label={LOCALES.find(l => l.code === activeLocale)?.label}
                    onChanged={handleTranslationChanged}
                  />
                ) : (
                  <>
                <Text style={styles.cardCategory}>{item.category}</Text>
```

5. Replace this exact text (the end of the expanded section):

```js
                    <Text style={styles.deleteButtonText}>Həmişəlik Sil</Text>
                  </TouchableOpacity>
                </View>
                  </>
                ) : null}
```

with:

```js
                    <Text style={styles.deleteButtonText}>Həmişəlik Sil</Text>
                  </TouchableOpacity>
                </View>
                  </>
                )}
                  </>
                ) : null}
```

- [ ] **Step 4: The `EN` badge on orders**

In `mobile-admin/src/OrdersScreen.js`:

1. Replace `                  <Text style={styles.cardName}>{item.name}</Text>` with:

```js
                  <Text style={styles.cardName}>{item.name}</Text>
                  {item.locale && item.locale !== 'az' ? (
                    <Text style={styles.localeBadge}>{item.locale.toUpperCase()}</Text>
                  ) : null}
```

2. Replace `  cardNumber: {` with:

```js
  localeBadge: {
    marginLeft: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    overflow: 'hidden',
    fontSize: 10,
    fontWeight: '700',
    color: '#fff',
    backgroundColor: '#0f1115',
  },
  cardNumber: {
```

- [ ] **Step 5: Check syntax and types**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin
node -e "
const babel=require('@babel/core');
for (const f of ['src/locales.js','src/LocaleTabs.js','src/TranslationEditor.js','src/ProductsScreen.js','src/OrdersScreen.js']) {
  babel.transformFileSync(f,{configFile:'./babel.config.js'}); console.log(f,'OK');
}"
npx tsc --noEmit && echo TSC_OK
```
Expected: five `OK` lines and `TSC_OK`.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add mobile-admin/src/locales.js mobile-admin/src/LocaleTabs.js mobile-admin/src/TranslationEditor.js mobile-admin/src/ProductsScreen.js mobile-admin/src/OrdersScreen.js
git commit -m "feat(mobile-admin): per-language product text and order language badge

Each product's expanded card gets a tab per language (generated from
src/locales.js). Non-base tabs edit name, category, description, unit and
badge, with coverage dots showing which languages have text. Orders placed
in a non-Azerbaijani language show a small language badge.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 5: Ship — merge, deploy backend, verify live, deploy mobile

**Files:** none (rollout).

- [ ] **Step 1: Final backend run and merge**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
./scripts/test-backend.sh -v            # all PASS
git checkout main && git merge --ff-only feature/multilanguage-backend-admin
git branch -d feature/multilanguage-backend-admin
```
Expected: fast-forward merge, branch deleted. (`scripts/deploy.sh` refuses to run off `main`.)

- [ ] **Step 2: Deploy the backend**

```bash
./scripts/deploy.sh backend
```
Expected: `Backend: health check` prints `OK  .../api/products -> 200`. The journal excerpt shows `applied migration: 0012_add_order_number`, `0013_create_product_translations`, `0014_add_order_locale` (0012 is included if it was not deployed yet). On failure the script rolls back to the previous binary by itself.

- [ ] **Step 3: Verify the live API**

```bash
export ADMIN_PASSWORD='<the admin password>'
TOKEN=$(curl -s -X POST https://identity.myteslahubs.com/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d "{\"identifier\":\"admin\",\"password\":\"$ADMIN_PASSWORD\"}" | python3 -c "import json,sys; print(json.load(sys.stdin)['data']['token'])")

echo "--- baseline: en list is empty, default list unchanged ---"
curl -s 'https://myteslahubs.com/api/products?lang=en' | python3 -c "import json,sys; print('en products:', len(json.load(sys.stdin)))"
curl -s 'https://myteslahubs.com/api/products' | python3 -c "import json,sys; d=json.load(sys.stdin); print('az products:', len(d), '| translatedLocales leaked:', any('translatedLocales' in p for p in d))"
curl -s -o /dev/null -w 'lang=xx -> %{http_code}\n' 'https://myteslahubs.com/api/products?lang=xx'

echo "--- add an English translation to product 16 ---"
curl -s -o /dev/null -w 'PUT -> %{http_code}\n' -X PUT https://myteslahubs.com/api/products/16/translations/en \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"Tesla NFC Card","category":"Tesla Accessories","duration":"Tesla key card","unit":"","badge":"Tesla Accessories"}'
curl -s 'https://myteslahubs.com/api/products?lang=en' | python3 -c "import json,sys; d=json.load(sys.stdin); print('en products:', [(p['id'],p['name'],p['category']) for p in d])"
curl -s https://myteslahubs.com/api/products -H "Authorization: Bearer $TOKEN" | python3 -c "import json,sys; d=json.load(sys.stdin); print('admin translatedLocales for 16:', next(p for p in d if p['id']==16).get('translatedLocales'))"

echo "--- remove it again ---"
curl -s -o /dev/null -w 'DELETE -> %{http_code}\n' -X DELETE https://myteslahubs.com/api/products/16/translations/en -H "Authorization: Bearer $TOKEN"
curl -s 'https://myteslahubs.com/api/products?lang=en' | python3 -c "import json,sys; print('en products:', len(json.load(sys.stdin)))"
```
Expected: baseline `en products: 0`, `az products: 13` (or the current count), `translatedLocales leaked: False`, `lang=xx -> 400`; `PUT -> 204`; the English list contains only product 16 with the English text; admin `translatedLocales` is `['en']`; `DELETE -> 204`; final `en products: 0`. Unset the password afterwards: `unset ADMIN_PASSWORD`.

- [ ] **Step 3b: Verify an order carries its language (creates one test order, deletes it)**

```bash
ORDER=$(curl -s -X POST https://myteslahubs.com/api/orders -H 'Content-Type: application/json' \
  -d '{"name":"Locale check","contact":"+994 50 000 00 00","locale":"en"}')
echo "$ORDER"
curl -s https://myteslahubs.com/api/orders -H "Authorization: Bearer $TOKEN" | python3 -c "import json,sys; o=json.load(sys.stdin)[0]; print('newest order locale:', o['locale'], '| number:', o['orderNumber'])"
ORDER_ID=$(echo "$ORDER" | python3 -c "import json,sys; print(json.load(sys.stdin)['id'])")
curl -s -o /dev/null -w 'cleanup DELETE -> %{http_code}\n' -X DELETE "https://myteslahubs.com/api/orders/$ORDER_ID" -H "Authorization: Bearer $TOKEN"
```
Expected: the create response includes `orderNumber`; the newest order shows `locale: en`; cleanup returns `204`. (Run this in the same shell as Step 3 so `$TOKEN` is still set.)

- [ ] **Step 4: Deploy the mobile app**

```bash
./scripts/deploy.sh mobile     # phone unlocked and connected; Release build, no Metro needed
```
Expected: `success Installed the app on the device.` and `success Successfully launched the app`.

- [ ] **Step 5: Manual check on the phone (the owner)**

Open the app -> Məhsullar -> expand a product. Confirm: an `AZ`/`EN` tab strip appears, `AZ` is the existing editor, `EN` shows the five fields with the "tərcüməsi yoxdur" hint, saving Ad + Kateqoriya turns the `EN` dot green and shows "mövcuddur", and "Bu dildən sil" turns it grey again. Open Sifarişlər and confirm existing orders show no language badge.

- [ ] **Step 6: Nothing to commit**

The rollout adds no files. Push `main` if wanted: `git push`.

---

## Self-Review Notes

**Spec coverage (Plan 1 scope = spec §1, §4, §5, §6):**
- §1 language list: `locales.go` (Task 1), `mobile-admin/src/locales.js` (Task 4). The site's `app/locales.js` belongs to Plan 2.
- §4 table with `duration`, `unit`, `badge`: migration 0013 (Task 1). `?lang=` inner join, hide-if-untranslated, `az`/absent unchanged, unsupported -> 400, admin GET/PUT/DELETE, `az`/unknown -> 400, name+category required: Task 2 and its tests.
- §5 tabs from `LOCALES`, AZ editor unchanged, five fields, save/remove, green/grey dot: Task 4. The `translatedLocales` admin-only field is an implementation detail added so the dots need no per-product requests.
- §6 `main_story.locale` + validation + `EN` badge: migration 0014 and Task 3, Task 4 step 4. The form sending the page language is Plan 2.
- Verification list items for the API and deploy order: Task 2/3 tests and Task 5.

**Not in this plan (Plan 2):** routing/`[locale]`, messages JSON and the parity check, `LocaleLink`, switcher, `hreflang`/metadata, `/en/magaza` and its empty state, sending `locale` from the order form.

**Type/name consistency:** `isSupportedLocale`, `isTranslationLocale`, `defaultLocale` (Task 1) are used in Tasks 2–3; `ProductTranslation` fields (`ProductID, Locale, Name, Category, Duration, Unit, Badge`) match the store methods and the handler; `translationResponse` JSON keys (`locale,name,category,duration,unit,badge`) match `TranslationEditor`'s reads; `translatedLocales` matches between `productResponse`, the test, and `LocaleTabs`; `Order.Locale`/`OrderRecord.Locale` match the JSON key `locale` read by `OrdersScreen`.
