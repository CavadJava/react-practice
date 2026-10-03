# MyTeslaHubs Blog — Phase 1 (Backend) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add admin-managed blog categories, subcategories and per-language posts to the existing `myteslahubs-backend`
Go service, as a self-contained set of files that can later be lifted into a separate service.

**Architecture:** New files only (`blog.go`, `blog_test.go`), new migrations `0028`–`0033`, new tables
(`blog_categories`, `blog_category_translations`, `blog_subcategories`, `blog_subcategory_translations`, `blog_posts`,
`blog_post_translations`), all routed under `/api/blog/*` and wired into `main.go`'s existing mux. Reuses the existing
`AdminAuth`, `S3Client` (optional, for cover images), `writeJSON`/`writeError`, and the `isSupportedLocale` /
`isTranslationLocale` locale helpers. No site or mobile-admin changes in this phase — this is backend-only, verified
with `go test` and manual `curl`.

**Tech Stack:** Go (standard library `net/http`, `http.ServeMux` path patterns), pgx v5 (Postgres), the project's
existing migration runner (`migrations.go`).

## Global Constraints

- Supported locales: `az` (base/default), `en`, `ru`, `uk`, `es`, `pl`, `fr` — from `supportedLocales` in `locales.go`.
  `isTranslationLocale(locale)` is true for every locale except `az`.
- Money/text conventions aside, this feature has no prices — skip those patterns entirely.
- Every admin-only write goes through `h.auth.require(...)` (see `cargo.go` for the exact pattern); every public read
  has no auth requirement but may behave differently for an admin caller (`h.auth.isAdmin(r)`).
- A post is publicly visible only when `is_published = true` **and** it has a translation row for the requested
  locale with non-empty `title` and `body_markdown`.
- A category/subcategory **name** missing in the requested locale falls back to its `az` name (never to the slug,
  unless `az` itself has no name either — then the slug is the last resort). This fallback is resolved by the backend
  and returned pre-resolved; callers (site, phone app) never compute it themselves.
- Deleting a category that still has subcategories, or a subcategory that still has posts, is refused with `400`.
- A subcategory's `category_id` must match the category_id used when attaching it to a post; mismatches are `400`.
- Slugs (`blog_posts.slug`, `blog_categories.slug`, `blog_subcategories.slug`) are lowercase `[a-z0-9-]`, 3–80 chars for
  posts and 2–60 chars for categories/subcategories; a subcategory's slug must be unique only within its own category
  (not globally).
- Every new Go file passes `gofmt -l` (no output) and `go vet ./...`.
- All backend tests run via `./scripts/test-backend.sh` (throwaway Postgres on port 55433 by default); skip reasons
  print "TEST_DATABASE_URL not set" if that script wasn't used — a run must show `PASS`, not `SKIP`.

---

### Task 1: Category and subcategory migrations, store methods and model types

**Files:**
- Modify: `backend/migrations.go` (append 4 migrations after the existing last entry)
- Create: `backend/blog.go` (category/subcategory types, store methods — post-related code comes in Task 3)
- Test: `backend/blog_test.go` (new file)

**Interfaces:**
- Consumes: `Store` type and `s.pool` field from `store.go` (same pattern as every other `*Store` method in the
  codebase, e.g. `cargo.go`'s `func (s *Store) ListCargoCompanies(...)`); `newTestEnv(t)` / `testEnv` from
  `translations_test.go` and `customer_test.go` for integration tests; `pgx.ErrNoRows` from `github.com/jackc/pgx/v5`.
- Produces: Go types `BlogCategory{ID int, Slug string, SortOrder int}`, `BlogSubcategory{ID int, CategoryID int, Slug
  string, SortOrder int}`, plus their store methods below — Task 2 (HTTP layer) and Task 3 (posts) both call these:
  - `func (s *Store) CreateBlogCategory(ctx context.Context, slug string) (BlogCategory, error)`
  - `func (s *Store) ListBlogCategories(ctx context.Context) ([]BlogCategory, error)` (ordered by `sort_order, id`)
  - `func (s *Store) GetBlogCategory(ctx context.Context, id int) (BlogCategory, error)` (returns `pgx.ErrNoRows` if missing)
  - `func (s *Store) UpdateBlogCategory(ctx context.Context, id int, slug string, sortOrder int) (BlogCategory, error)`
  - `func (s *Store) DeleteBlogCategory(ctx context.Context, id int) error` (returns a sentinel `ErrBlogCategoryInUse`
    if any subcategory references it — see below — or `pgx.ErrNoRows` if the id doesn't exist)
  - `func (s *Store) UpsertBlogCategoryTranslation(ctx context.Context, categoryID int, locale, name string) error`
  - `func (s *Store) DeleteBlogCategoryTranslation(ctx context.Context, categoryID int, locale string) error`
  - `func (s *Store) ListBlogCategoryTranslations(ctx context.Context, categoryID int) (map[string]string, error)`
    (locale -> name, for one category)
  - `func (s *Store) ListAllBlogCategoryTranslations(ctx context.Context) (map[int]map[string]string, error)`
    (categoryID -> locale -> name, one query for the whole list)
  - The same eight shapes for subcategories: `BlogSubcategory`, `CreateBlogSubcategory(ctx, categoryID int, slug
    string)`, `ListBlogSubcategories(ctx, categoryID int)` (nil categoryID filter means "all"), `GetBlogSubcategory`,
    `UpdateBlogSubcategory(ctx, id int, slug string, sortOrder int)`, `DeleteBlogSubcategory` (sentinel
    `ErrBlogSubcategoryInUse` if posts reference it), `UpsertBlogSubcategoryTranslation`,
    `DeleteBlogSubcategoryTranslation`, `ListBlogSubcategoryTranslations`, `ListAllBlogSubcategoryTranslations`.
  - Two package-level sentinel errors: `var ErrBlogCategoryInUse = errors.New("blog category has subcategories")` and
    `var ErrBlogSubcategoryInUse = errors.New("blog subcategory has posts")`.

- [ ] **Step 1: Add the four migrations**

Open `backend/migrations.go`. Find the last entry in the migrations slice (currently ends with `0027_product_mobile_service`
— confirm by running `grep -n '"0027' backend/migrations.go`; if the number differs, use the real last id and continue
numbering from there). Insert these four new entries immediately before the closing `}` of the migrations slice:

```go
	{
		// Admin-managed blog categories (not a fixed list): each one has a
		// slug for URLs/filters and a name per language (next migration).
		id: "0028_blog_categories",
		sql: `
			CREATE TABLE IF NOT EXISTS blog_categories (
				id SERIAL PRIMARY KEY,
				slug TEXT UNIQUE NOT NULL,
				sort_order INT NOT NULL DEFAULT 0,
				created_at TIMESTAMPTZ NOT NULL DEFAULT now()
			);
		`,
	},
	{
		id: "0029_blog_category_translations",
		sql: `
			CREATE TABLE IF NOT EXISTS blog_category_translations (
				id SERIAL PRIMARY KEY,
				category_id INT NOT NULL REFERENCES blog_categories(id) ON DELETE CASCADE,
				locale TEXT NOT NULL,
				name TEXT NOT NULL,
				UNIQUE (category_id, locale)
			);
		`,
	},
	{
		// A subcategory belongs to exactly one category; its slug only has
		// to be unique within that category, not globally.
		id: "0030_blog_subcategories",
		sql: `
			CREATE TABLE IF NOT EXISTS blog_subcategories (
				id SERIAL PRIMARY KEY,
				category_id INT NOT NULL REFERENCES blog_categories(id) ON DELETE CASCADE,
				slug TEXT NOT NULL,
				sort_order INT NOT NULL DEFAULT 0,
				created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
				UNIQUE (category_id, slug)
			);
		`,
	},
	{
		id: "0031_blog_subcategory_translations",
		sql: `
			CREATE TABLE IF NOT EXISTS blog_subcategory_translations (
				id SERIAL PRIMARY KEY,
				subcategory_id INT NOT NULL REFERENCES blog_subcategories(id) ON DELETE CASCADE,
				locale TEXT NOT NULL,
				name TEXT NOT NULL,
				UNIQUE (subcategory_id, locale)
			);
		`,
	},
```

Leave the file's closing `}` and everything after it (the `runMigrations` function) untouched.

- [ ] **Step 2: Run `go build` to confirm the migrations compile and apply**

```bash
cd backend && gofmt -l migrations.go && go build ./...
```
Expected: `gofmt -l` prints nothing (already formatted); `go build` succeeds.

- [ ] **Step 3: Write `blog.go` with the category/subcategory types and store methods**

Create `backend/blog.go`:

```go
package main

import (
	"context"
	"errors"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5"
)

// ErrBlogCategoryInUse/ErrBlogSubcategoryInUse are returned by the Delete*
// store methods below when the row still has children (subcategories, or
// posts) — the caller (blog.go's HTTP layer) turns this into a 400 instead
// of letting a foreign-key violation bubble up as a 500.
var (
	ErrBlogCategoryInUse    = errors.New("blog category has subcategories")
	ErrBlogSubcategoryInUse = errors.New("blog subcategory has posts")
)

var blogSlugPattern = regexp.MustCompile(`^[a-z0-9-]+$`)

// BlogCategory is an admin-created grouping for blog posts (e.g. "Baxım və
// Qulluq"). Its display name is per-language, stored in
// blog_category_translations; Slug is the stable, language-independent id
// used in URLs and filters.
type BlogCategory struct {
	ID        int
	Slug      string
	SortOrder int
}

// BlogSubcategory belongs to exactly one BlogCategory. Its Slug only has to
// be unique within that category (enforced by the UNIQUE(category_id, slug)
// constraint), not globally.
type BlogSubcategory struct {
	ID         int
	CategoryID int
	Slug       string
	SortOrder  int
}

// ---- categories ----

func (s *Store) CreateBlogCategory(ctx context.Context, slug string) (BlogCategory, error) {
	var c BlogCategory
	err := s.pool.QueryRow(ctx, `
		INSERT INTO blog_categories (slug, sort_order)
		VALUES ($1, COALESCE((SELECT MAX(sort_order) FROM blog_categories), 0) + 1)
		RETURNING id, slug, sort_order
	`, slug).Scan(&c.ID, &c.Slug, &c.SortOrder)
	return c, err
}

func (s *Store) ListBlogCategories(ctx context.Context) ([]BlogCategory, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, slug, sort_order FROM blog_categories ORDER BY sort_order, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []BlogCategory
	for rows.Next() {
		var c BlogCategory
		if err := rows.Scan(&c.ID, &c.Slug, &c.SortOrder); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) GetBlogCategory(ctx context.Context, id int) (BlogCategory, error) {
	var c BlogCategory
	err := s.pool.QueryRow(ctx, `SELECT id, slug, sort_order FROM blog_categories WHERE id = $1`, id).
		Scan(&c.ID, &c.Slug, &c.SortOrder)
	return c, err
}

func (s *Store) UpdateBlogCategory(ctx context.Context, id int, slug string, sortOrder int) (BlogCategory, error) {
	var c BlogCategory
	err := s.pool.QueryRow(ctx, `
		UPDATE blog_categories SET slug = $2, sort_order = $3 WHERE id = $1
		RETURNING id, slug, sort_order
	`, id, slug, sortOrder).Scan(&c.ID, &c.Slug, &c.SortOrder)
	return c, err
}

// DeleteBlogCategory refuses (ErrBlogCategoryInUse) if any subcategory still
// references this category — the admin must delete or reassign those first.
func (s *Store) DeleteBlogCategory(ctx context.Context, id int) error {
	var inUse bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM blog_subcategories WHERE category_id = $1)`, id).Scan(&inUse); err != nil {
		return err
	}
	if inUse {
		return ErrBlogCategoryInUse
	}
	tag, err := s.pool.Exec(ctx, `DELETE FROM blog_categories WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func (s *Store) UpsertBlogCategoryTranslation(ctx context.Context, categoryID int, locale, name string) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO blog_category_translations (category_id, locale, name)
		VALUES ($1, $2, $3)
		ON CONFLICT (category_id, locale) DO UPDATE SET name = EXCLUDED.name
	`, categoryID, locale, name)
	return err
}

