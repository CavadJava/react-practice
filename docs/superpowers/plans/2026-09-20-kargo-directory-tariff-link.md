# Kargo Directory Tariff Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Tariflərə bax" button to the company detail screen that opens each company's tariff/pricing page URL in the existing incognito WebView.

**Architecture:** One new nullable `tariff_url` column flows through the same three layers already established for `ios_store_url`/`android_store_url`: Postgres schema + migration script, Go `Company` struct + repository column list, RN `Company` type + DTO mapping. The UI reuses the existing `onVisitWebsite` callback and `CompanyWebView` route unchanged — no new screen, no new navigation wiring, no new callback prop.

**Tech Stack:** Go (`database/sql`), Postgres (`ALTER TABLE`), React Native/TypeScript. No new dependencies.

All work happens in the existing `kargo-directory` repo
(`/Users/frontend/workspace/me-github/kargo-directory`), both `backend/`
and `app/` subfolders, plus a migration step against the deployed backend
(157.180.73.79:8102, DB `kargo_directory` — see
`my-servers/kargo-directory-deploy.md`).

## Global Constraints

- `tariff_url` is nullable `TEXT` — no company is required to have one.
- The button ("Tariflərə bax") renders only when `company.tariffUrl` is
  non-null (same null-hides-the-button convention as `website` and the
  native-app-link fields).
- No new screen, no new navigation route, no new callback prop — the
  tariff button calls the existing `onVisitWebsite(url)` prop, exactly
  like "Sayta bax" does today, just with `company.tariffUrl` instead of
  `company.website`.
- Button order on the screen: "Sayta bax", then "Öz app-ində aç", then
  "Tariflərə bax" (matches the existing button's position plus the new
  one appended after it).

---

### Task 1: Add tariff_url column (schema + live DB)

**Files:**
- Modify: `backend/internal/db/schema.sql`
- Create: `backend/scripts/0002_add_tariff_url_column.sql`

**Interfaces:**
- Produces: one new nullable `TEXT` column `tariff_url` on `companies`, in
  both the fresh-install schema file and a standalone migration script for
  the live DB (same pattern as
  `backend/scripts/0001_add_native_app_link_columns.sql`).

- [ ] **Step 1: Update the schema file for fresh installs**

Modify `backend/internal/db/schema.sql` — add `tariff_url` to the
`CREATE TABLE` statement, after `android_store_url`:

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
    tariff_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_companies_name_lower ON companies (lower(name));
```

- [ ] **Step 2: Write the standalone migration script for the live DB**

Create `backend/scripts/0002_add_tariff_url_column.sql`:

```sql
ALTER TABLE companies ADD COLUMN IF NOT EXISTS tariff_url TEXT;
```

- [ ] **Step 3: Apply it to the local test DB**

```bash
psql "postgres://localhost:5432/kargo_directory_test?sslmode=disable" \
  -f /Users/frontend/workspace/me-github/kargo-directory/backend/scripts/0002_add_tariff_url_column.sql
psql "postgres://localhost:5432/kargo_directory_test?sslmode=disable" -c "\d companies"
```

Expected: `\d companies` output lists `tariff_url`.

- [ ] **Step 4: Apply it to the live production DB**

```bash
DB_PASS='<from my-servers/kargo-directory-deploy.md or the server .env>'
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory \
  -f /Users/frontend/workspace/me-github/kargo-directory/backend/scripts/0002_add_tariff_url_column.sql
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory -c "\d companies"
```

Expected: `tariff_url` listed.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add backend/internal/db/schema.sql backend/scripts/0002_add_tariff_url_column.sql
git commit -m "feat(backend): add tariff_url column to companies table"
```

---

### Task 2: Thread tariff_url through the Go backend

**Files:**
- Modify: `backend/internal/company/company.go`
- Modify: `backend/internal/company/repository.go`
- Modify: `backend/internal/company/repository_test.go`

**Interfaces:**
- Consumes: `tariff_url` column from Task 1.
- Produces: `Company` struct gains `TariffURL *string` (JSON tag
  `tariff_url`), returned by both `List` and `GetByID`.

- [ ] **Step 1: Write the failing test**

Add to `backend/internal/company/repository_test.go`:

