# Job Listings — Design Spec

**Date:** 2026-09-21
**Status:** Approved

## Purpose

A simple job listings catalog — a second, independent sub-project living
alongside `kargo-directory` in the `muqayise.az` repo, following the same
architectural pattern (Go backend + Postgres, React Native app), but
scoped much smaller: a user browses/searches/filters real job postings
and views a listing's detail. No application/apply flow, no employer
posting flow, no auth.

## Scope

- New sub-project directory: `job-listings/backend` (Go + Postgres) and
  `job-listings/app` (React Native, bare CLI), inside the existing
  `muqayise.az` repo, alongside `kargo-directory/` (unaffected, untouched
  by this work).
- A `jobs` table holding real postings extracted from boss.az.
- A minimal Go REST API: list (with search/category/city filters) and
  single-job detail.
- An RN app: job list screen (search + category/city filter, same chip-row
  pattern as `kargo-directory`'s catalog screen) and a job detail screen.
- Real data: a batch of real postings scraped from boss.az's public
  listing pages via headless browser (same method used for
  `kargo-directory`'s tariff data), inserted as literal SQL — not a
  scraper the app runs itself.

Out of scope:
- User accounts, login, registration, auth of any kind.
- Applying to a job, saving/favoriting, or any write action from the app.
- Employers posting/editing/managing listings — all data entry is manual
  (SQL/DataGrip), same pattern as `kargo-directory`.
- Any comparison/ranking feature (unlike `kargo-directory`'s tariff
  comparison, there's no analogous "best job" concept here).
- Scraping automation that runs repeatedly/on a schedule — this is a
  one-time (or manually-repeated) data pull, not a live sync.
- Sources other than boss.az for this initial build. Adding more sources
  later reuses the same `jobs` table/schema — no schema change needed.

## Data model

New table `jobs` in a new database `job_listings` (own Postgres database,
same shared host as `kargo_directory` — same "own database, not a shared
schema" pattern used by `kargo_directory`/`platform_identity`/etc.):

```sql
CREATE TABLE jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    company_name TEXT NOT NULL,
    city TEXT,
    salary_min NUMERIC,
    salary_max NUMERIC,
    salary_currency TEXT NOT NULL DEFAULT 'AZN',
    category TEXT,
    description TEXT,
    source_url TEXT,
    posted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

Field notes:
- `salary_min`/`salary_max` are both nullable — a posting may state a
  single figure (both equal), a range (both set), or nothing at all
  (both NULL, e.g. "razılaşma yolu ilə"/negotiable postings). Same
  nullable-currency-pair pattern as `kargo-directory`'s tariff rows,
  minus the AZN-conversion need (boss.az postings are already AZN).
- `category` is a plain nullable string (e.g. "Marketinq, Reklam və PR",
  "İnformasiya texnologiyaları") — boss.az's own category labels, stored
  as-is, not normalized against `kargo-directory`'s unrelated `categories`
  concept.
- `posted_at` captures boss.az's own relative timestamp ("Bu gün",
  "Dünən", or an explicit date) converted to an absolute timestamp at
  scrape time — the source page doesn't give a stable absolute time
  beyond "today"/"yesterday", so this is a best-effort approximation, not
  an exact original post time.
- `source_url` is the individual job posting's own page URL on boss.az
  (for attribution/re-verification), not the listing/search page URL.

## Backend API

Mirrors `kargo-directory`'s `company` package shape:

- `GET /jobs` — list, optional `?search=<title or company substring>`,
  `?category=<exact category>`, `?city=<exact city>` (all combine with
  AND when multiple are given).
- `GET /jobs/{id}` — single job's full detail.

No auth on any endpoint (matches `kargo-directory`'s own public,
read-only API).

## RN app

Two screens:
- **JobListScreen** — search bar, category filter chips, city filter
  chips (same horizontally-scrollable chip-row pattern as
  `kargo-directory`'s `CatalogScreen`, including the "Hamısı"/all
  convention), a list of job cards (title, company, salary range if
  present, city).
- **JobDetailScreen** — full posting: title, company, city, salary,
  category, description, and a link/button to view the original posting
  (`source_url`) — reusing the same in-app incognito WebView component
  already built for `kargo-directory` if practical, or a plain
  `Linking.openURL` to the system browser if reuse isn't straightforward
  given the separate app structure (left to the implementation plan to
  decide based on actual code-sharing feasibility between the two RN
  apps).

No navigation to/from `kargo-directory`'s app — these are two entirely
separate RN apps, not two screens in one app.

## Testing

- Go: `internal/job` package (model, repository, handler), same test
  patterns already established in `kargo-directory/backend/internal/company`
  (repository tests against a real test DB, handler tests via
  `httptest`).
- RN: `jobClient.ts` API client tests (mocked `fetch`), `JobListScreen`/
  `JobDetailScreen` component tests (`@testing-library/react-native`,
  mocked API client) — same patterns as `kargo-directory/app`.
- Real data verification: after scraping and inserting, spot-check a
  handful of rows against the live API and against the original boss.az
  posting pages, same verification approach used for the tariff data.
