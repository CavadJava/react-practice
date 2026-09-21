# Currency Rates — Design Spec

**Date:** 2026-09-21
**Status:** Approved

## Purpose

A third, independent sub-project in the `muqayise-az` repo (alongside
`kargo-directory` and `job-listings`), following the same architectural
pattern (Go backend + Postgres, React Native app). It shows daily
official currency exchange rates published by the Central Bank of
Azerbaijan (CBAR), plus a simple visitor-count panel, plus static
placeholder cards for a set of related features referenced from
azn.az that aren't built in this iteration.

Inspired by browsing azn.az (a bank exchange-rate comparison site), but
this build does **not** replicate azn.az's bank-vs-bank comparison —
it shows only the single official CBAR rate per currency.

## Scope

- New sub-project directory: `currency-rates/backend` (Go + Postgres)
  and `currency-rates/app` (React Native, bare CLI), inside the
  existing `muqayise-az` repo, alongside `kargo-directory/` and
  `job-listings/` (both unaffected, untouched by this work).
- A `currency_rates` table holding one row per (currency, date), synced
  daily from CBAR's official public XML API (`cbar.az`).
- An `app_views` table + a simple visitor-count panel (total views and
  unique viewers over 31 days / 7 days / 24 hours / today, plus an
  "online now" count), shown at the top of the app's single screen.
- A minimal Go REST API: today's rates, record-a-view, and computed
  stats.
- An RN app with one screen: the stats panel, 5 live currency rate
  cards, and 5 static "Tezliklə" (Coming soon) placeholder cards for
  features azn.az has that this build does not implement.

Out of scope (implemented only as non-interactive placeholder cards in
the UI, described further below — no backend/data work in this build):
- Bank-specific buy/sell rates (what azn.az's own core feature is —
  comparing rates *across banks*, not just CBAR's single official
  rate).
