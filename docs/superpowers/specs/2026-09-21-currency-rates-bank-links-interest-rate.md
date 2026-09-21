# Currency Rates — Bank Links Interest Rate + Term + Azerbaijani Labels — Design Spec

**Date:** 2026-09-21
**Status:** Approved

## Purpose

Extend `bank_links` (and `BankLinksScreen`) with two new facts about
each credit/deposit product — its interest rate and term length — and
translate the 14 existing `subcategory` values (currently English/code
identifiers like `consumer_loan`, `term_deposit`) into readable
Azerbaijani labels shown in the RN app.

## Scope

- Two new nullable columns on `bank_links`: `interest_rate NUMERIC`
  (annual percentage) and `term_months INTEGER`.
- `GET /bank-links` includes both new fields in its response.
- `BankLinksScreen`'s result cards show the interest rate and term when
  present (e.g. "18% / 12 ay"), and omit that line entirely for a row
  where both are null.
- A subcategory → Azerbaijani label translation map, used everywhere
  `subcategory` is currently shown as raw text: the chip row and each
  result card's subcategory line. The underlying `subcategory` value
  itself (used for filtering logic) is unchanged — this is a
  display-only translation layer in the RN app, not a data migration.
- Data entry for `interest_rate`/`term_months` stays manual/seeded, per
  bank, as the user supplies real values — same pattern as the
  original `bank_links` rows.

Out of scope for this iteration:
- An automated scrape/sync job that keeps `interest_rate`/`term_months`
  current by re-visiting each bank's page. This is a larger, separate
  effort (each bank's page has its own HTML structure to parse) —
  deferred to a future task, once there's a clearer picture of which
  banks' pages are scrapable and how. This iteration only adds the
  schema + manual seed path + display, so the feature is usable the
  moment real numbers are supplied, without waiting on scraping
  infrastructure.
- Translating `category` (`kredit`/`depozit` are already Azerbaijani)
  or `bank_name`.
- Any historical/trend view of interest rates — just today's value per
  row, same "single current fact" shape as everything else in this
  sub-project.

## Data model change

```sql
ALTER TABLE bank_links ADD COLUMN interest_rate NUMERIC;
ALTER TABLE bank_links ADD COLUMN term_months INTEGER;
```

Both nullable — a row may have neither and still be perfectly valid
(the original 17 seeded rows have neither yet; they display without
the interest/term line until real values are supplied).

## Backend API change

`GET /bank-links`'s `BankLink` JSON gains two fields:

```json
{
  "id": "...",
  "bank_name": "Unibank",
  "category": "kredit",
  "subcategory": "consumer_loan",
  "url": "...",
  "interest_rate": 18.5,
  "term_months": 12
}
```

Both may be `null`.

## RN app changes

### Subcategory → Azerbaijani label map

A single translation table, covering all 14 subcategory values that
exist in the database today:

| `subcategory` | Azerbaijani label |
|---|---|
| `consumer_loan` | İstehlak krediti |
| `microloan` | Mikrokredit |
| `mortgage` | İpoteka |
| `credit_line` | Kredit xətti |
| `advance` | Avans |
| `deposit_secured_loan` | Əmanət təminatlı kredit |
| `micro_business_loan` | Mikro-biznes krediti |
| `term_deposit` | Müddətli depozit |
| `accumulation_deposit` | Toplama depoziti |
| `progressive_deposit` | Proqressiv depozit |
| `savings_account` | Yığım hesabı |
| `indefinite_deposit` | Müddətsiz depozit |
| `deposit_safe` | Depozit seyfi |
| `general` | Ümumi |

A `null` subcategory continues to display as "Ümumi" (unchanged from
the existing behavior — "general" and "null subcategory" both resolve
to the same displayed word, which is correct: both represent "no
specific product sub-type").

Any future subcategory value not yet in this map falls back to
displaying the raw `subcategory` string as-is (never crashes, never
shows a blank) — same defensive-fallback principle as the rest of this
sub-project's string handling.

### `BankLinksScreen` display changes

- Chip row: each chip's label uses the Azerbaijani translation instead
  of the raw `subcategory` value. The underlying selection/filtering
  logic (which chip is "selected," which rows match) still operates on
  the raw `subcategory` string — only the displayed text changes.
- Result cards: the subcategory line uses the Azerbaijani translation
  (same as chips). A new line appears below it, shown only when at
  least one of `interestRate`/`termMonths` is non-null: `"{rate}% /
  {months} ay"` if both are present, `"{rate}%"` alone if only the
  rate is present, `"{months} ay"` alone if only the term is present.
  Nothing is shown (no empty line, no "N/A") when both are null.

## Testing

- Go: `internal/banklink` — model gains `InterestRate *float64` and
  `TermMonths *int`, repository test updated to verify these round-trip
  through `List` (including the null case), handler test updated to
  verify they serialize correctly (present and null cases).
- RN: a new `subcategoryLabels.ts` util with a `translateSubcategory`
  function, unit-tested for all 14 known values + the fallback case +
  `null`. `BankLinksScreen` tests updated: chips/cards show Azerbaijani
  labels instead of raw subcategory strings; a card with
  `interestRate`/`termMonths` shows the combined line; a card with
  neither shows no such line; a card with only one of the two shows
  just that one.