func (s *Store) DeleteBlogCategoryTranslation(ctx context.Context, categoryID int, locale string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM blog_category_translations WHERE category_id = $1 AND locale = $2`, categoryID, locale)
	return err
}

func (s *Store) ListBlogCategoryTranslations(ctx context.Context, categoryID int) (map[string]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT locale, name FROM blog_category_translations WHERE category_id = $1`, categoryID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]string{}
	for rows.Next() {
		var locale, name string
		if err := rows.Scan(&locale, &name); err != nil {
			return nil, err
		}
		out[locale] = name
	}
	return out, rows.Err()
}

func (s *Store) ListAllBlogCategoryTranslations(ctx context.Context) (map[int]map[string]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT category_id, locale, name FROM blog_category_translations`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int]map[string]string{}
	for rows.Next() {
		var id int
		var locale, name string
		if err := rows.Scan(&id, &locale, &name); err != nil {
			return nil, err
		}
		if out[id] == nil {
			out[id] = map[string]string{}
		}
		out[id][locale] = name
	}
	return out, rows.Err()
}

// ---- subcategories ----

func (s *Store) CreateBlogSubcategory(ctx context.Context, categoryID int, slug string) (BlogSubcategory, error) {
	var sc BlogSubcategory
	err := s.pool.QueryRow(ctx, `
		INSERT INTO blog_subcategories (category_id, slug, sort_order)
		VALUES ($1, $2, COALESCE((SELECT MAX(sort_order) FROM blog_subcategories WHERE category_id = $1), 0) + 1)
		RETURNING id, category_id, slug, sort_order
	`, categoryID, slug).Scan(&sc.ID, &sc.CategoryID, &sc.Slug, &sc.SortOrder)
	return sc, err
}

// ListBlogSubcategories lists every subcategory when categoryID is nil, or
// only those of one category when it isn't.
func (s *Store) ListBlogSubcategories(ctx context.Context, categoryID *int) ([]BlogSubcategory, error) {
	query := `SELECT id, category_id, slug, sort_order FROM blog_subcategories`
	args := []any{}
	if categoryID != nil {
		query += ` WHERE category_id = $1`
		args = append(args, *categoryID)
	}
	query += ` ORDER BY sort_order, id`
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []BlogSubcategory
	for rows.Next() {
		var sc BlogSubcategory
		if err := rows.Scan(&sc.ID, &sc.CategoryID, &sc.Slug, &sc.SortOrder); err != nil {
			return nil, err
		}
		out = append(out, sc)
	}
	return out, rows.Err()
}

func (s *Store) GetBlogSubcategory(ctx context.Context, id int) (BlogSubcategory, error) {
	var sc BlogSubcategory
	err := s.pool.QueryRow(ctx, `SELECT id, category_id, slug, sort_order FROM blog_subcategories WHERE id = $1`, id).
		Scan(&sc.ID, &sc.CategoryID, &sc.Slug, &sc.SortOrder)
	return sc, err
}

func (s *Store) UpdateBlogSubcategory(ctx context.Context, id int, slug string, sortOrder int) (BlogSubcategory, error) {
	var sc BlogSubcategory
	err := s.pool.QueryRow(ctx, `
		UPDATE blog_subcategories SET slug = $2, sort_order = $3 WHERE id = $1
		RETURNING id, category_id, slug, sort_order
	`, id, slug, sortOrder).Scan(&sc.ID, &sc.CategoryID, &sc.Slug, &sc.SortOrder)
	return sc, err
}

// DeleteBlogSubcategory refuses (ErrBlogSubcategoryInUse) if any post still
// references this subcategory.
func (s *Store) DeleteBlogSubcategory(ctx context.Context, id int) error {
	var inUse bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM blog_posts WHERE subcategory_id = $1)`, id).Scan(&inUse); err != nil {
		return err
	}
	if inUse {
		return ErrBlogSubcategoryInUse
	}
	tag, err := s.pool.Exec(ctx, `DELETE FROM blog_subcategories WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func (s *Store) UpsertBlogSubcategoryTranslation(ctx context.Context, subcategoryID int, locale, name string) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO blog_subcategory_translations (subcategory_id, locale, name)
		VALUES ($1, $2, $3)
		ON CONFLICT (subcategory_id, locale) DO UPDATE SET name = EXCLUDED.name
	`, subcategoryID, locale, name)
	return err
}

func (s *Store) DeleteBlogSubcategoryTranslation(ctx context.Context, subcategoryID int, locale string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM blog_subcategory_translations WHERE subcategory_id = $1 AND locale = $2`, subcategoryID, locale)
	return err
}

func (s *Store) ListBlogSubcategoryTranslations(ctx context.Context, subcategoryID int) (map[string]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT locale, name FROM blog_subcategory_translations WHERE subcategory_id = $1`, subcategoryID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]string{}
	for rows.Next() {
		var locale, name string
		if err := rows.Scan(&locale, &name); err != nil {
			return nil, err
		}
		out[locale] = name
	}
	return out, rows.Err()
}