- Historical rate charts/trends (CBAR's API supports historical
  queries, but this build only ever stores/shows today's rate).
- A currency converter tool.
- Cross-rates (çarpaz məzənnə) between two non-AZN currencies.
- Oil/gold commodity prices.

Also out of scope entirely (no UI presence at all):
- User accounts, login, registration, auth of any kind.
- Any admin UI. The daily sync is a scheduled backend job; there is no
  human-facing data entry for currency rates (unlike `job-listings`'
  manual/scraped seed, this data is fully automated).
- The stats panel is display-only — no admin controls, no breakdown by
  viewer identity beyond the aggregate counts.

## Data model

New database `currency_rates` (own Postgres database, same shared host
as `kargo_directory`/`job_listings` — same "own database per
sub-project" pattern):

```sql
CREATE TABLE currency_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    currency_code TEXT NOT NULL,
    rate NUMERIC NOT NULL,
    rate_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (currency_code, rate_date)
);

CREATE TABLE app_views (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    viewer_id TEXT NOT NULL,
    viewed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

Field notes:
- `currency_code` is one of `'USD'`, `'EUR'`, `'RUB'`, `'GBP'`, `'TRY'`
  — a fixed, hardcoded set of 5 currencies for this build (not
  data-driven from CBAR's full currency list, which includes many
  more).
- `rate` is "1 unit of foreign currency = how many AZN," matching
  CBAR's own convention for these 5 currencies (all of which CBAR
  quotes per 1 unit, unlike some low-value currencies it quotes per
  100).
- `UNIQUE (currency_code, rate_date)` makes the daily sync job
  idempotent — re-running it for a date that's already synced is a
  harmless UPSERT, not a duplicate row.
- `viewer_id` is a random UUID the RN app generates once and persists
  in `AsyncStorage`, sent with every `POST /views` call — anonymous,
  no account, just enough to distinguish "unique viewers" from "total
  views" in the stats aggregation.

## Backend API

- `GET /rates` — the 5 currencies' most recent (today's) rates. No
  query params, no filtering (only 5 fixed currencies, no search
  feature needed).
- `POST /views` — body `{"viewer_id": "<uuid>"}`, records one view
  event. Called once per app launch by the RN app.
- `GET /stats` — returns:
  ```json
  {
    "last_31_days": {"views": 10453, "unique": 6575},
    "last_7_days": {"views": 2395, "unique": 1561},
    "last_24_hours": {"views": 331, "unique": 248},
    "today": {"views": 161, "unique": 122},
    "online_now": 9
  }
  ```
  `views` = row count in `app_views` for that window; `unique` =
  distinct `viewer_id` count in that window. `online_now` = distinct
  `viewer_id` count in the last 5 minutes (a fixed, hardcoded window,
  not itself one of the named periods above).

No auth on any endpoint (matches `kargo-directory`'s and
`job-listings`' own public, read-only APIs — `POST /views` is public
too, since there's no accounts system to gate it with).

## Daily sync job

A separate `cmd/sync` Go binary (not the HTTP server) that:
1. Fetches `https://cbar.az/currencies/DD.MM.YYYY.xml` for today's date
   (CBAR's public, unauthenticated XML feed).
2. Parses out the 5 tracked currencies' rates.
3. UPSERTs one row per currency into `currency_rates` for today's date.

Run once daily via a systemd timer on the server (CBAR publishes its
rate for the day by around 17:00 Baku time on business days; the timer
runs after that). Not part of the HTTP server process — a separate,
short-lived command invoked on a schedule, same shape as a cron job.

## RN app

One screen, `RateListScreen`, laid out top to bottom:

1. **Stats panel** — 5 rows, each showing a time-window label on the
   left and two numbers on the right (views / unique), matching the
   visual reference: "31 GÜN 10453 / 6575", "7 GÜN 2395 / 1561", "24
   SAAT 331 / 248", "BUGÜN 161 / 122", "ONLAYN 9" (online-now has just
   one number, not a pair). Fetched from `GET /stats` on mount. The
   app also calls `POST /views` once on launch (fire-and-forget, no
   loading state tied to it — it doesn't block the rest of the screen
   from rendering).
2. **5 live currency cards** — one per tracked currency (USD, EUR,
   RUB, GBP, TRY), each showing the currency code, today's rate (AZN
   per unit), and the rate's date. Fetched from `GET /rates` on mount.
3. **5 static placeholder cards** — non-interactive (no `onPress`,
   visually muted/greyed), one each for: bank-specific buy/sell rates,
   historical rate chart, currency converter, cross-rates, oil/gold
   prices. Each card has a title, a one-line description of what the
   feature will eventually do, and a "Tezliklə əlavə olunacaq" (Coming
   soon) label. These are hardcoded in the RN app's own source — no
   backend data, no API call, nothing dynamic about them.

No navigation to/from `kargo-directory`'s or `job-listings`' apps —
three entirely separate RN apps, not shared screens in one app.

## Testing

- Go: `internal/rate` (model, repository, handler — same test patterns
  as `job-listings/backend/internal/job`), `internal/stats` (repository
  tests covering the 5 time-window aggregations + the online-now
  5-minute window, handler test for `POST /views` + `GET /stats`),
  `internal/cbar` (XML-parsing unit tests against a fixture XML
  response, no real network call in tests).
- RN: `rateClient.ts`/`statsClient.ts` API client tests (mocked
  `fetch`), `RateListScreen` component tests (`@testing-library/react-native`,
  mocked API clients) covering: the 5 rate cards render with fetched
  data, the stats panel renders the 5 rows with fetched numbers, the 5
  placeholder cards always render statically regardless of API state,
  and a `POST /views` call fires on mount.
- Sync job: `cmd/sync`'s CBAR-fetch-and-UPSERT logic tested via the
  same XML fixture approach as `internal/cbar`'s parser tests, plus a
  repository-level test that a second UPSERT for the same
  (currency, date) doesn't create a duplicate row.
