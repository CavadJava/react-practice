# Kargo Directory — Company Tariff Link — Design Spec

**Date:** 2026-09-20
**Status:** Approved

## Purpose

Let a user view a cargo company's own tariff/pricing page from within the
app, alongside the existing website and native-app-store buttons. Each
company's tariff page URL (e.g. `https://166karqo.az/tarif`) is stored per
company and opened in the app's existing incognito WebView.

This is explicitly the first, small step toward a larger goal the user has
described (not part of this build — see "Out of scope"): eventually storing
each company's actual structured tariff data (weight/region/price) in its
own table and comparing companies against each other — which is cheaper,
which performs better — to show customers a real comparison. Collecting
every company's tariff *URL* now is the groundwork that future effort will
be built on (a human or a later tool visits each stored URL to extract the
structured data). The URL itself, once stored, serves two purposes at
once: it's a live button the customer can already tap today, and it's the
map of where to go get real tariff numbers from later — both are true
simultaneously, not two competing designs.

## Scope

- One new nullable field on the company record: `tariffUrl` (the URL of
  that company's tariff/pricing page).
- A third button on the company detail screen, "Tariflərə bax", shown only
  when `tariffUrl` is set, opening it in the same
  `CompanyWebViewScreen` already used by "Sayta bax".
- Data entry is manual, same as `website`/`phone`/`email`/the native-app-
  link fields today — no admin UI, filled in by the user via DataGrip
  after this ships.

Out of scope (explicitly, per the user's own framing of this as a staged
effort):
- Storing structured tariff data (weight brackets, regions, prices as
  rows/numbers). This spec only stores a link to each company's own page —
  not the pricing itself.
- Comparing tariffs across companies. The user described this as a job
  for later ("gələcəkdə müqayisə edəcəyik" — we'll compare in the future),
  explicitly building on top of having every company's tariff URL
  collected first. Not part of this build.
- Automatically checking/validating that a tariff URL is reachable, or
  scraping/parsing its contents. "Bizim işimiz olacaq hər yerdə check
  edəcək" (our job will be to check everywhere) describes a future,
  presumably manual or separately-tooled verification process — this spec
  only adds the storage + display plumbing, not a checker.

## Data model change

One new nullable `TEXT` column on `companies`: `tariff_url`. Same
null-hides-the-button convention as `website` and the native-app-link
fields.

## Behavior

### Button

`CompanyDetailScreen` gains a third button, "Tariflərə bax", positioned
after "Sayta bax" and "Öz app-ində aç" (in that order — website first, own
app second, tariffs third). It renders only when `company.tariffUrl` is
non-null. Tapping it navigates to the existing `CompanyWebView` route
(same screen and same incognito behavior as "Sayta bax" — this is not a
new screen, just a second caller of the existing one with a different
URL).

### No new route needed

`RootNavigator`'s existing `CompanyWebView` route already takes
`{ url: string; title: string }` and doesn't care what kind of page it's
showing — the tariff button reuses it exactly as "Sayta bax" does, just
passing `tariffUrl` instead of `website`.

## Testing

- `companyClient.ts` / `companyClient.test.ts`: `Company` interface gains
  `tariffUrl: string | null`; DTO mapping test updated/extended the same
  way the native-app-link fields were (see
  `docs/superpowers/plans/2026-09-20-kargo-directory-native-app-link.md`
  Task 3 for the established pattern this repeats).
- `CompanyDetailScreen.test.tsx`: new cases — a company with `tariffUrl`
  set shows "Tariflərə bax"; one without does not; tapping it navigates to
  `CompanyWebView` with `tariffUrl`.
- `CompanyDetailScreen` keeps its existing `onVisitWebsite: (url: string)
  => void` prop and reuses it unchanged for the tariff button too — both
  "Sayta bax" and "Tariflərə bax" just call `onVisitWebsite` with a
  different URL. `RootNavigator` doesn't need to know which button
  triggered it; it already just navigates to `CompanyWebView` with
  whatever URL it's given. No new prop.