func (s *Store) ListAllBlogSubcategoryTranslations(ctx context.Context) (map[int]map[string]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT subcategory_id, locale, name FROM blog_subcategory_translations`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int]map[string]string{}
	for rows.Next() {
		var id int
		var locale, name string
		if err := rows.Scan(&id, &locale, &name); err != nil {
			return nil, err
		}
		if out[id] == nil {
			out[id] = map[string]string{}
		}
		out[id][locale] = name
	}
	return out, rows.Err()
}

// resolveName applies the az-fallback rule from the design spec: the
// requested locale's name, else "az", else the slug itself.
func resolveName(names map[string]string, locale, slug string) string {
	if name := names[locale]; name != "" {
		return name
	}
	if name := names["az"]; name != "" {
		return name
	}
	return slug
}
```

- [ ] **Step 4: Run `go build` and `go vet`**

```bash
cd backend && gofmt -l blog.go && go vet ./...
```
Expected: no output from `gofmt -l`; `go vet` reports nothing.

- [ ] **Step 5: Write integration tests for categories and subcategories**

Create `backend/blog_test.go`:

```go
package main

import (
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"
)

func TestBlogCategoryStore(t *testing.T) {
	e := newTestEnv(t)

	cat, err := e.store.CreateBlogCategory(e.ctx, "maintenance")
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	t.Cleanup(func() { _ = e.store.DeleteBlogCategory(e.ctx, cat.ID) })
	if cat.Slug != "maintenance" || cat.SortOrder == 0 {
		t.Errorf("created category = %+v", cat)
	}

	if err := e.store.UpsertBlogCategoryTranslation(e.ctx, cat.ID, "az", "Baxım"); err != nil {
		t.Fatalf("upsert az: %v", err)
	}
	if err := e.store.UpsertBlogCategoryTranslation(e.ctx, cat.ID, "en", "Maintenance"); err != nil {
		t.Fatalf("upsert en: %v", err)
	}
	names, err := e.store.ListBlogCategoryTranslations(e.ctx, cat.ID)
	if err != nil || names["az"] != "Baxım" || names["en"] != "Maintenance" {
		t.Errorf("translations = %v, err %v", names, err)
	}

	// az-fallback: a locale with no name falls back to az; az itself falls
	// back to the slug if even az has no name.
	if got := resolveName(names, "ru", cat.Slug); got != "Baxım" {
		t.Errorf("fallback to az = %q, want Baxım", got)
	}
	if got := resolveName(map[string]string{}, "az", cat.Slug); got != cat.Slug {
		t.Errorf("fallback to slug = %q, want %q", got, cat.Slug)
	}

	if err := e.store.DeleteBlogCategoryTranslation(e.ctx, cat.ID, "en"); err != nil {
		t.Fatalf("delete translation: %v", err)
	}
	names, _ = e.store.ListBlogCategoryTranslations(e.ctx, cat.ID)
	if _, ok := names["en"]; ok {
		t.Error("en translation should be gone")
	}

	sub, err := e.store.CreateBlogSubcategory(e.ctx, cat.ID, "oil-filter")
	if err != nil {
		t.Fatalf("create subcategory: %v", err)
	}
	if sub.CategoryID != cat.ID {
		t.Errorf("subcategory category id = %d, want %d", sub.CategoryID, cat.ID)
	}

	// A category with a subcategory cannot be deleted.
	if err := e.store.DeleteBlogCategory(e.ctx, cat.ID); !errors.Is(err, ErrBlogCategoryInUse) {
		t.Errorf("delete in-use category: %v, want ErrBlogCategoryInUse", err)
	}

	if err := e.store.DeleteBlogSubcategory(e.ctx, sub.ID); err != nil {
		t.Fatalf("delete subcategory: %v", err)
	}
	if _, err := e.store.GetBlogSubcategory(e.ctx, sub.ID); !errors.Is(err, pgx.ErrNoRows) {
		t.Errorf("get deleted subcategory: %v, want ErrNoRows", err)
	}

	// Now the category can be deleted.
	if err := e.store.DeleteBlogCategory(e.ctx, cat.ID); err != nil {
		t.Fatalf("delete now-empty category: %v", err)
	}
}

func TestBlogSubcategoryUniquePerCategory(t *testing.T) {
	e := newTestEnv(t)
	catA, _ := e.store.CreateBlogCategory(e.ctx, "cat-a")
	t.Cleanup(func() { _ = e.store.DeleteBlogCategory(e.ctx, catA.ID) })
	catB, _ := e.store.CreateBlogCategory(e.ctx, "cat-b")
	t.Cleanup(func() { _ = e.store.DeleteBlogCategory(e.ctx, catB.ID) })

	sub1, err := e.store.CreateBlogSubcategory(e.ctx, catA.ID, "same-slug")
	if err != nil {
		t.Fatalf("create in A: %v", err)
	}
	t.Cleanup(func() { _ = e.store.DeleteBlogSubcategory(e.ctx, sub1.ID) })

	// The same slug is fine in a different category.
	sub2, err := e.store.CreateBlogSubcategory(e.ctx, catB.ID, "same-slug")
	if err != nil {
		t.Fatalf("create in B with same slug: %v", err)
	}
	t.Cleanup(func() { _ = e.store.DeleteBlogSubcategory(e.ctx, sub2.ID) })

	// But not twice within the same category.
	if _, err := e.store.CreateBlogSubcategory(e.ctx, catA.ID, "same-slug"); err == nil {
		t.Error("duplicate slug within the same category should fail")
	}
}
```

- [ ] **Step 6: Run the new tests**

```bash
cd .. && ./scripts/test-backend.sh -run 'TestBlogCategory|TestBlogSubcategory' -v
```
Expected: `--- PASS: TestBlogCategoryStore` and `--- PASS: TestBlogSubcategoryUniquePerCategory`, then `ok`.

- [ ] **Step 7: Commit**

```bash
cd backend && gofmt -w migrations.go blog.go blog_test.go
cd .. && git add backend/migrations.go backend/blog.go backend/blog_test.go
git commit -m "feat(blog): category and subcategory store layer with per-language names

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 2: Category and subcategory HTTP handlers, mounted at `/api/blog/categories` and `/api/blog/subcategories`

**Files:**
- Modify: `backend/blog.go` (append the HTTP layer below the store methods from Task 1)
- Modify: `backend/main.go` (mount the new handler)
- Test: `backend/blog_test.go` (append)

**Interfaces:**
- Consumes: `BlogCategory`, `BlogSubcategory`, `resolveName`, every store method from Task 1; `AdminAuth` (`h.auth.isAdmin(r)`,
  `h.auth.require(...)`) from `auth.go`; `writeJSON`/`writeError` from `http_helpers.go`; `withCORS` from the same file;
  `isTranslationLocale` from `locales.go`.
- Produces: `type blogHandlers struct { store *Store; auth *AdminAuth }` and `func (h *blogHandlers) register(mux
  *http.ServeMux)`, which Task 3 extends with post routes and which `main.go` calls once. JSON shapes (used by Task 3
  and by the mobile-admin/site work in later phases):
  ```go
  type blogCategoryResponse struct {
      ID            int               `json:"id"`
      Slug          string            `json:"slug"`
      SortOrder     int               `json:"sortOrder"`
      Name          string            `json:"name"`                    // resolved for the request's lang
      Names         map[string]string `json:"names,omitempty"`         // admin only: every language written so far
      Subcategories []blogSubcategoryResponse `json:"subcategories,omitempty"`
  }
  type blogSubcategoryResponse struct {
      ID         int               `json:"id"`
      CategoryID int               `json:"categoryId"`
      Slug       string            `json:"slug"`
      SortOrder  int               `json:"sortOrder"`
      Name       string            `json:"name"`
      Names      map[string]string `json:"names,omitempty"`
  }
  ```

- [ ] **Step 1: Write the failing tests for the HTTP layer**

Append to `backend/blog_test.go`:

```go
func (e *testEnv) blogMux() *http.ServeMux {
	mux := http.NewServeMux()
	blog := &blogHandlers{store: e.store, auth: e.cargo.auth}
	blog.register(mux)
	return mux
}

func (e *testEnv) blogCall(method, path, token, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	e.blogMux().ServeHTTP(rec, req)
	return rec
}

func TestBlogCategoryHandlers(t *testing.T) {
	e := newTestEnv(t)

	// Creating requires admin.
	if rec := e.blogCall("POST", "/api/blog/categories", "", `{"slug":"maintenance"}`); rec.Code != http.StatusUnauthorized {
		t.Errorf("no token: %d", rec.Code)
	}
	rec := e.blogCall("POST", "/api/blog/categories", "admin-token", `{"slug":"maintenance"}`)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", rec.Code, rec.Body.String())
	}
	cat := decodeMap(t, rec)
	id := int(cat["id"].(float64))
	t.Cleanup(func() { _ = e.store.DeleteBlogCategory(e.ctx, id) })
	if cat["slug"] != "maintenance" {
		t.Errorf("slug = %v", cat["slug"])
	}

	for name, body := range map[string]string{
		"empty slug":   `{"slug":""}`,
		"bad chars":    `{"slug":"Not Valid!"}`,
		"too short":    `{"slug":"a"}`,
		"invalid json": `{`,
	} {
		if rec := e.blogCall("POST", "/api/blog/categories", "admin-token", body); rec.Code != http.StatusBadRequest {
			t.Errorf("%s: %d, want 400", name, rec.Code)
		}
	}
	if rec := e.blogCall("POST", "/api/blog/categories", "admin-token", `{"slug":"maintenance"}`); rec.Code != http.StatusBadRequest {
		t.Errorf("duplicate slug: %d, want 400", rec.Code)
	}

	// Name a translation.
	if rec := e.blogCall("PUT", fmt.Sprintf("/api/blog/categories/%d/translations/az", id), "admin-token", `{"name":"Baxım"}`); rec.Code != http.StatusNoContent {
		t.Fatalf("name az: %d %s", rec.Code, rec.Body.String())
	}
	if rec := e.blogCall("PUT", fmt.Sprintf("/api/blog/categories/%d/translations/az", id), "", `{"name":"Baxım"}`); rec.Code != http.StatusUnauthorized {
		t.Errorf("naming without admin: %d", rec.Code)
	}
	if rec := e.blogCall("PUT", fmt.Sprintf("/api/blog/categories/%d/translations/az", id), "admin-token", `{"name":""}`); rec.Code != http.StatusNoContent {
		t.Fatalf("clearing az: %d", rec.Code)
	}
	if rec := e.blogCall("PUT", fmt.Sprintf("/api/blog/categories/%d/translations/az", id), "admin-token", `{"name":"Baxım"}`); rec.Code != http.StatusNoContent {
		t.Fatalf("re-naming az: %d", rec.Code)
	}

	// Public list resolves the name, falling back to az.
	list := decodeList(t, e.blogCall("GET", "/api/blog/categories?lang=ru", "", ""))
	got := findByID(list, id)
	if got == nil || got["name"] != "Baxım" {
		t.Errorf("ru list with az fallback: %v", got)
	}
	if _, present := got["names"]; present {
		t.Error("non-admin list must not include the raw names map")
	}

	// Admin list includes the raw names map.
	adminList := decodeList(t, e.blogCall("GET", "/api/blog/categories?lang=ru", "admin-token", ""))
	gotAdmin := findByID(adminList, id)
	names, _ := gotAdmin["names"].(map[string]any)
	if names["az"] != "Baxım" {
		t.Errorf("admin names map: %v", names)
	}

	// Subcategories: must belong to an existing category.
	if rec := e.blogCall("POST", "/api/blog/subcategories", "admin-token", `{"categoryId":999999999,"slug":"oil-filter"}`); rec.Code != http.StatusBadRequest {
		t.Errorf("unknown category: %d, want 400", rec.Code)
	}
	rec = e.blogCall("POST", "/api/blog/subcategories", "admin-token", fmt.Sprintf(`{"categoryId":%d,"slug":"oil-filter"}`, id))
	if rec.Code != http.StatusCreated {
		t.Fatalf("create subcategory: %d %s", rec.Code, rec.Body.String())
	}
	sub := decodeMap(t, rec)
	subID := int(sub["id"].(float64))
	t.Cleanup(func() { _ = e.store.DeleteBlogSubcategory(e.ctx, subID) })
	if int(sub["categoryId"].(float64)) != id {
		t.Errorf("subcategory categoryId = %v, want %d", sub["categoryId"], id)
	}

	subList := decodeList(t, e.blogCall("GET", fmt.Sprintf("/api/blog/subcategories?categoryId=%d", id), "", ""))
	if len(subList) != 1 || findByID(subList, subID) == nil {
		t.Errorf("subcategory list for category: %v", subList)
	}

	// Delete is blocked while in use; deleting the category is also blocked
	// transitively (subcategories still exist).
	if rec := e.blogCall("DELETE", fmt.Sprintf("/api/blog/categories/%d", id), "admin-token", ""); rec.Code != http.StatusBadRequest {
		t.Errorf("delete category with subcategories: %d, want 400", rec.Code)
	}
	if rec := e.blogCall("DELETE", fmt.Sprintf("/api/blog/subcategories/%d", subID), "admin-token", ""); rec.Code != http.StatusNoContent {
		t.Fatalf("delete subcategory: %d %s", rec.Code, rec.Body.String())
	}
	if rec := e.blogCall("DELETE", fmt.Sprintf("/api/blog/categories/%d", id), "admin-token", ""); rec.Code != http.StatusNoContent {
		t.Fatalf("delete now-empty category: %d %s", rec.Code, rec.Body.String())
	}
	if rec := e.blogCall("DELETE", fmt.Sprintf("/api/blog/categories/%d", id), "admin-token", ""); rec.Code != http.StatusNotFound {
		t.Errorf("delete twice: %d, want 404", rec.Code)
	}
}
```

- [ ] **Step 2: Run the tests to confirm they fail (the handlers don't exist yet)**

```bash
cd backend && go build ./... 2>&1 | head -20
```
Expected: compile errors about `blogHandlers` and `blog.go`'s undefined symbols (`blogCategoryResponse`, etc.) — this
confirms the test file compiles against an interface that doesn't exist yet.

- [ ] **Step 3: Implement the HTTP layer in `blog.go`**

Append to `backend/blog.go` (same file, below the store methods from Task 1; add `"encoding/json"`, `"fmt"`, `"net/http"`,
`"strconv"` to the import block):

```go
// ---- HTTP: categories and subcategories ----

