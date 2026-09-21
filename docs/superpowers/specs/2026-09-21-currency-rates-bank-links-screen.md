# Currency Rates — Bank Links Screen — Design Spec

**Date:** 2026-09-21
**Status:** Approved

## Purpose

Turn the `bank_links` table (currently DB-only, seeded manually — see
`2026-09-21-currency-rates-bank-links.md`) into a customer-facing
feature: a screen where the user picks a category (kredit/depozit),
then a subcategory, and sees which banks offer that product with a
link to the bank's own page. This replaces the existing "Bank kursları"
static placeholder card in `RateListScreen` with a real, tappable
screen.

## Scope

- New backend endpoint: `GET /bank-links`, returning all `bank_links`
  rows (no server-side filtering — 17 rows total as of this writing,
  small enough that the RN app filters client-side).
- New RN screen, `BankLinksScreen`, with a two-step picker (category,
  then subcategory) and a results list of banks offering that product.
- Navigation library added to the app for the first time
  (`@react-navigation/native` + `native-stack`) — `currency-rates/app`
  currently has no navigation at all (single-screen app); this task
  makes it a two-screen app (`RateListScreen` → `BankLinksScreen`).
- The existing "Bank kursları" placeholder card in `RateListScreen`
  becomes tappable, navigating to `BankLinksScreen`.

Out of scope:
- Editing/adding bank links from the app (still manual/seeded only,
  per the original `bank_links` spec — no write endpoint).
- The other 4 placeholder cards (historical chart, converter,
  cross-rates, oil/gold) — untouched, still static.
- Any change to how `bank_links` rows are seeded or classified.

## Backend API

- `GET /bank-links` — returns all rows:
  ```json
  {
    "data": [
      {
        "id": "...",
        "bank_name": "Unibank",
        "category": "kredit",
        "subcategory": "consumer_loan",
        "url": "https://unibank.az/en/loans/view/22/cash_loans"
      }
    ]
  }
  ```
  `subcategory` may be `null` (a handful of rows have no subcategory,
  e.g. Kapital Bank's general deposits page). No auth, matching every
  other endpoint in this sub-project.

## RN app

### Navigation

`App.tsx` changes from rendering `RateListScreen` directly to a
`RootNavigator` with a native-stack containing two screens:
`RateList` (default) and `BankLinks`.

### `RateListScreen` change

The "Bank kursları" placeholder card becomes a `Pressable` that
navigates to `BankLinks` (via a navigation prop), instead of a static,
non-interactive `View`. Its "Tezliklə əlavə olunacaq" badge is removed
since it's no longer a placeholder. The other 4 placeholder cards are
unchanged (still non-interactive, still show the badge).

### `BankLinksScreen`

On mount, fetches `GET /bank-links` once and keeps the full list in
state; all filtering below is client-side against that list.

1. **Category picker** — two large buttons/tabs, "Kredit" and
   "Depozit". One is selected at a time (starts with "Kredit"
   selected). Tapping switches the active category and resets the
   subcategory selection to "hamısı" (all).
2. **Subcategory chip row** — horizontally scrollable, "Hamısı" first
   (always present, clears the subcategory filter), then one chip per
   distinct `subcategory` value present among the *current category's*
   rows (sorted alphabetically) — same "Hamısı"-first, dynamically-
   derived-from-loaded-data chip pattern already used in
   `kargo-directory`'s and `job-listings`' catalog/list screens. Rows
   with a `null` subcategory only ever match "Hamısı", never show up as
   their own chip (there's no subcategory value to make a chip from).
3. **Results list** — one card per matching row (category AND, if a
   subcategory chip other than "Hamısı" is selected, subcategory match)
   showing the bank name, the subcategory (or "Ümumi" if null), and a
   "Bax" button. Tapping "Bax" opens `url` in the system browser via
   `Linking.openURL` (same pattern as `job-listings`' `JobDetailScreen`
   — no in-app WebView).

## Testing

- Go: `internal/banklink` package — model, repository (`List`), handler
  (`GET /bank-links`), same test patterns as `internal/rate`.
- RN: `bankLinkClient.ts` API client test (mocked `fetch`),
  `BankLinksScreen` component tests (`@testing-library/react-native`,
  mocked API client) covering: category picker switches the visible
  subcategory chips and results; subcategory chip further narrows
  results; "Hamısı" clears the subcategory filter; tapping "Bax" calls
  `Linking.openURL` with the row's `url`; a row with `null` subcategory
  renders "Ümumi" and matches only when "Hamısı" is selected.
- `RateListScreen` test update: the "Bank kursları" card's `onPress`
  triggers navigation (mocked navigation prop), and it no longer shows
  the "Tezliklə əlavə olunacaq" badge.
