# Kargo Directory In-App Incognito WebView Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user tap "Sayta bax" on a company's detail screen to open that company's website in an in-app WebView that starts a fresh, non-persistent (incognito) session every time it opens.

**Architecture:** `CompanyDetailScreen` gains an `onVisitWebsite` callback prop (mirroring the existing `CatalogScreen`'s `onSelectCompany` pattern) that only fires when the company has a website. A new `CompanyWebViewScreen` wraps `react-native-webview`'s `<WebView>` with `incognito={true}` and a loading spinner. `RootNavigator` wires the two together via a new `CompanyWebView` route in the existing `AppStack`.

**Tech Stack:** React Native (bare CLI, TypeScript, already set up in this repo), `react-native-webview` (new dependency), `@react-navigation/native-stack` (already in use).

All work happens in the existing `kargo-directory` repo, specifically the
`app/` subfolder, at `/Users/frontend/workspace/me-github/kargo-directory/app`.

## Global Constraints

- WebView must use `incognito={true}` so no cookies/cache/localStorage
  persist across opens (per spec: "a fresh, isolated session every time it
  opens").
- The "Sayta bax" button must not render when `company.website` is
  null/empty (per spec: no button, no fallback error UI, for a company with
  no website).
- No WebView chrome beyond the native-stack header (back button + title)
  and a loading spinner — no address bar, no forward/refresh/share controls.
- Follow this repo's existing screen-callback-prop pattern (see
  `CatalogScreen`'s `onSelectCompany` / `RootNavigator`'s wiring of it) for
  how `CompanyDetailScreen` exposes navigation intent — screens never call
  `useNavigation()` directly, `RootNavigator` always wires callbacks itself.

---

### Task 1: Install react-native-webview and configure Jest for it

**Files:**
- Modify: `app/package.json`, `app/package-lock.json` (via `npm install`)
- Modify: `app/ios/Podfile.lock` (via `pod install`)
- Modify: `app/jest.config.js`
- Create: `app/__mocks__/react-native-webview.tsx`

**Interfaces:**
- Produces: a jest-mockable `WebView` component importable from
  `react-native-webview`, usable in later tasks' component tests without
  invoking a real browser engine.

- [ ] **Step 1: Install the dependency**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npm install react-native-webview
```

- [ ] **Step 2: Install iOS pods for the new native module**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app/ios
pod install
```

- [ ] **Step 3: Check whether the new package needs a transformIgnorePatterns entry**

`react-native-webview` ships a CommonJS build for its main entry (unlike
`@react-navigation`/`@react-native-async-storage`, which needed the
transform-ignore fix in earlier work on this repo), so it likely does not
need this. Verify directly instead of assuming:

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
node -e "console.log(require.resolve('react-native-webview'))"
head -5 "$(node -e "console.log(require.resolve('react-native-webview'))")"
```

If the resolved entry file starts with `"use strict"` / `exports.` (CommonJS),
no jest config change is needed for this package specifically — skip to
Step 4. If it starts with `import`/`export` (ESM), add
`react-native-webview` to the `transformIgnorePatterns` regex in
`app/jest.config.js` (same pattern as the existing entries), matching how
`@react-navigation` was handled previously in this repo.

- [ ] **Step 4: Write a manual jest mock for the native WebView component**

`react-native-webview`'s `WebView` renders a real native browser engine,
which does not exist in the Jest/jsdom-less RN test environment (same
category of problem as `@react-native-async-storage`'s native module,
already solved in this repo via a manual mock). Create
`app/__mocks__/react-native-webview.tsx`:

```tsx
import React from 'react';
import { View, Text } from 'react-native';

export function WebView(props: {
  source: { uri: string };
  incognito?: boolean;
  onLoadStart?: () => void;
  onLoadEnd?: () => void;
  testID?: string;
}) {
  // A stand-in for the native WebView: renders enough of its props as
  // visible/queryable text for tests to assert on, without a real browser
  // engine. Real onLoadStart/onLoadEnd firing is exercised manually (see
  // Task 3's simulator smoke test), not asserted here.
  return (
    <View testID={props.testID ?? 'webview-mock'}>
      <Text>{props.source.uri}</Text>
      <Text>{props.incognito ? 'incognito' : 'not-incognito'}</Text>
    </View>
  );
}

export default WebView;
```

Jest auto-mocks a module when a `__mocks__/<module-name>.tsx` file exists
adjacent to `node_modules` and the test file calls `jest.mock('react-native-webview')`
(manual mocks for node_modules packages are not picked up automatically —
this repo's existing tests always call `jest.mock(...)` explicitly for
mocked modules, e.g. `jest.mock('../api/identityClient', ...)` in
`LoginScreen.test.tsx`). Task 3's test file will call
`jest.mock('react-native-webview')` to activate this.

- [ ] **Step 5: Verify the existing test suite still passes**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest
```

Expected: all existing 23 tests still PASS (this task adds no new tests
itself — the mock is exercised starting in Task 3).

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/package.json app/package-lock.json app/ios/Podfile.lock app/jest.config.js app/__mocks__/react-native-webview.tsx
git commit -m "chore(app): add react-native-webview dependency and jest mock"
```

---

### Task 2: Add the "Sayta bax" button to CompanyDetailScreen

**Files:**
- Modify: `app/src/screens/CompanyDetailScreen.tsx`
- Modify: `app/src/screens/CompanyDetailScreen.test.tsx`

**Interfaces:**
- Consumes: `Company` type from `../api/companyClient` (already imported).
- Produces: `CompanyDetailScreen` now takes an additional prop
  `onVisitWebsite: (url: string) => void`, called with `company.website`
  when the button is tapped. Existing `companyId` prop is unchanged.

- [ ] **Step 1: Write the two failing tests**

Add to `app/src/screens/CompanyDetailScreen.test.tsx` (existing file — read
it first to match its existing mock setup for `companyClient`):

```tsx
  it('shows a "Sayta bax" button when the company has a website', async () => {
    (companyClient.getCompany as jest.Mock).mockResolvedValue({
      id: '1',
      name: 'Bakı Kargo',
      logoUrl: null,
      description: null,
      phone: null,
      email: null,
      website: 'https://bakikargo.az',
    });

    const { findByText } = await render(
      <CompanyDetailScreen companyId="1" onVisitWebsite={jest.fn()} />
    );

    expect(await findByText('Sayta bax')).toBeTruthy();
  });

  it('does not show a "Sayta bax" button when the company has no website', async () => {
    (companyClient.getCompany as jest.Mock).mockResolvedValue({
      id: '1',
      name: 'Bakı Kuryer',
      logoUrl: null,
      description: null,
      phone: null,
      email: null,
      website: null,
    });

    const { findByText, queryByText } = await render(
      <CompanyDetailScreen companyId="1" onVisitWebsite={jest.fn()} />
    );

    await findByText('Bakı Kuryer');
    expect(queryByText('Sayta bax')).toBeNull();
  });

  it('calls onVisitWebsite with the company URL when the button is tapped', async () => {
    (companyClient.getCompany as jest.Mock).mockResolvedValue({
      id: '1',
      name: 'Bakı Kargo',
      logoUrl: null,
      description: null,
      phone: null,
      email: null,
      website: 'https://bakikargo.az',
    });
    const onVisitWebsite = jest.fn();

    const { findByText } = await render(
      <CompanyDetailScreen companyId="1" onVisitWebsite={onVisitWebsite} />
    );

    const button = await findByText('Sayta bax');
    await fireEvent.press(button);

    expect(onVisitWebsite).toHaveBeenCalledWith('https://bakikargo.az');
  });
```

Note: this repo's `CompanyDetailScreen.test.tsx` already imports `render`
from `@testing-library/react-native` (async in this repo's installed
version — always `await render(...)` and `await fireEvent.press(...)`, per
the existing tests in this file and `LoginScreen.test.tsx`). Add `fireEvent`
to the existing `@testing-library/react-native` import if not already
imported.

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CompanyDetailScreen.test.tsx
```

Expected: FAIL — `onVisitWebsite` prop not accepted by the current
component signature / "Sayta bax" text not found (component doesn't render
it yet).

- [ ] **Step 3: Update the component**

Modify `app/src/screens/CompanyDetailScreen.tsx`:

```tsx
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { getCompany, Company } from '../api/companyClient';

interface Props {
  companyId: string;
  onVisitWebsite: (url: string) => void;
}

export function CompanyDetailScreen({ companyId, onVisitWebsite }: Props) {
  const [company, setCompany] = useState<Company | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getCompany(companyId)
      .then((result) => {
        if (!cancelled) setCompany(result);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Şirkət tapılmadı.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator />
      </View>
    );
  }

  if (error || !company) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>{error ?? 'Şirkət tapılmadı.'}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{company.name}</Text>
      {company.description && <Text style={styles.description}>{company.description}</Text>}
      {company.phone && <Text style={styles.detail}>{company.phone}</Text>}
      {company.email && <Text style={styles.detail}>{company.email}</Text>}
      {company.website && (
        <Pressable style={styles.websiteButton} onPress={() => onVisitWebsite(company.website!)}>
          <Text style={styles.websiteButtonText}>Sayta bax</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 16 },
  description: { fontSize: 16, marginBottom: 16, color: '#333' },
  detail: { fontSize: 15, marginBottom: 8, color: '#2563eb' },
  error: { color: 'red' },
  websiteButton: {
    backgroundColor: '#2563eb',
    borderRadius: 8,
    padding: 14,
    alignItems: 'center',
    marginTop: 16,
  },
  websiteButtonText: { color: 'white', fontWeight: '600' },
});
```

Note: this removes the old plain-text `<Text>{company.website}</Text>` line
entirely, replacing it with the button (per spec: "replacing the plain text
display").

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CompanyDetailScreen.test.tsx
```

Expected: all tests in this file PASS (the 2 pre-existing tests plus the 3
new ones — 5 total). If a pre-existing test in this file asserted on the
old `<Text>{website}</Text>` rendering, update it to assert on the button's
text instead ("Sayta bax") rather than the raw URL string.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/screens/CompanyDetailScreen.tsx app/src/screens/CompanyDetailScreen.test.tsx
git commit -m "feat(app): add 'Sayta bax' button to company detail screen"
```

---

### Task 3: Build CompanyWebViewScreen

**Files:**
- Create: `app/src/screens/CompanyWebViewScreen.tsx`
- Create: `app/src/screens/CompanyWebViewScreen.test.tsx`

**Interfaces:**
- Consumes: `WebView` from `react-native-webview` (mocked per Task 1).
- Produces: `CompanyWebViewScreen` component with props `{ url: string }`
  (the screen's title is supplied by the navigator via route options, not
  a prop — see Task 4).

- [ ] **Step 1: Write the failing tests**

Create `app/src/screens/CompanyWebViewScreen.test.tsx`:

```tsx
import React from 'react';
import { render } from '@testing-library/react-native';
import { CompanyWebViewScreen } from './CompanyWebViewScreen';

jest.mock('react-native-webview');

describe('CompanyWebViewScreen', () => {
  it('renders a WebView with the given url and incognito enabled', async () => {
    const { findByText } = await render(
      <CompanyWebViewScreen url="https://bakikargo.az" />
    );

    expect(await findByText('https://bakikargo.az')).toBeTruthy();
    expect(await findByText('incognito')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CompanyWebViewScreen.test.tsx
```

Expected: FAIL — `Cannot find module './CompanyWebViewScreen'`.

- [ ] **Step 3: Write the implementation**

Create `app/src/screens/CompanyWebViewScreen.tsx`:

```tsx
import React, { useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { WebView } from 'react-native-webview';

interface Props {
  url: string;
}

export function CompanyWebViewScreen({ url }: Props) {
  const [loading, setLoading] = useState(true);

  return (
    <View style={styles.container}>
      <WebView
        source={{ uri: url }}
        incognito
        onLoadStart={() => setLoading(true)}
        onLoadEnd={() => setLoading(false)}
      />
      {loading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
});
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CompanyWebViewScreen.test.tsx
```

Expected: the test PASSES.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/screens/CompanyWebViewScreen.tsx app/src/screens/CompanyWebViewScreen.test.tsx
git commit -m "feat(app): add in-app incognito webview screen"
```

---

### Task 4: Wire CompanyWebView into RootNavigator

**Files:**
- Modify: `app/src/navigation/RootNavigator.tsx`

**Interfaces:**
- Consumes: `CompanyWebViewScreen` (Task 3), updated `CompanyDetailScreen`
  with `onVisitWebsite` prop (Task 2).
- Produces: no new exports — this is the final wiring task, verified by a
  manual smoke test (per this repo's established pattern for
  `RootNavigator` changes — see the existing comment/precedent in
  `docs/superpowers/plans/2026-09-20-kargo-directory.md` Task 15, which
  used the same "no unit test for the navigator itself, verify by running
  the app" approach).

- [ ] **Step 1: Add the new route to AppStackParamList and register the screen**

Modify `app/src/navigation/RootNavigator.tsx`:

```tsx
import React, { useEffect, useState, useCallback } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { View, Pressable, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { LoginScreen } from '../screens/LoginScreen';
import { RegisterScreen } from '../screens/RegisterScreen';
import { CatalogScreen } from '../screens/CatalogScreen';
import { CompanyDetailScreen } from '../screens/CompanyDetailScreen';
import { CompanyWebViewScreen } from '../screens/CompanyWebViewScreen';
import { loadToken, clearToken } from '../auth/tokenStorage';

type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};

type AppStackParamList = {
  Catalog: undefined;
  CompanyDetail: { companyId: string };
  CompanyWebView: { url: string; title: string };
};

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();

export function RootNavigator() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const checkAuth = useCallback(async () => {
    const token = await loadToken();
    setIsAuthenticated(token !== null);
    setCheckingAuth(false);
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const handleLogout = useCallback(async () => {
    await clearToken();
    setIsAuthenticated(false);
  }, []);

  if (checkingAuth) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <NavigationContainer>
      {isAuthenticated ? (
        <AppStack.Navigator>
          <AppStack.Screen name="Catalog" options={{
            title: 'Kargo Şirkətləri',
            headerRight: () => (
              <Pressable onPress={handleLogout}>
                <Text style={styles.logout}>Çıxış</Text>
              </Pressable>
            ),
          }}>
            {({ navigation }) => (
              <CatalogScreen onSelectCompany={(id) => navigation.navigate('CompanyDetail', { companyId: id })} />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="CompanyDetail" options={{ title: 'Şirkət Detalı' }}>
            {({ navigation, route }) => (
              <CompanyDetailScreen
                companyId={route.params.companyId}
                onVisitWebsite={(url) =>
                  navigation.navigate('CompanyWebView', { url, title: 'Sayt' })
                }
              />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="CompanyWebView" options={({ route }) => ({ title: route.params.title })}>
            {({ route }) => <CompanyWebViewScreen url={route.params.url} />}
          </AppStack.Screen>
        </AppStack.Navigator>
      ) : (
        <AuthStack.Navigator screenOptions={{ headerShown: false }}>
          <AuthStack.Screen name="Login">
            {({ navigation }) => (
              <LoginScreen
                onLoginSuccess={checkAuth}
                onNavigateToRegister={() => navigation.navigate('Register')}
              />
            )}
          </AuthStack.Screen>
          <AuthStack.Screen name="Register">
            {({ navigation }) => (
              <RegisterScreen
                onRegisterSuccess={checkAuth}
                onNavigateToLogin={() => navigation.navigate('Login')}
              />
            )}
          </AuthStack.Screen>
        </AuthStack.Navigator>
      )}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  logout: { color: '#2563eb', marginRight: 12 },
});
```

Note: the `title` passed through navigation is hardcoded to `'Sayt'` here
rather than the company name, because `CompanyDetailScreen` only exposes
`onVisitWebsite(url: string)` (per Task 2's interface) — it does not have a
way to also hand back the company name through that same callback. This is
an intentional, small deviation from the spec's suggested `{ url, title:
company.name }` shape: using just the URL string keeps `onVisitWebsite`'s
signature simple and consistent with `CatalogScreen.onSelectCompany`'s
single-argument style. If the company's name in the WebView header matters
later, `onVisitWebsite` can be widened to `(url: string, title: string) =>
void` in a follow-up — not required for this feature to work correctly.

- [ ] **Step 2: Run the full test suite**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest
```

Expected: all tests PASS (existing 23 + Task 2's 3 new + Task 3's 1 new =
27 total, exact count may vary slightly depending on what Task 2 Step 4
found in the pre-existing file).

- [ ] **Step 3: Manual smoke test on simulator**

This repo has no UI-tap automation (per its own established pattern — see
`docs/superpowers/plans/2026-09-20-kargo-directory.md` Task 15, Step 3).
Verify by hand:

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx react-native start --port 8189 &
sleep 3
npx react-native run-ios --port 8189
```

Manually verify (requires a logged-in session against the deployed backend
— see `my-servers/kargo-directory-deploy.md` for current deploy state):
1. Open a company with a website (e.g. "Azerpost" or "DHL Azerbaijan" from
   the seed data) from the catalog.
2. Confirm the "Sayta bax" button appears on its detail screen.
3. Open a company without a website (e.g. "Bakı Kuryer") and confirm no
   button appears.
4. Tap "Sayta bax" — confirm the WebView screen opens and the site loads
   (with a brief loading spinner visible).
5. Tap the native back button — confirm it returns to the company detail
   screen.
6. Re-open the same company's website a second time — there is no way to
   directly observe "no cookies persisted" from the UI alone; this step is
   a basic functional check (site loads correctly again), not a proof of
   incognito behavior. The `incognito` prop wiring itself is what
   guarantees session isolation (native `react-native-webview` behavior,
   not app-level code) — Step 4 below covers verifying that flag makes it
   to the native module in the source, and CompanyWebViewScreen.test.tsx
   already asserts `incognito` is passed to the JS-level `WebView` call.

Stop Metro afterward: `kill %1`.

- [ ] **Step 4: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/navigation/RootNavigator.tsx
git commit -m "feat(app): wire company website webview into navigation"
```

---

## Final Verification

- [ ] **Run the full app test suite**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest
```

Expected: all tests PASS.

- [ ] **Confirm git status is clean**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory && git status
```

Expected: nothing to commit.