type blogHandlers struct {
	store *Store
	auth  *AdminAuth
}

type blogCategoryRequest struct {
	Slug      string `json:"slug"`
	SortOrder *int   `json:"sortOrder"`
}

type blogCategoryResponse struct {
	ID            int                        `json:"id"`
	Slug          string                     `json:"slug"`
	SortOrder     int                        `json:"sortOrder"`
	Name          string                     `json:"name"`
	Names         map[string]string          `json:"names,omitempty"`
	Subcategories []blogSubcategoryResponse  `json:"subcategories,omitempty"`
}

type blogSubcategoryRequest struct {
	CategoryID int    `json:"categoryId"`
	Slug       string `json:"slug"`
	SortOrder  *int   `json:"sortOrder"`
}

type blogSubcategoryResponse struct {
	ID         int               `json:"id"`
	CategoryID int               `json:"categoryId"`
	Slug       string            `json:"slug"`
	SortOrder  int               `json:"sortOrder"`
	Name       string            `json:"name"`
	Names      map[string]string `json:"names,omitempty"`
}

func validBlogSlug(slug string, min, max int) bool {
	return len(slug) >= min && len(slug) <= max && blogSlugPattern.MatchString(slug)
}

func requestLocale(r *http.Request) string {
	lang := r.URL.Query().Get("lang")
	if lang == "" || !isSupportedLocale(lang) {
		return defaultLocale
	}
	return lang
}

// listCategories is GET /api/blog/categories: every category, name resolved
// for ?lang (falling back to az), each with its subcategories the same way.
// An admin caller also gets the raw per-language names map for editing.
func (h *blogHandlers) listCategories(w http.ResponseWriter, r *http.Request) {
	lang := requestLocale(r)
	isAdmin := h.auth.isAdmin(r)

	cats, err := h.store.ListBlogCategories(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load categories.")
		return
	}
	catNames, err := h.store.ListAllBlogCategoryTranslations(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load categories.")
		return
	}
	subs, err := h.store.ListBlogSubcategories(r.Context(), nil)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load categories.")
		return
	}
	subNames, err := h.store.ListAllBlogSubcategoryTranslations(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load categories.")
		return
	}

	subsByCategory := map[int][]blogSubcategoryResponse{}
	for _, sc := range subs {
		names := subNames[sc.ID]
		resp := blogSubcategoryResponse{
			ID: sc.ID, CategoryID: sc.CategoryID, Slug: sc.Slug, SortOrder: sc.SortOrder,
			Name: resolveName(names, lang, sc.Slug),
		}
		if isAdmin {
			resp.Names = names
		}
		subsByCategory[sc.CategoryID] = append(subsByCategory[sc.CategoryID], resp)
	}

	out := make([]blogCategoryResponse, 0, len(cats))
	for _, c := range cats {
		names := catNames[c.ID]
		resp := blogCategoryResponse{
			ID: c.ID, Slug: c.Slug, SortOrder: c.SortOrder,
			Name:          resolveName(names, lang, c.Slug),
			Subcategories: subsByCategory[c.ID],
		}
		if isAdmin {
			resp.Names = names
		}
		out = append(out, resp)
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *blogHandlers) createCategory(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	var req blogCategoryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return
	}
	if !validBlogSlug(req.Slug, 2, 60) {
		writeError(w, http.StatusBadRequest, "slug must be 2-60 lowercase letters, digits or hyphens.")
		return
	}
	created, err := h.store.CreateBlogCategory(r.Context(), req.Slug)
	if err != nil {
		writeError(w, http.StatusBadRequest, "slug must be unique.")
		return
	}
	writeJSON(w, http.StatusCreated, blogCategoryResponse{ID: created.ID, Slug: created.Slug, SortOrder: created.SortOrder})
}

func (h *blogHandlers) updateCategory(w http.ResponseWriter, r *http.Request, id int) {
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	var req blogCategoryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return
	}
	if !validBlogSlug(req.Slug, 2, 60) {
		writeError(w, http.StatusBadRequest, "slug must be 2-60 lowercase letters, digits or hyphens.")
		return
	}
	existing, err := h.store.GetBlogCategory(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "Category not found.")
		return
	}
	sortOrder := existing.SortOrder
	if req.SortOrder != nil {
		sortOrder = *req.SortOrder
	}
	updated, err := h.store.UpdateBlogCategory(r.Context(), id, req.Slug, sortOrder)
	if err != nil {
		writeError(w, http.StatusBadRequest, "slug must be unique.")
		return
	}
	writeJSON(w, http.StatusOK, blogCategoryResponse{ID: updated.ID, Slug: updated.Slug, SortOrder: updated.SortOrder})
}

func (h *blogHandlers) deleteCategory(w http.ResponseWriter, r *http.Request, id int) {
	err := h.store.DeleteBlogCategory(r.Context(), id)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, http.StatusNotFound, "Category not found.")
	case errors.Is(err, ErrBlogCategoryInUse):
		writeError(w, http.StatusBadRequest, "This category still has subcategories. Delete or move them first.")
	case err != nil:
		writeError(w, http.StatusInternalServerError, "Could not delete category.")
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

type blogNameRequest struct {
	Name string `json:"name"`
}

func (h *blogHandlers) putCategoryTranslation(w http.ResponseWriter, r *http.Request, id int, locale string) {
	if !isTranslationLocale(locale) {
		writeError(w, http.StatusBadRequest, "locale must be a supported language other than the base language.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	var req blogNameRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return
	}
	name := strings.TrimSpace(req.Name)
	var err error
	if name == "" {
		err = h.store.DeleteBlogCategoryTranslation(r.Context(), id, locale)
	} else {
		err = h.store.UpsertBlogCategoryTranslation(r.Context(), id, locale, name)
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not save the name.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *blogHandlers) listSubcategories(w http.ResponseWriter, r *http.Request) {
	lang := requestLocale(r)
	isAdmin := h.auth.isAdmin(r)
	var categoryID *int
	if raw := r.URL.Query().Get("categoryId"); raw != "" {
		id, err := strconv.Atoi(raw)
		if err != nil {
			writeError(w, http.StatusBadRequest, "categoryId must be a number.")
			return
		}
		categoryID = &id
	}
	subs, err := h.store.ListBlogSubcategories(r.Context(), categoryID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load subcategories.")
		return
	}
	names, err := h.store.ListAllBlogSubcategoryTranslations(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load subcategories.")
		return
	}
	out := make([]blogSubcategoryResponse, 0, len(subs))
	for _, sc := range subs {
		scNames := names[sc.ID]
		resp := blogSubcategoryResponse{
			ID: sc.ID, CategoryID: sc.CategoryID, Slug: sc.Slug, SortOrder: sc.SortOrder,
			Name: resolveName(scNames, lang, sc.Slug),
		}
		if isAdmin {
			resp.Names = scNames
		}
		out = append(out, resp)
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *blogHandlers) createSubcategory(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	var req blogSubcategoryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return
	}
	if !validBlogSlug(req.Slug, 2, 60) {
		writeError(w, http.StatusBadRequest, "slug must be 2-60 lowercase letters, digits or hyphens.")
		return
	}
	if _, err := h.store.GetBlogCategory(r.Context(), req.CategoryID); errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusBadRequest, "categoryId does not exist.")
		return
	} else if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not save the subcategory.")
		return
	}
	created, err := h.store.CreateBlogSubcategory(r.Context(), req.CategoryID, req.Slug)
	if err != nil {
		writeError(w, http.StatusBadRequest, "slug must be unique within the category.")
		return
	}
	writeJSON(w, http.StatusCreated, blogSubcategoryResponse{
		ID: created.ID, CategoryID: created.CategoryID, Slug: created.Slug, SortOrder: created.SortOrder,
	})
}

func (h *blogHandlers) updateSubcategory(w http.ResponseWriter, r *http.Request, id int) {
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	var req blogSubcategoryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return
	}
	if !validBlogSlug(req.Slug, 2, 60) {
		writeError(w, http.StatusBadRequest, "slug must be 2-60 lowercase letters, digits or hyphens.")
		return
	}
	existing, err := h.store.GetBlogSubcategory(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "Subcategory not found.")
		return
	}
	sortOrder := existing.SortOrder
	if req.SortOrder != nil {
		sortOrder = *req.SortOrder
	}
	updated, err := h.store.UpdateBlogSubcategory(r.Context(), id, req.Slug, sortOrder)
	if err != nil {
		writeError(w, http.StatusBadRequest, "slug must be unique within the category.")
		return
	}
	writeJSON(w, http.StatusOK, blogSubcategoryResponse{
		ID: updated.ID, CategoryID: updated.CategoryID, Slug: updated.Slug, SortOrder: updated.SortOrder,
	})
}

