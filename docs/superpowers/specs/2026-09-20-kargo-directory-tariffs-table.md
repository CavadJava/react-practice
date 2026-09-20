# Kargo Directory — Structured Tariffs Table — Design Spec

**Date:** 2026-09-20
**Status:** Approved

## Purpose

Store each cargo company's real, structured shipping-price data (per
country, per weight range) in a queryable Postgres table, rather than just
a link to their tariff page (the earlier, simpler `tariff_url` field
already shipped — see
`docs/superpowers/specs/2026-09-20-kargo-directory-tariff-link.md`).

This is explicitly the foundation for the project's actual end goal,
stated directly by the user: helping a customer find the cheapest/best
company for a given route — e.g. "which company is cheapest for USA →
Azerbaijan shipping". That comparison capability (an API/UI answering
"cheapest for country X at weight Y") is **out of scope for this spec** —
this spec only builds the data layer it will run on. The comparison
feature itself is a deliberately separate, later spec, once enough
companies' real tariff data exists here to compare.

## Scope

- A new `tariffs` table holding one row per (company, country, weight
  range, and — where applicable — service type / delivery location /
  discount tier) combination, covering the real variety observed across 6
  companies' actual tariff pages (see "Data model" below for why each
  field exists, backed by real examples).
- Manually collecting and inserting real tariff data for 6 companies whose
  pages were already analyzed this session: **166 Kargo**
  (166karqo.az/tarif), **Koliplus** (koliplus.com/site/tariff), **Elpost**
  (elpost.az/tariffs), **Expargo** (expargo.com/pricing), **Starex Global**
  (starexglobal.com/az/tariffs), **Dynamex** (dynamex.az/tariff.html).
- A minimal read API on the Go backend: `GET /companies/{id}/tariffs`,
  returning that company's tariff rows. (No comparison/aggregation
  endpoint — just exposing the stored rows, mirroring how `/companies` and
  `/companies/{id}` already work.)

Out of scope:
- Any cross-company comparison logic, API, or UI ("cheapest for this
  route" queries). This is the explicit next phase, not this one.
- Automated/scraped tariff data collection — all 6 companies' data was
  read from their live pages during this session (via a headless browser,
  since several pages render tariffs client-side) and will be inserted as
  literal SQL, not fetched by a scraper the app runs later.
- Displaying tariff data in the RN app UI. This spec is backend/database
  only — no screen, no navigation change. The existing "Tariflərə bax"
  button (linking to each company's own tariff page) is unaffected and
  unrelated to this table.
- Any other companies beyond the 6 analyzed this session. Adding more
  companies' tariffs later reuses this same table/schema — no schema
  change needed, just more rows.

## Data model

New table `tariffs`, plus one new Postgres enum type:

```sql
CREATE TYPE tariff_row_type AS ENUM ('fixed_range', 'per_kg_above');

CREATE TABLE tariffs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    country TEXT NOT NULL,
    row_type tariff_row_type NOT NULL DEFAULT 'fixed_range',
    weight_min_kg NUMERIC NOT NULL,
    weight_max_kg NUMERIC,
    service_type TEXT,
    delivery_location TEXT,
    price_original NUMERIC NOT NULL,
    original_currency TEXT NOT NULL,
    price_azn NUMERIC NOT NULL,
    discounted_price_original NUMERIC,
    discounted_price_azn NUMERIC,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_tariffs_company_country ON tariffs (company_id, country);
```

Field-by-field rationale, each grounded in a real company's page observed
this session:

- **`country`**: every company's tariff table is broken down by
  origin country (Türkiyə, ABŞ/Amerika, Çin, İspaniya, İngiltərə,
  Almaniya, B.Ə.Ə. — the exact set varies per company).
- **`row_type`**: `'fixed_range'` for an ordinary "X kg to Y kg → price"
  row (the majority of rows, every company has these).
  `'per_kg_above'` for a row like Elpost's "1 kq-dan artıq hər kq üçün
  18.7₼" or Expargo's "1 kq-dan yuxarı → 6.78AZN / kq" — an open-ended
  per-kilogram rate rather than a fixed price for a fixed range.
  `weight_max_kg` is always NULL for `per_kg_above` rows (there is no
  upper bound).
- **`weight_min_kg` / `weight_max_kg`**: the range itself, e.g. Koliplus's
  "0.10 kq-dan 0.25 kq-a qədər" → `weight_min_kg=0.10, weight_max_kg=0.25`.
- **`service_type`** (nullable): distinguishes multiple parallel price
  lists some companies publish per row — Koliplus's "Standart" vs
  "Təhlükəli (DGR)", Starex's "Adi" vs "Maye" vs "Təhlükəli", Dynamex's
  "Standart" vs "Kosmetik məhsullar". NULL for companies with only one
  price list (166 Kargo, Elpost, Expargo).
- **`delivery_location`** (nullable): distinguishes companies that charge
  differently for branch pickup vs. home delivery — Starex's "Filiala
  çatdırılma" vs "Adresə çatdırılma", Dynamex's "Filiala çatdırılma" vs
  "Birbaşa ünvana çatdırılma". NULL for companies with one delivery price
  (166 Kargo, Koliplus, Elpost, Expargo).
- **`price_original` / `original_currency`**: the price as the company
  itself states it, in whatever currency they quote (166 Kargo and
  Koliplus quote in USD/GBP/EUR depending on country; Elpost, Expargo, and
  Dynamex quote several rows only in AZN — for those, `original_currency`
  is `'AZN'` and `price_original` equals `price_azn`).
- **`price_azn`**: the AZN-equivalent price, always present (every
  company's page shows an AZN figure one way or another), so AZN-based
  comparisons (the future phase's actual goal) never require a currency
  conversion step at query time.
- **`discounted_price_original` / `discounted_price_azn`** (nullable):
  Koliplus's asterisked campaign price and Starex's "-10% DƏK" price. NULL
  for companies with no such discount tier (166 Kargo, Elpost, Expargo,
  Dynamex).

## Testing

- Go: `internal/tariff` package (new, mirrors `internal/company`'s
  structure) — model, repository (`ListByCompanyID`), HTTP handler
  (`GET /companies/{id}/tariffs`). Repository tests against the real test
  DB, same pattern as `internal/company/repository_test.go`.
- No RN app changes, so no RN tests for this spec.
- Data insertion (the 6 companies' real rows) is verified by querying the
  live DB and the new endpoint after insertion — row counts per company
  should match what was extracted from each page during this session's
  research (documented per-company in the implementation plan).
