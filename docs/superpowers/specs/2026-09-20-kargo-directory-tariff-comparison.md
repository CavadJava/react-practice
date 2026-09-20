# Kargo Directory — Tariff Comparison — Design Spec

**Date:** 2026-09-20
**Status:** Approved

## Purpose

Let a customer pick a country and a package weight and see every cargo
company's price for that shipment, cheapest first — directly answering
the project's stated end goal ("USA-dan Azərbaycana çatdırılma ən ucuz
hansı şirkətdədir"). This is the comparison feature explicitly deferred by
the earlier structured-tariffs-table spec
(`docs/superpowers/specs/2026-09-20-kargo-directory-tariffs-table.md`),
now that 390 real tariff rows exist across 6 companies to compare.

## Data fix-up: Expargo's Türkiyə rows

Before building the comparison endpoint, a data correction is needed:
Expargo's existing 12 Türkiyə rows (seeded by the earlier
tariffs-table plan) are split into `Türkiyə (İstanbul)` and `Türkiyə
(Iğdır)` — two different regional prices for the same country. Per the
user's explicit direction, this comparison feature only needs Türkiyə as
a single country to match the other 5 companies' data shape, and
region-level distinction is not needed right now.

Fix: `UPDATE tariffs SET country = 'Türkiyə' WHERE company_id = '<Expargo
id>' AND country IN ('Türkiyə (İstanbul)', 'Türkiyə (Iğdır)')`. This keeps
**both** the İstanbul and Iğdır rows (12 rows total, unchanged prices) —
just renames their `country` value so both now read `Türkiyə`. The
practical effect: comparing "Türkiyə" will show **two** Expargo entries
side by side (İstanbul's price and Iğdır's price), both cheaper or pricier
than other companies independently — not collapsed into one row. This is
an accepted, visible outcome of the fix, not a bug to hide.

## Scope

- A new backend endpoint, `GET /tariffs/compare`, that takes a country and
  a weight and returns every matching company's price, cheapest first.
- A new RN screen, `CompareTariffsScreen`, with a country picker and a
  weight input, showing the sorted results.
- Optional `service_type` / `delivery_location` filters, both defaulting
  to "standard" (NULL or `'standart'` rows) when not specified by the
  user — most of the 6 seeded companies don't distinguish these anyway
  (only Koliplus/Starex/Dynamex have non-NULL `service_type`, only
  Starex/Dynamex have non-NULL `delivery_location`).
- Navigation entry point: a button/link on the `Catalog` screen's header,
  next to the existing logout button.

Out of scope:
- Any change to the existing per-company `GET /companies/{id}/tariffs`
  endpoint or the company detail screen's existing buttons ("Sayta bax",
  "Öz app-ində aç") — this is a new, separate screen and endpoint.
- Currency conversion logic — comparison is always in AZN, using each
  row's already-stored `price_azn` (no live exchange-rate lookups).
- Handling weights or countries with zero matching companies gracefully
  beyond a plain "no results" message — no suggestion of "nearest match"
  or similar.
- `per_kg_above` rows in the comparison's weight-range matching (see
  "Behavior" below for how these are still included, just not specially
  handled beyond the existing `weight_max_kg IS NULL` semantics already
  established for them).

## Behavior

### Backend: `GET /tariffs/compare`

Query parameters:
- `country` (required) — exact match against `tariffs.country` (e.g.
  `Türkiyə`, `Çin`, `ABŞ`). After the "Data fix-up" step above, all 6
  companies use plain country names (no regional qualifiers), so this is
  a simple exact match with no further normalization needed.
- `weight` (required) — a decimal kilogram value. A row matches when
  `weight_min_kg <= weight AND (weight_max_kg IS NULL OR weight_max_kg >=
  weight)` — this naturally includes `per_kg_above` rows once `weight`
  exceeds their `weight_min_kg`, exactly like a real open-ended bracket
  should.
- `service_type` (optional) — when omitted, only rows where
  `service_type IS NULL OR service_type = 'standart'` are considered. When
  given, filters to an exact match instead.
- `delivery_location` (optional) — same NULL/`'filiala'`-style default
  behavior as `service_type`, independently.

Response: a JSON array of matches, each with the company's name and id
(joined from `companies`), the matched tariff row's price fields, sorted
by `price_azn` ascending (cheapest first). Companies with no matching row
for the given filters simply don't appear — no explicit "not available"
entry per company.

### RN app: CompareTariffsScreen

- Country selection: a simple picker/list of the country strings actually
  present in the data (hardcoded to the known set from the 6 seeded
  companies for now — `Türkiyə`, `Çin`, `ABŞ`, `İngiltərə`, `İspaniya`,
  `Almaniya`, `B.Ə.Ə.` — not fetched dynamically from the API in this
  iteration).
- Weight input: a numeric `TextInput`, kilograms.
- Optional filters: `service_type` and `delivery_location`, presented as
  simple toggle buttons if the user wants to narrow beyond the default
  standard/branch behavior — not required to submit.
- "Müqayisə et" button triggers the API call.
- Results: a list, cheapest first, each row showing company name and
  price in AZN. No result-tap action in this iteration (tapping a result
  doesn't navigate anywhere — that's a natural follow-on, not built here).
- Empty results (no companies match): a plain text message, no special
  UI.

### Navigation

`Catalog` screen's header gains a second header-right element (alongside
the existing "Çıxış" logout button) — a button/link to
`CompareTariffsScreen`, added as a new route on the existing `AppStack` in
`RootNavigator`.

## Testing

- Go: `internal/tariff` package gains a `Compare` repository method and
  its own handler test, following the same test patterns already
  established in `repository_test.go`/`handler_test.go` for
  `ListByCompanyID`.
- RN: `CompareTariffsScreen.test.tsx`, mocking a new `compareTariffs()`
  API client function — country/weight input, results rendering,
  cheapest-first order, empty-results message. Same testing patterns
  (`@testing-library/react-native`, `jest.mock`) as every other screen in
  this app.