func (h *blogHandlers) deleteSubcategory(w http.ResponseWriter, r *http.Request, id int) {
	err := h.store.DeleteBlogSubcategory(r.Context(), id)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, http.StatusNotFound, "Subcategory not found.")
	case errors.Is(err, ErrBlogSubcategoryInUse):
		writeError(w, http.StatusBadRequest, "This subcategory still has posts. Delete or move them first.")
	case err != nil:
		writeError(w, http.StatusInternalServerError, "Could not delete subcategory.")
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *blogHandlers) putSubcategoryTranslation(w http.ResponseWriter, r *http.Request, id int, locale string) {
	if !isTranslationLocale(locale) {
		writeError(w, http.StatusBadRequest, "locale must be a supported language other than the base language.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	var req blogNameRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return
	}
	name := strings.TrimSpace(req.Name)
	var err error
	if name == "" {
		err = h.store.DeleteBlogSubcategoryTranslation(r.Context(), id, locale)
	} else {
		err = h.store.UpsertBlogSubcategoryTranslation(r.Context(), id, locale, name)
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not save the name.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// register mounts every /api/blog/* route on mux. Task 3 (posts) adds more
// routes to this same method.
func (h *blogHandlers) register(mux *http.ServeMux) {
	mux.HandleFunc("/api/blog/categories", withCORS(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			h.listCategories(w, r)
		case http.MethodPost:
			h.auth.require(h.createCategory)(w, r)
		default:
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
		}
	}))
	mux.HandleFunc("/api/blog/categories/{id}", withCORS(func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.Atoi(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid id.")
			return
		}
		switch r.Method {
		case http.MethodPut:
			h.auth.require(func(w http.ResponseWriter, r *http.Request) { h.updateCategory(w, r, id) })(w, r)
		case http.MethodDelete:
			h.auth.require(func(w http.ResponseWriter, r *http.Request) { h.deleteCategory(w, r, id) })(w, r)
		default:
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
		}
	}))
	mux.HandleFunc("/api/blog/categories/{id}/translations/{locale}", withCORS(func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.Atoi(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid id.")
			return
		}
		locale := r.PathValue("locale")
		if r.Method != http.MethodPut {
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
			return
		}
		h.auth.require(func(w http.ResponseWriter, r *http.Request) { h.putCategoryTranslation(w, r, id, locale) })(w, r)
	}))

	mux.HandleFunc("/api/blog/subcategories", withCORS(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			h.listSubcategories(w, r)
		case http.MethodPost:
			h.auth.require(h.createSubcategory)(w, r)
		default:
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
		}
	}))
	mux.HandleFunc("/api/blog/subcategories/{id}", withCORS(func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.Atoi(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid id.")
			return
		}
		switch r.Method {
		case http.MethodPut:
			h.auth.require(func(w http.ResponseWriter, r *http.Request) { h.updateSubcategory(w, r, id) })(w, r)
		case http.MethodDelete:
			h.auth.require(func(w http.ResponseWriter, r *http.Request) { h.deleteSubcategory(w, r, id) })(w, r)
		default:
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
		}
	}))
	mux.HandleFunc("/api/blog/subcategories/{id}/translations/{locale}", withCORS(func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.Atoi(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid id.")
			return
		}
		locale := r.PathValue("locale")
		if r.Method != http.MethodPut {
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
			return
		}
		h.auth.require(func(w http.ResponseWriter, r *http.Request) { h.putSubcategoryTranslation(w, r, id, locale) })(w, r)
	}))
}
```

Add `"strings"` to the import block if it isn't already there from Task 1 (it is — `blog.go` already imports it for
`blogSlugPattern`/`applyTemplate`-style trimming; verify with `grep -n '"strings"' backend/blog.go`, add it if missing).

- [ ] **Step 4: Wire `blogHandlers` into `main.go`**

In `backend/main.go`, find the line `(&cargoHandlers{store: store, auth: adminAuth}).register(mux)` and add immediately
after it:

```go
	(&blogHandlers{store: store, auth: adminAuth}).register(mux)
```

- [ ] **Step 5: Run the tests**

```bash
cd backend && gofmt -w blog.go
cd .. && ./scripts/test-backend.sh -run TestBlogCategoryHandlers -v
```
Expected: `--- PASS: TestBlogCategoryHandlers`, then `ok`.

- [ ] **Step 6: Run the full suite and vet**

```bash
cd backend && go vet ./...
cd .. && ./scripts/test-backend.sh
```
Expected: `go vet` silent; full suite `ok` with no `FAIL`.

- [ ] **Step 7: Commit**

```bash
git add backend/blog.go backend/main.go backend/blog_test.go
git commit -m "feat(blog): category and subcategory HTTP endpoints under /api/blog

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 3: Blog posts — store layer, translations, and the public/admin HTTP endpoints

**Files:**
- Modify: `backend/blog.go` (append post types, store methods, and HTTP handlers)
- Test: `backend/blog_test.go` (append)

**Interfaces:**
- Consumes: Everything from Tasks 1–2 (`BlogCategory`, `BlogSubcategory`, `resolveName`, `blogHandlers`,
  `h.store`/`h.auth`, `requestLocale`, `validBlogSlug`).
- Decision: `coverImageUrl` is stored as a plain `http(s)://` URL the admin pastes — **no server-side image upload in
  this phase**. The existing `uploadImage`/`S3Client` upload pipeline is product-specific (its upload methods write to
  per-feature S3 folders, e.g. `UploadOrderPhoto`) and wiring a new `UploadBlogCoverImage` method is Phase-3
  (mobile-admin) work, once the phone app's editor is built and an upload-vs-paste UI choice is made there. This keeps
  Phase 1 backend-only and testable with plain JSON bodies, matching this plan's "no site or mobile-admin changes in
  this phase" architecture note. A later phase can add upload support by following `storage.go`'s existing pattern
  without changing this phase's `coverImageUrl string` field or its request/response shape.
- Produces: `BlogPost{ID int, Slug string, CategoryID, SubcategoryID int, CoverImageURL string, IsPublished bool,
  PublishedAt *time.Time, AuthorName string, SortOrder int}`, `BlogPostTranslation{PostID int, Locale, Title, Excerpt,
  BodyMarkdown string}`, store methods `CreateBlogPost`, `GetBlogPost(ctx, id)`, `GetBlogPostBySlug(ctx, slug)`,
  `ListBlogPosts(ctx, categoryID, subcategoryID *int, publishedOnly bool, lang string)` (lang used only to decide which
  posts have *any* translation — actual filtering by translation presence happens in the handler, matching the
  product-listing split of concerns), `UpdateBlogPost`, `DeleteBlogPost`, `SetBlogPostPublished(ctx, id int, published
  bool) error`, `UpsertBlogPostTranslation`, `DeleteBlogPostTranslation`, `ListBlogPostTranslations(ctx, postID)
  (map[string]BlogPostTranslation, error)`, `ListBlogPostTranslatedLocales(ctx) (map[int][]string, error)` (same shape
  as `ListTranslatedLocales` for products). HTTP routes mounted in the same `register(mux)` method from Task 2:
  `GET/POST /api/blog/posts`, `GET /api/blog/posts/{slug}`, `PUT/DELETE /api/blog/posts/{id}`,
  `PUT /api/blog/posts/{id}/translations/{locale}`.

- [ ] **Step 1: Add the posts migrations**

In `backend/migrations.go`, add two more entries after `0031_blog_subcategory_translations` (still before the closing
`}` of the migrations slice):

```go
	{
		id: "0032_blog_posts",
		sql: `
			CREATE TABLE IF NOT EXISTS blog_posts (
				id SERIAL PRIMARY KEY,
				slug TEXT UNIQUE NOT NULL,
				category_id INT NOT NULL REFERENCES blog_categories(id),
				subcategory_id INT NOT NULL REFERENCES blog_subcategories(id),
				cover_image_url TEXT,
				is_published BOOLEAN NOT NULL DEFAULT FALSE,
				published_at TIMESTAMPTZ,
				author_name TEXT,
				sort_order INT NOT NULL DEFAULT 0,
				created_at TIMESTAMPTZ NOT NULL DEFAULT now()
			);
		`,
	},
	{
		id: "0033_blog_post_translations",
		sql: `
			CREATE TABLE IF NOT EXISTS blog_post_translations (
				id SERIAL PRIMARY KEY,
				post_id INT NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
				locale TEXT NOT NULL,
				title TEXT NOT NULL,
				excerpt TEXT NOT NULL,
				body_markdown TEXT NOT NULL,
				UNIQUE (post_id, locale)
			);
		`,
	},
```

- [ ] **Step 2: Write the failing tests for posts**

Append to `backend/blog_test.go` (uses a helper `blogFixture` to set up one category+subcategory per test, cleaned up
automatically):

