# Kargo Directory Native-App-Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an "Öz app-ində aç" button next to the existing "Sayta bax" button on the company detail screen — tapping it tries to open the company's own native app via a deep link, falling back to the App/Play Store listing if that fails.

**Architecture:** Four new nullable columns on the `companies` Postgres table carry per-company deep-link data. The Go backend passes them through unchanged (it already returns whatever the DB has via `SELECT *`-style column lists — no query logic needs new branching, just new columns in the existing list). The RN app's `Company` type/DTO mapping gains the four fields, and a new small helper module (`openNativeApp.ts`) encapsulates the platform-specific "try scheme, fall back to store" logic, called from a new button in `CompanyDetailScreen`.

**Tech Stack:** Go (`database/sql`, existing `internal/company` package), Postgres (`ALTER TABLE`), React Native (`Linking` from `react-native`, already available — no new dependency), TypeScript.

All work happens in the existing `kargo-directory` repo
(`/Users/frontend/workspace/me-github/kargo-directory`), both `backend/`
and `app/` subfolders, plus one server-side migration step against the
already-deployed backend (see `my-servers/kargo-directory-deploy.md` for
current deploy state — service on 157.180.73.79:8102, DB `kargo_directory`).

## Global Constraints

- All four new columns (`ios_url_scheme`, `ios_store_url`,
  `android_package`, `android_store_url`) are nullable `TEXT` — no company
  is required to have any of them (per spec: "A company with none of them
  filled in shows no 'Öz app-ində aç' button at all").
- "Öz app-ində aç" renders when the *current platform's* required field is
  present: iOS needs `ios_url_scheme` only (`ios_store_url` is optional —
  see error-handling below); Android needs `android_package` only.
- No visible error UI for a failed open-and-no-fallback case — silent
  no-op (per spec's "Error handling" section, an explicit scope boundary,
  not an oversight).
- Existing "Sayta bax" button and its `onVisitWebsite` wiring are
  unchanged — this plan adds a second, independent button next to it, it
  does not modify the first button's behavior.

---

### Task 1: Add the new columns to the companies table (schema + live DB)

**Files:**
- Modify: `backend/internal/db/schema.sql`
- Create: `backend/scripts/0001_add_native_app_link_columns.sql`

**Interfaces:**
- Produces: four new nullable `TEXT` columns on `companies` —
  `ios_url_scheme`, `ios_store_url`, `android_package`,
  `android_store_url` — both in the fresh-install schema file (for any
  future from-scratch DB) and via a standalone migration script (for the
  already-deployed production DB, which already has rows and can't be
  recreated from `schema.sql`).

- [ ] **Step 1: Update the schema file for fresh installs**

Modify `backend/internal/db/schema.sql` — add the four columns to the
`CREATE TABLE` statement:

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    logo_url TEXT,
    description TEXT,
    phone TEXT,
    email TEXT,
    website TEXT,
    ios_url_scheme TEXT,
    ios_store_url TEXT,
    android_package TEXT,
    android_store_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_companies_name_lower ON companies (lower(name));
```

- [ ] **Step 2: Write a standalone migration script for the live DB**

Create `backend/scripts/0001_add_native_app_link_columns.sql`:

```sql
ALTER TABLE companies ADD COLUMN IF NOT EXISTS ios_url_scheme TEXT;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS ios_store_url TEXT;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS android_package TEXT;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS android_store_url TEXT;
```

`IF NOT EXISTS` makes this safe to re-run.

- [ ] **Step 3: Apply it to the local test DB**

```bash
psql "postgres://localhost:5432/kargo_directory_test?sslmode=disable" \
  -f /Users/frontend/workspace/me-github/kargo-directory/backend/scripts/0001_add_native_app_link_columns.sql
psql "postgres://localhost:5432/kargo_directory_test?sslmode=disable" -c "\d companies"
```

Expected: `\d companies` output lists all four new columns.

- [ ] **Step 4: Apply it to the live production DB**

```bash
DB_PASS='<see /private/tmp/.../scratchpad/kargo_db_pass.txt from the original deploy session, or read /opt/kargo-directory-backend/.env on the server>'
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 \
  "PGPASSWORD='$DB_PASS' psql -U kargo_directory -h localhost -d kargo_directory -f -" \
  < /Users/frontend/workspace/me-github/kargo-directory/backend/scripts/0001_add_native_app_link_columns.sql
```

(Or scp the file up and run it there, matching the pattern used for the
original `seed.sql` apply in the initial deploy.) Verify:

```bash
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 \
  "PGPASSWORD='$DB_PASS' psql -U kargo_directory -h localhost -d kargo_directory -c '\d companies'"
```

Expected: all four new columns listed.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add backend/internal/db/schema.sql backend/scripts/0001_add_native_app_link_columns.sql
git commit -m "feat(backend): add native-app-link columns to companies table"
```

---

### Task 2: Thread the new columns through the Go backend

**Files:**
- Modify: `backend/internal/company/company.go`
- Modify: `backend/internal/company/repository.go`
- Modify: `backend/internal/company/repository_test.go`

**Interfaces:**
- Consumes: the four new DB columns from Task 1.
- Produces: `Company` struct gains
  `IOSURLScheme, IOSStoreURL, AndroidPackage, AndroidStoreURL *string`
  (JSON tags `ios_url_scheme`, `ios_store_url`, `android_package`,
  `android_store_url`), returned by both `List` and `GetByID`.

- [ ] **Step 1: Write the failing test**

Add to `backend/internal/company/repository_test.go` (a new test, plus
update `insertCompany`'s signature is not required — add a second helper
so existing calls stay unchanged):

```go
func insertCompanyWithAppLinks(t *testing.T, db *sql.DB, name string) string {
	t.Helper()
	var id string
	err := db.QueryRow(
		`INSERT INTO companies (name, ios_url_scheme, ios_store_url, android_package, android_store_url)
		 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		name, "moverapp://", "https://apps.apple.com/az/app/mover/id123456789",
		"az.mover.app", "https://play.google.com/store/apps/details?id=az.mover.app",
	).Scan(&id)
	if err != nil {
		t.Fatalf("inserting company with app links: %v", err)
	}
	return id
}