```go
func TestGetByID_ReturnsTariffURL(t *testing.T) {
	db := testDB(t)
	var id string
	err := db.QueryRow(
		`INSERT INTO companies (name, tariff_url) VALUES ($1, $2) RETURNING id`,
		"166 Kargo", "https://166karqo.az/tarif",
	).Scan(&id)
	if err != nil {
		t.Fatalf("inserting company with tariff url: %v", err)
	}

	repo := company.NewRepository(db)
	got, err := repo.GetByID(context.Background(), id)
	if err != nil {
		t.Fatalf("GetByID returned error: %v", err)
	}
	if got == nil {
		t.Fatal("expected a company, got nil")
	}
	if got.TariffURL == nil || *got.TariffURL != "https://166karqo.az/tarif" {
		t.Fatalf("expected tariff_url https://166karqo.az/tarif, got %+v", got.TariffURL)
	}
}

func TestGetByID_TariffURLIsNilWhenNotSet(t *testing.T) {
	db := testDB(t)
	id := insertCompany(t, db, "Bakı Kuryer") // existing helper, no tariff_url set

	repo := company.NewRepository(db)
	got, err := repo.GetByID(context.Background(), id)
	if err != nil {
		t.Fatalf("GetByID returned error: %v", err)
	}
	if got.TariffURL != nil {
		t.Fatalf("expected nil tariff_url, got %+v", got.TariffURL)
	}
}
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/company/... -run TestGetByID_TariffURL -v
```

Expected: FAIL — `got.TariffURL` undefined.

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
	TariffURL       *string `json:"tariff_url"`
	CreatedAt       string  `json:"created_at"`
}
```

- [ ] **Step 4: Update the repository's column list and scan**

Modify `backend/internal/company/repository.go`:

```go
const companyColumns = `id, name, logo_url, description, phone, email, website, ios_url_scheme, ios_store_url, android_package, android_store_url, tariff_url, created_at`

func scanCompany(row interface{ Scan(...any) error }) (Company, error) {
	var c Company
	err := row.Scan(
		&c.ID, &c.Name, &c.LogoURL, &c.Description, &c.Phone, &c.Email, &c.Website,
		&c.IOSURLScheme, &c.IOSStoreURL, &c.AndroidPackage, &c.AndroidStoreURL,
		&c.TariffURL,
		&c.CreatedAt,
	)
	return c, err
}
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/company/... -v
```

Expected: all tests PASS (existing 10 + 2 new = 12 total).

- [ ] **Step 6: Deploy the updated backend**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
GOOS=linux GOARCH=amd64 go build -o /tmp/kargo-directory-backend ./cmd/server
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "systemctl stop kargo-directory-backend"
scp -i ~/.ssh/avtopulse_ed25519 /tmp/kargo-directory-backend root@157.180.73.79:/opt/kargo-directory-backend/kargo-directory-backend
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 \
  "chown kargo-directory:kargo-directory /opt/kargo-directory-backend/kargo-directory-backend && systemctl start kargo-directory-backend && sleep 1 && systemctl status kargo-directory-backend --no-pager | head -5"
```

(Stop-then-copy-then-start avoids the "scp dest open: Failure" error seen
in the native-app-link deploy, caused by copying over a running binary.)

Verify:

```bash
curl -s https://kargo-directory-api.myteslahubs.com/companies | head -c 500
```

Expected: response JSON now includes `"tariff_url":null` (or a real value
if already set) on each company object.

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add backend/internal/company/company.go backend/internal/company/repository.go backend/internal/company/repository_test.go
git commit -m "feat(backend): expose tariff_url field on Company"
```

---

### Task 3: Add tariffUrl to the RN app's Company type

**Files:**
- Modify: `app/src/api/companyClient.ts`
- Modify: `app/src/api/companyClient.test.ts`

**Interfaces:**
- Consumes: `tariff_url` JSON field from Task 2's backend response.
- Produces: `Company` interface gains `tariffUrl: string | null`.

- [ ] **Step 1: Write the failing test**

Modify `app/src/api/companyClient.test.ts` — update the "fetches all
companies" test's fixture/expectation to include `tariff_url`/`tariffUrl`
(alongside the existing native-app-link fields already there), and add a
new test:

```ts
  it('maps tariffUrl from snake_case to camelCase', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          id: '1',
          name: '166 Kargo',
          logo_url: null,
          description: null,
          phone: null,
          email: null,
          website: null,
          ios_url_scheme: null,
          ios_store_url: null,
          android_package: null,
          android_store_url: null,
          tariff_url: 'https://166karqo.az/tarif',
        },
      }),
    });

    const result = await getCompany('1');

    expect(result.tariffUrl).toBe('https://166karqo.az/tarif');
  });