```go
// blogFixture creates a category and subcategory for a post test and
// cleans both up afterward (after any posts referencing them are gone, via
// each test's own post cleanup running first — t.Cleanup runs LIFO).
func (e *testEnv) blogFixture(t *testing.T) (categoryID, subcategoryID int) {
	t.Helper()
	cat, err := e.store.CreateBlogCategory(e.ctx, fmt.Sprintf("cat-%d", time.Now().UnixNano()))
	if err != nil {
		t.Fatalf("fixture category: %v", err)
	}
	t.Cleanup(func() { _ = e.store.DeleteBlogCategory(e.ctx, cat.ID) })
	sub, err := e.store.CreateBlogSubcategory(e.ctx, cat.ID, "sub")
	if err != nil {
		t.Fatalf("fixture subcategory: %v", err)
	}
	t.Cleanup(func() { _ = e.store.DeleteBlogSubcategory(e.ctx, sub.ID) })
	return cat.ID, sub.ID
}

func TestBlogPostLifecycle(t *testing.T) {
	e := newTestEnv(t)
	catID, subID := e.blogFixture(t)

	body := fmt.Sprintf(`{"slug":"my-first-post","categoryId":%d,"subcategoryId":%d,"authorName":"Admin"}`, catID, subID)
	rec := e.blogCall("POST", "/api/blog/posts", "admin-token", body)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", rec.Code, rec.Body.String())
	}
	post := decodeMap(t, rec)
	id := int(post["id"].(float64))
	t.Cleanup(func() { _ = e.store.DeleteBlogPost(e.ctx, id) })
	if post["isPublished"] != false {
		t.Errorf("new post isPublished = %v, want false", post["isPublished"])
	}

	// Mismatched subcategory/category pairing is rejected.
	otherCatID, _ := e.store.CreateBlogCategory(e.ctx, fmt.Sprintf("other-%d", time.Now().UnixNano()))
	t.Cleanup(func() { _ = e.store.DeleteBlogCategory(e.ctx, otherCatID.ID) })
	mismatch := fmt.Sprintf(`{"slug":"mismatch","categoryId":%d,"subcategoryId":%d}`, otherCatID.ID, subID)
	if rec := e.blogCall("POST", "/api/blog/posts", "admin-token", mismatch); rec.Code != http.StatusBadRequest {
		t.Errorf("mismatched category/subcategory: %d, want 400", rec.Code)
	}

	// Public list: empty, since nothing is published or translated yet.
	list := decodeList(t, e.blogCall("GET", "/api/blog/posts", "", ""))
	if findByID(list, id) != nil {
		t.Error("unpublished, untranslated post should not be public")
	}

	// Admin list sees it even unpublished.
	adminList := decodeList(t, e.blogCall("GET", "/api/blog/posts", "admin-token", ""))
	if findByID(adminList, id) == nil {
		t.Error("admin should see the unpublished post")
	}

	// Add an az translation, publish it.
	tr := `{"title":"Mənim ilk yazım","excerpt":"Qısa təsvir","bodyMarkdown":"# Başlıq\n\nMətn."}`
	if rec := e.blogCall("PUT", fmt.Sprintf("/api/blog/posts/%d/translations/az", id), "admin-token", tr); rec.Code != http.StatusNoContent {
		t.Fatalf("translate: %d %s", rec.Code, rec.Body.String())
	}
	// Still not public: translations exist for az (the base language), but
	// isPublished is still false.
	list = decodeList(t, e.blogCall("GET", "/api/blog/posts", "", ""))
	if findByID(list, id) != nil {
		t.Error("translated but unpublished post should not be public")
	}

	if rec := e.blogCall("PUT", fmt.Sprintf("/api/blog/posts/%d", id), "admin-token", `{"isPublished":true}`); rec.Code != http.StatusOK {
		t.Fatalf("publish: %d %s", rec.Code, rec.Body.String())
	}
	list = decodeList(t, e.blogCall("GET", "/api/blog/posts?lang=az", "", ""))
	if findByID(list, id) == nil {
		t.Error("published + translated post should be public in az")
	}
	// But not in a language it has no translation for.
	list = decodeList(t, e.blogCall("GET", "/api/blog/posts?lang=en", "", ""))
	if findByID(list, id) != nil {
		t.Error("post with no en translation should not appear for lang=en")
	}

	// Fetch by slug.
	rec = e.blogCall("GET", "/api/blog/posts/my-first-post?lang=az", "", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("get by slug: %d %s", rec.Code, rec.Body.String())
	}
	got := decodeMap(t, rec)
	if got["title"] != "Mənim ilk yazım" || got["bodyMarkdown"] == "" {
		t.Errorf("post detail: %v", got)
	}
	if rec := e.blogCall("GET", "/api/blog/posts/my-first-post?lang=en", "", ""); rec.Code != http.StatusNotFound {
		t.Errorf("get by slug, untranslated language: %d, want 404", rec.Code)
	}
	if rec := e.blogCall("GET", "/api/blog/posts/does-not-exist?lang=az", "", ""); rec.Code != http.StatusNotFound {
		t.Errorf("unknown slug: %d, want 404", rec.Code)
	}

	// Clearing the title deletes the translation.
	if rec := e.blogCall("PUT", fmt.Sprintf("/api/blog/posts/%d/translations/az", id), "admin-token", `{"title":"","excerpt":"","bodyMarkdown":""}`); rec.Code != http.StatusNoContent {
		t.Fatalf("clear translation: %d", rec.Code)
	}
	if rec := e.blogCall("GET", "/api/blog/posts/my-first-post?lang=az", "", ""); rec.Code != http.StatusNotFound {
		t.Errorf("post with cleared az translation: %d, want 404", rec.Code)
	}

	if rec := e.blogCall("DELETE", fmt.Sprintf("/api/blog/posts/%d", id), "admin-token", ""); rec.Code != http.StatusNoContent {
		t.Errorf("delete: %d", rec.Code)
	}
}

func TestBlogPostSlugValidation(t *testing.T) {
	e := newTestEnv(t)
	catID, subID := e.blogFixture(t)

	for name, body := range map[string]string{
		"empty slug":    fmt.Sprintf(`{"slug":"","categoryId":%d,"subcategoryId":%d}`, catID, subID),
		"bad chars":     fmt.Sprintf(`{"slug":"Not Valid!","categoryId":%d,"subcategoryId":%d}`, catID, subID),
		"too short":     fmt.Sprintf(`{"slug":"ab","categoryId":%d,"subcategoryId":%d}`, catID, subID),
		"unknown cat":   fmt.Sprintf(`{"slug":"valid-slug","categoryId":999999999,"subcategoryId":%d}`, subID),
		"unknown sub":   fmt.Sprintf(`{"slug":"valid-slug","categoryId":%d,"subcategoryId":999999999}`, catID),
	} {
		if rec := e.blogCall("POST", "/api/blog/posts", "admin-token", body); rec.Code != http.StatusBadRequest {
			t.Errorf("%s: %d, want 400", name, rec.Code)
		}
	}

	ok := fmt.Sprintf(`{"slug":"a-valid-slug","categoryId":%d,"subcategoryId":%d}`, catID, subID)
	rec := e.blogCall("POST", "/api/blog/posts", "admin-token", ok)
	if rec.Code != http.StatusCreated {
		t.Fatalf("valid create: %d %s", rec.Code, rec.Body.String())
	}
	id := int(decodeMap(t, rec)["id"].(float64))
	t.Cleanup(func() { _ = e.store.DeleteBlogPost(e.ctx, id) })

	dup := fmt.Sprintf(`{"slug":"a-valid-slug","categoryId":%d,"subcategoryId":%d}`, catID, subID)
	if rec := e.blogCall("POST", "/api/blog/posts", "admin-token", dup); rec.Code != http.StatusBadRequest {
		t.Errorf("duplicate slug: %d, want 400", rec.Code)
	}
}

func TestBlogPostAdminOnlyWrites(t *testing.T) {
	e := newTestEnv(t)
	catID, subID := e.blogFixture(t)
	body := fmt.Sprintf(`{"slug":"needs-admin","categoryId":%d,"subcategoryId":%d}`, catID, subID)

	if rec := e.blogCall("POST", "/api/blog/posts", "", body); rec.Code != http.StatusUnauthorized {
		t.Errorf("create without token: %d", rec.Code)
	}
	rec := e.blogCall("POST", "/api/blog/posts", "admin-token", body)
	id := int(decodeMap(t, rec)["id"].(float64))
	t.Cleanup(func() { _ = e.store.DeleteBlogPost(e.ctx, id) })

	if rec := e.blogCall("PUT", fmt.Sprintf("/api/blog/posts/%d", id), "", `{"isPublished":true}`); rec.Code != http.StatusUnauthorized {
		t.Errorf("update without token: %d", rec.Code)
	}
	if rec := e.blogCall("DELETE", fmt.Sprintf("/api/blog/posts/%d", id), "", ""); rec.Code != http.StatusUnauthorized {
		t.Errorf("delete without token: %d", rec.Code)
	}
}
```

- [ ] **Step 3: Confirm the tests fail to compile**

```bash
cd backend && go vet ./... 2>&1 | head -20
```
Expected: errors about undefined `CreateBlogPost`, `DeleteBlogPost`, etc.

- [ ] **Step 4: Implement the post store methods and HTTP handlers**

Append to `backend/blog.go` (add `"time"` to the imports):

```go
// ---- posts ----

// BlogPost is one article's language-independent row: category/subcategory,
// cover image, publish state and author. Its text lives per-language in
// BlogPostTranslation.
type BlogPost struct {
	ID            int
	Slug          string
	CategoryID    int
	SubcategoryID int
	CoverImageURL string
	IsPublished   bool
	PublishedAt   *time.Time
	AuthorName    string
	SortOrder     int
}

type BlogPostTranslation struct {
	PostID       int
	Locale       string
	Title        string
	Excerpt      string
	BodyMarkdown string
}

const blogPostColumns = `id, slug, category_id, subcategory_id, COALESCE(cover_image_url, ''), is_published,
	published_at, COALESCE(author_name, ''), sort_order`

func scanBlogPost(row pgx.Row) (BlogPost, error) {
	var p BlogPost
	err := row.Scan(&p.ID, &p.Slug, &p.CategoryID, &p.SubcategoryID, &p.CoverImageURL, &p.IsPublished,
		&p.PublishedAt, &p.AuthorName, &p.SortOrder)
	return p, err
}

func (s *Store) CreateBlogPost(ctx context.Context, p BlogPost) (BlogPost, error) {
	return scanBlogPost(s.pool.QueryRow(ctx, `
		INSERT INTO blog_posts (slug, category_id, subcategory_id, cover_image_url, author_name, sort_order)
		VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''),
			COALESCE((SELECT MAX(sort_order) FROM blog_posts), 0) + 1)
		RETURNING `+blogPostColumns,
		p.Slug, p.CategoryID, p.SubcategoryID, p.CoverImageURL, p.AuthorName))
}

func (s *Store) GetBlogPost(ctx context.Context, id int) (BlogPost, error) {
	return scanBlogPost(s.pool.QueryRow(ctx, `SELECT `+blogPostColumns+` FROM blog_posts WHERE id = $1`, id))
}

func (s *Store) GetBlogPostBySlug(ctx context.Context, slug string) (BlogPost, error) {
	return scanBlogPost(s.pool.QueryRow(ctx, `SELECT `+blogPostColumns+` FROM blog_posts WHERE slug = $1`, slug))
}

// ListBlogPosts returns every post (any publish state), optionally filtered
// by category/subcategory id, newest-sort first. The caller (the HTTP
// handler) applies the publish+translation visibility rule, since that rule
// differs between the admin and public views.
func (s *Store) ListBlogPosts(ctx context.Context, categoryID, subcategoryID *int) ([]BlogPost, error) {
	query := `SELECT ` + blogPostColumns + ` FROM blog_posts WHERE 1=1`
	args := []any{}
	if categoryID != nil {
		args = append(args, *categoryID)
		query += fmt.Sprintf(" AND category_id = $%d", len(args))
	}
	if subcategoryID != nil {
		args = append(args, *subcategoryID)
		query += fmt.Sprintf(" AND subcategory_id = $%d", len(args))
	}
	query += ` ORDER BY published_at DESC NULLS LAST, id DESC`
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []BlogPost
	for rows.Next() {
		p, err := scanBlogPost(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Store) UpdateBlogPost(ctx context.Context, p BlogPost) (BlogPost, error) {
	return scanBlogPost(s.pool.QueryRow(ctx, `
		UPDATE blog_posts SET category_id = $2, subcategory_id = $3, cover_image_url = NULLIF($4, ''),
			author_name = NULLIF($5, ''), sort_order = $6
		WHERE id = $1
		RETURNING `+blogPostColumns,
		p.ID, p.CategoryID, p.SubcategoryID, p.CoverImageURL, p.AuthorName, p.SortOrder))
}

// SetBlogPostPublished flips the publish flag. Publishing for the first time
// stamps published_at; un-publishing leaves the original published_at alone
// (so a later re-publish doesn't look brand new) — only the very first
// publish sets it, via the WHERE published_at IS NULL guard.
func (s *Store) SetBlogPostPublished(ctx context.Context, id int, published bool) (BlogPost, error) {
	if published {
		if _, err := s.pool.Exec(ctx,
			`UPDATE blog_posts SET published_at = now() WHERE id = $1 AND published_at IS NULL`, id); err != nil {
			return BlogPost{}, err
		}
	}
	return scanBlogPost(s.pool.QueryRow(ctx,
		`UPDATE blog_posts SET is_published = $2 WHERE id = $1 RETURNING `+blogPostColumns, id, published))
}

func (s *Store) DeleteBlogPost(ctx context.Context, id int) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM blog_posts WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func (s *Store) UpsertBlogPostTranslation(ctx context.Context, t BlogPostTranslation) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO blog_post_translations (post_id, locale, title, excerpt, body_markdown)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (post_id, locale) DO UPDATE
		SET title = EXCLUDED.title, excerpt = EXCLUDED.excerpt, body_markdown = EXCLUDED.body_markdown
	`, t.PostID, t.Locale, t.Title, t.Excerpt, t.BodyMarkdown)
	return err
}