func TestGetByID_ReturnsNativeAppLinkFields(t *testing.T) {
	db := testDB(t)
	id := insertCompanyWithAppLinks(t, db, "Mover")

	repo := company.NewRepository(db)
	got, err := repo.GetByID(context.Background(), id)
	if err != nil {
		t.Fatalf("GetByID returned error: %v", err)
	}
	if got == nil {
		t.Fatal("expected a company, got nil")
	}
	if got.IOSURLScheme == nil || *got.IOSURLScheme != "moverapp://" {
		t.Fatalf("expected ios_url_scheme moverapp://, got %+v", got.IOSURLScheme)
	}
	if got.AndroidPackage == nil || *got.AndroidPackage != "az.mover.app" {
		t.Fatalf("expected android_package az.mover.app, got %+v", got.AndroidPackage)
	}
}

func TestGetByID_NativeAppLinkFieldsAreNilWhenNotSet(t *testing.T) {
	db := testDB(t)
	id := insertCompany(t, db, "Bakı Kuryer") // existing helper, no app-link columns set

	repo := company.NewRepository(db)
	got, err := repo.GetByID(context.Background(), id)
	if err != nil {
		t.Fatalf("GetByID returned error: %v", err)
	}
	if got.IOSURLScheme != nil || got.AndroidPackage != nil {
		t.Fatalf("expected nil app-link fields, got %+v", got)
	}
}
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/company/... -run TestGetByID_NativeAppLink -v
```

Expected: FAIL — `got.IOSURLScheme` undefined (field doesn't exist on
`Company` yet).

- [ ] **Step 3: Update the Company struct**

Modify `backend/internal/company/company.go`:

```go
package company