```

Add `tariff_url: null` / `tariffUrl: null` to every existing fixture
object in this file that constructs a full DTO or `Company` (the "fetches
all companies" test's request/response fixtures — search for
`ios_url_scheme` in this file to find them, since that's the last field
added the same way).

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/api/companyClient.test.ts
```

Expected: FAIL — `result.tariffUrl` is `undefined`; the "fetches all
companies" test's `toEqual` mismatches if its fixtures weren't updated.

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
  tariffUrl: string | null;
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
  tariff_url: string | null;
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
    tariffUrl: dto.tariff_url,
  };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/api/companyClient.test.ts
```

Expected: all tests PASS.

- [ ] **Step 5: Fix any other fixtures tsc flags**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx tsc --noEmit 2>&1 | grep -v "test.ts.*global"
```

If this lists any `Company` object literal missing `tariffUrl` (the same
kind of error `CatalogScreen.test.tsx` hit when the native-app-link fields
were added — see
`docs/superpowers/plans/2026-09-20-kargo-directory-native-app-link.md`
Task 3, Step 5), add `tariffUrl: null` to each flagged fixture and re-run
until clean.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/api/companyClient.ts app/src/api/companyClient.test.ts
git commit -m "feat(app): add tariffUrl field to Company type"
```

(If Step 5 touched other files, e.g. `CatalogScreen.test.tsx`, include
them in this commit too.)

---

### Task 4: Add the "Tariflərə bax" button to CompanyDetailScreen

**Files:**
- Modify: `app/src/screens/CompanyDetailScreen.tsx`
- Modify: `app/src/screens/CompanyDetailScreen.test.tsx`

**Interfaces:**
- Consumes: `onVisitWebsite` prop (already exists on `CompanyDetailScreen`
  — no new prop, per spec).
- Produces: no new exports.

- [ ] **Step 1: Write the failing tests**

Add to `app/src/screens/CompanyDetailScreen.test.tsx` inside the
`describe('CompanyDetailScreen', ...)` block. First, add `tariffUrl: null`
to every existing `getCompany` mock fixture in this file (search for
`androidStoreUrl: null,` to find them all — this file already has this
pattern from the native-app-link work).

Then add:

```tsx
  it('shows a "Tariflərə bax" button when the company has a tariffUrl', async () => {
    (companyClient.getCompany as jest.Mock).mockResolvedValue({
      id: '1',
      name: '166 Kargo',
      logoUrl: null,
      description: null,
      phone: null,
      email: null,
      website: null,
      iosUrlScheme: null,
      iosStoreUrl: null,
      androidPackage: null,
      androidStoreUrl: null,
      tariffUrl: 'https://166karqo.az/tarif',
    });
    (openNativeAppModule.hasNativeAppLink as jest.Mock).mockReturnValue(false);

    const { findByText } = await render(
      <CompanyDetailScreen companyId="1" onVisitWebsite={jest.fn()} />
    );

    expect(await findByText('Tariflərə bax')).toBeTruthy();
  });

  it('does not show a "Tariflərə bax" button when the company has no tariffUrl', async () => {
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
      tariffUrl: null,
    });
    (openNativeAppModule.hasNativeAppLink as jest.Mock).mockReturnValue(false);

    const { findByText, queryByText } = await render(
      <CompanyDetailScreen companyId="1" onVisitWebsite={jest.fn()} />
    );

    await findByText('Bakı Kuryer');
    expect(queryByText('Tariflərə bax')).toBeNull();
  });

  it('calls onVisitWebsite with the tariffUrl when the tariff button is tapped', async () => {
    (companyClient.getCompany as jest.Mock).mockResolvedValue({
      id: '1',
      name: '166 Kargo',
      logoUrl: null,
      description: null,
      phone: null,
      email: null,
      website: null,
      iosUrlScheme: null,
      iosStoreUrl: null,
      androidPackage: null,
      androidStoreUrl: null,
      tariffUrl: 'https://166karqo.az/tarif',
    });
    (openNativeAppModule.hasNativeAppLink as jest.Mock).mockReturnValue(false);
    const onVisitWebsite = jest.fn();

    const { findByText } = await render(
      <CompanyDetailScreen companyId="1" onVisitWebsite={onVisitWebsite} />
    );

    const button = await findByText('Tariflərə bax');
    await fireEvent.press(button);

    expect(onVisitWebsite).toHaveBeenCalledWith('https://166karqo.az/tarif');
  });