func (s *Store) DeleteBlogPostTranslation(ctx context.Context, postID int, locale string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM blog_post_translations WHERE post_id = $1 AND locale = $2`, postID, locale)
	return err
}

func (s *Store) ListBlogPostTranslations(ctx context.Context, postID int) (map[string]BlogPostTranslation, error) {
	rows, err := s.pool.Query(ctx,
		`SELECT locale, title, excerpt, body_markdown FROM blog_post_translations WHERE post_id = $1`, postID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]BlogPostTranslation{}
	for rows.Next() {
		var t BlogPostTranslation
		t.PostID = postID
		if err := rows.Scan(&t.Locale, &t.Title, &t.Excerpt, &t.BodyMarkdown); err != nil {
			return nil, err
		}
		out[t.Locale] = t
	}
	return out, rows.Err()
}

func (s *Store) ListBlogPostTranslatedLocales(ctx context.Context) (map[int][]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT post_id, locale FROM blog_post_translations ORDER BY locale`)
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

// ---- HTTP: posts ----

type blogPostRequest struct {
	Slug          string `json:"slug"`
	CategoryID    int    `json:"categoryId"`
	SubcategoryID int    `json:"subcategoryId"`
	CoverImageURL string `json:"coverImageUrl"`
	AuthorName    string `json:"authorName"`
}

type blogPostUpdateRequest struct {
	CategoryID    *int    `json:"categoryId"`
	SubcategoryID *int    `json:"subcategoryId"`
	CoverImageURL *string `json:"coverImageUrl"`
	AuthorName    *string `json:"authorName"`
	SortOrder     *int    `json:"sortOrder"`
	IsPublished   *bool   `json:"isPublished"`
}

type blogPostSummary struct {
	ID                int      `json:"id"`
	Slug              string   `json:"slug"`
	CategoryID        int      `json:"categoryId"`
	SubcategoryID     int      `json:"subcategoryId"`
	CoverImageURL     string   `json:"coverImageUrl"`
	IsPublished       bool     `json:"isPublished"`
	PublishedAt       string   `json:"publishedAt,omitempty"`
	AuthorName        string   `json:"authorName"`
	SortOrder         int      `json:"sortOrder"`
	Title             string   `json:"title"`
	Excerpt           string   `json:"excerpt"`
	TranslatedLocales []string `json:"translatedLocales,omitempty"`
}

type blogPostDetail struct {
	blogPostSummary
	BodyMarkdown string `json:"bodyMarkdown"`
}

// checkCategoryPairing validates that subcategoryID really belongs to
// categoryID, returning a client-facing message on failure or "" on success.
func (h *blogHandlers) checkCategoryPairing(ctx context.Context, categoryID, subcategoryID int) string {
	if _, err := h.store.GetBlogCategory(ctx, categoryID); errors.Is(err, pgx.ErrNoRows) {
		return "categoryId does not exist."
	} else if err != nil {
		return "Could not verify category."
	}
	sub, err := h.store.GetBlogSubcategory(ctx, subcategoryID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "subcategoryId does not exist."
	} else if err != nil {
		return "Could not verify subcategory."
	}
	if sub.CategoryID != categoryID {
		return "subcategoryId does not belong to categoryId."
	}
	return ""
}

func (h *blogHandlers) createPost(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	var req blogPostRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return
	}
	if !validBlogSlug(req.Slug, 3, 80) {
		writeError(w, http.StatusBadRequest, "slug must be 3-80 lowercase letters, digits or hyphens.")
		return
	}
	if msg := h.checkCategoryPairing(r.Context(), req.CategoryID, req.SubcategoryID); msg != "" {
		writeError(w, http.StatusBadRequest, msg)
		return
	}
	created, err := h.store.CreateBlogPost(r.Context(), BlogPost{
		Slug: req.Slug, CategoryID: req.CategoryID, SubcategoryID: req.SubcategoryID,
		CoverImageURL: req.CoverImageURL, AuthorName: req.AuthorName,
	})
	if err != nil {
		writeError(w, http.StatusBadRequest, "slug must be unique.")
		return
	}
	writeJSON(w, http.StatusCreated, toBlogPostSummary(created, "", "", nil))
}

func toBlogPostSummary(p BlogPost, title, excerpt string, translatedLocales []string) blogPostSummary {
	s := blogPostSummary{
		ID: p.ID, Slug: p.Slug, CategoryID: p.CategoryID, SubcategoryID: p.SubcategoryID,
		CoverImageURL: p.CoverImageURL, IsPublished: p.IsPublished, AuthorName: p.AuthorName,
		SortOrder: p.SortOrder, Title: title, Excerpt: excerpt, TranslatedLocales: translatedLocales,
	}
	if p.PublishedAt != nil {
		s.PublishedAt = p.PublishedAt.UTC().Format(time.RFC3339)
	}
	return s
}

// listPosts is GET /api/blog/posts: public callers get published posts that
// have a translation for ?lang (default az), newest first, optionally
// filtered by categoryId/subcategoryId. An admin token sees every post
// regardless of publish state and gets each one's translatedLocales.
func (h *blogHandlers) listPosts(w http.ResponseWriter, r *http.Request) {
	lang := requestLocale(r)
	isAdmin := h.auth.isAdmin(r)

	var categoryID, subcategoryID *int
	if raw := r.URL.Query().Get("categoryId"); raw != "" {
		id, err := strconv.Atoi(raw)
		if err != nil {
			writeError(w, http.StatusBadRequest, "categoryId must be a number.")
			return
		}
		categoryID = &id
	}
	if raw := r.URL.Query().Get("subcategoryId"); raw != "" {
		id, err := strconv.Atoi(raw)
		if err != nil {
			writeError(w, http.StatusBadRequest, "subcategoryId must be a number.")
			return
		}
		subcategoryID = &id
	}

	posts, err := h.store.ListBlogPosts(r.Context(), categoryID, subcategoryID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load posts.")
		return
	}
	translatedLocales, err := h.store.ListBlogPostTranslatedLocales(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load posts.")
		return
	}

	out := make([]blogPostSummary, 0, len(posts))
	for _, p := range posts {
		if isAdmin {
			// The admin list shows every post; translations are fetched per
			// post only for the ones actually returned (list sizes here are
			// small — a phone app's own post list, not a public feed).
			translations, err := h.store.ListBlogPostTranslations(r.Context(), p.ID)
			if err != nil {
				writeError(w, http.StatusInternalServerError, "Could not load posts.")
				return
			}
			t := translations[lang]
			if t.Title == "" {
				t = translations[defaultLocale]
			}
			out = append(out, toBlogPostSummary(p, t.Title, t.Excerpt, translatedLocales[p.ID]))
			continue
		}
		if !p.IsPublished {
			continue
		}
		translations, err := h.store.ListBlogPostTranslations(r.Context(), p.ID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Could not load posts.")
			return
		}
		t, ok := translations[lang]
		if !ok || t.Title == "" {
			continue
		}
		out = append(out, toBlogPostSummary(p, t.Title, t.Excerpt, nil))
	}
	writeJSON(w, http.StatusOK, out)
}

// getPostBySlug is GET /api/blog/posts/{slug}: 404 unless the post exists,
// is published (or the caller is the admin), and has a non-empty title for
// ?lang.
func (h *blogHandlers) getPostBySlug(w http.ResponseWriter, r *http.Request, slug string) {
	lang := requestLocale(r)
	p, err := h.store.GetBlogPostBySlug(r.Context(), slug)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "Post not found.")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load post.")
		return
	}
	if !p.IsPublished && !h.auth.isAdmin(r) {
		writeError(w, http.StatusNotFound, "Post not found.")
		return
	}
	translations, err := h.store.ListBlogPostTranslations(r.Context(), p.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load post.")
		return
	}
	t, ok := translations[lang]
	if !ok || t.Title == "" {
		writeError(w, http.StatusNotFound, "Post not found.")
		return
	}
	writeJSON(w, http.StatusOK, blogPostDetail{
		blogPostSummary: toBlogPostSummary(p, t.Title, t.Excerpt, nil),
		BodyMarkdown:    t.BodyMarkdown,
	})
}

func (h *blogHandlers) updatePost(w http.ResponseWriter, r *http.Request, id int) {
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	var req blogPostUpdateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return
	}
	existing, err := h.store.GetBlogPost(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "Post not found.")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not update post.")
		return
	}

	categoryID, subcategoryID := existing.CategoryID, existing.SubcategoryID
	if req.CategoryID != nil {
		categoryID = *req.CategoryID
	}
	if req.SubcategoryID != nil {
		subcategoryID = *req.SubcategoryID
	}
	if req.CategoryID != nil || req.SubcategoryID != nil {
		if msg := h.checkCategoryPairing(r.Context(), categoryID, subcategoryID); msg != "" {
			writeError(w, http.StatusBadRequest, msg)
			return
		}
	}
	coverImageURL := existing.CoverImageURL
	if req.CoverImageURL != nil {
		coverImageURL = *req.CoverImageURL
	}
	authorName := existing.AuthorName
	if req.AuthorName != nil {
		authorName = *req.AuthorName
	}
	sortOrder := existing.SortOrder
	if req.SortOrder != nil {
		sortOrder = *req.SortOrder
	}

	updated, err := h.store.UpdateBlogPost(r.Context(), BlogPost{
		ID: id, CategoryID: categoryID, SubcategoryID: subcategoryID,
		CoverImageURL: coverImageURL, AuthorName: authorName, SortOrder: sortOrder,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not update post.")
		return
	}
	if req.IsPublished != nil {
		updated, err = h.store.SetBlogPostPublished(r.Context(), id, *req.IsPublished)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Could not update post.")
			return
		}
	}
	writeJSON(w, http.StatusOK, toBlogPostSummary(updated, "", "", nil))
}