// Company is a single cargo company entry in the directory.
type Company struct {
	ID              string  `json:"id"`
	Name            string  `json:"name"`
	LogoURL         *string `json:"logo_url"`
	Description     *string `json:"description"`
	Phone           *string `json:"phone"`
	Email           *string `json:"email"`
	Website         *string `json:"website"`
	IOSURLScheme    *string `json:"ios_url_scheme"`
	IOSStoreURL     *string `json:"ios_store_url"`
	AndroidPackage  *string `json:"android_package"`
	AndroidStoreURL *string `json:"android_store_url"`
	CreatedAt       string  `json:"created_at"`
}
```

- [ ] **Step 4: Update the repository's column list and scan**

Modify `backend/internal/company/repository.go` — update `companyColumns`
and `scanCompany`:

```go
const companyColumns = `id, name, logo_url, description, phone, email, website, ios_url_scheme, ios_store_url, android_package, android_store_url, created_at`

func scanCompany(row interface{ Scan(...any) error }) (Company, error) {
	var c Company
	err := row.Scan(
		&c.ID, &c.Name, &c.LogoURL, &c.Description, &c.Phone, &c.Email, &c.Website,
		&c.IOSURLScheme, &c.IOSStoreURL, &c.AndroidPackage, &c.AndroidStoreURL,
		&c.CreatedAt,
	)
	return c, err
}
```

No other changes needed in this file — `List` and `GetByID` both already
use `companyColumns` and `scanCompany`, so both pick up the new fields
automatically.

- [ ] **Step 5: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/company/... -v
```

Expected: all tests PASS (existing 8 + 2 new = 10 total).

- [ ] **Step 6: Deploy the updated backend**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
GOOS=linux GOARCH=amd64 go build -o /tmp/kargo-directory-backend ./cmd/server
scp -i ~/.ssh/avtopulse_ed25519 /tmp/kargo-directory-backend root@157.180.73.79:/opt/kargo-directory-backend/kargo-directory-backend
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 \
  "chown kargo-directory:kargo-directory /opt/kargo-directory-backend/kargo-directory-backend && systemctl restart kargo-directory-backend"
```

Verify:

```bash
curl -s https://kargo-directory-api.myteslahubs.com/companies | head -c 500
```

Expected: response JSON now includes `"ios_url_scheme":null` etc. on each
company object.

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add backend/internal/company/company.go backend/internal/company/repository.go backend/internal/company/repository_test.go
git commit -m "feat(backend): expose native-app-link fields on Company"
```

---

### Task 3: Add the fields to the RN app's Company type

**Files:**
- Modify: `app/src/api/companyClient.ts`
- Modify: `app/src/api/companyClient.test.ts`

**Interfaces:**
- Consumes: the new JSON fields from Task 2's backend response.
- Produces: `Company` interface gains
  `iosUrlScheme, iosStoreUrl, androidPackage, androidStoreUrl: string | null`.

- [ ] **Step 1: Write the failing test**

Modify `app/src/api/companyClient.test.ts` — update the existing "fetches
all companies" test's fixture and expectation to include the new fields,
and add one new test exercising them explicitly:

```ts
  it('fetches all companies and maps snake_case to camelCase', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            id: '1',
            name: 'Bakı Kargo',
            logo_url: null,
            description: 'desc',
            phone: null,
            email: null,
            website: null,
            ios_url_scheme: null,
            ios_store_url: null,
            android_package: null,
            android_store_url: null,
          },
        ],
      }),
    });

    const result = await listCompanies();

    expect(result).toEqual([
      {
        id: '1',
        name: 'Bakı Kargo',
        logoUrl: null,
        description: 'desc',
        phone: null,
        email: null,
        website: null,
        iosUrlScheme: null,
        iosStoreUrl: null,
        androidPackage: null,
        androidStoreUrl: null,
      },
    ]);
    expect(global.fetch).toHaveBeenCalledWith(`${COMPANY_API_BASE}/companies`);
  });
```

Add a new test after the existing `getCompany` tests:

```ts
  it('maps native-app-link fields from snake_case to camelCase', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          id: '1',
          name: 'Mover',
          logo_url: null,
          description: null,
          phone: null,
          email: null,
          website: 'https://mover.az',
          ios_url_scheme: 'moverapp://',
          ios_store_url: 'https://apps.apple.com/az/app/mover/id123456789',
          android_package: 'az.mover.app',
          android_store_url: 'https://play.google.com/store/apps/details?id=az.mover.app',
        },
      }),
    });

    const result = await getCompany('1');

    expect(result.iosUrlScheme).toBe('moverapp://');
    expect(result.iosStoreUrl).toBe('https://apps.apple.com/az/app/mover/id123456789');
    expect(result.androidPackage).toBe('az.mover.app');
    expect(result.androidStoreUrl).toBe('https://play.google.com/store/apps/details?id=az.mover.app');
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/api/companyClient.test.ts
```

Expected: FAIL — the first test's `toEqual` mismatches (extra fields
missing from the mapped result), the new test's `result.iosUrlScheme` is
`undefined`.

- [ ] **Step 3: Update the Company interface and DTO mapping**

Modify `app/src/api/companyClient.ts`:

```ts
export interface Company {
  id: string;
  name: string;
  logoUrl: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  iosUrlScheme: string | null;
  iosStoreUrl: string | null;
  androidPackage: string | null;
  androidStoreUrl: string | null;
}

interface CompanyDTO {
  id: string;
  name: string;
  logo_url: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  ios_url_scheme: string | null;
  ios_store_url: string | null;
  android_package: string | null;
  android_store_url: string | null;
}

function toCompany(dto: CompanyDTO): Company {
  return {
    id: dto.id,
    name: dto.name,
    logoUrl: dto.logo_url,
    description: dto.description,
    phone: dto.phone,
    email: dto.email,
    website: dto.website,
    iosUrlScheme: dto.ios_url_scheme,
    iosStoreUrl: dto.ios_store_url,
    androidPackage: dto.android_package,
    androidStoreUrl: dto.android_store_url,
  };
}
```

(`listCompanies` and `getCompany` themselves are unchanged — they already
delegate to `toCompany`.)

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/api/companyClient.test.ts
```

Expected: all tests PASS (existing 5, with one modified + 1 new = 6
total).

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/api/companyClient.ts app/src/api/companyClient.test.ts
git commit -m "feat(app): add native-app-link fields to Company type"
```

---

### Task 4: Build the openNativeApp helper

**Files:**
- Create: `app/src/utils/openNativeApp.ts`
- Create: `app/src/utils/openNativeApp.test.ts`

**Interfaces:**
- Consumes: `Linking`, `Platform` from `react-native`.
- Produces:
  ```ts
  export interface NativeAppLinkTarget {
    iosUrlScheme: string | null;
    iosStoreUrl: string | null;
    androidPackage: string | null;
    androidStoreUrl: string | null;
  }

  export function hasNativeAppLink(target: NativeAppLinkTarget): boolean;
  export async function openNativeApp(target: NativeAppLinkTarget): Promise<void>;
  ```
  `hasNativeAppLink` is a pure, platform-aware visibility check (used by
  `CompanyDetailScreen` to decide whether to render the button).
  `openNativeApp` performs the actual tap behavior (try scheme/intent,
  fall back to store, silent no-op on total failure).

- [ ] **Step 1: Write the failing tests**

Create `app/src/utils/openNativeApp.test.ts`:

