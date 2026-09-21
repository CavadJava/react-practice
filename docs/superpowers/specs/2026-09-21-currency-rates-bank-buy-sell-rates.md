# Currency Rates — Bank Buy/Sell Exchange Rates — Design Spec

**Date:** 2026-09-21
**Status:** Approved

## Purpose

Add bank-specific currency buy/sell rates (unlike the existing
`currency_rates` table, which holds only CBAR's single official rate)
— the feature this whole sub-project was originally inspired by
(azn.az) and previously scoped out. Each bank publishes several rate
"types" (cash, non-cash, card, etc.) with different buy/sell prices per
currency; this data is scraped from each bank's own page, stored with
its source URL, and shown to the customer as a third category
alongside "Kredit"/"Depozit" in the existing `BankLinksScreen`.

## Scope

- New table `currency_bank_rates` in the existing `currency_rates`
  database: one row per (bank, rate type, currency), holding buy/sell
  prices and the source URL that row's data came from.
- New backend endpoint `GET /bank-rates`, returning all rows
  unfiltered (same "small dataset, filter client-side" pattern as
  `GET /bank-links`).
- `BankLinksScreen` gains a third category button, "Valyuta", alongside
  the existing "Kredit"/"Depozit". Selecting it shows a chip row of
  rate types (Nağd, Nağdsız, Kart, UTM, Mərkəzi bank — whichever exist
  in the loaded data) instead of the kredit/depozit subcategory chips,
  and a results table of bank + currency + buy + sell instead of the
  bank + product + "Bax" button cards.
- Initial data: real rates read from `https://unibank.az/az/mezenne`
  and `https://birbank.az/currency-rates` (both fetched 2026-09-21),
  entered as a manual seed, each row carrying that bank's source URL.

Out of scope for this iteration:
- An automated scrape/sync job that keeps rates current by re-visiting
  each bank's page on a schedule. Deferred to a future task — same
  reasoning as `bank_links`' `interest_rate`/`term_months`: this
  iteration adds the schema + manual seed + display so the feature is
  immediately usable, without waiting on scraping infrastructure. The
  `source_url` column exists specifically so that future job knows
  where to re-fetch each row from.
- Any historical/trend view of bank rates — only today's snapshot per
  row, consistent with everything else in this sub-project.
- Adding more banks beyond Unibank and Kapital Bank in this iteration
  (more can be added later via the same manual-seed process, as with
  `bank_links`).
- A currency converter/calculator using these rates (both source pages
  have one; not built here).

## Data model

```sql
CREATE TABLE currency_bank_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bank_name TEXT NOT NULL,
    rate_type TEXT NOT NULL,
    currency_code TEXT NOT NULL,
    buy_rate NUMERIC,
    sell_rate NUMERIC,
    source_url TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

Field notes:
- `rate_type` is a free-text string, matching each bank's own labeling
  (e.g. `'Nağd'`, `'Nağdsız'`, `'Kart'`, `'UTM'` for Unibank;
  `'Mərkəzi bank'`, `'Nağd'`, `'Nağdsız'` for Kapital Bank) — not a
  fixed enum, same "sərbəst mətn sahəsi" decision already made for
  `bank_links.category`/`subcategory`.
- `currency_code` is whatever currencies that bank+rate_type combination
  publishes — not restricted to the 5 currencies tracked in
  `currency_rates` (Kapital Bank's page includes CHF and AED, which
  `currency_rates` doesn't track).
- `buy_rate`/`sell_rate` are both nullable independently — Unibank's
  "UTM" type only publishes a buy rate on its page (no sell column at
  all), so `sell_rate` is `NULL` for those rows.
- `source_url` is NOT NULL (unlike `bank_links.subcategory`, every row
  here must trace back to a real page) and is expected to repeat across
  every row scraped from the same bank's single rates page — this is
  the simpler, denormalized choice (no separate banks/sources table),
  matching this sub-project's existing preference for flat, easy-to-seed
  tables over normalized schemas.

## Backend API

- `GET /bank-rates` — all rows, unfiltered:
  ```json
  {
    "data": [
      {
        "id": "...",
        "bank_name": "Unibank",
        "rate_type": "Nağd",
        "currency_code": "USD",
        "buy_rate": 1.6940,
        "sell_rate": 1.7005,
        "source_url": "https://unibank.az/az/mezenne"
      }
    ]
  }
  ```
  No auth, matching every other endpoint in this sub-project.

## RN app

`BankLinksScreen`'s category row gains a third button: "Valyuta". The
screen's existing state (`category`, `subcategory`) is reused —
`category` becomes `'kredit' | 'depozit' | 'valyuta'`; selecting
"Valyuta" fetches/filters `currency_bank_rates` instead of
`bank_links`, and the "subcategory" chip row becomes a "rate type" chip
row (same UI pattern, different underlying field —
`rate_type` instead of `subcategory`, with the same
"Hamısı"-first-then-distinct-values-sorted-alphabetically" derivation).

The results list for "Valyuta" renders differently from the
kredit/depozit results (which show a "Bax" button linking to a product
page): each row shows the bank name, currency code, buy rate, and sell
rate as plain text (no button — there's no natural "go here" action for
a rate row the way there is for a credit product's application page).
A row with a `null` sell_rate shows only the buy rate, with the sell
column left blank rather than showing "0" or "N/A" as a fabricated
value.

## Testing

- Go: `internal/bankrate` package (new, separate from `internal/banklink`
  since the data shape and query need are different) — model,
  repository (`List`), handler (`GET /bank-rates`), same test patterns
  as `internal/banklink`.
- RN: `bankRateClient.ts` API client test (mocked `fetch`).
  `BankLinksScreen` tests extended: selecting "Valyuta" shows rate-type
  chips instead of subcategory chips; results show bank/currency/buy/sell
  instead of bank/product/Bax; a row with a null sell_rate shows only
  the buy rate; switching back to "Kredit"/"Depozit" restores the
  original chip/result behavior unchanged.