func (h *blogHandlers) deletePost(w http.ResponseWriter, r *http.Request, id int) {
	err := h.store.DeleteBlogPost(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "Post not found.")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not delete post.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type blogPostTranslationRequest struct {
	Title        string `json:"title"`
	Excerpt      string `json:"excerpt"`
	BodyMarkdown string `json:"bodyMarkdown"`
}

// putPostTranslation writes (or, on an empty title, deletes) one language's
// text for a post — same delete-on-empty convention as product translations.
func (h *blogHandlers) putPostTranslation(w http.ResponseWriter, r *http.Request, id int, locale string) {
	if !isSupportedLocale(locale) {
		writeError(w, http.StatusBadRequest, "locale must be a supported language.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 256<<10)
	var req blogPostTranslationRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return
	}
	title := strings.TrimSpace(req.Title)
	var err error
	if title == "" {
		err = h.store.DeleteBlogPostTranslation(r.Context(), id, locale)
	} else {
		err = h.store.UpsertBlogPostTranslation(r.Context(), BlogPostTranslation{
			PostID: id, Locale: locale, Title: title,
			Excerpt:      strings.TrimSpace(req.Excerpt),
			BodyMarkdown: req.BodyMarkdown,
		})
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23503" {
		writeError(w, http.StatusNotFound, "Post not found.")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not save translation.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
```

Add `"github.com/jackc/pgx/v5/pgconn"` to the import block for the foreign-key-violation check (same pattern as
`translations.go`'s `upsertTranslation`).

- [ ] **Step 5: Mount the post routes**

In `blogHandlers.register(mux)` (the method from Task 2), add these route registrations alongside the existing
category/subcategory ones (anywhere inside the method body, before its closing `}`):

```go
	mux.HandleFunc("/api/blog/posts", withCORS(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			h.listPosts(w, r)
		case http.MethodPost:
			h.auth.require(h.createPost)(w, r)
		default:
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
		}
	}))
	mux.HandleFunc("/api/blog/posts/{id}", withCORS(func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.Atoi(r.PathValue("id"))
		if err != nil {
			// Not a numeric id — treat the path segment as a slug lookup
			// instead, since both share the same {id} pattern slot and Go's
			// ServeMux can't disambiguate by type. GET-only for the slug form.
			if r.Method == http.MethodGet {
				h.getPostBySlug(w, r, r.PathValue("id"))
				return
			}
			writeError(w, http.StatusBadRequest, "Invalid post id.")
			return
		}
		switch r.Method {
		case http.MethodGet:
			h.getPostBySlug(w, r, strconv.Itoa(id)) // numeric slugs are vanishingly unlikely but handled consistently
		case http.MethodPut:
			h.auth.require(func(w http.ResponseWriter, r *http.Request) { h.updatePost(w, r, id) })(w, r)
		case http.MethodDelete:
			h.auth.require(func(w http.ResponseWriter, r *http.Request) { h.deletePost(w, r, id) })(w, r)
		default:
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
		}
	}))
	mux.HandleFunc("/api/blog/posts/{id}/translations/{locale}", withCORS(func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.Atoi(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid post id.")
			return
		}
		locale := r.PathValue("locale")
		if r.Method != http.MethodPut {
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
			return
		}
		h.auth.require(func(w http.ResponseWriter, r *http.Request) { h.putPostTranslation(w, r, id, locale) })(w, r)
	}))
```

**Note on the `{id}`-vs-slug route above:** this plan's `/api/blog/posts/{slug}` design (section 5 of the spec) and
`/api/blog/posts/{id}` (update/delete) collide on the same path shape. Resolve this the same way the test in Step 2
exercises it — `GET /api/blog/posts/{slug}` for reads, `PUT`/`DELETE /api/blog/posts/{id}` for admin writes — by
trying `strconv.Atoi` first and falling back to the slug lookup on a GET when it's not numeric, exactly as coded
above. This keeps one route pattern instead of two conflicting `http.ServeMux` registrations (Go's mux forbids
overlapping patterns at the same specificity).

- [ ] **Step 6: Run the new tests**

```bash
cd backend && gofmt -w blog.go migrations.go
cd .. && ./scripts/test-backend.sh -run 'TestBlogPost' -v
```
Expected: `--- PASS: TestBlogPostLifecycle`, `--- PASS: TestBlogPostSlugValidation`,
`--- PASS: TestBlogPostAdminOnlyWrites`, then `ok`.

- [ ] **Step 7: Run the full suite, vet, and format check**

```bash
cd backend && gofmt -l . && go vet ./...
cd .. && ./scripts/test-backend.sh
```
Expected: `gofmt -l` prints nothing; `go vet` silent; full suite `ok`, no `FAIL`.

- [ ] **Step 8: Manual smoke test against a running backend**

```bash
cd backend && go build -o /tmp/myteslahubs-backend-blog-check .
```
(This is a compile-only smoke check — running it against a real database is optional and not required for this task;
the integration tests in Step 6 already exercise the full stack against a real throwaway Postgres.)

- [ ] **Step 9: Commit**

```bash
git add backend/blog.go backend/migrations.go backend/blog_test.go
git commit -m "feat(blog): post CRUD, per-language translations, and public/admin listing

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 4: Update backend docs (`api.md`, `database.md`) and finish the phase

**Files:**
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/docs/api.md`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/docs/database.md`

**Interfaces:**
- Consumes: nothing new — this task only documents what Tasks 1–3 built.
- Produces: nothing consumed by later tasks; this is the last task of Phase 1.

- [ ] **Step 1: Add a "Blog" section to `docs/api.md`**

Open `docs/api.md`, find the `## Cargo companies` section (added in an earlier phase), and insert a new `## Blog`
section immediately after it (before `## Other endpoints`):

```markdown
## Blog

Admin-managed categories, subcategories and per-language posts. All under `/api/blog/`.

### Categories and subcategories

`GET /api/blog/categories?lang=xx` — public: every category with its subcategories, each with a `name` resolved for
`lang` (falling back to `az`, then to the slug). An admin token also gets each one's raw `names` map (locale -> name).

`POST /api/blog/categories` (admin) — `{slug}`; `PUT /api/blog/categories/{id}` (admin) — `{slug, sortOrder}`;
`DELETE /api/blog/categories/{id}` (admin) — `400` if any subcategory still references it.

`PUT /api/blog/categories/{id}/translations/{locale}` (admin) — `{name}`; an empty name deletes that language's name.

`GET /api/blog/subcategories?categoryId=` (public, `categoryId` optional), `POST /api/blog/subcategories` (admin) —
`{categoryId, slug}` (`categoryId` must exist), `PUT/DELETE /api/blog/subcategories/{id}` (admin, same rules as
categories), `PUT /api/blog/subcategories/{id}/translations/{locale}` (admin) — `{name}`.

A subcategory's slug only has to be unique within its own category.

### Posts

`GET /api/blog/posts?lang=xx&categoryId=&subcategoryId=` — public: published posts with a translation for `lang`
(default `az`), newest first. An admin token sees unpublished posts too and gets each post's `translatedLocales`.

`GET /api/blog/posts/{slug}?lang=xx` — one post's full content (`title`, `excerpt`, `bodyMarkdown`); `404` if
unpublished and the caller isn't admin, or if there is no translation for `lang`.

`POST /api/blog/posts` (admin) — `{slug, categoryId, subcategoryId, coverImageUrl, authorName}`; the subcategory must
belong to the category (`400` otherwise); slug is lowercase `[a-z0-9-]`, 3–80 characters, unique.

`PUT /api/blog/posts/{id}` (admin) — partial update of the fields above plus `isPublished` (first time true stamps
`publishedAt`) and `sortOrder`.

`DELETE /api/blog/posts/{id}` (admin).

`PUT /api/blog/posts/{id}/translations/{locale}` (admin) — `{title, excerpt, bodyMarkdown}`; an empty `title` deletes
that language's translation (text is simple Markdown, rendered to HTML by the site).
```

- [ ] **Step 2: Add the new tables to `docs/database.md`**

Open `docs/database.md`, find the `### products` section and insert these new sections right after the last existing
table documented there (follow the file's existing per-table heading style):

```markdown
### `blog_categories` / `blog_category_translations`

Admin-created, not a fixed list: `blog_categories(id, slug, sort_order)` plus a name per language in
`blog_category_translations(category_id, locale, name)`. A missing translation falls back to the `az` name (then to
the slug) when read.

### `blog_subcategories` / `blog_subcategory_translations`

Same shape, one level down: `blog_subcategories(id, category_id, slug, sort_order)` — `slug` is unique only within its
`category_id` — plus `blog_subcategory_translations(subcategory_id, locale, name)`.

### `blog_posts` / `blog_post_translations`

`blog_posts(id, slug, category_id, subcategory_id, cover_image_url, is_published, published_at, author_name,
sort_order)`; `subcategory_id` must belong to `category_id` (checked in the backend, not a DB constraint). Per-language
text (`title`, `excerpt`, `body_markdown` — simple Markdown) lives in `blog_post_translations(post_id, locale, title,
excerpt, body_markdown)`. A post is public only when `is_published` is true and it has a translation with a non-empty
`title` for the requested language — the same visibility rule as product translations.
```

- [ ] **Step 3: Verify the docs build (no automated check exists for these files; read them back)**

```bash
grep -n "## Blog" docs/api.md
grep -n "blog_categories" docs/database.md
```
Expected: both greps find the new sections.

- [ ] **Step 4: Run the full test suite one more time before finishing the phase**

```bash
cd backend && gofmt -l . && go vet ./...
cd .. && ./scripts/test-backend.sh
npm test
```
Expected: `gofmt -l` silent, `go vet` silent, backend suite `ok` with no `FAIL`, `npm test` reports `pass` with 0 `fail`
(this phase touches no site files, so the site's own test count should be unchanged from before this plan started).

- [ ] **Step 5: Commit**

```bash
git add docs/api.md docs/database.md
git commit -m "docs: document the blog categories/subcategories/posts API and tables

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

- [ ] **Step 6: Stop and report to the user**

This plan covers Phase 1 (backend) only, per the design spec's "each phase deployed separately" decision. Do not merge
to `main`, deploy, or push without the user's explicit go-ahead (per this project's standing workflow: the user says
"deploy"/"yes" before any merge/deploy/push). Report what was built, point to the new `/api/blog/*` endpoints, and ask
whether to proceed with Phase 2 (site: `/blog` list + `/blog/[slug]` article + navbar link) or merge/deploy Phase 1
first.