```ts
import { Linking, Platform } from 'react-native';
import { hasNativeAppLink, openNativeApp } from './openNativeApp';

jest.mock('react-native', () => ({
  Linking: {
    canOpenURL: jest.fn(),
    openURL: jest.fn(),
  },
  Platform: { OS: 'ios' },
}));

describe('hasNativeAppLink', () => {
  afterEach(() => jest.resetAllMocks());

  it('returns true on iOS when iosUrlScheme is set', () => {
    Platform.OS = 'ios';
    expect(
      hasNativeAppLink({
        iosUrlScheme: 'moverapp://',
        iosStoreUrl: null,
        androidPackage: null,
        androidStoreUrl: null,
      })
    ).toBe(true);
  });

  it('returns false on iOS when iosUrlScheme is null, even if android fields are set', () => {
    Platform.OS = 'ios';
    expect(
      hasNativeAppLink({
        iosUrlScheme: null,
        iosStoreUrl: null,
        androidPackage: 'az.mover.app',
        androidStoreUrl: null,
      })
    ).toBe(false);
  });

  it('returns true on Android when androidPackage is set', () => {
    Platform.OS = 'android';
    expect(
      hasNativeAppLink({
        iosUrlScheme: null,
        iosStoreUrl: null,
        androidPackage: 'az.mover.app',
        androidStoreUrl: null,
      })
    ).toBe(true);
  });

  it('returns false when nothing is set', () => {
    Platform.OS = 'ios';
    expect(
      hasNativeAppLink({
        iosUrlScheme: null,
        iosStoreUrl: null,
        androidPackage: null,
        androidStoreUrl: null,
      })
    ).toBe(false);
  });
});

describe('openNativeApp on iOS', () => {
  beforeEach(() => {
    Platform.OS = 'ios';
  });
  afterEach(() => jest.resetAllMocks());

  it('opens the url scheme directly when it can be opened', async () => {
    (Linking.canOpenURL as jest.Mock).mockResolvedValue(true);
    (Linking.openURL as jest.Mock).mockResolvedValue(undefined);

    await openNativeApp({
      iosUrlScheme: 'moverapp://',
      iosStoreUrl: 'https://apps.apple.com/az/app/mover/id123456789',
      androidPackage: null,
      androidStoreUrl: null,
    });

    expect(Linking.canOpenURL).toHaveBeenCalledWith('moverapp://');
    expect(Linking.openURL).toHaveBeenCalledWith('moverapp://');
    expect(Linking.openURL).toHaveBeenCalledTimes(1);
  });

  it('falls back to the store url when the scheme cannot be opened', async () => {
    (Linking.canOpenURL as jest.Mock).mockResolvedValue(false);
    (Linking.openURL as jest.Mock).mockResolvedValue(undefined);

    await openNativeApp({
      iosUrlScheme: 'moverapp://',
      iosStoreUrl: 'https://apps.apple.com/az/app/mover/id123456789',
      androidPackage: null,
      androidStoreUrl: null,
    });

    expect(Linking.openURL).toHaveBeenCalledWith(
      'https://apps.apple.com/az/app/mover/id123456789'
    );
  });

  it('does nothing further when the scheme fails and there is no store url', async () => {
    (Linking.canOpenURL as jest.Mock).mockResolvedValue(false);

    await openNativeApp({
      iosUrlScheme: 'moverapp://',
      iosStoreUrl: null,
      androidPackage: null,
      androidStoreUrl: null,
    });

    expect(Linking.openURL).not.toHaveBeenCalled();
  });
});

describe('openNativeApp on Android', () => {
  beforeEach(() => {
    Platform.OS = 'android';
  });
  afterEach(() => jest.resetAllMocks());

  it('attempts the intent url, falling back to the explicit store url on failure', async () => {
    (Linking.openURL as jest.Mock)
      .mockRejectedValueOnce(new Error('no handler'))
      .mockResolvedValueOnce(undefined);

    await openNativeApp({
      iosUrlScheme: null,
      iosStoreUrl: null,
      androidPackage: 'az.mover.app',
      androidStoreUrl: 'https://play.google.com/store/apps/details?id=az.mover.app',
    });

    expect(Linking.openURL).toHaveBeenNthCalledWith(
      1,
      'intent://#Intent;package=az.mover.app;end'
    );
    expect(Linking.openURL).toHaveBeenNthCalledWith(
      2,
      'https://play.google.com/store/apps/details?id=az.mover.app'
    );
  });

  it('derives the play store url from androidPackage when androidStoreUrl is null', async () => {
    (Linking.openURL as jest.Mock)
      .mockRejectedValueOnce(new Error('no handler'))
      .mockResolvedValueOnce(undefined);

    await openNativeApp({
      iosUrlScheme: null,
      iosStoreUrl: null,
      androidPackage: 'az.mover.app',
      androidStoreUrl: null,
    });

    expect(Linking.openURL).toHaveBeenNthCalledWith(
      2,
      'https://play.google.com/store/apps/details?id=az.mover.app'
    );
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/utils/openNativeApp.test.ts
```

