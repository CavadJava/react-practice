# MyTeslaHubs Multi-language Support Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Russian, Ukrainian, and English versions of myteslahubs.com (AZ stays default, no prefix), with translated product catalog data and a translated mobile admin app UI.

**Architecture:** Next.js App Router gets a `[locale]` route segment (`az` implicit/no-prefix, `ru`/`uk`/`en` prefixed) backed by static JSON dictionaries per locale. The Go backend gains a `product_translations` table (`product_id`, `locale`, `name`, `category`, `duration`) and a `?lang=` query param on `GET /api/products` that swaps in translated fields or omits untranslated products entirely (no AZ fallback for products). The mobile admin app gets per-locale tabs on each product card to manage translations, plus its own small `i18n.js` dictionary for its UI chrome.

**Tech Stack:** Next.js 16 App Router (no i18n library — plain JSON + a loader helper), Go 1.26 + pgx (existing backend), React Native (existing mobile-admin app), AsyncStorage (existing).

## Global Constraints

- Default locale (Azerbaijani) has **no URL prefix** (`/magaza`, not `/az/magaza`). Other locales are prefixed (`/ru/magaza`, `/uk/magaza`, `/en/magaza`).
- No browser-language auto-detection or cookie-based redirect — visiting `/magaza` always serves Azerbaijani.
- A product with no translation row for the requested locale is **omitted entirely** from that locale's `GET /api/products` response — never falls back to showing the Azerbaijani name.
- `price`, `currency`, `unit`, `icon`, `gradient`, `image_url`, `is_active`, `slug` are locale-independent — never duplicated per language.
- Migration IDs follow the existing `NNNN_snake_case_description` convention; the next one is `0011_...` (last applied: `0010_add_product_image_url`).
- All new admin-only endpoints are gated the same way existing ones are: `adminAuth.require(...)` wrapping the handler in `main.go`.
- Site copy translations (JSON files) are hand-written by the plan's implementer (AI-translated from the existing Azerbaijani strings) — no translation API integration.

---

## File Structure

**Backend (Go):**
- Modify: `backend/migrations.go` — add migration `0011_create_product_translations`
- Modify: `backend/store.go` — add `ProductTranslation` type, `ListProducts` gains a `locale` param, new `UpsertProductTranslation`/`DeleteProductTranslation`/`GetProductTranslation` methods
- Modify: `backend/handlers.go` — `productHandlers.list` reads `?lang=`, new `productHandlers.upsertTranslation`/`deleteTranslation` handlers
- Modify: `backend/main.go` — two new routes: `PUT/DELETE /api/products/{id}/translations/{locale}`

**Frontend (Next.js) — routing restructure:**
- Create: `middleware.ts` (repo root) — strips `/ru`, `/uk`, `/en` prefix, passes locale via header
- Create: `messages/az.json`, `messages/ru.json`, `messages/uk.json`, `messages/en.json`
- Create: `app/i18n.js` — `getLocale()` (reads the header middleware set) and `getMessages(locale)` (loads the right JSON)
- Move: `app/page.js` → `app/[locale]/page.js` (and same for every other page — see Task list)
- Move: `app/layout.js` stays at `app/layout.js` (root layout, outside `[locale]`) but reads locale via `getLocale()` for `<html lang>`
- Modify: `app/components/Navbar.jsx` — locale-aware nav labels + language switcher
- Modify: `app/magaza/page.js` (moving to `app/[locale]/magaza/page.js`) — passes `locale` to the products fetch

**Mobile admin (React Native):**
- Create: `mobile-admin/src/i18n.js` — `TRANSLATIONS` dict + `t(key)` helper + `getLocale()`/`setLocale()` (AsyncStorage-backed)
- Modify: `mobile-admin/src/ProductsScreen.js` — per-product locale tab strip (AZ/RU/UA/EN) for name/category/duration translation editing
- Modify: `mobile-admin/App.tsx` — locale picker in the tab bar, localized tab labels

---

## Task 1: Backend — `product_translations` table and Store methods

**Files:**
- Modify: `backend/migrations.go`
- Modify: `backend/store.go`

**Interfaces:**
- Produces: `ProductTranslation{ProductID int, Locale, Name, Category, Duration string}`; `Store.UpsertProductTranslation(ctx, productID int, locale, name, category, duration string) error`; `Store.DeleteProductTranslation(ctx, productID int, locale string) error`; `Store.ListProducts(ctx, includeInactive bool, locale string) ([]Product, error)` (locale `""` or `"az"` = current behavior; other values join in translations and only return matches)

- [ ] **Step 1: Add the migration**

In `backend/migrations.go`, add this entry at the end of the `migrations` slice (after the `0010_add_product_image_url` entry, before the closing `}`):

```go
	{
		// Per-product translations for name/category/duration — a
		// separate table (not new columns on products) because a
		// product can have 0-3 translations (ru/uk/en never all
		// required together) and querying "products with an en
		// translation" is a straightforward JOIN this way. az text
		// stays on products itself — there is no 'az' row here.
		id: "0011_create_product_translations",
		sql: `
			CREATE TABLE product_translations (
				id SERIAL PRIMARY KEY,
				product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
				locale TEXT NOT NULL,
				name TEXT NOT NULL,
				category TEXT NOT NULL,
				duration TEXT,
				UNIQUE (product_id, locale)
			);
		`,
	},
```

- [ ] **Step 2: Verify migration syntax by building**

Run: `cd /Users/frontend/workspace/me-github/myteslahubs-web/backend && go build ./...`
Expected: no output (clean build) — this only checks Go syntax, the SQL itself isn't validated until the migration actually runs against Postgres in a later task.

- [ ] **Step 3: Add the `ProductTranslation` type and Store methods**

In `backend/store.go`, add after the existing `CreateProduct` function (the file's last function):

```go
// ProductTranslation is one row from product_translations — a
// non-Azerbaijani name/category/duration for a product. There is no
// 'az' locale row here; Azerbaijani text lives on Product itself.
type ProductTranslation struct {
	ProductID int
	Locale    string
	Name      string
	Category  string
	Duration  string
}

// UpsertProductTranslation creates or replaces the translation for a
// product+locale pair.
func (s *Store) UpsertProductTranslation(ctx context.Context, productID int, locale, name, category, duration string) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO product_translations (product_id, locale, name, category, duration)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (product_id, locale)
		DO UPDATE SET name = $3, category = $4, duration = $5
	`, productID, locale, name, category, duration)
	return err
}

// DeleteProductTranslation removes a single locale's translation for a
// product — after this, that product stops appearing in that locale's
// GET /api/products?lang=<locale> listing.
func (s *Store) DeleteProductTranslation(ctx context.Context, productID int, locale string) error {
	_, err := s.pool.Exec(ctx, `
		DELETE FROM product_translations WHERE product_id = $1 AND locale = $2
	`, productID, locale)
	return err
}

