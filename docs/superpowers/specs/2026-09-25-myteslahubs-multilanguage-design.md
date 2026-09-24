# MyTeslaHubs — Multi-language (AZ + EN, extensible) Design

## Goal

Serve myteslahubs.com in English alongside Azerbaijani, and let the
operator write each product's text per language from the mobile admin app.
The language list is data-driven: adding another language later (e.g. `ru`)
is one entry in one list, not a redesign.

This supersedes `2026-09-16-myteslahubs-i18n-design.md` (AZ/RU/UK/EN), which
was built, deployed and rolled back. Lessons from that attempt are baked in
below (marked *lesson*).

## Rules that drive everything

1. `az` is the base language. Its text lives where it lives today (site copy
   in code, product text in `products`) and is never duplicated.
2. **A product with no translation for the requested language is not shown
   in that language at all.** No fallback to Azerbaijani text. A translation
   counts as present when `name` and `category` are non-empty; the other
   fields are optional and render empty when blank.
3. The mobile admin always sees every product, in Azerbaijani, regardless of
   translations. Hidden-in-English is visible there as a missing indicator.

## 1. Language list

One module per side defines `LOCALES = ["az", "en"]` with `az` as default
(`app/locales.js` for the site, `mobile-admin/src/locales.js` for the app,
`validLocales` in Go for the API). Everything below iterates this list.

## 2. Site routing

- `az` has no prefix (`/magaza`); other languages are prefixed (`/en/magaza`).
- All pages move under `app/[locale]/`; the root layout moves there too so
  `<html lang>` comes from the route param.
  *lesson: reading the language from a request header in the root layout
  made every page dynamic (no static prerender); a route param does not.*
- `middleware.ts` rewrites unprefixed paths to `/az/...` internally, so
  Azerbaijani URLs do not change. `/api`, `/_next`, `/admin-login` and
  `/admin-logout` are excluded.
- `generateStaticParams` returns only the listed locales and
  `dynamicParams = false`, so `/xyz/magaza` is a 404 instead of a silently
  duplicated Azerbaijani page.
  *lesson: the old loader fell back to `az` for unknown codes.*
- `/` is served by the same `[locale]/page` (rewritten), so no separate root
  page is needed.
  *lesson: a `[locale]` segment cannot match zero segments; the earlier
  build 404'd on `/` until a root `page.js` was added.*
- Language switcher: plain `<a>` links (full page load), preserving both the
  path and the query string (`/elaqe?category=order-sarj` -> `/en/elaqe?...`).
  *lesson: `next/link` left the old language on screen, and the first
  version dropped the query.*
- Every internal link goes through one `LocaleLink` helper that adds the
  prefix; raw `<a href="/...">` internal links are not allowed.
- `hreflang` alternates and `canonical` per page; `<title>` and description
  per language via `generateMetadata`.

## 3. Site copy (`messages/az.json`, `messages/en.json`)

- Nested keys by page. Strings with variables use `{name}` placeholders
  (`"Order for {name}"`), never string concatenation, because word order
  differs between languages.
- Only the current language's messages are passed to client components.
- `scripts/check-messages.mjs` fails `npm run build` (via `prebuild`) if `en`
  is missing a key that `az` has, or has an extra one, or is not valid JSON.
- Everything user-visible is in the files: form labels and errors,
  geolocation messages, category labels, order-confirmation text, alt texts,
  breadcrumb labels, empty states.
  *lesson: hard-coded leftovers were the most common miss.*
- Currency (₼/$) and phone validation (Azerbaijani prefixes) do not change.
- English copy is written by Claude and reviewed by the owner; technical
  terms (charging, diagnostics, battery service) get a native-speaker pass.

## 4. Product translations (backend)

Migration `0013_create_product_translations`:

```sql
CREATE TABLE product_translations (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  locale TEXT NOT NULL,          -- never 'az'
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  duration TEXT,                 -- the description line on the card
  unit TEXT,                     -- e.g. "/ month"
  badge TEXT,
  UNIQUE (product_id, locale)
);
```

`unit` and `badge` are translatable because they are Azerbaijani text today
("/ ay", "Ən çox satılan"). `price`, `currency`, `icon`, `gradient`,
`image_url`, `is_active`, `slug`, `sort_order` and the discount fields are
language-independent and stay on `products`.

API:

- `GET /api/products?lang=en` — inner-joins translations for that locale, so
  untranslated products drop out (rule 2); translated fields replace the base
  ones; ordering and inactive-product handling are unchanged. Without `lang`
  or with `az` the response is exactly today's.
- `GET /api/products/{id}/translations` (admin) — all translations of one
  product, used to pre-fill the app.
- `PUT /api/products/{id}/translations/{locale}` (admin) — upsert; `name` and
  `category` required; unknown locale or `az` is a 400.
- `DELETE /api/products/{id}/translations/{locale}` (admin) — removes it, so
  the product disappears from that language again.

## 5. Mobile admin

- Each product card gets a tab per non-base language, generated from
  `LOCALES`. The AZ view is the existing editor, unchanged.
- A language tab shows name, category, description, unit and badge, pre-filled
  from the existing translation, with "Saxla" and "Bu dildən sil".
- A green dot on a tab means that language has a translation; an empty grey
  dot means the product is currently hidden in that language.
- The app's own buttons and labels stay Azerbaijani (single operator).

## 6. Orders

- Migration `0014_add_order_locale`: `main_story.locale TEXT NOT NULL DEFAULT
  'az'`. The order form sends the page language; the API validates it against
  the list.
- The mobile order card shows a small `EN` badge for non-Azerbaijani orders so
  the operator knows to answer in that language.
- The product name/price/category snapshot on an order stays exactly what the
  customer saw.

## 7. Site: product pages

`/en/magaza` calls `GET /api/products?lang=en`. Category filter chips are
built from the returned (translated) categories. If nothing is translated yet
it shows a localized "products are being prepared" message rather than an empty
grid.

## Out of scope

Browser-language detection or redirects; translating customers' own order
text; translating backend error strings; a CMS for `messages/*.json`; the
mobile admin's own interface language; other languages (the list is ready for
them, the copy is not).

## Verification

- `scripts/check-messages.mjs` passes and fails when a key is removed.
- `/`, `/magaza`, `/en`, `/en/magaza` return 200 and are statically
  prerendered where they were before; `/xyz` and `/xyz/magaza` are 404.
- Playwright: switching language on `/elaqe?category=order-sarj` lands on
  `/en/elaqe?category=order-sarj` with English copy and the same form fields.
- API: a product without an `en` row is absent from `?lang=en` and present
  without `lang`; adding then deleting a translation toggles it; `az` and
  unknown locales are rejected on the write endpoints.
- Concurrent/regression: order creation still returns its number; `?lang`
  absent responses are byte-identical to before.
- Deploy order: backend (migrations) -> mobile Release build -> web.
