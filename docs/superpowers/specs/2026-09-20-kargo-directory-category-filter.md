# Kargo Directory — Company Category Filter — Design Spec

**Date:** 2026-09-20
**Status:** Approved

## Purpose

Let a user filter the company catalog by category (e.g. "logistika",
"kuryer", "poçt") using chips below the existing search bar, so they can
narrow the 31+ company list to the kind of service they're looking for.

## Scope

- One new nullable field on the company record: `categories` (a list of
  strings — a company can belong to more than one category at once, e.g.
  both "logistika" and "kuryer").
- `GET /companies` gains an optional `category` query parameter,
  combinable with the existing `search` parameter (both narrow the same
  result set — AND semantics, not OR).
- `CatalogScreen` gains a horizontally-scrollable row of category chips
  below the search bar, first chip always "Hamısı" (all/no filter). The
  chip list itself is derived from whatever categories are actually
  present across the fetched companies — not a hardcoded list — so a
  newly-tagged category shows up automatically without an app update.

Out of scope:
- Populating `categories` for any company. Same manual, out-of-band
  data-entry pattern as `website`/`tariff_url`/the native-app-link
  fields — the user fills these in via DataGrip after this ships, not
  part of this build.
- Any category management UI (create/rename/delete categories). Categories
  are just strings a human types into the database; there's no separate
  "categories" table to manage in this iteration.
- Multi-select category filtering (picking more than one category chip at
  once). One category active at a time, same interaction model as the
  comparison screen's existing service-type/delivery-location toggles.

## Data model change

One new nullable `TEXT[]` column on `companies`: `categories`. A company
with no categories set (NULL or empty array) simply doesn't match any
category chip except "Hamısı" — it isn't excluded from the catalog
entirely, just invisible to category filtering until tagged.

## Behavior

### Backend: `GET /companies`

Existing `search` parameter is unchanged. New optional `category`
parameter: when present, only companies whose `categories` array contains
that exact string are returned (`category = ANY(companies.categories)`).
When both `search` and `category` are given, results must match both
(AND, not OR) — e.g. `?search=kargo&category=logistika` returns companies
whose name contains "kargo" AND whose categories include "logistika".

### RN app: CatalogScreen

- Below the existing search `TextInput`, a horizontally-scrollable row of
  chips: "Hamısı" first (always present, represents "no category
  filter"), then one chip per distinct category string found across the
  currently-loaded company list, sorted alphabetically.
- Tapping a category chip re-fetches the company list with that category
  applied (combined with whatever search text is currently typed, if
  any) — same request-on-change pattern the search bar already uses.
- Tapping "Hamısı" clears the category filter (returns to the unfiltered,
  search-only view).
- Only one category chip can be selected at a time; selecting a new one
  deselects the previous one automatically (standard single-select chip
  row, same visual treatment — border vs filled background — as the
  comparison screen's existing chips).

## Testing

- Go: `internal/company` package — `Company` struct gains `Categories
  []string`; `Repository.List` gains a `category` parameter (empty string
  = no filter, same convention as the existing `search` parameter);
  handler test for `?category=` query param, combined with `?search=`.
- RN: `companyClient.ts`'s `Company` type gains `categories: string[]`;
  `listCompanies()` gains an optional category parameter, appended to the
  URL the same way `search` already is. `CatalogScreen.test.tsx` gains
  cases for: category chips render from the loaded companies' distinct
  categories; tapping a chip re-fetches with that category; tapping
  "Hamısı" clears it; a company with no categories doesn't break chip
  rendering (empty/null-safe).
