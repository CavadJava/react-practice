# Kargo Directory — In-App Incognito WebView — Design Spec

**Date:** 2026-09-20
**Status:** Approved

## Purpose

Let a user open a cargo company's website from within the `kargo-directory`
RN app, without leaving the app for the system browser, and without that
browsing session persisting any cookies/cache/history once closed
(incognito-style).

## Scope

- A "Sayta bax" (Visit site) button on the company detail screen, shown only
  when the company has a non-null `website`.
- A new in-app WebView screen that loads that URL in a fresh, isolated
  session every time it opens.

Out of scope:
- Any WebView chrome beyond a back button and a loading indicator (no
  address bar, no forward/refresh/share controls, no tabs).
- Persisting or restoring WebView state across opens (each open is
  intentionally a clean slate — that's the whole point).
- Applies only to the `website` field on the company detail screen; no
  other links in the app route through this WebView.

## Behavior

### Company detail screen

`CompanyDetailScreen.tsx` (in the separate `kargo-directory` repo, at
`app/src/screens/CompanyDetailScreen.tsx` — this spec lives in
`react-practice` per this project's convention, but all implementation
happens in `kargo-directory`) gets a new button rendered directly below the
existing `website` `<Text>` line (replacing the plain text display),
labeled "Sayta bax". It is present only when `company.website` is
non-null/non-empty; when the company has no website (e.g. the seeded "Bakı
Kuryer"), no button renders and nothing else changes.

Tapping it navigates to a new `CompanyWebView` route in the existing
`AppStack` (see `RootNavigator.tsx`), passing `{ url: company.website, title:
company.name }`.

### CompanyWebView screen

A new screen, `CompanyWebViewScreen`, mounted at the `CompanyWebView` route:

- Uses `react-native-webview`'s `<WebView>` component, `source={{ uri: url
  }}`, with `incognito={true}`. On iOS this makes `react-native-webview`
  back the view with a non-persistent `WKWebsiteDataStore`, so no
  cookies/cache/localStorage survive the screen closing — a fresh session
  every time the screen mounts, matching what "incognito" means here. On
  Android, `incognito` similarly avoids writing to the persistent
  cookie/cache stores.
- The screen's native-stack header shows the company name (from the `title`
  param) and the default back button (native stack navigation already
  provides this — no custom back button needed).
- While the page is loading, a centered `ActivityIndicator` overlays the
  WebView, driven by the `WebView`'s `onLoadStart`/`onLoadEnd` callbacks
  (a local `loading` state flag, `true` until `onLoadEnd` fires).
- No error-state UI beyond what the WebView renders natively for a failed
  load (out of scope — a company website being briefly down is not this
  screen's concern to specially handle).

## Data flow

```
CompanyDetailScreen (has company.website)
  → user taps "Sayta bax"
  → navigation.navigate('CompanyWebView', { url: company.website, title: company.name })
  → CompanyWebViewScreen renders <WebView source={{uri: url}} incognito />
  → user taps back (native header)
  → returns to CompanyDetailScreen; WebView instance is unmounted,
    its incognito session data is gone
```

## Testing

- `CompanyDetailScreen.test.tsx`: two new cases — a company with a
  `website` renders the "Sayta bax" button; a company without one (website:
  null) does not render it.
- `CompanyDetailScreen.test.tsx`: tapping the button calls
  `navigation.navigate` (or the screen's own navigation prop, matching
  whatever pattern `RootNavigator.tsx` already uses to wire screens — see
  its existing `CompanyDetail` wiring) with the right `url`/`title`.
- `CompanyWebViewScreen.test.tsx`: renders a `WebView` with the given `url`
  passed as `source.uri` and `incognito={true}`; the `react-native-webview`
  module is jest-mocked (it's a native view, same category as
  `AsyncStorage` in this project — a lightweight mock component is enough,
  no real browser engine in tests).
- No test asserts on actual cookie isolation — that's a property of the
  native `WKWebView`/Android `WebView` configuration passed via `incognito`,
  not something unit-testable in this project's existing Jest setup.
