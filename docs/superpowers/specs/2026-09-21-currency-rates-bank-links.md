# Currency Rates — Bank Links — Design Spec

**Date:** 2026-09-21
**Status:** Approved

## Purpose

Store a set of bank URLs (source links, e.g. a bank's credit or deposit
product page) in the `currency-rates` sub-project's database, for
reference/future use (e.g. as source links for a future scrape of
bank-specific rates — the "Bank kursları" placeholder card already in
the RN app). This is data storage only in this iteration — no API, no
RN app UI.

## Scope

- One new table, `bank_links`, in the existing `currency_rates`
  database (same database `currency-rates/backend` already owns — no
  new database, no new sub-project).
- Data entry is fully manual: the user supplies bank name + category +
  URL combinations in conversation, and a seed SQL file is written and
  applied by hand (same pattern as `kargo-directory`'s
  companies/tariffs and `job-listings`' boss.az postings — no admin UI,
  no data-entry API).

Out of scope for this iteration:
- Any HTTP API endpoint (no `GET`/`POST /bank-links`) — this is purely
  a database table for now.
- Any RN app UI (no bank-links screen, no list, no tappable links).
- Any validation/normalization of URLs or category values.
- Any relationship to the existing `currency_rates` (daily CBAR rate)
  or `app_views` tables — `bank_links` is unrelated, standalone data.

## Data model

New table in the `currency_rates` database:

```sql
CREATE TABLE bank_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bank_name TEXT NOT NULL,
    category TEXT NOT NULL,
    url TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

Field notes:
- `bank_name` — the bank's name as a plain string (e.g. "Kapital
  Bank"), no separate banks table — this iteration doesn't need to
  dedupe or relate banks to anything else.
- `category` — a free-text string (e.g. `'kredit'`, `'depozit'`), not
  an enum/constrained list — the user may introduce new categories
  later (e.g. `'kart'`, `'sığorta'`) without a schema change.
- `url` — the bank's page URL, stored as-is, no format validation.
- One bank can have multiple rows (one per category, or even multiple
  rows for the same bank+category if there's more than one relevant
  page) — no uniqueness constraint, since the same bank+category pair
  legitimately having two different product pages is plausible and
  shouldn't be blocked.

## Testing

None required for this iteration — this is a static schema addition
with no application code (no Go package, no repository, no handler) to
unit test. The seed SQL file itself is verified by applying it and
spot-checking `SELECT * FROM bank_links` against what the user
supplied, same verification approach used for `job-listings`' seed
data.