// ListProductTranslations returns every translation row for one product —
// used by the mobile admin app to pre-fill the per-locale tabs.
func (s *Store) ListProductTranslations(ctx context.Context, productID int) ([]ProductTranslation, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT product_id, locale, name, category, duration
		FROM product_translations
		WHERE product_id = $1
	`, productID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []ProductTranslation
	for rows.Next() {
		var t ProductTranslation
		var duration *string
		if err := rows.Scan(&t.ProductID, &t.Locale, &t.Name, &t.Category, &duration); err != nil {
			return nil, err
		}
		if duration != nil {
			t.Duration = *duration
		}
		out = append(out, t)
	}
	return out, rows.Err()
}
```

- [ ] **Step 4: Change `ListProducts` to accept a locale**

In `backend/store.go`, replace the existing `ListProducts` function:

```go
// ListProducts returns every product when includeInactive is true (the
// mobile admin app's view), or only is_active ones otherwise (the public
// /magaza page) — soft-deleted products stay in the DB but drop out of the
// public listing.
func (s *Store) ListProducts(ctx context.Context, includeInactive bool) ([]Product, error) {
	query := `
		SELECT id, slug, category, icon, gradient, badge, name, duration, price, currency, unit, is_active, image_url
		FROM products
	`
	if !includeInactive {
		query += ` WHERE is_active = true`
	}
	query += ` ORDER BY sort_order`

	rows, err := s.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var products []Product
	for rows.Next() {
		var p Product
		var badge, imageURL *string
		if err := rows.Scan(&p.ID, &p.Slug, &p.Category, &p.Icon, &p.Gradient, &badge, &p.Name, &p.Duration, &p.Price, &p.Currency, &p.Unit, &p.IsActive, &imageURL); err != nil {
			return nil, err
		}
		if badge != nil {
			p.Badge = *badge
		}
		if imageURL != nil {
			p.ImageURL = *imageURL
		}
		products = append(products, p)
	}
	return products, rows.Err()
}
```

with:

```go
// ListProducts returns every product when includeInactive is true (the
// mobile admin app's view), or only is_active ones otherwise (the public
// /magaza page) — soft-deleted products stay in the DB but drop out of the
// public listing.
//
// locale controls name/category/duration: "" or "az" returns the base
// (Azerbaijani) columns unchanged. Any other value ("ru", "uk", "en")
// INNER JOINs product_translations for that locale — a product with no
// translation row for that locale is omitted entirely from the result,
// never falls back to the Azerbaijani text.
func (s *Store) ListProducts(ctx context.Context, includeInactive bool, locale string) ([]Product, error) {
	translated := locale != "" && locale != "az"

	var query string
	if translated {
		query = `
			SELECT p.id, p.slug, p.category, p.icon, p.gradient, p.badge,
				pt.name, pt.duration, p.price, p.currency, p.unit, p.is_active, p.image_url,
				pt.category
			FROM products p
			INNER JOIN product_translations pt ON pt.product_id = p.id AND pt.locale = $1
		`
		if !includeInactive {
			query += ` WHERE p.is_active = true`
		}
		query += ` ORDER BY p.sort_order`
	} else {
		query = `
			SELECT id, slug, category, icon, gradient, badge, name, duration, price, currency, unit, is_active, image_url,
				category
			FROM products
		`
		if !includeInactive {
			query += ` WHERE is_active = true`
		}
		query += ` ORDER BY sort_order`
	}

	var rows pgx.Rows
	var err error
	if translated {
		rows, err = s.pool.Query(ctx, query, locale)
	} else {
		rows, err = s.pool.Query(ctx, query)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var products []Product
	for rows.Next() {
		var p Product
		var badge, imageURL *string
		var translatedCategory string
		if err := rows.Scan(&p.ID, &p.Slug, &p.Category, &p.Icon, &p.Gradient, &badge, &p.Name, &p.Duration, &p.Price, &p.Currency, &p.Unit, &p.IsActive, &imageURL, &translatedCategory); err != nil {
			return nil, err
		}
		if badge != nil {
			p.Badge = *badge
		}
		if imageURL != nil {
			p.ImageURL = *imageURL
		}
		if translated {
			p.Category = translatedCategory
		}
		products = append(products, p)
	}
	return products, rows.Err()
}
```

Note: the `pt.category` is selected twice in the translated branch (once aliased into the `p.category` position via column order, once explicitly at the end) so the scan target list stays a fixed 14 columns regardless of branch — the final `translatedCategory` value is what actually gets used for `p.Category` when `translated` is true, overwriting the untranslated `p.Category` scanned from the JOIN's `p.category` column.

- [ ] **Step 5: Add the `pgx` import for `pgx.Rows`**

Check `backend/store.go`'s import block — it already imports `"github.com/jackc/pgx/v5/pgxpool"`. Add the sibling import:

```go
	"github.com/jackc/pgx/v5"
```

so the top of the file reads:

```go
import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)
```

(Exact existing import list may differ slightly — add the `pgx/v5` line alongside whatever is already there for `pgxpool`.)

- [ ] **Step 6: Build to confirm no compile errors**

Run: `cd /Users/frontend/workspace/me-github/myteslahubs-web/backend && go build ./...`
Expected: no output. If `ListProducts`'s caller in `handlers.go` doesn't compile (wrong argument count), that's expected — Task 2 fixes the caller.

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add backend/migrations.go backend/store.go
git commit -m "feat(backend): add product_translations table and Store methods

New migration 0011 creates product_translations (product_id, locale,
name, category, duration) for per-locale product text. ListProducts
gains a locale param: az/empty returns the base columns unchanged,
any other locale INNER JOINs translations and omits products with no
translation row for that locale (no AZ fallback)."
```

---

## Task 2: Backend — `?lang=` on GET /api/products, translation admin endpoints

**Files:**
- Modify: `backend/handlers.go`
- Modify: `backend/main.go`

**Interfaces:**
- Consumes: `Store.ListProducts(ctx, includeInactive bool, locale string) ([]Product, error)`, `Store.UpsertProductTranslation`, `Store.DeleteProductTranslation`, `Store.ListProductTranslations` (all from Task 1)
- Produces: `productHandlers.upsertTranslation(w, r, id int, locale string)`, `productHandlers.deleteTranslation(w, r, id int, locale string)` — new handler methods `main.go` wires into routes

- [ ] **Step 1: Update `productHandlers.list` to read `?lang=`**

In `backend/handlers.go`, replace:

```go
func (h *productHandlers) list(w http.ResponseWriter, r *http.Request) {
	includeInactive := h.auth.isAdmin(r)

	products, err := h.store.ListProducts(r.Context(), includeInactive)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load products.")
		return
	}
```

with:

```go
func (h *productHandlers) list(w http.ResponseWriter, r *http.Request) {
	includeInactive := h.auth.isAdmin(r)
	locale := r.URL.Query().Get("lang")

	products, err := h.store.ListProducts(r.Context(), includeInactive, locale)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load products.")
		return
	}
```

- [ ] **Step 2: Add translation request/response types and handler methods**

In `backend/handlers.go`, add after the existing `create` method (end of the `productHandlers` section):

```go
var validTranslationLocales = map[string]bool{
	"ru": true,
	"uk": true,
	"en": true,
}

type upsertTranslationRequest struct {
	Name     string `json:"name"`
	Category string `json:"category"`
	Duration string `json:"duration"`
}

// upsertTranslation creates or replaces a product's name/category/duration
// for one non-Azerbaijani locale.
func (h *productHandlers) upsertTranslation(w http.ResponseWriter, r *http.Request, id int, locale string) {
	if !validTranslationLocales[locale] {
		writeError(w, http.StatusBadRequest, "locale must be ru, uk, or en.")
		return
	}

	var req upsertTranslationRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return
	}
	if req.Name == "" || req.Category == "" {
		writeError(w, http.StatusBadRequest, "name and category are required.")
		return
	}

	if err := h.store.UpsertProductTranslation(r.Context(), id, locale, req.Name, req.Category, req.Duration); err != nil {
		writeError(w, http.StatusInternalServerError, "Could not save translation.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// deleteTranslation removes a single locale's translation — the product
// then stops appearing in that locale's GET /api/products?lang=<locale>.
func (h *productHandlers) deleteTranslation(w http.ResponseWriter, r *http.Request, id int, locale string) {
	if !validTranslationLocales[locale] {
		writeError(w, http.StatusBadRequest, "locale must be ru, uk, or en.")
		return
	}

	if err := h.store.DeleteProductTranslation(r.Context(), id, locale); err != nil {
		writeError(w, http.StatusInternalServerError, "Could not delete translation.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type productTranslationResponse struct {
	Locale   string `json:"locale"`
	Name     string `json:"name"`
	Category string `json:"category"`
	Duration string `json:"duration"`
}

// listTranslations returns every existing translation for one product —
// used by the mobile admin app to pre-fill each locale tab (blank tabs mean
// no translation exists yet for that locale).
func (h *productHandlers) listTranslations(w http.ResponseWriter, r *http.Request, id int) {
	translations, err := h.store.ListProductTranslations(r.Context(), id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load translations.")
		return
	}

	out := make([]productTranslationResponse, 0, len(translations))
	for _, t := range translations {
		out = append(out, productTranslationResponse{
			Locale:   t.Locale,
			Name:     t.Name,
			Category: t.Category,
			Duration: t.Duration,
		})
	}
	writeJSON(w, http.StatusOK, out)
}
```

- [ ] **Step 3: Wire the new routes in `main.go`**

In `backend/main.go`, add after the existing `/api/products/{id}` route block:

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
```

- [ ] **Step 4: Build**

Run: `cd /Users/frontend/workspace/me-github/myteslahubs-web/backend && go build ./...`
Expected: no output.

- [ ] **Step 5: Deploy and apply the migration**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/backend
GOOS=linux GOARCH=amd64 go build -o /tmp/myteslahubs-backend-new .
scp -i ~/.ssh/youtube-remote-webrtc_ed25519 /tmp/myteslahubs-backend-new root@157.180.73.79:/opt/myteslahubs-backend/myteslahubs-backend-new
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "chown myteslahubs-backend:myteslahubs-backend /opt/myteslahubs-backend/myteslahubs-backend-new && chmod 755 /opt/myteslahubs-backend/myteslahubs-backend-new && mv /opt/myteslahubs-backend/myteslahubs-backend-new /opt/myteslahubs-backend/myteslahubs-backend && systemctl restart myteslahubs-backend && sleep 1 && journalctl -u myteslahubs-backend -n 10 --no-pager"
rm /tmp/myteslahubs-backend-new
```
Expected in the journal output: a line reading `applied migration: 0011_create_product_translations`.

- [ ] **Step 6: Verify end-to-end against the live API**

```bash
ADMIN_TOKEN=$(curl -s -X POST https://identity.myteslahubs.com/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"identifier":"admin","password":"admin12345"}' --max-time 10 | python3 -c "import json,sys; print(json.load(sys.stdin)['data']['token'])")

# Add a Russian translation for product 16 (Tesla NFC Card)
curl -s -X PUT https://myteslahubs.com/api/products/16/translations/ru \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"Tesla NFC карта","category":"Аксессуары Tesla","duration":"Ключ-карта Tesla"}' \
  --max-time 10 -w "\nHTTP %{http_code}\n"

# Confirm it shows up translated in the RU product list
curl -s "https://myteslahubs.com/api/products?lang=ru" --max-time 10 | python3 -c "
import json,sys
d = json.load(sys.stdin)
p = next((p for p in d if p['id']==16), None)
print('found:', p)
"

# Confirm a product WITHOUT a ru translation (e.g. id 1) is absent from the ru list
curl -s "https://myteslahubs.com/api/products?lang=ru" --max-time 10 | python3 -c "
import json,sys
d = json.load(sys.stdin)
print('id 1 present:', any(p['id']==1 for p in d))
"

# Delete the test translation to leave the DB clean
curl -s -X DELETE https://myteslahubs.com/api/products/16/translations/ru \
  -H "Authorization: Bearer $ADMIN_TOKEN" --max-time 10 -w "\nHTTP %{http_code}\n"
```
Expected: the PUT returns `HTTP 204`; the product-16 lookup shows the Russian name/category/duration; `id 1 present: False`; the DELETE returns `HTTP 204`.

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add backend/handlers.go backend/main.go
git commit -m "feat(backend): add ?lang= to GET /api/products, translation CRUD endpoints

GET /api/products?lang=ru|uk|en now returns only products with a
translation for that locale, with name/category/duration swapped in
(no AZ fallback). New admin-gated endpoints:
GET /api/products/{id}/translations,
PUT/DELETE /api/products/{id}/translations/{locale}.

Verified end-to-end against the live API: adding a ru translation
makes it appear (translated) in ?lang=ru; an untranslated product is
absent from that same listing; deleting the translation is reflected
immediately."
```

---

## Task 3: Frontend — locale routing scaffolding (middleware, message files, layout)

**Files:**
- Create: `myteslahubs-web/middleware.ts`
- Create: `myteslahubs-web/messages/az.json`
- Create: `myteslahubs-web/messages/ru.json`
- Create: `myteslahubs-web/messages/uk.json`
- Create: `myteslahubs-web/messages/en.json`
- Create: `myteslahubs-web/app/i18n.js`
- Modify: `myteslahubs-web/app/layout.js`

**Interfaces:**
- Produces: `getLocale()` (reads the `x-locale` request header middleware sets, called from any Server Component), `getMessages(locale)` (returns the parsed JSON object for that locale, `az` if unrecognized)
- Consumes (by later tasks): every page under `app/[locale]/...` calls `getLocale()` + `getMessages(locale)` to get its strings

- [ ] **Step 1: Write the middleware**

Create `myteslahubs-web/middleware.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";

const LOCALES = ["ru", "uk", "en"];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const firstSegment = pathname.split("/")[1];

  const locale = LOCALES.includes(firstSegment) ? firstSegment : "az";

  const response = NextResponse.next();
  response.headers.set("x-locale", locale);
  return response;
}

export const config = {
  matcher: ["/((?!_next|api|.*\\..*).*)"],
};
```

This does NOT rewrite the URL — the `[locale]` route segment (Task 4) reads the prefix itself via Next's own dynamic segment matching. The middleware's only job here is making the resolved locale available to Server Components via `getLocale()` (Step 5), since middleware and the render tree don't share JS state directly.

- [ ] **Step 2: Write `messages/az.json`**

Create `myteslahubs-web/messages/az.json` with the site's existing Azerbaijani copy, organized by page:

```json
{
  "nav": {
    "home": "Ana Səhifə",
    "magaza": "Online Mağaza",
    "xidmet": "Xidmət",
    "itHeller": "IT Həllər",
    "sarj": "Şarj Məntəqələri",
    "elaqe": "Əlaqə"
  },
  "home": {
    "eyebrow": "MYTESLAHUBS QRUPU",
    "title": "Texnologiya, Avtomobil və Enerji Həllərində Etibarlı Tərəfdaşınız",
    "description": "Proqram təminatından tutmuş avtomobil servisinə və enerji infrastrukturuna qədər — bir ekosistem altında peşəkar həllər.",
    "ctaServices": "Xidmətlərimizə Bax",
    "ctaContact": "Bizimlə Əlaqə",
    "services": [
      {
        "href": "/magaza",
        "title": "Online Mağaza",
        "linkLabel": "Mağazaya bax →",
        "description": "Rəqəmsal abunəliklər (Gemini, Claude, Netflix) və Tesla-ya özəl rəqəmsal yeniləmələr — bir kataloqda.",
        "features": ["AI Abunəlikləri", "Tesla Rəqəmsal Yeniləmə", "CAN Bus Texnika"],
        "factStrong": "15+",
        "factText": "rəqəmsal məhsul və xidmət"
      },
      {
        "href": "/xidmet",
        "title": "Xidmət",
        "linkLabel": "Servisə bax →",
        "description": "Avtomobil və Tesla xidmətləri — servis, diaqnostika, orijinal ehtiyat hissələri, batareya xidməti.",
        "features": ["Diaqnostika", "Ehtiyat Hissələri", "Batareya Xidməti"],
        "factStrong": "15 dəqiqədə",
        "factText": "tam diaqnostika nəticəsi"
      },
      {
        "href": "/it-heller",
        "title": "IT Həllər",
        "linkLabel": "Sifariş ver →",
        "description": "Mobil və Web Tətbiq Hazırlanması — biznesiniz üçün fərdi proqram təminatı həlləri.",
        "features": ["iOS/Android", "Veb Platforma", "API İnteqrasiyası"],
        "factStrong": "50+",
        "factText": "tamamlanmış mobil/veb layihə"
      },
      {
        "href": "/sarj-menteqeleri",
        "title": "Şarj Məntəqələri",
        "linkLabel": "Ətraflı →",
        "description": "Şarj stansiyası quraşdırılması, CCS2/Charger kirayəsi və digər enerji həlləri (gələcəkdə genişlənəcək).",
        "features": ["Ev Şarjı", "Sürətli Şarj (DC)", "CCS2 Kirayə", "Charger Kirayə"],
        "factStrong": "30 dəqiqəyə",
        "factText": "tam şarj (DC sürətli stansiya ilə)"
      },
      {
        "href": "/layiheler",
        "title": "Layihələrim",
        "linkLabel": "Bütün proyektlər →",
        "description": "eSound, Nav, TV və digər canlı tətbiqlərimizin tam siyahısı və təsviri.",
        "features": ["eSound", "Nav", "TV", "Digər Layihələr"],
        "factStrong": "7+",
        "factText": "aktiv canlı layihə"
      }
    ],
    "stats": [
      { "num": "7+", "label": "Aktiv Layihə" },
      { "num": "1000+", "label": "Məmnun Müştəri" },
      { "num": "24/7", "label": "Texniki Dəstək" },
      { "num": "5+ il", "label": "Sektor Təcrübəsi" }
    ],
    "ctaBandTitle": "Layihənizi Birlikdə Quraq",
    "ctaBandText": "Xidmətlərimiz və ya əməkdaşlıq imkanları haqqında danışmaq üçün bizimlə əlaqə saxlayın.",
    "ctaBandButton": "Bizimlə Əlaqə"
  },
  "magaza": {
    "breadcrumb": "Online Mağaza",
    "eyebrow": "ONLINE MAĞAZA",
    "title": "Rəqəmsal Abunəliklər və Tesla Yeniləmələri",
    "description": "Gemini, Claude, Netflix kimi rəqəmsal abunəliklər və Tesla-ya özəl rəqəmsal güc/diaqnostika xidmətləri.",
    "orderButton": "Sifariş Ver",
    "productForOrder": "{name} üçün sifariş",
    "allCategories": "Hamısı"
  },
  "xidmet": {
    "breadcrumb": "Xidmət",
    "eyebrow": "XİDMƏT",
    "title": "Tesla Üzrə İxtisaslaşmış Servis və Diaqnostika",
    "description": "Orijinal ehtiyat hissələri, peşəkar diaqnostika və tam texniki dəstək — bir dayanacaqda.",
    "ctaLabel": "Servis Sifariş Et",
    "services": [
      { "title": "Diaqnostika", "description": "Tam kompüter diaqnostikası ilə problemin dəqiq mənbəyini tapırıq." },
      { "title": "Təmir və Baxım", "description": "Planlı baxım və nasazlıq təmiri — orijinal hissələrlə." },
      { "title": "Ehtiyat Hissələri", "description": "Orijinal Tesla ehtiyat hissələrinin təminatı və quraşdırılması." },
      { "title": "Batareya Xidməti", "description": "Batareya sağlamlığının yoxlanılması və servis dəstəyi." }
    ],
    "whyUsTitle": "Etibarlı Komanda, Sürətli Xidmət",
    "whyUsPoints": [
      "Sertifikatlı Tesla texniki heyəti",
      "Orijinal ehtiyat hissə zəmanəti",
      "Şəffaf qiymətləndirmə, gizli xərc yoxdur",
      "24 saat ərzində ilkin cavab"
    ],
    "ctaBandTitle": "Aracınız üçün servis vaxtı planlaşdırın",
    "ctaBandText": "Komandamız sizinlə əlaqə saxlayıb ən uyğun vaxtı təyin edəcək.",
    "ctaBandButton": "İndi Sifariş Ver"
  },
  "itHeller": {
    "breadcrumb": "IT Həllər",
    "eyebrow": "IT HƏLLƏR",
    "title": "Biznesiniz üçün Fərdi Proqram Təminatı Həlləri",
    "description": "İdeyadan MVP-yə, sonra tam icraya qədər — mobil tətbiq, veb platforma və inteqrasiyalar.",
    "ctaLabel": "Layihəni Müzakirə Et",
    "servicesTitle": "Xidmətlərimiz",
    "servicesSubtitle": "Tələbinizə uyğun format seçin.",
    "services": [
      { "title": "Mobil Tətbiq (iOS/Android)", "description": "Native və ya cross-platform mobil tətbiq hazırlanması." },
      { "title": "Veb Platforma", "description": "Korporativ saytlar, admin panellər, daxili sistemlər." },
      { "title": "İnteqrasiya və API", "description": "Ödəniş sistemləri, xarici servislərlə inteqrasiya." },
      { "title": "Dəstək və İnkişaf", "description": "Buraxılışdan sonra davamlı texniki dəstək." }
    ],
    "processTitle": "Necə İşləyir?",
    "steps": [
      { "title": "Müzakirə", "description": "İhtiyaclarınızı dinləyirik" },
      { "title": "Təklif", "description": "Əhatə və qiymət təqdim edirik" },
      { "title": "İcra", "description": "Mərhələli inkişaf və test" },
      { "title": "Dəstək", "description": "Buraxılış sonrası dəstək" }
    ],
    "contactTitle": "Layihənizi Danışaq",
    "contactSubtitle": "Formu doldurun, komandamız sizinlə əlaqə saxlayacaq."
  },
  "sarj": {
    "breadcrumb": "Şarj Məntəqələri",
    "eyebrow": "ŞARJ MƏNTƏQƏLƏRİ",
    "title": "Şarj İnfrastrukturu və Enerji Həlləri",
    "description": "Ev, ofis və kommersiya obyektləri üçün şarj stansiyası layihələndirilməsi və quraşdırılması.",
    "ctaLabel": "Layihə Sifariş Et",
    "services": [
      { "title": "Ev Şarj Stansiyası", "description": "Fərdi evlər üçün Wallbox tipli şarj məntəqəsinin quraşdırılması." },
      { "title": "Kommersiya Həlləri", "description": "Ofis, ticarət mərkəzi və avtoparklar üçün çoxstansiyalı sistemlər." },
      { "title": "Sürətli Şarj (DC)", "description": "Yüksək güclü DC sürətli şarj stansiyalarının quraşdırılması." },
      { "title": "Enerji İnteqrasiyası", "description": "Günəş paneli və batareya saxlama sistemləri ilə inteqrasiya." },
      { "title": "CCS2 Adapter Kirayəsi", "description": "CCS2 şarj adapterinin qısa və uzunmüddətli kirayə xidməti." },
      { "title": "Portativ Charger Kirayəsi", "description": "Mobil/portativ şarj cihazlarının kirayə xidməti — səyahət və müvəqqəti ehtiyaclar üçün." }
    ],
    "whyUsTitle": "Etibarlı Layihələndirmə, Sürətli Quraşdırma",
    "whyUsPoints": [
      "Sertifikatlı elektrik mühəndisləri",
      "Bütün standartlara uyğun avadanlıq",
      "Layihədən sonra texniki dəstək",
      "Şəffaf qiymətləndirmə"
    ],
    "mapTitle": "Şarj Stansiyaları Xəritəsi",
    "mapText": "Quraşdırdığımız və xidmət göstərdiyimiz stansiyaların yerlərini ayrıca xəritə səhifəmizdə görün.",
    "mapButton": "Xəritəyə Bax",
    "ctaBandTitle": "Enerji layihənizi planlaşdırın",
    "ctaBandText": "Komandamız obyektinizə uyğun ən optimal həlli təklif edəcək.",
    "ctaBandButton": "İndi Sifariş Ver"
  },
  "elaqe": {
    "breadcrumb": "Əlaqə",
    "eyebrow": "ƏLAQƏ",
    "title": "Bizimlə Əlaqə Saxlayın",
    "description": "Sualınız, sifarişiniz və ya əməkdaşlıq təklifiniz üçün formu doldurun — komandamız ən qısa müddətdə geri dönəcək.",
    "infoItems": [
      { "icon": "fa-phone", "title": "Telefon", "value": "+994 XX XXX XX XX" },
      { "icon": "fa-envelope", "title": "Email", "value": "info@myteslahubs.com" },
      { "icon": "fa-location-dot", "title": "Ünvan", "value": "Bakı, Azərbaycan" },
      { "icon": "fa-telegram", "title": "Telegram", "value": "@myteslahubs", "brand": true }
    ],
    "form": {
      "nameLabel": "Ad Soyad",
      "namePlaceholder": "Adınız",
      "phoneLabel": "Telefon",
      "addressLabel": "Ünvan",
      "addressPlaceholder": "Ünvanınız",
      "locateButton": "Cari məkanı əlavə et",
      "locateButtonLoading": "Məkan alınır...",
      "locateButtonDone": "Məkan əlavə edildi ✓",
      "photoLabel": "Şəkil",
      "photoUrlLabel": "və ya şəkil linkini yapışdırın",
      "photoChecking": "Şəkil yoxlanılır...",
      "messageLabel": "Mesajınız",
      "messagePlaceholder": "Qısa təsvir yazın...",
      "submitButton": "Göndər",
      "successMessage": "Mesajınız göndərildi. Komandamız ən qısa müddətdə sizinlə əlaqə saxlayacaq.",
      "genericError": "Mesaj göndərilmədi. Zəhmət olmasa yenidən cəhd edin.",
      "networkError": "Mesaj göndərilmədi. İnternet bağlantınızı yoxlayın.",
      "locationUnsupported": "Bu cihazda məkan xidməti dəstəklənmir.",
      "locationError": "Məkan alınmadı. Zəhmət olmasa icazə verin.",
      "photoUnsupported": "Bu şəkil formatı dəstəklənmir. Zəhmət olmasa JPEG və ya PNG formatında şəkil seçin.",
      "photoUrlInvalid": "Zəhmət olmasa düzgün bir link daxil edin (http:// və ya https:// ilə).",
      "photoUrlBroken": "Bu link bir şəkil kimi açılmadı. Zəhmət olmasa linki yoxlayın.",
      "phoneInvalidPrefix": "Operator kodu düzgün deyil (məs. 50, 51, 55, 70, 77, 99).",
      "phoneInvalidFormat": "Zəhmət olmasa düzgün nömrə daxil edin (+994 XX XXX XX XX)."
    }
  },
  "layiheler": {
    "breadcrumb": "Layihələrim",
    "eyebrow": "LAYİHƏLƏRİM",
    "title": "Canlı Layihələrimiz",
    "description": "MyTeslaHubs qrupunun aktiv tətbiq və platformalarına buradan keçid edin.",
    "projects": [
      { "title": "eSound", "description": "EV Sound FX-style driving simulator + musiqi platforması." },
      { "title": "Nav", "description": "Tesla brauzeri üçün phone-free turn-by-turn naviqasiya." },
      { "title": "TV", "description": "Tesla video streaming + müştəri hesabları platforması." },
      { "title": "Digər Layihələr", "description": "AutoPulse, AutoParts və digər canlı layihələr." }
    ]
  },
  "footer": {
    "home": "Ana Səhifə"
  }
}
```

- [ ] **Step 2b: Write `messages/ru.json`, `messages/uk.json`, `messages/en.json`**

Create the same structure translated into Russian, Ukrainian, and English respectively. Each file must have the exact same keys as `az.json` (same nesting, same array lengths) so `getMessages()` callers can rely on identical shape regardless of locale. Translate every string value; keep `icon`/`href`/`brand` values (non-text, structural) unchanged from `az.json`.

This step produces three files of substantial length — write each one by translating `az.json`'s content faithfully into the target language, preserving the JSON structure exactly.

- [ ] **Step 3: Verify all four JSON files parse correctly**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
for f in messages/*.json; do
  python3 -c "import json; json.load(open('$f')); print('$f OK')"
done
```
Expected: `messages/az.json OK`, `messages/en.json OK`, `messages/ru.json OK`, `messages/uk.json OK` (four lines, no errors).

- [ ] **Step 4: Verify all four files have identical key structure**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
python3 -c "
import json

def keys(obj, prefix=''):
    result = set()
    if isinstance(obj, dict):
        for k, v in obj.items():
            path = f'{prefix}.{k}' if prefix else k
            result.add(path)
            result |= keys(v, path)
    elif isinstance(obj, list):
        for item in obj:
            result |= keys(item, prefix + '[]')
    return result

az = keys(json.load(open('messages/az.json')))
for locale in ['ru', 'uk', 'en']:
    other = keys(json.load(open(f'messages/{locale}.json')))
    missing = az - other
    extra = other - az
    if missing or extra:
        print(f'{locale}: MISMATCH missing={missing} extra={extra}')
    else:
        print(f'{locale}: OK, matches az.json structure')
"
```
Expected: `ru: OK, matches az.json structure`, `uk: OK, matches az.json structure`, `en: OK, matches az.json structure`. If any locale reports a mismatch, fix that JSON file's structure to match `az.json` before proceeding.

- [ ] **Step 5: Write the `app/i18n.js` loader**

Create `myteslahubs-web/app/i18n.js`:

```js
import { headers } from "next/headers";
import az from "../messages/az.json";
import ru from "../messages/ru.json";
import uk from "../messages/uk.json";
import en from "../messages/en.json";

const MESSAGES = { az, ru, uk, en };

// Reads the locale the middleware resolved for this request. Server
// Components only — relies on next/headers, which throws if called from a
// Client Component.
export async function getLocale() {
  const headerList = await headers();
  const locale = headerList.get("x-locale");
  return locale && MESSAGES[locale] ? locale : "az";
}

// Returns the full message tree for a locale — "az" for anything
// unrecognized, so a typo'd locale never crashes a page.
export function getMessages(locale) {
  return MESSAGES[locale] || MESSAGES.az;
}
```

- [ ] **Step 6: Update `app/layout.js` for locale-aware `<html lang>`**

Replace the full content of `myteslahubs-web/app/layout.js`:

```jsx
import "./globals.css";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import { getLocale } from "./i18n";

export const metadata = {
  title: "MyTeslaHubs",
  description: "MyTeslaHubs — Avtomobil, IT və Enerji Həlləri",
};

export default async function RootLayout({ children }) {
  const locale = await getLocale();

  return (
    <html lang={locale}>
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css"
          rel="stylesheet"
        />
      </head>
      <body>
        <Navbar locale={locale} />
        {children}
        <Footer />
      </body>
    </html>
  );
}
```

Note: `Navbar` now receives `locale` as a prop — Task 5 updates `Navbar.jsx` itself to use it. Until Task 5 lands, `Navbar` will simply ignore this new prop (no breakage).

- [ ] **Step 7: Verify the app still builds (pages haven't moved yet — this task only adds infrastructure)**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run build 2>&1 | tail -20
```
Expected: build succeeds. `layout.js` now uses `getLocale()`, which reads a header the middleware sets — since middleware runs on every non-API, non-static request per the `matcher` config, this resolves correctly even though no `[locale]` page segment exists yet (`getLocale()` will simply always return `"az"` until Task 4 moves pages under `[locale]`, since the middleware's prefix-detection only ever sees non-locale paths right now).

- [ ] **Step 8: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add middleware.ts messages/ app/i18n.js app/layout.js
git commit -m "feat(i18n): add locale middleware, message dictionaries, and loader

middleware.ts resolves az (default, no prefix) vs ru/uk/en (prefixed)
from the URL and passes it via an x-locale header. messages/*.json
holds the site's static copy per locale, translated from the existing
Azerbaijani source. app/i18n.js exposes getLocale() (Server
Components) and getMessages(locale). layout.js now sets <html lang>
from the resolved locale."
```

---

## Task 4: Frontend — move pages under `[locale]`, wire translated copy

**Files:**
- Move + Modify: `app/page.js` → `app/[locale]/page.js`
- Move + Modify: `app/magaza/page.js` → `app/[locale]/magaza/page.js` (and its `page.module.css`, `FilterChips.jsx`, `FilterChips.module.css` move alongside, unmodified except FilterChips's "Hamısı" label)
- Move + Modify: `app/xidmet/page.js` → `app/[locale]/xidmet/page.js`
- Move + Modify: `app/it-heller/page.js` → `app/[locale]/it-heller/page.js`
- Move + Modify: `app/sarj-menteqeleri/page.js` → `app/[locale]/sarj-menteqeleri/page.js` (and `app/sarj-menteqeleri/xerite/page.js` → `app/[locale]/sarj-menteqeleri/xerite/page.js`, copy unmodified — it's a map, not text-heavy, per spec's "out of scope" for dynamic DB content translation)
- Move + Modify: `app/elaqe/page.js` → `app/[locale]/elaqe/page.js`
- Move + Modify: `app/layiheler/page.js` → `app/[locale]/layiheler/page.js`
- Move: `app/privacy/page.js` → `app/[locale]/privacy/page.js` (already English, no text changes needed)
- Modify: `app/components/ContactForm.jsx` — accept a `messages` prop for its labels/errors instead of hardcoded Azerbaijani strings

**Interfaces:**
- Consumes: `getLocale()`, `getMessages(locale)` from `app/i18n.js` (Task 3)
- Produces: every page under `[locale]` is a Server Component reading `const locale = await getLocale(); const messages = getMessages(locale);` at the top, passing `messages.<page>` down to its JSX and to any Client Component that needs strings (like `ContactForm`)

- [ ] **Step 1: Move all page directories under `app/[locale]/`**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/app
mkdir -p "[locale]"
git mv page.js page.module.css "[locale]/" 2>/dev/null || mv page.js page.module.css "[locale]/"
git mv magaza "[locale]/" 2>/dev/null || mv magaza "[locale]/"
git mv xidmet "[locale]/" 2>/dev/null || mv xidmet "[locale]/"
git mv it-heller "[locale]/" 2>/dev/null || mv it-heller "[locale]/"
git mv sarj-menteqeleri "[locale]/" 2>/dev/null || mv sarj-menteqeleri "[locale]/"
git mv elaqe "[locale]/" 2>/dev/null || mv elaqe "[locale]/"
git mv layiheler "[locale]/" 2>/dev/null || mv layiheler "[locale]/"
git mv privacy "[locale]/" 2>/dev/null || mv privacy "[locale]/"
```

(`components/` and `globals.css` stay directly under `app/` — they're shared, not per-page.)

- [ ] **Step 2: Rewrite `app/[locale]/page.js` (homepage) to use translated messages**

Replace the full content:

```jsx
import Link from "next/link";
import Reveal from "../components/Reveal";
import { getMessages } from "../i18n";
import styles from "./page.module.css";

export default async function HomePage({ params }) {
  const { locale } = await params;
  const t = getMessages(locale).home;

  return (
    <>
      <div className={styles.hero}>
        <div className="eyebrow">{t.eyebrow}</div>
        <h1>{t.title}</h1>
        <p>{t.description}</p>
        <div className={styles.heroActions}>
          <Link className="btn-primary" href="/xidmet">
            {t.ctaServices}
          </Link>
          <Link className="btn-outline" href="/elaqe">
            {t.ctaContact}
          </Link>
        </div>

        <div className={styles.heroServices}>
          {t.services.map((service) => (
            <div key={service.href}>
              <Reveal>
                <div className={styles.serviceCard}>
                  <div className={styles.media}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={
                        {
                          "/magaza": "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?q=80&w=900",
                          "/xidmet": "https://images.unsplash.com/photo-1503376780353-7e6692767b70?q=80&w=900",
                          "/it-heller": "https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?q=80&w=900",
                          "/sarj-menteqeleri": "https://images.unsplash.com/photo-1606664515524-ed2f786a0bd6?q=80&w=900",
                          "/layiheler": "https://images.unsplash.com/photo-1519389950473-47ba0277781c?q=80&w=900",
                        }[service.href]
                      }
                      alt=""
                    />
                    <div className={styles.mediaIcon}>
                      <i
                        className={`fa-solid ${
                          {
                            "/magaza": "fa-store",
                            "/xidmet": "fa-car",
                            "/it-heller": "fa-mobile-screen",
                            "/sarj-menteqeleri": "fa-charging-station",
                            "/layiheler": "fa-diagram-project",
                          }[service.href]
                        }`}
                      ></i>
                    </div>
                  </div>
                  <div className={styles.body}>
                    <div className={styles.bodyTop}>
                      <h3>{service.title}</h3>
                      <Link className={styles.cardLink} href={service.href}>
                        {service.linkLabel}
                      </Link>
                    </div>
                    <p>{service.description}</p>
                    <div className={styles.features}>
                      {service.features.map((feature) => (
                        <span key={feature}>{feature}</span>
                      ))}
                    </div>
                  </div>
                </div>
              </Reveal>
              <Reveal>
                <div className={styles.factStrip}>
                  <i
                    className={`fa-solid ${
                      {
                        "/magaza": "fa-cart-shopping",
                        "/xidmet": "fa-magnifying-glass",
                        "/it-heller": "fa-rocket",
                        "/sarj-menteqeleri": "fa-bolt",
                        "/layiheler": "fa-diagram-project",
                      }[service.href]
                    } ${styles.factIcon}`}
                  ></i>
                  <span className={styles.factText}>
                    <strong>{service.factStrong}</strong> {service.factText}
                  </span>
                </div>
              </Reveal>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.stats}>
        {t.stats.map((stat) => (
          <div className={styles.stat} key={stat.label}>
            <div className={styles.statNum}>{stat.num}</div>
            <div className={styles.statLabel}>{stat.label}</div>
          </div>
        ))}
      </div>

      <div className="cta-band">
        <h2>{t.ctaBandTitle}</h2>
        <p>{t.ctaBandText}</p>
        <Link className="btn-primary" href="/elaqe">
          {t.ctaBandButton}
        </Link>
      </div>
    </>
  );
}
```

Note: the `image`/`icon` fields were dropped from `messages/*.json`'s `home.services` entries (Task 3) since they're not text — this rewrite reconstructs them via a small lookup keyed by `href`, keeping the JSON files pure-text. The `href` values themselves (`/magaza`, `/xidmet`, etc.) stay un-prefixed — Next.js `Link` automatically preserves the current locale prefix when `next.config`'s routing is locale-aware... **actually, since this plan does NOT use Next's built-in i18n routing (no i18n config in next.config.mjs, per Task 3's approach of custom middleware instead)**, `Link href="/magaza"` will NOT automatically get an `/ru` prefix when the user is on `/ru`. This must be handled: see Step 2b below.

- [ ] **Step 2b: Add a locale-aware `Link` wrapper**

Create `myteslahubs-web/app/components/LocaleLink.jsx`:

```jsx
import Link from "next/link";

// Wraps next/link so every internal href gets the current locale's prefix
// automatically (az has none, ru/uk/en get /ru, /uk, /en). Pages pass the
// plain unprefixed path (e.g. "/magaza") same as before this project —
// this component is the only place that knows about prefixing.
export default function LocaleLink({ href, locale, ...props }) {
  const prefix = locale && locale !== "az" ? `/${locale}` : "";
  const finalHref = href === "/" ? prefix || "/" : `${prefix}${href}`;
  return <Link href={finalHref} {...props} />;
}
```

Then, in `app/[locale]/page.js` (Step 2's file), replace every `import Link from "next/link";` and `<Link ... href="...">` usage with `LocaleLink` and pass `locale={locale}` on each usage:

```jsx
import LocaleLink from "../components/LocaleLink";
```

and change every `<Link className=... href="/xidmet">` to `<LocaleLink locale={locale} className=... href="/xidmet">` (same pattern for every `<Link>` in the file: `href="/elaqe"`, `href={service.href}`).

- [ ] **Step 3: Rewrite `app/[locale]/magaza/page.js`**

Replace the full content:

```jsx
import Breadcrumb from "../../components/Breadcrumb";
import PageHero from "../../components/PageHero";
import LocaleLink from "../../components/LocaleLink";
import FilterChips from "./FilterChips";
import { getMessages } from "../../i18n";
import styles from "./page.module.css";

export const revalidate = 60;

async function getProducts(locale) {
  const langParam = locale && locale !== "az" ? `?lang=${locale}` : "";
  const response = await fetch(`https://myteslahubs.com/api/products${langParam}`, {
    next: { revalidate: 60 },
  });
  if (!response.ok) return [];
  return response.json();
}

export default async function MagazaPage({ params }) {
  const { locale } = await params;
  const t = getMessages(locale).magaza;
  const homeLabel = getMessages(locale).nav.home;
  const PRODUCTS = await getProducts(locale);
  const CATEGORIES = [...new Set(PRODUCTS.map((p) => p.category))];

  return (
    <>
      <Breadcrumb
        locale={locale}
        items={[{ href: "/", label: homeLabel }, { label: t.breadcrumb }]}
      />
      <PageHero
        eyebrow={t.eyebrow}
        title={t.title}
        description={t.description}
      />
      <div className={styles.content}>
        <FilterChips
          categories={CATEGORIES}
          products={PRODUCTS}
          gridClassName={styles.shopGrid}
          allLabel={t.allCategories}
        >
          {PRODUCTS.map((product) => (
            <div className={styles.shopCard} key={product.id}>
              {product.imageUrl ? (
                <div className={`${styles.tile} ${styles.tileWithImage}`}>
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    className={styles.tileImage}
                  />
                  {product.badge && (
                    <span className={styles.tileBadge}>{product.badge}</span>
                  )}
                </div>
              ) : (
                <div className={styles.tile} style={{ background: product.gradient }}>
                  <i className={`fa-solid ${product.icon}`}></i>
                  {product.badge && (
                    <span className={styles.tileBadge}>{product.badge}</span>
                  )}
                </div>
              )}
              <div className={styles.info}>
                <h3>{product.name}</h3>
                <div className={styles.duration}>{product.duration}</div>
                <div className={styles.priceRow}>
                  <span className={styles.price}>
                    {product.price} {product.currency}
                  </span>
                  <span className={styles.priceUnit}>{product.unit}</span>
                </div>
                <LocaleLink
                  locale={locale}
                  className={styles.buyButton}
                  href={`/elaqe?category=order-magaza&product=${encodeURIComponent(product.name)}&productPrice=${encodeURIComponent(`${product.price} ${product.currency}` + (product.unit ? " " + product.unit : ""))}&productCategory=${encodeURIComponent(product.category)}&productDuration=${encodeURIComponent(product.duration || "")}`}
                >
                  {t.orderButton}
                </LocaleLink>
              </div>
            </div>
          ))}
        </FilterChips>
      </div>
    </>
  );
}
```

- [ ] **Step 4: Update `Breadcrumb.jsx` and `FilterChips.jsx` for locale-aware links and the "Hamısı" label**

In `app/components/Breadcrumb.jsx`, replace:

```jsx
import Link from "next/link";
import styles from "./Breadcrumb.module.css";

export default function Breadcrumb({ items }) {
  return (
    <div className={styles.bar}>
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        return (
          <span key={item.label}>
            {item.href && !isLast ? (
              <Link href={item.href}>{item.label}</Link>
            ) : (
              <span className={styles.current}>{item.label}</span>
            )}
            {!isLast && <span className={styles.sep}>/</span>}
          </span>
        );
      })}
    </div>
  );
}
```

with:

```jsx
import LocaleLink from "./LocaleLink";
import styles from "./Breadcrumb.module.css";

export default function Breadcrumb({ items, locale }) {
  return (
    <div className={styles.bar}>
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        return (
          <span key={item.label}>
            {item.href && !isLast ? (
              <LocaleLink locale={locale} href={item.href}>
                {item.label}
              </LocaleLink>
            ) : (
              <span className={styles.current}>{item.label}</span>
            )}
            {!isLast && <span className={styles.sep}>/</span>}
          </span>
        );
      })}
    </div>
  );
}
```

In `app/[locale]/magaza/FilterChips.jsx`, find the hardcoded `const ALL = "Hamısı";` and the component's prop signature; replace:

```jsx
"use client";

import { useState } from "react";
import styles from "./FilterChips.module.css";

const ALL = "Hamısı";

export default function FilterChips({ categories, products, children, gridClassName }) {
  const [active, setActive] = useState(ALL);
```

with:

```jsx
"use client";

import { useState } from "react";
import styles from "./FilterChips.module.css";

export default function FilterChips({ categories, products, children, gridClassName, allLabel }) {
  const ALL = allLabel || "Hamısı";
  const [active, setActive] = useState(ALL);
```

(The rest of `FilterChips.jsx` is unchanged — it already uses the `ALL` constant everywhere, which now resolves to the translated label passed in as a prop.)

- [ ] **Step 5: Rewrite `app/[locale]/xidmet/page.js`**

Replace the full content:

```jsx
import Breadcrumb from "../../components/Breadcrumb";
import PageHero from "../../components/PageHero";
import ServiceGrid from "../../components/ServiceGrid";
import WhyUs from "../../components/WhyUs";
import { getMessages } from "../../i18n";
import styles from "./page.module.css";

const ICONS = ["fa-magnifying-glass", "fa-gears", "fa-puzzle-piece", "fa-battery-full"];

export default async function XidmetPage({ params }) {
  const { locale } = await params;
  const messages = getMessages(locale);
  const t = messages.xidmet;
  const homeLabel = messages.nav.home;

  const services = t.services.map((s, i) => ({ ...s, icon: ICONS[i] }));

  return (
    <>
      <Breadcrumb locale={locale} items={[{ href: "/", label: homeLabel }, { label: t.breadcrumb }]} />
      <PageHero
        eyebrow={t.eyebrow}
        title={t.title}
        description={t.description}
        ctaLabel={t.ctaLabel}
        ctaHref="/elaqe?category=order-xidmet"
      />
      <div className={styles.content}>
        <ServiceGrid items={services} />
        <WhyUs
          image="https://images.unsplash.com/photo-1617788138017-80ad40651399?q=80&w=900"
          title={t.whyUsTitle}
          points={t.whyUsPoints}
        />
        <div className="cta-band">
          <h2>{t.ctaBandTitle}</h2>
          <p>{t.ctaBandText}</p>
          <a className="btn-primary" href="/elaqe?category=order-xidmet">
            {t.ctaBandButton}
          </a>
        </div>
      </div>
    </>
  );
}
```

Note: `PageHero`'s `ctaHref` and the final `<a>` still use plain `href`/`ctaHref` (not `LocaleLink`) — these point at `/elaqe` with query params that must survive locale prefixing too. Extend `PageHero.jsx` and this raw `<a>` to prefix correctly: see Step 5b.

- [ ] **Step 5b: Make `PageHero`'s CTA and raw `<a>` links locale-aware**

In `app/components/PageHero.jsx`, replace:

```jsx
import Link from "next/link";
import styles from "./PageHero.module.css";

export default function PageHero({ eyebrow, title, description, ctaLabel, ctaHref }) {
  return (
    <div className={styles.hero}>
      <div className={styles.heroInner}>
        <div className={styles.textBlock}>
          <div className="eyebrow">{eyebrow}</div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {ctaLabel && ctaHref && (
          <Link className="btn-primary" href={ctaHref}>
            {ctaLabel}
          </Link>
        )}
      </div>
    </div>
  );
}
```

with:

```jsx
import LocaleLink from "./LocaleLink";
import styles from "./PageHero.module.css";

export default function PageHero({ eyebrow, title, description, ctaLabel, ctaHref, locale }) {
  return (
    <div className={styles.hero}>
      <div className={styles.heroInner}>
        <div className={styles.textBlock}>
          <div className="eyebrow">{eyebrow}</div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {ctaLabel && ctaHref && (
          <LocaleLink locale={locale} className="btn-primary" href={ctaHref}>
            {ctaLabel}
          </LocaleLink>
        )}
      </div>
    </div>
  );
}
```

Then in `app/[locale]/xidmet/page.js` (and every other page using `<PageHero ctaHref=...>`), add `locale={locale}` to the `<PageHero>` call, and replace the page's own raw `<a className="btn-primary" href="/elaqe?category=order-xidmet">` with `<LocaleLink locale={locale} className="btn-primary" href="/elaqe?category=order-xidmet">` (importing `LocaleLink` from `"../../components/LocaleLink"` at the top of that file).

Apply this same `<PageHero locale={locale} ...>` + raw-`<a>`-to-`LocaleLink` treatment to every page in Steps 5-9 below.

- [ ] **Step 6: Rewrite `app/[locale]/it-heller/page.js`**

Replace the full content:

```jsx
import { Suspense } from "react";
import Breadcrumb from "../../components/Breadcrumb";
import PageHero from "../../components/PageHero";
import ServiceGrid from "../../components/ServiceGrid";
import ProcessSteps from "../../components/ProcessSteps";
import ContactForm from "../../components/ContactForm";
import { getMessages } from "../../i18n";
import styles from "./page.module.css";

const ICONS = ["fa-mobile-screen-button", "fa-globe", "fa-plug", "fa-headset"];

export default async function ItHellerPage({ params }) {
  const { locale } = await params;
  const messages = getMessages(locale);
  const t = messages.itHeller;
  const homeLabel = messages.nav.home;

  const services = t.services.map((s, i) => ({ ...s, icon: ICONS[i] }));

  return (
    <>
      <Breadcrumb locale={locale} items={[{ href: "/", label: homeLabel }, { label: t.breadcrumb }]} />
      <PageHero
        locale={locale}
        eyebrow={t.eyebrow}
        title={t.title}
        description={t.description}
        ctaLabel={t.ctaLabel}
        ctaHref="/elaqe?category=order-it-heller"
      />
      <div className={styles.content}>
        <div className={styles.secHead}>
          <h2>{t.servicesTitle}</h2>
          <p>{t.servicesSubtitle}</p>
        </div>
        <ServiceGrid items={services} />

        <div className={styles.secHead}>
          <h2>{t.processTitle}</h2>
        </div>
        <ProcessSteps steps={t.steps} />

        <div className={styles.secHead}>
          <h2>{t.contactTitle}</h2>
          <p>{t.contactSubtitle}</p>
        </div>
        <Suspense fallback={null}>
          <ContactForm messages={messages.elaqe.form} />
        </Suspense>
      </div>
    </>
  );
}
```

- [ ] **Step 7: Rewrite `app/[locale]/sarj-menteqeleri/page.js`**

Replace the full content:

```jsx
import Breadcrumb from "../../components/Breadcrumb";
import PageHero from "../../components/PageHero";
import ServiceGrid from "../../components/ServiceGrid";
import WhyUs from "../../components/WhyUs";
import LocaleLink from "../../components/LocaleLink";
import { getMessages } from "../../i18n";
import styles from "./page.module.css";

const ICONS = [
  "fa-house-signal",
  "fa-building",
  "fa-bolt",
  "fa-solar-panel",
  "fa-plug-circle-bolt",
  "fa-charging-station",
];

export default async function SarjMenteqeleriPage({ params }) {
  const { locale } = await params;
  const messages = getMessages(locale);
  const t = messages.sarj;
  const homeLabel = messages.nav.home;

  const services = t.services.map((s, i) => ({ ...s, icon: ICONS[i] }));

  return (
    <>
      <Breadcrumb
        locale={locale}
        items={[{ href: "/", label: homeLabel }, { label: t.breadcrumb }]}
      />
      <PageHero
        locale={locale}
        eyebrow={t.eyebrow}
        title={t.title}
        description={t.description}
        ctaLabel={t.ctaLabel}
        ctaHref="/elaqe?category=order-sarj"
      />
      <div className={styles.content}>
        <ServiceGrid items={services} />
        <WhyUs
          image="https://images.unsplash.com/photo-1593941707882-a5bba14938c7?q=80&w=900"
          title={t.whyUsTitle}
          points={t.whyUsPoints}
        />

        <div className={styles.secHead}>
          <h2>{t.mapTitle}</h2>
          <p>{t.mapText}</p>
        </div>
        <div className={styles.mapCta}>
          <LocaleLink locale={locale} className="btn-primary" href="/sarj-menteqeleri/xerite">
            <i className="fa-solid fa-map-location-dot" style={{ marginRight: 8 }}></i>
            {t.mapButton}
          </LocaleLink>
        </div>

        <div className="cta-band">
          <h2>{t.ctaBandTitle}</h2>
          <p>{t.ctaBandText}</p>
          <LocaleLink locale={locale} className="btn-primary" href="/elaqe?category=order-sarj">
            {t.ctaBandButton}
          </LocaleLink>
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 8: Rewrite `app/[locale]/elaqe/page.js`**

Replace the full content:

```jsx
import { Suspense } from "react";
import Breadcrumb from "../../components/Breadcrumb";
import PageHero from "../../components/PageHero";
import ContactForm from "../../components/ContactForm";
import { getMessages } from "../../i18n";
import styles from "./page.module.css";

export default async function ElaqePage({ params }) {
  const { locale } = await params;
  const messages = getMessages(locale);
  const t = messages.elaqe;
  const homeLabel = messages.nav.home;

  return (
    <>
      <Breadcrumb locale={locale} items={[{ href: "/", label: homeLabel }, { label: t.breadcrumb }]} />
      <PageHero eyebrow={t.eyebrow} title={t.title} description={t.description} />
      <div className={styles.content}>
        <div>
          {t.infoItems.map((item) => (
            <div className={styles.infoItem} key={item.title}>
              <div className={styles.infoIcon}>
                <i className={`${item.brand ? "fa-brands" : "fa-solid"} ${item.icon}`}></i>
              </div>
              <div>
                <h4>{item.title}</h4>
                <p>{item.value}</p>
              </div>
            </div>
          ))}
        </div>
        <Suspense fallback={null}>
          <ContactForm messages={t.form} />
        </Suspense>
      </div>
    </>
  );
}
```

- [ ] **Step 9: Rewrite `app/[locale]/layiheler/page.js`**

Replace the full content:

```jsx
import Breadcrumb from "../../components/Breadcrumb";
import PageHero from "../../components/PageHero";
import { getMessages } from "../../i18n";
import styles from "./page.module.css";

const ICONS = ["fa-music", "fa-map-location-dot", "fa-tv", "fa-ellipsis"];

export default async function LayihelerPage({ params }) {
  const { locale } = await params;
  const messages = getMessages(locale);
  const t = messages.layiheler;
  const homeLabel = messages.nav.home;

  const projects = t.projects.map((p, i) => ({ ...p, icon: ICONS[i] }));

  return (
    <>
      <Breadcrumb locale={locale} items={[{ href: "/", label: homeLabel }, { label: t.breadcrumb }]} />
      <PageHero eyebrow={t.eyebrow} title={t.title} description={t.description} />
      <div className={styles.content}>
        <div className={styles.grid}>
          {projects.map((project) => (
            <div className={styles.card} key={project.title}>
              <div className={styles.icon}>
                <i className={`fa-solid ${project.icon}`}></i>
              </div>
              <h3>{project.title}</h3>
              <p>{project.description}</p>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 10: Update `ContactForm.jsx` to accept a `messages` prop**

Fetch the current file to see its exact structure before editing:

```bash
cat /Users/frontend/workspace/me-github/myteslahubs-web/app/components/ContactForm.jsx
```

Replace every hardcoded Azerbaijani string in the file with a lookup on a new `messages` prop, following this mapping (the prop shape matches `messages.elaqe.form` from `messages/az.json`, Task 3):

- The component signature `export default function ContactForm() {` becomes `export default function ContactForm({ messages }) {`
- `"Ad Soyad"` label → `{messages.nameLabel}`
- `placeholder="Adınız"` → `placeholder={messages.namePlaceholder}`
- `"Telefon"` label → `{messages.phoneLabel}`
- `"Operator kodu düzgün deyil (məs. 50, 51, 55, 70, 77, 99)."` → `messages.phoneInvalidPrefix`
- `"Zəhmət olmasa düzgün nömrə daxil edin (+994 XX XXX XX XX)."` → `messages.phoneInvalidFormat`
- `"Ünvan"` label → `{messages.addressLabel}`
- `placeholder="Ünvanınız"` → `placeholder={messages.addressPlaceholder}`
- `"Bu cihazda məkan xidməti dəstəklənmir."` → `messages.locationUnsupported`
- `"Məkan alınmadı. Zəhmət olmasa icazə verin."` → `messages.locationError`
- `"Məkan alınır..."` / `"Məkan əlavə edildi ✓"` / `"Cari məkanı əlavə et"` → `messages.locateButtonLoading` / `messages.locateButtonDone` / `messages.locateButton`
- `"Şəkil"` label → `{messages.photoLabel}`
- `"Bu şəkil formatı dəstəklənmir. Zəhmət olmasa JPEG və ya PNG formatında şəkil seçin."` → `messages.photoUnsupported`
- `"və ya şəkil linkini yapışdırın"` → `{messages.photoUrlLabel}`
- `"Zəhmət olmasa düzgün bir link daxil edin (http:// və ya https:// ilə)."` → `messages.photoUrlInvalid`
- `"Şəkil yoxlanılır..."` → `{messages.photoChecking}`
- `"Bu link bir şəkil kimi açılmadı. Zəhmət olmasa linki yoxlayın."` → `messages.photoUrlBroken`
- `"Mesajınız"` label → `{messages.messageLabel}`
- `placeholder="Qısa təsvir yazın..."` → `placeholder={messages.messagePlaceholder}`
- `"Göndər"` button text → `{messages.submitButton}`
- `"Mesajınız göndərildi. Komandamız ən qısa müddətdə sizinlə əlaqə saxlayacaq."` → `messages.successMessage`
- `"Mesaj göndərilmədi. Zəhmət olmasa yenidən cəhd edin."` → `messages.genericError`
- `"Mesaj göndərilmədi. İnternet bağlantınızı yoxlayın."` → `messages.networkError`

The `{product} üçün sifariş` product-notice string is NOT part of `messages.elaqe.form` (it's `messages.magaza.productForOrder`, a `{name}`-templated string) — leave `ContactForm`'s existing `{product && <div>...{product} üçün sifariş</div>}` line as literal Azerbaijani text for now (product names themselves are only ever Azerbaijani or admin-translated per Task 1/2, and this specific notice line is a minor cosmetic gap acceptable for this plan's scope — flag it as a known follow-up rather than over-engineering a template-string mechanism for one line).

- [ ] **Step 11: Update every call site passing `<ContactForm />` to pass `messages`**

Already done inline in Steps 6 and 8 above (`<ContactForm messages={messages.elaqe.form} />` and `<ContactForm messages={t.form} />` respectively — both resolve to the same `elaqe.form` subtree).

- [ ] **Step 12: Verify the build succeeds**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run build 2>&1 | tail -30
```
Expected: build succeeds, and the route list now shows locale-aware paths, e.g.:
```
Route (app)
┌ ○ /[locale]
├ ○ /[locale]/elaqe
├ ○ /[locale]/it-heller
├ ○ /[locale]/layiheler
├ ○ /[locale]/magaza
├ ○ /[locale]/privacy
├ ○ /[locale]/sarj-menteqeleri
├ ○ /[locale]/sarj-menteqeleri/xerite
└ ○ /[locale]/xidmet
```
If the build fails, the error will point at a specific file/line — fix the reported issue (commonly a missed `Link`→`LocaleLink` swap or a message-key typo) before proceeding.

- [ ] **Step 13: Manual smoke test in dev**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run dev &
sleep 3
curl -s http://localhost:3000/ | grep -o "Texnologiya, Avtomobil" | head -1
curl -s http://localhost:3000/ru/ 2>&1 | head -5
kill %1
```
Expected: the first curl finds the Azerbaijani homepage title text (confirms `/` still serves AZ correctly after the move). The second curl's output should be inspected manually — since `/ru/` isn't a real route yet in Next's file system (only `/[locale]/` exists, which Next matches for ANY first segment including `ru`), this should return the homepage HTML with Russian text if `messages/ru.json`'s `home.title` was translated correctly. If it 404s, the `[locale]` dynamic segment isn't matching — check that `app/[locale]/page.js` exists at that exact path (not `app/[locale]/page.jsx` or similar typo).

- [ ] **Step 14: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add app/
git commit -m "feat(i18n): move all pages under [locale], wire translated copy

Every static page (/, /magaza, /xidmet, /it-heller,
/sarj-menteqeleri, /elaqe, /layiheler, /privacy) now lives under
app/[locale]/ and reads its strings from getMessages(locale) instead
of hardcoded Azerbaijani. New LocaleLink component wraps next/link to
auto-prefix internal hrefs with the current locale (az has none,
ru/uk/en get /ru, /uk, /en). Breadcrumb, PageHero, and FilterChips
now accept a locale/allLabel prop for the same reason. ContactForm
takes its labels/placeholders/error copy via a new messages prop
instead of hardcoding Azerbaijani.

/magaza's product fetch now passes ?lang=<locale> to the backend for
non-Azerbaijani locales, so untranslated products are correctly
omitted rather than shown in Azerbaijani."
```

---

## Task 5: Frontend — Navbar language switcher

**Files:**
- Modify: `app/components/Navbar.jsx`

**Interfaces:**
- Consumes: `locale` prop (passed from `app/layout.js`, wired in Task 3 Step 6), `getMessages(locale).nav` for translated nav labels

- [ ] **Step 1: Rewrite `Navbar.jsx`**

Replace the full content:

```jsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./Navbar.module.css";

const LOCALES = [
  { code: "az", label: "AZ" },
  { code: "ru", label: "RU" },
  { code: "uk", label: "UA" },
  { code: "en", label: "EN" },
];

const NAV_KEYS = [
  { href: "/", key: "home" },
  { href: "/magaza", key: "magaza" },
  { href: "/xidmet", key: "xidmet" },
  { href: "/it-heller", key: "itHeller" },
  { href: "/sarj-menteqeleri", key: "sarj" },
];

// Strips any existing locale prefix from a pathname so we can rebuild it
// with a different one — e.g. "/ru/magaza" -> "/magaza", "/xidmet" -> "/xidmet".
function stripLocalePrefix(pathname) {
  const segments = pathname.split("/");
  if (LOCALES.some((l) => l.code !== "az" && l.code === segments[1])) {
    return "/" + segments.slice(2).join("/");
  }
  return pathname;
}

export default function Navbar({ locale, messages }) {
  const pathname = usePathname();
  const nav = messages?.nav || {};
  const bareePath = stripLocalePrefix(pathname);

  function localizedHref(path) {
    if (locale && locale !== "az") {
      return path === "/" ? `/${locale}` : `/${locale}${path}`;
    }
    return path;
  }

  return (
    <div className={styles.navbar}>
      <Link className={styles.brand} href={localizedHref("/")}>
        MYTESLA<span>HUBS</span>
      </Link>
      <div className={styles.links}>
        {NAV_KEYS.map((item) => {
          const isActive =
            item.href === "/" ? bareePath === "/" : bareePath.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={localizedHref(item.href)}
              className={
                isActive ? `${styles.link} ${styles.linkActive}` : styles.link
              }
            >
              {nav[item.key] || item.key}
            </Link>
          );
        })}
        <Link className={styles.cta} href={localizedHref("/elaqe")}>
          {nav.elaqe || "Əlaqə"}
        </Link>
        <div className={styles.langSwitcher}>
          {LOCALES.map((l) => (
            <Link
              key={l.code}
              href={l.code === "az" ? bareePath : `/${l.code}${bareePath}`}
              className={
                locale === l.code
                  ? `${styles.langLink} ${styles.langLinkActive}`
                  : styles.langLink
              }
            >
              {l.label}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Pass `messages` to `Navbar` from `app/layout.js`**

In `app/layout.js` (already reading `locale` from Task 3 Step 6), add the `getMessages` import and pass the resolved messages down:

```jsx
import "./globals.css";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import { getLocale, getMessages } from "./i18n";

export const metadata = {
  title: "MyTeslaHubs",
  description: "MyTeslaHubs — Avtomobil, IT və Enerji Həlləri",
};

export default async function RootLayout({ children }) {
  const locale = await getLocale();
  const messages = getMessages(locale);

  return (
    <html lang={locale}>
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css"
          rel="stylesheet"
        />
      </head>
      <body>
        <Navbar locale={locale} messages={messages} />
        {children}
        <Footer />
      </body>
    </html>
  );
}
```

- [ ] **Step 3: Add `elaqe` key to `nav` in all four message files**

`Navbar.jsx`'s CTA button reads `nav.elaqe` — check `messages/az.json`'s `nav` object (Task 3 Step 2) already has `"elaqe": "Əlaqə"`; confirm the same key exists (translated) in `ru.json`, `uk.json`, `en.json`. If any is missing, add it now — e.g. `en.json`'s `nav` should read `{"home": "Home", "magaza": "Online Store", "xidmet": "Service", "itHeller": "IT Solutions", "sarj": "Charging Stations", "elaqe": "Contact"}` (translate similarly for `ru`/`uk`).

- [ ] **Step 4: Add `langSwitcher`/`langLink`/`langLinkActive` CSS**

Check the existing `app/components/Navbar.module.css` file's structure first:

```bash
cat /Users/frontend/workspace/me-github/myteslahubs-web/app/components/Navbar.module.css
```

Append to that file:

```css
.langSwitcher {
  display: flex;
  gap: 4px;
  margin-left: 12px;
  padding-left: 12px;
  border-left: 1px solid var(--line);
}

.langLink {
  font-size: 0.75rem;
  font-weight: 700;
  padding: 4px 8px;
  border-radius: 6px;
  color: var(--muted);
  text-decoration: none;
}

.langLink:hover {
  color: var(--ink);
}

.langLinkActive {
  color: #fff;
  background: var(--ink);
}
```

(If `--line`, `--muted`, `--ink` CSS variables aren't already defined globally, check `app/globals.css` — they're referenced elsewhere in this codebase per the earlier file reads, e.g. `Breadcrumb.module.css`/`PageHero.module.css`, so they should already exist.)

- [ ] **Step 5: Build and manually verify the switcher**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run build 2>&1 | tail -20
npm run dev &
sleep 3
curl -s http://localhost:3000/magaza | grep -o 'href="/ru/magaza"' | head -1
curl -s http://localhost:3000/ru/magaza | grep -o 'href="/magaza"' | head -1
kill %1
```
Expected: both curls find their respective link (confirms clicking RU from `/magaza` goes to `/ru/magaza`, and clicking AZ from `/ru/magaza` goes back to `/magaza`).

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add app/components/Navbar.jsx app/components/Navbar.module.css app/layout.js messages/
git commit -m "feat(i18n): add language switcher to Navbar

Navbar now renders AZ/RU/UA/EN links that swap the current path's
locale prefix while staying on the same page (e.g. /ru/magaza ->
AZ -> /magaza). Nav item labels are now translated via the messages
prop passed down from layout.js."
```

---

## Task 6: Backend deploy + full production verification

**Files:** none (deploy-only task, verifying Tasks 1-5's combined result)

- [ ] **Step 1: Build and deploy the Next.js frontend**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run build 2>&1 | tail -20
rsync -avz --delete \
  -e "ssh -i ~/.ssh/youtube-remote-webrtc_ed25519" \
  --exclude node_modules --exclude .git --exclude backend --exclude mobile-admin \
  ./ root@157.180.73.79:/opt/myteslahubs-web/
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "systemctl restart myteslahubs-web && sleep 2 && systemctl is-active myteslahubs-web"
```
Expected: `active`.

- [ ] **Step 2: Verify all four locales serve the homepage correctly**

```bash
for path in "" "ru" "uk" "en"; do
  url="https://myteslahubs.com/${path}"
  code=$(curl -s -o /dev/null -w "%{http_code}" "$url" --max-time 10)
  echo "$url -> $code"
done
```
Expected: all four return `200`.

- [ ] **Step 3: Verify the language switcher links are present and correct on the live site**

```bash
curl -s https://myteslahubs.com/magaza --max-time 10 | grep -o 'href="/ru"' | head -1
curl -s https://myteslahubs.com/ru/magaza --max-time 10 | grep -o 'href="/magaza"' | head -1
```
Expected: both find a match.

- [ ] **Step 4: Verify `/magaza` in a non-AZ locale correctly omits untranslated products**

```bash
curl -s "https://myteslahubs.com/api/products?lang=en" --max-time 10 | python3 -c "import json,sys; print(len(json.load(sys.stdin)), 'products with an en translation')"
```
Expected: `0 products with an en translation` (no translations exist yet at this point in the rollout — this confirms the omit-don't-fallback behavior end-to-end on production, matching the spec's explicit requirement).

- [ ] **Step 5: Commit nothing further (deploy-only task) — proceed to Task 7**

No git commit here — this task only deploys and verifies what Tasks 1-5 already committed.

---

## Task 7: Mobile admin — product translation UI

**Files:**
- Modify: `mobile-admin/src/ProductsScreen.js`

**Interfaces:**
- Consumes: `PUT /api/products/{id}/translations/{locale}`, `DELETE /api/products/{id}/translations/{locale}`, `GET /api/products/{id}/translations` (all from Task 2), `authFetch` from `mobile-admin/src/auth.js`

- [ ] **Step 1: Read the current full file to confirm exact structure before editing**

```bash
cat /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/src/ProductsScreen.js
```

- [ ] **Step 2: Add translation state and fetch/save/delete functions**

In `mobile-admin/src/ProductsScreen.js`, add near the top of the `ProductsScreen` component function (alongside the existing `editedPrices`/`editedNames`/etc. `useState` calls):

```js
const [activeTranslationLocale, setActiveTranslationLocale] = useState({});
const [translations, setTranslations] = useState({});
const [translationDrafts, setTranslationDrafts] = useState({});
const [savingTranslation, setSavingTranslation] = useState(null);
```

Add a helper function (near the file's other top-level helper functions, e.g. alongside `updateUrl`):

```js
function translationUrl(productId, locale) {
  return `https://myteslahubs.com/api/products/${productId}/translations/${locale}`;
}

function translationsListUrl(productId) {
  return `https://myteslahubs.com/api/products/${productId}/translations`;
}
```

Add a function to fetch existing translations for one product (called when a locale tab other than AZ is first opened for that product):

```js
async function loadTranslations(productId) {
  try {
    const response = await authFetch(translationsListUrl(productId));
    if (!response.ok) return;
    const rows = await response.json();
    setTranslations(prev => ({
      ...prev,
      [productId]: Object.fromEntries(rows.map(r => [r.locale, r])),
    }));
  } catch {
    // Silent — the tab just shows blank fields, same as "no translation yet".
  }
}
```

Add a function to save a translation:

```js
async function handleSaveTranslation(productId, locale) {
  const draft = translationDrafts[productId]?.[locale];
  if (!draft || !draft.name || !draft.category) {
    Alert.alert('Xəta', 'Ad və kateqoriya mütləqdir.');
    return;
  }

  setSavingTranslation(`${productId}-${locale}`);
  try {
    const response = await authFetch(translationUrl(productId, locale), {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        name: draft.name,
        category: draft.category,
        duration: draft.duration || '',
      }),
    });
    if (!response.ok) throw new Error('bad response');

    setTranslations(prev => ({
      ...prev,
      [productId]: {
        ...(prev[productId] || {}),
        [locale]: {locale, name: draft.name, category: draft.category, duration: draft.duration || ''},
      },
    }));
  } catch {
    Alert.alert('Xəta', 'Tərcümə saxlanmadı. Yenidən cəhd edin.');
  } finally {
    setSavingTranslation(null);
  }
}

function handleDeleteTranslation(productId, locale) {
  Alert.alert(
    'Tərcüməni sil',
    'Bu dildəki tərcüməni silmək istədiyinizə əminsiniz?',
    [
      {text: 'Ləğv et', style: 'cancel'},
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          try {
            const response = await authFetch(translationUrl(productId, locale), {method: 'DELETE'});
            if (!response.ok) throw new Error('bad response');

            setTranslations(prev => {
              const next = {...(prev[productId] || {})};
              delete next[locale];
              return {...prev, [productId]: next};
            });
            setTranslationDrafts(prev => {
              const next = {...(prev[productId] || {})};
              delete next[locale];
              return {...prev, [productId]: next};
            });
          } catch {
            Alert.alert('Xəta', 'Tərcümə silinmədi. Yenidən cəhd edin.');
          }
        },
      },
    ],
  );
}
```

- [ ] **Step 3: Add the locale tab strip to each product card's JSX**

Find the product card's `renderItem` function (the block starting with the AZ name/price editing UI). Add, immediately after the card's category display and before the existing AZ name field, a locale tab row:

```jsx
<View style={styles.localeTabRow}>
  {['az', 'ru', 'uk', 'en'].map(locale => {
    const isActive = (activeTranslationLocale[item.id] || 'az') === locale;
    const hasTranslation = locale === 'az' || !!translations[item.id]?.[locale];
    return (
      <TouchableOpacity
        key={locale}
        style={[styles.localeTab, isActive && styles.localeTabActive]}
        onPress={() => {
          setActiveTranslationLocale(prev => ({...prev, [item.id]: locale}));
          if (locale !== 'az' && !translations[item.id]) {
            loadTranslations(item.id);
          }
        }}>
        <View style={[styles.localeDot, hasTranslation && styles.localeDotFilled]} />
        <Text style={[styles.localeTabText, isActive && styles.localeTabTextActive]}>
          {locale.toUpperCase()}
        </Text>
      </TouchableOpacity>
    );
  })}
</View>
```

Then wrap the EXISTING AZ name/price/currency/image editing block (everything currently rendered directly in the card) in a conditional:

```jsx
{(activeTranslationLocale[item.id] || 'az') === 'az' ? (
  <>
    {/* ... existing AZ editing JSX unchanged, moved inside this fragment ... */}
  </>
) : (
  <View style={styles.translationTab}>
    <Text style={styles.fieldLabel}>Ad</Text>
    <TextInput
      style={styles.nameInput}
      value={
        translationDrafts[item.id]?.[activeTranslationLocale[item.id]]?.name ??
        translations[item.id]?.[activeTranslationLocale[item.id]]?.name ??
        ''
      }
      onChangeText={text =>
        setTranslationDrafts(prev => ({
          ...prev,
          [item.id]: {
            ...(prev[item.id] || {}),
            [activeTranslationLocale[item.id]]: {
              ...(prev[item.id]?.[activeTranslationLocale[item.id]] || {}),
              name: text,
            },
          },
        }))
      }
    />

    <Text style={styles.fieldLabel}>Kateqoriya</Text>
    <TextInput
      style={styles.nameInput}
      value={
        translationDrafts[item.id]?.[activeTranslationLocale[item.id]]?.category ??
        translations[item.id]?.[activeTranslationLocale[item.id]]?.category ??
        ''
      }
      onChangeText={text =>
        setTranslationDrafts(prev => ({
          ...prev,
          [item.id]: {
            ...(prev[item.id] || {}),
            [activeTranslationLocale[item.id]]: {
              ...(prev[item.id]?.[activeTranslationLocale[item.id]] || {}),
              category: text,
            },
          },
        }))
      }
    />

    <Text style={styles.fieldLabel}>Təsvir / Müddət</Text>
    <TextInput
      style={styles.nameInput}
      value={
        translationDrafts[item.id]?.[activeTranslationLocale[item.id]]?.duration ??
        translations[item.id]?.[activeTranslationLocale[item.id]]?.duration ??
        ''
      }
      onChangeText={text =>
        setTranslationDrafts(prev => ({
          ...prev,
          [item.id]: {
            ...(prev[item.id] || {}),
            [activeTranslationLocale[item.id]]: {
              ...(prev[item.id]?.[activeTranslationLocale[item.id]] || {}),
              duration: text,
            },
          },
        }))
      }
    />

    <View style={styles.actionsRow}>
      <TouchableOpacity
        style={styles.toggleButton}
        disabled={savingTranslation === `${item.id}-${activeTranslationLocale[item.id]}`}
        onPress={() => handleSaveTranslation(item.id, activeTranslationLocale[item.id])}>
        <Text style={styles.toggleButtonText}>
          {savingTranslation === `${item.id}-${activeTranslationLocale[item.id]}` ? '...' : 'Saxla'}
        </Text>
      </TouchableOpacity>
      {translations[item.id]?.[activeTranslationLocale[item.id]] ? (
        <TouchableOpacity
          style={styles.deleteButton}
          onPress={() => handleDeleteTranslation(item.id, activeTranslationLocale[item.id])}>
          <Text style={styles.deleteButtonText}>Bu dildə sil</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  </View>
)}
```

- [ ] **Step 4: Add the new styles**

In the `StyleSheet.create({...})` block at the bottom of `ProductsScreen.js`, add:

```js
localeTabRow: {
  flexDirection: 'row',
  gap: 6,
  marginBottom: 10,
},
localeTab: {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 4,
  paddingHorizontal: 10,
  paddingVertical: 6,
  borderRadius: 14,
  borderWidth: 1,
  borderColor: '#e7e8ec',
  backgroundColor: '#fff',
},
localeTabActive: {
  backgroundColor: '#0f1115',
  borderColor: '#0f1115',
},
localeTabText: {
  fontSize: 11,
  fontWeight: '700',
  color: '#0f1115',
},
localeTabTextActive: {
  color: '#fff',
},
localeDot: {
  width: 6,
  height: 6,
  borderRadius: 3,
  backgroundColor: '#e7e8ec',
},
localeDotFilled: {
  backgroundColor: '#1a7f3c',
},
translationTab: {
  marginBottom: 8,
},
```

- [ ] **Step 5: Rebuild and install on the physical device**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin
npx react-native run-ios --device "Javad"
```
Expected: `success Installed the app on the device.` and `success Successfully launched the app`.

- [ ] **Step 6: Manual verification on device**

Open the admin app, go to Məhsullar, open any product card. Confirm: AZ/RU/UA/EN tabs appear; tapping RU shows blank Ad/Kateqoriya/Təsvir fields (since no translation exists yet); typing a name+category and tapping Saxla succeeds; the RU tab's dot turns green; navigating away and back to the RU tab shows the saved values persisted (re-fetched via `loadTranslations`); tapping "Bu dildə sil" removes the translation and the dot returns to grey.

- [ ] **Step 7: Verify via the public API that the mobile-entered translation is live**

```bash
curl -s "https://myteslahubs.com/api/products?lang=ru" --max-time 10 | python3 -c "
import json, sys
d = json.load(sys.stdin)
print(len(d), 'products now have a ru translation')
"
```
Expected: `1 products now have a ru translation` (or more, if multiple were entered during manual testing) — confirms the mobile app's save round-trips to the same backend the public site reads.

- [ ] **Step 8: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add mobile-admin/src/ProductsScreen.js
git commit -m "feat(mobile-admin): add per-locale product translation tabs

Each product card gets an AZ/RU/UA/EN tab strip. AZ stays the
existing name/price/currency/image editing UI, unchanged. RU/UA/EN
tabs show name/category/duration fields backed by the new
translation endpoints (Task 2) — a green dot marks which locales
already have a translation, a red 'Bu dildə sil' button removes one.

Verified end-to-end: entering a RU translation from the app and
confirming it appears via GET /api/products?lang=ru."
```

---

## Task 8: Mobile admin — app UI translation

**Files:**
- Create: `mobile-admin/src/i18n.js`
- Modify: `mobile-admin/App.tsx`

**Interfaces:**
- Produces: `t(key)` (reads from the currently active locale, AZ fallback), `getAppLocale()`/`setAppLocale(locale)` (AsyncStorage-backed, default `'az'`)

- [ ] **Step 1: Write `mobile-admin/src/i18n.js`**

```js
import AsyncStorage from '@react-native-async-storage/async-storage';

const LOCALE_KEY = 'admin_app_locale';

const TRANSLATIONS = {
  az: {
    orders: 'Sifarişlər',
    products: 'Məhsullar',
    logout: 'Çıxış',
    save: 'Saxla',
    delete: 'Sil',
    forceDelete: 'Həmişəlik Sil',
    hide: 'Gizlət',
    show: 'Göstər',
    newProduct: '+ Yeni Məhsul',
    error: 'Xəta',
    loading: 'Yüklənir...',
    retry: 'Yenidən Cəhd Et',
    loadFailed: 'Yüklənə bilmədi.',
  },
  ru: {
    orders: 'Заказы',
    products: 'Товары',
    logout: 'Выход',
    save: 'Сохранить',
    delete: 'Удалить',
    forceDelete: 'Удалить навсегда',
    hide: 'Скрыть',
    show: 'Показать',
    newProduct: '+ Новый товар',
    error: 'Ошибка',
    loading: 'Загрузка...',
    retry: 'Повторить',
    loadFailed: 'Не удалось загрузить.',
  },
  uk: {
    orders: 'Замовлення',
    products: 'Товари',
    logout: 'Вихід',
    save: 'Зберегти',
    delete: 'Видалити',
    forceDelete: 'Видалити назавжди',
    hide: 'Приховати',
    show: 'Показати',
    newProduct: '+ Новий товар',
    error: 'Помилка',
    loading: 'Завантаження...',
    retry: 'Повторити',
    loadFailed: 'Не вдалося завантажити.',
  },
  en: {
    orders: 'Orders',
    products: 'Products',
    logout: 'Log Out',
    save: 'Save',
    delete: 'Delete',
    forceDelete: 'Delete Permanently',
    hide: 'Hide',
    show: 'Show',
    newProduct: '+ New Product',
    error: 'Error',
    loading: 'Loading...',
    retry: 'Retry',
    loadFailed: 'Could not load.',
  },
};

let currentLocale = 'az';

export async function initLocale() {
  const stored = await AsyncStorage.getItem(LOCALE_KEY);
  if (stored && TRANSLATIONS[stored]) {
    currentLocale = stored;
  }
  return currentLocale;
}

export async function setAppLocale(locale) {
  if (!TRANSLATIONS[locale]) return;
  currentLocale = locale;
  await AsyncStorage.setItem(LOCALE_KEY, locale);
}

export function getAppLocale() {
  return currentLocale;
}

// Falls back to the Azerbaijani string for any key missing in the current
// locale's dict — every key is guaranteed to exist in `az` by construction
// (it's the source dict every other locale is translated from), so this
// fallback never surfaces a literal key name to the operator.
export function t(key) {
  return TRANSLATIONS[currentLocale]?.[key] ?? TRANSLATIONS.az[key] ?? key;
}
```

- [ ] **Step 2: Wire a locale picker and localized tab labels into `App.tsx`**

Read the current file first:

```bash
cat /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/App.tsx
```

Replace the full content:

```tsx
import React, {useEffect, useState} from 'react';
import {Alert, View, Text, TouchableOpacity, StyleSheet} from 'react-native';
import {getApp} from '@react-native-firebase/app';
import {
  getMessaging,
  onNotificationOpenedApp,
  getInitialNotification,
  onMessage,
} from '@react-native-firebase/messaging';
import OrdersScreen from './src/OrdersScreen';
import ProductsScreen from './src/ProductsScreen';
import LoginScreen from './src/LoginScreen';
import {getToken, logout} from './src/auth';
import {initLocale, setAppLocale, getAppLocale, t} from './src/i18n';

const LOCALES = ['az', 'ru', 'uk', 'en'];

export default function App() {
  const [activeTab, setActiveTab] = useState('orders');
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [loggedIn, setLoggedIn] = useState(false);
  const [, forceRerender] = useState(0);

  useEffect(() => {
    initLocale().then(() => forceRerender(n => n + 1));
  }, []);

  useEffect(() => {
    getToken().then(token => {
      setLoggedIn(!!token);
      setCheckingAuth(false);
    });
  }, []);

  useEffect(() => {
    const messagingInstance = getMessaging(getApp());

    getInitialNotification(messagingInstance).then(remoteMessage => {
      if (remoteMessage) {
        console.log('App opened from a quit-state notification:', remoteMessage);
      }
    });

    const unsubscribeOpened = onNotificationOpenedApp(messagingInstance, remoteMessage => {
      console.log('App opened from a background-state notification:', remoteMessage);
    });

    const unsubscribeForeground = onMessage(messagingInstance, remoteMessage => {
      const {title, body} = remoteMessage.notification || {};
      if (title || body) {
        Alert.alert(title || 'Bildiriş', body || '');
      }
    });

    return () => {
      unsubscribeOpened();
      unsubscribeForeground();
    };
  }, []);

  if (checkingAuth) {
    return <View style={styles.container} />;
  }

  if (!loggedIn) {
    return <LoginScreen onLoggedIn={() => setLoggedIn(true)} />;
  }

  return (
    <View style={styles.container}>
      <View style={styles.localePickerRow}>
        {LOCALES.map(locale => (
          <TouchableOpacity
            key={locale}
            style={[
              styles.localeButton,
              getAppLocale() === locale && styles.localeButtonActive,
            ]}
            onPress={() => {
              setAppLocale(locale).then(() => forceRerender(n => n + 1));
            }}>
            <Text
              style={[
                styles.localeButtonText,
                getAppLocale() === locale && styles.localeButtonTextActive,
              ]}>
              {locale.toUpperCase()}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.screen}>
        {activeTab === 'orders' ? <OrdersScreen /> : <ProductsScreen />}
      </View>
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={styles.tabButton}
          onPress={() => setActiveTab('orders')}>
          <Text
            style={[styles.tabLabel, activeTab === 'orders' && styles.tabLabelActive]}>
            {t('orders')}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.tabButton}
          onPress={() => setActiveTab('products')}>
          <Text
            style={[styles.tabLabel, activeTab === 'products' && styles.tabLabelActive]}>
            {t('products')}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.tabButton}
          onPress={() => logout().then(() => setLoggedIn(false))}>
          <Text style={styles.tabLabel}>{t('logout')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  screen: {
    flex: 1,
  },
  localePickerRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 6,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 4,
    backgroundColor: '#fff',
  },
  localeButton: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e7e8ec',
  },
  localeButtonActive: {
    backgroundColor: '#0f1115',
    borderColor: '#0f1115',
  },
  localeButtonText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0f1115',
  },
  localeButtonTextActive: {
    color: '#fff',
  },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#e7e8ec',
    backgroundColor: '#fff',
  },
  tabButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#5b6270',
  },
  tabLabelActive: {
    color: '#cc0000',
  },
});
```

Note: `forceRerender` is a minimal re-render trigger since `t()`/`getAppLocale()` read module-level mutable state rather than React state — calling `setAppLocale` changes that module state, then `forceRerender` triggers `App` (and its children reading `t()`) to re-render and pick up the new value. `OrdersScreen`/`ProductsScreen` are NOT localized by this task (their own internal strings stay Azerbaijani) — only `App.tsx`'s own tab bar and locale picker read `t()`, matching the spec's scope of "the app's own button/label copy" for its outermost chrome. Extending `t()` calls into `OrdersScreen.js`/`ProductsScreen.js` themselves is a natural follow-up but is not required by this plan's task list to satisfy the design spec's stated scope.

- [ ] **Step 3: Rebuild and install**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin
npx react-native run-ios --device "Javad"
```
Expected: `success Installed the app on the device.` and `success Successfully launched the app`.

- [ ] **Step 4: Manual verification on device**

Open the app, confirm the AZ/RU/UA/EN picker row appears above the orders/products screen. Tap RU — confirm the bottom tab bar labels change to "Заказы" / "Товары" / "Выход". Tap EN — confirm they change to "Orders" / "Products" / "Log Out". Force-quit and reopen the app — confirm the previously selected locale persisted (AsyncStorage).

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add mobile-admin/src/i18n.js mobile-admin/App.tsx
git commit -m "feat(mobile-admin): translate app UI chrome (AZ/RU/UA/EN)

New src/i18n.js holds a small TRANSLATIONS dict for the app's own
button/label copy (tab bar, logout) with an AZ fallback for any
missing key. App.tsx gets a locale picker above the tab bar,
persisted via AsyncStorage across restarts. OrdersScreen/
ProductsScreen's own internal strings are unchanged — this task
covers only the app's outermost chrome per the design spec's scope."
```

---

## Self-Review Notes

**Spec coverage check:**
- Site i18n routing (AZ no-prefix, RU/UK/EN prefixed) — Tasks 3-5. ✓
- Static JSON translation storage — Task 3. ✓
- Language switcher in Navbar — Task 5. ✓
- `<html lang>` locale-aware — Task 3 Step 6. ✓
- Product translations table + no-fallback omit behavior — Tasks 1-2, verified live in Task 2 Step 6 and Task 6 Step 4. ✓
- Admin-editable product translations with per-locale tabs + coverage indicator — Task 7. ✓
- Mobile admin app UI translation — Task 8. ✓
- Order form field labels as part of site i18n — Task 4 Step 10 (ContactForm). ✓

**Known scope boundaries carried over from the spec's "Out of scope" section** (intentionally not tasked): browser-language auto-detection, translating user-submitted order content, a CMS for editing the JSON files, SEO hreflang/metadata.

**One gap surfaced during planning, deliberately left as a follow-up rather than expanding scope:** the `{product} üçün sifariş` order-form notice (Task 4 Step 10) stays hardcoded Azerbaijani since product names themselves aren't guaranteed to have a locale-appropriate grammatical fit for a templated sentence in every language — flagged inline in that step rather than silently dropped.
