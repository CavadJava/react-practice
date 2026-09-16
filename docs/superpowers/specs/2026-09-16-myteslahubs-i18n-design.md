# MyTeslaHubs — Multi-language Support (AZ/RU/UK/EN) Design

## Goal

Add Russian, Ukrainian, and English versions of myteslahubs.com alongside the
existing Azerbaijani site, including translated product names/categories and
a translated mobile admin app UI.

## Scope

Three parts, shipped together:

1. **Site i18n** — navigation, page headings, buttons, and other static copy
   across all pages (`/`, `/magaza`, `/xidmet`, `/it-heller`,
   `/sarj-menteqeleri`, `/elaqe`, `/layiheler`, `/privacy`).
2. **Product translations** — each product's name, category, and
   duration/description translated per language, editable from the mobile
   admin app.
3. **Mobile admin app UI translation** — the admin app's own interface
   (buttons, labels) in all four languages.

Order form field labels (Ad Soyad, Telefon, etc.) are part of site i18n
(scope 1) since `/elaqe` is a regular page.

## 1. Site i18n

### Routing

Next.js App Router locale segment: all existing page directories move under
`app/[locale]/...`. Azerbaijani is the default locale with **no URL
prefix** (`/magaza`); other locales are prefixed (`/ru/magaza`,
`/uk/magaza`, `/en/magaza`).

A `middleware.ts` at the repo root:
- Reads the first path segment; if it's `ru`, `uk`, or `en`, strips it and
  sets a `locale` value the layout can read (via a request header or
  rewrite param — implementation detail for the plan).
- Any other first segment (including none) is treated as `az` — no
  redirect, no cookie-based negotiation. A user typing `/magaza` always
  gets Azerbaijani; there's no auto-detection by browser language for this
  version.

### Translation storage

Static JSON files, one per locale, committed to the repo:
`messages/az.json`, `messages/ru.json`, `messages/uk.json`,
`messages/en.json`. Flat or lightly-nested key structure (e.g.
`{"nav": {"magaza": "Mağaza"}, "magaza": {"title": "..."}}`). No i18n
library dependency is required — a small helper loads the right JSON file
server-side per request and passes strings down as props; this avoids
pulling in next-intl or similar for what is, for now, static string
lookup with no pluralization/interpolation complexity beyond simple
`{name}`-style substitution where needed (e.g. "X üçün sifariş").

All four JSON files are written by Claude as part of implementation
(AI-translated from the existing Azerbaijani copy) and are files the user
can hand-edit afterward if a translation needs correcting — no admin UI for
site copy in this phase.

### Language switcher

Added to `Navbar.jsx`, right side: four short labels/buttons (AZ / RU / UA
/ EN). Clicking one navigates to the equivalent path under the new locale
prefix (e.g. on `/xidmet`, clicking RU goes to `/ru/xidmet`; on
`/ru/magaza`, clicking AZ goes to `/magaza`). No persistence beyond the
URL itself (no cookie) — consistent with "no auto-detection" above.

### What is NOT translated

- Product names/categories/descriptions — handled separately in Part 2.
- User-submitted content (order messages, addresses, contact names).
- Backend error message strings returned by the Go API (out of scope; the
  frontend already renders its own Azerbaijani error copy on failure,
  which becomes part of the site i18n JSON like everything else on that
  page).

## 2. Product translations

### Data model

New table `product_translations`:

```sql
CREATE TABLE product_translations (
    id SERIAL PRIMARY KEY,
    product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    locale TEXT NOT NULL,           -- 'ru', 'uk', or 'en' (never 'az' — az lives on products itself)
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    duration TEXT,
    UNIQUE (product_id, locale)
);
```

The existing `products.name`, `products.category`, `products.duration`
remain the Azerbaijani values (unchanged) — no migration needed for
existing data beyond creating this new table.

`price`, `currency`, `unit`, `icon`, `gradient`, `image_url`, `is_active`,
`slug` are **not** duplicated per locale — they're locale-independent.

### API changes

`GET /api/products` gains an optional `?locale=ru|uk|en` query param
(absent or `az` means Azerbaijani, current behavior unchanged):

- With `?locale=ru`: only products that have a `ru` row in
  `product_translations` are returned (an admin-status caller still also
  gets inactive ones, same as today), with `name`/`category`/`duration`
  swapped in from the translation row instead of the base product row.
  **A product with no translation for that locale is omitted entirely** —
  no fallback to Azerbaijani text.
- Response shape (`productResponse`) is unchanged — same fields, just
  populated from the translated row when a locale is requested.

New admin-only endpoints for managing translations:

- `PUT /api/products/{id}/translations/{locale}` — upserts (create or
  replace) the `name`/`category`/`duration` for that product+locale. Body:
  `{name, category, duration}`. `locale` path segment restricted to
  `ru`/`uk`/`en` (400 for anything else, including `az`).
- `DELETE /api/products/{id}/translations/{locale}` — removes a
  translation (the product then stops appearing in that locale's listing
  again).

Both admin-gated the same way `PUT /api/products/{id}` already is.

### Public site integration

`/magaza` (and its `[locale]` variants under `/ru/magaza` etc.) call
`GET /api/products?locale=<current>` — for `az` this is the existing
unparameterized call.

### Mobile admin UI

Each product card in `ProductsScreen.js` gets a locale tab strip (AZ / RU /
UA / EN) above the existing name/price fields:

- **AZ tab**: today's existing name/price/currency/image editing — no
  change, this is the base `products` row.
- **RU/UA/EN tabs**: name, category, and duration fields for that
  locale, pre-filled from `product_translations` if a row exists, blank
  otherwise. A "Saxla" button upserts via the new
  `PUT /api/products/{id}/translations/{locale}` endpoint. A visible "Bu
  dildə silinsin" (remove translation) action calls the DELETE endpoint —
  needed since blanking the fields and saving would otherwise upsert an
  empty-string translation rather than removing the row.
- A small indicator (e.g. a colored dot or checkmark) on each locale tab
  shows whether that locale currently has a translation, so the operator
  can see translation coverage at a glance without opening every tab.

The "Yeni Məhsul" creation modal stays AZ-only, matching how products are
created today — translations are added afterward via the per-product
locale tabs.

## 3. Mobile admin app UI translation

A small `mobile-admin/src/i18n.js` module: a `TRANSLATIONS` object keyed by
locale (`az`/`ru`/`uk`/`en`), each holding the app's UI strings (button
labels, headers, alert titles/messages — e.g. "Saxla", "Sil", "Yeni
Məhsul", "Sifarişlər", "Məhsullar", "Çıxış", confirm-dialog copy). A `t(key)`
helper reads from the currently-selected locale with an AZ fallback (this
fallback is fine here — it's the app's own chrome, not customer-facing
content, and every key will exist in AZ by construction).

Locale selection: a picker added to the existing tab bar area or the
Login screen (exact placement decided during planning) — stored in
AsyncStorage so it persists across app restarts, defaulting to `az`.

This does NOT affect the order data itself (order fields like name/contact
stay as submitted) — purely the app's own button/label copy.

## Out of scope

- Browser-language auto-detection or redirect.
- Translating user-generated order content.
- A CMS/admin UI for editing the static site-copy JSON files (hand-edited
  in the repo if a string needs fixing).
- SEO metadata (hreflang tags, per-locale `<title>`/meta description) —
  can be added later without touching this design's data model.