```

- [ ] **Step 2: Run the tests to verify the new ones fail**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CompanyDetailScreen.test.tsx
```

Expected: the 3 new tests FAIL ("Tariflərə bax" not found). Pre-existing
tests should still PASS once their fixtures include `tariffUrl: null` per
Step 1.

- [ ] **Step 3: Update the component**

Modify `app/src/screens/CompanyDetailScreen.tsx` — add the third button
after the native-app-link button, and its style:

```tsx
      {hasNativeAppLink(company) && (
        <Pressable
          style={styles.nativeAppButton}
          onPress={() =>
            openNativeApp({
              iosStoreUrl: company.iosStoreUrl,
              androidStoreUrl: company.androidStoreUrl,
            })
          }
        >
          <Text style={styles.nativeAppButtonText}>Öz app-ində aç</Text>
        </Pressable>
      )}
      {company.tariffUrl && (
        <Pressable
          style={styles.nativeAppButton}
          onPress={() => onVisitWebsite(company.tariffUrl!)}
        >
          <Text style={styles.nativeAppButtonText}>Tariflərə bax</Text>
        </Pressable>
      )}
    </View>
  );
}
```

(Reuses the existing `nativeAppButton`/`nativeAppButtonText` styles — same
visual treatment as "Öz app-ində aç", no new style objects needed, since
the spec doesn't call for a visually distinct third button.)

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CompanyDetailScreen.test.tsx
```

Expected: all tests PASS (8 pre-existing + 3 new = 11 total).

- [ ] **Step 5: Run the full app test suite and type-check**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest
npx tsc --noEmit 2>&1 | grep -v "test.ts.*global"
```

Expected: all tests PASS, no new type errors.

- [ ] **Step 6: Manual smoke test on device**

Set real tariff data temporarily (166 Kargo's real tariff page, already
known):

```bash
DB_PASS='<from my-servers/kargo-directory-deploy.md>'
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory \
  -c "UPDATE companies SET tariff_url = 'https://166karqo.az/tarif' WHERE name = '166 Kargo Logistika' OR name = '166 Kargo';"
```

Then:

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
./run-device.sh
```

Manually verify on the device:
1. Open "166 Kargo"'s (or "166 Kargo Logistika"'s) detail screen — confirm
   a "Tariflərə bax" button appears (alongside whichever of "Sayta bax" /
   "Öz app-ində aç" that company also has data for).
2. Tap it — confirm the in-app WebView opens showing 166karqo.az's tariff
   page.
3. Tap back — confirm it returns to the detail screen.
4. Open a company with no `tariff_url` set — confirm no "Tariflərə bax"
   button appears.

This data entry is real (not test-only cleanup afterward) — per the
spec's "Out of scope" section, real tariff URLs are meant to be collected
company-by-company over time by the user via DataGrip; leaving 166
Kargo's in place after this smoke test is consistent with that, not a
leftover to revert.

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/screens/CompanyDetailScreen.tsx app/src/screens/CompanyDetailScreen.test.tsx
git commit -m "feat(app): add 'Tariflərə bax' button to company detail screen"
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

- [ ] **Confirm the live API reflects the new field**

```bash
curl -s https://kargo-directory-api.myteslahubs.com/companies | python3 -m json.tool | grep tariff_url | head -5
```

Expected: `tariff_url` key present on each company object.

- [ ] **Confirm git status is clean**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory && git status
```

Expected: nothing to commit.
