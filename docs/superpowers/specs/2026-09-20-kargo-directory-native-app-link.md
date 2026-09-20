# Kargo Directory — Open Company's Own App — Design Spec

**Date:** 2026-09-20
**Status:** Approved

## Purpose

Give the user a second way to reach a cargo company from its detail screen,
alongside the existing in-app incognito WebView: try to open the company's
own native mobile app, falling back to the app/play store if it isn't
installed.

## Scope

- Two buttons on the company detail screen where there is currently one
  ("Sayta bax"):
  1. **"App-da aç"** — unchanged behavior of today's button, opens the
     company's website in the in-app incognito WebView
     (`CompanyWebViewScreen`, shipped 2026-09-20).
  2. **"Öz app-ində aç"** — new. Attempts to open the company's own native
     app via a platform-specific deep link; if that fails, opens the
     relevant app/play store listing instead.
- New nullable columns on the `companies` table carrying the data needed
  for button 2, filled in manually by the user via DataGrip after this
  ships (same pattern as `website`/`phone`/`email` today — no admin UI).

Out of scope:
- Detecting "is the app installed" directly (not possible on iOS without
  the company's own Universal Links setup, which this project doesn't
  control — see the "iOS deep-link approach" discussion this spec resulted
  from). The fallback logic below is the accepted alternative.
- Populating the new deep-link columns for any company (a manual,
  out-of-band data-entry task for the user, not part of this build).
- Android is included in the design (for parity and because the columns
  and logic are cheap to add now) but this session's real device is iOS
  only, so Android's path is implemented and unit-tested but not manually
  verified on a physical Android device as part of this feature.

## Data model change

Four new nullable `TEXT` columns on `companies`:

| Column | Example | Meaning |
|---|---|---|
| `ios_url_scheme` | `moverapp://` | Custom URL scheme to try opening on iOS |
| `ios_store_url` | `https://apps.apple.com/az/app/mover/id123456789` | App Store fallback |
| `android_package` | `az.mover.app` | Android package name, used to build both the deep link attempt and the Play Store fallback |
| `android_store_url` | `https://play.google.com/store/apps/details?id=az.mover.app` | Play Store fallback (explicit column rather than always deriving from `android_package`, in case a company needs a non-standard store link) |

All four are nullable. A company with none of them filled in shows no "Öz
app-ində aç" button at all — same null-hides-the-button pattern already
used for `website`.

## Behavior

### Button visibility

"Öz app-ində aç" renders when **either** platform has enough data for its
path:
- iOS: `ios_url_scheme` is non-null (the store URL isn't required to show
  the button — if the scheme fails and there's no store URL, tapping does
  nothing further, per the "Error handling" section below).
- Android: `android_package` is non-null.

On the platform the app is actually running on, only that platform's data
is consulted (an iOS build never looks at `android_package`, and vice
versa) — this is a single cross-platform codebase, and `Platform.OS`
selects which pair of columns applies at tap time.

### Tap behavior — iOS

1. `Linking.canOpenURL(ios_url_scheme)` is checked.
2. If it resolves true, `Linking.openURL(ios_url_scheme)` is called — the
   company's own app opens (or the scheme handler does whatever it does;
   this project has no control over or visibility into what happens after
   that point).
3. If it resolves false (no handler registered for that scheme) or the
   check/open call rejects, and `ios_store_url` is non-null,
   `Linking.openURL(ios_store_url)` opens the App Store listing instead
   (via the system, not the in-app WebView — a store listing is a native
   flow, not a page to browse incognito).
4. If the scheme check fails and there's no `ios_store_url`, nothing
   happens beyond that failure — no error message shown to the user (see
   "Error handling").

### Tap behavior — Android

Same shape, using `android_package`:
1. Attempt `Linking.openURL(\`intent://#Intent;package=${android_package};end\`)`
   (Android's intent-URL mechanism is the standard way to attempt opening
   an app by package name without a company-specific custom scheme).
2. On failure, fall back to `android_store_url` if set, else
   `https://play.google.com/store/apps/details?id=${android_package}` if
   `android_store_url` itself is null but `android_package` is present
   (derivable, so the explicit column is an override, not a requirement).

### Error handling

No visible error state for this button — a failed attempt with no store
URL to fall back on is a silent no-op. This matches the existing app's
low-ceremony error philosophy for this kind of edge case (compare: the
WebView screen itself shows no custom error UI for a failed page load,
relying on the native WebView's own error rendering, per the original
2026-09-20 webview spec). This is a deliberate scope boundary raised
during brainstorming, not an oversight.

## Testing

- `companyClient.ts` / `companyClient.test.ts`: `Company` interface gains
  the four new fields (all `string | null`); `toCompany()`'s DTO mapping
  test data is updated to include them (null in existing test fixtures
  unless a test specifically exercises the new fields).
- `CompanyDetailScreen.test.tsx`: new cases —
  - a company with `iosUrlScheme` set (on an iOS-platform-mocked test)
    shows "Öz app-ində aç".
  - a company with neither `iosUrlScheme` nor `androidPackage` set does
    not show "Öz app-ində aç" (existing "no website → no button" cases are
    unaffected, since that's the other button).
  - tapping the button calls through to a mocked `Linking.canOpenURL`/
    `Linking.openURL` with the expected scheme/store URL fallback
    sequence (`Linking` mocked the same way `identityClient`/
    `companyClient` are mocked elsewhere in this test suite).