Expected: FAIL — `Cannot find module './openNativeApp'`.

- [ ] **Step 3: Write the implementation**

Create `app/src/utils/openNativeApp.ts`:

```ts
import { Linking, Platform } from 'react-native';

export interface NativeAppLinkTarget {
  iosUrlScheme: string | null;
  iosStoreUrl: string | null;
  androidPackage: string | null;
  androidStoreUrl: string | null;
}

/**
 * Whether the "Öz app-ində aç" button should render for this company on
 * the current platform. iOS only needs a url scheme to attempt; Android
 * only needs a package name (the store url can be derived from it).
 */
export function hasNativeAppLink(target: NativeAppLinkTarget): boolean {
  if (Platform.OS === 'ios') {
    return target.iosUrlScheme !== null;
  }
  if (Platform.OS === 'android') {
    return target.androidPackage !== null;
  }
  return false;
}

/**
 * Attempts to open the company's own native app; falls back to the
 * app/play store listing if that fails. Silently does nothing further if
 * there's no fallback available — see the native-app-link design spec's
 * "Error handling" section for why this has no visible error state.
 */
export async function openNativeApp(target: NativeAppLinkTarget): Promise<void> {
  if (Platform.OS === 'ios') {
    if (!target.iosUrlScheme) return;
    const canOpen = await Linking.canOpenURL(target.iosUrlScheme).catch(() => false);
    if (canOpen) {
      await Linking.openURL(target.iosUrlScheme);
      return;
    }
    if (target.iosStoreUrl) {
      await Linking.openURL(target.iosStoreUrl);
    }
    return;
  }

  if (Platform.OS === 'android') {
    if (!target.androidPackage) return;
    const intentUrl = `intent://#Intent;package=${target.androidPackage};end`;
    try {
      await Linking.openURL(intentUrl);
    } catch {
      const storeUrl =
        target.androidStoreUrl ??
        `https://play.google.com/store/apps/details?id=${target.androidPackage}`;
      await Linking.openURL(storeUrl).catch(() => {});
    }
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/utils/openNativeApp.test.ts
```

Expected: all 8 tests PASS.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/utils/openNativeApp.ts app/src/utils/openNativeApp.test.ts
git commit -m "feat(app): add openNativeApp helper for deep-link-with-store-fallback"
```

---

### Task 5: Add the "Öz app-ində aç" button to CompanyDetailScreen

**Files:**
- Modify: `app/src/screens/CompanyDetailScreen.tsx`
- Modify: `app/src/screens/CompanyDetailScreen.test.tsx`

**Interfaces:**
- Consumes: `hasNativeAppLink`, `openNativeApp` from
  `../utils/openNativeApp` (Task 4); updated `Company` type (Task 3).
- Produces: no new props on `CompanyDetailScreen` — the button calls
  `openNativeApp` directly (unlike "Sayta bax", this isn't a navigation
  action, so it doesn't need to go through a callback prop to
  `RootNavigator`; it's a leaf-level side effect the screen can perform
  itself, consistent with how a plain `Linking.openURL` button would be
  written elsewhere in this app).

- [ ] **Step 1: Write the failing tests**

Add to `app/src/screens/CompanyDetailScreen.test.tsx` — first, add a mock
for the new util module near the top of the file (after the existing
`jest.mock('../api/companyClient')` line):

```tsx
import * as openNativeAppModule from '../utils/openNativeApp';

jest.mock('../utils/openNativeApp');
```

Then add these test cases inside the `describe('CompanyDetailScreen', ...)` block:

```tsx
  it('shows an "Öz app-ində aç" button when hasNativeAppLink returns true', async () => {
    (companyClient.getCompany as jest.Mock).mockResolvedValue({
      id: '1',
      name: 'Mover',
      logoUrl: null,
      description: null,
      phone: null,
      email: null,
      website: 'https://mover.az',
      iosUrlScheme: 'moverapp://',
      iosStoreUrl: null,
      androidPackage: null,
      androidStoreUrl: null,
    });
    (openNativeAppModule.hasNativeAppLink as jest.Mock).mockReturnValue(true);

    const { findByText } = await render(
      <CompanyDetailScreen companyId="1" onVisitWebsite={jest.fn()} />
    );

    expect(await findByText('Öz app-ində aç')).toBeTruthy();
  });

  it('does not show an "Öz app-ində aç" button when hasNativeAppLink returns false', async () => {
    (companyClient.getCompany as jest.Mock).mockResolvedValue({
      id: '1',
      name: 'Bakı Kuryer',
      logoUrl: null,
      description: null,
      phone: null,
      email: null,
      website: null,
      iosUrlScheme: null,
      iosStoreUrl: null,
      androidPackage: null,
      androidStoreUrl: null,
    });
    (openNativeAppModule.hasNativeAppLink as jest.Mock).mockReturnValue(false);

    const { findByText, queryByText } = await render(
      <CompanyDetailScreen companyId="1" onVisitWebsite={jest.fn()} />
    );

    await findByText('Bakı Kuryer');
    expect(queryByText('Öz app-ində aç')).toBeNull();
  });

  it('calls openNativeApp with the company\'s link fields when the button is tapped', async () => {
    const company = {
      id: '1',
      name: 'Mover',
      logoUrl: null,
      description: null,
      phone: null,
      email: null,
      website: 'https://mover.az',
      iosUrlScheme: 'moverapp://',
      iosStoreUrl: 'https://apps.apple.com/az/app/mover/id123456789',
      androidPackage: null,
      androidStoreUrl: null,
    };
    (companyClient.getCompany as jest.Mock).mockResolvedValue(company);
    (openNativeAppModule.hasNativeAppLink as jest.Mock).mockReturnValue(true);
    (openNativeAppModule.openNativeApp as jest.Mock).mockResolvedValue(undefined);

    const { findByText } = await render(
      <CompanyDetailScreen companyId="1" onVisitWebsite={jest.fn()} />
    );

    const button = await findByText('Öz app-ində aç');
    await fireEvent.press(button);

    expect(openNativeAppModule.openNativeApp).toHaveBeenCalledWith({
      iosUrlScheme: 'moverapp://',
      iosStoreUrl: 'https://apps.apple.com/az/app/mover/id123456789',
      androidPackage: null,
      androidStoreUrl: null,
    });
  });
```

Also update the two pre-existing tests that construct a `company` mock
object without the four new fields ("loads and displays the company
details", "shows a 'Sayta bax' button...", "does not show a 'Sayta bax'
button...", "calls onVisitWebsite..." — i.e. all the mock `getCompany`
resolved values already in the file) to include
`iosUrlScheme: null, iosStoreUrl: null, androidPackage: null, androidStoreUrl: null`,
and add `(openNativeAppModule.hasNativeAppLink as jest.Mock).mockReturnValue(false);`
in each (or a shared `beforeEach`) so those tests aren't affected by the
new button's default mock return value (`undefined` from an
unconfigured auto-mock is falsy, so this is likely unnecessary, but being
explicit avoids relying on that default).

- [ ] **Step 2: Run the tests to verify the new ones fail**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CompanyDetailScreen.test.tsx
```

Expected: the 3 new tests FAIL ("Öz app-ində aç" not found / `hasNativeAppLink`
not called from the component yet). Pre-existing tests should still PASS
once their fixtures are updated per Step 1's note.

- [ ] **Step 3: Update the component**

Modify `app/src/screens/CompanyDetailScreen.tsx`:

```tsx
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { getCompany, Company } from '../api/companyClient';
import { hasNativeAppLink, openNativeApp } from '../utils/openNativeApp';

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
      {hasNativeAppLink(company) && (
        <Pressable
          style={styles.nativeAppButton}
          onPress={() =>
            openNativeApp({
              iosUrlScheme: company.iosUrlScheme,
              iosStoreUrl: company.iosStoreUrl,
              androidPackage: company.androidPackage,
              androidStoreUrl: company.androidStoreUrl,
            })
          }
        >
          <Text style={styles.nativeAppButtonText}>Öz app-ində aç</Text>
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
  nativeAppButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#2563eb',
    borderRadius: 8,
    padding: 14,
    alignItems: 'center',
    marginTop: 12,
  },
  nativeAppButtonText: { color: '#2563eb', fontWeight: '600' },
});
```

Note: `hasNativeAppLink(company)` works directly because `Company` already
has the exact four fields `NativeAppLinkTarget` expects (structural typing
— no adapter object needed for the visibility check; the `onPress` handler
builds an explicit object for `openNativeApp` purely for clarity/
test-assertion readability, not because it's structurally required).

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CompanyDetailScreen.test.tsx
```

Expected: all tests PASS (5 pre-existing + 3 new = 8 total).

- [ ] **Step 5: Run the full app test suite**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest
```

Expected: all tests PASS across all files.

- [ ] **Step 6: Manual smoke test on simulator/device**

This repo has no UI-tap automation (established pattern, see earlier plans
in `docs/superpowers/plans/`). Verify by hand, using the live backend
(seed data currently has no company with `ios_url_scheme` set — this step
requires setting one temporarily):

```bash
DB_PASS='<from my-servers/kargo-directory-deploy.md or the server .env>'
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory \
  -c "UPDATE companies SET ios_url_scheme = 'nonexistentscheme://', ios_store_url = 'https://apps.apple.com/az/app/mover/id123456789' WHERE name = 'Mover';"
```

Then:

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
./run-device.sh
```

Manually verify on the device:
1. Open "Mover"'s detail screen — confirm both "Sayta bax" and "Öz
   app-ində aç" buttons appear.
2. Tap "Öz app-ində aç" — since `nonexistentscheme://` has no registered
   handler, confirm it falls through to opening the App Store listing
   (Safari/App Store app should open to that URL).
3. Open a company with no app-link fields set (e.g. "Azerpost") — confirm
   only "Sayta bax" appears, no second button.

Afterward, revert the temporary test data:

```bash
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory \
  -c "UPDATE companies SET ios_url_scheme = NULL, ios_store_url = NULL WHERE name = 'Mover';"
```

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/screens/CompanyDetailScreen.tsx app/src/screens/CompanyDetailScreen.test.tsx
git commit -m "feat(app): add 'Öz app-ində aç' button to company detail screen"
```

---

## Final Verification

- [ ] **Run the full backend test suite**

```bash
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./...
```

Expected: all tests PASS.

- [ ] **Run the full app test suite**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest
```

Expected: all tests PASS.

- [ ] **Confirm the live API reflects the new fields**

```bash
curl -s https://kargo-directory-api.myteslahubs.com/companies | python3 -m json.tool | head -20
```

Expected: `ios_url_scheme`, `ios_store_url`, `android_package`,
`android_store_url` keys present on each company object (null unless
manually filled in via DataGrip per the spec's out-of-scope note).

- [ ] **Confirm git status is clean**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory && git status
```

Expected: nothing to commit.

- [ ] **Update `my-servers/kargo-directory-deploy.md` with the schema change**

Not part of the repo's own git history (that file lives in the separate
`my-servers` cache, which is not a git repo per prior sessions' findings —
just edit it directly), but should note: migration
`0001_add_native_app_link_columns.sql` applied 2026-09-20-or-later,
backend redeployed to pick up the new fields, and that these columns are
still all-null pending manual data entry via DataGrip.
