# Kargo Directory Category Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user filter the company catalog by category using chips below the search bar, backed by a new `categories TEXT[]` column on `companies`.

**Architecture:** One new nullable array column on `companies`. Go's `Repository.List` gains a `category` parameter (empty string = no filter, same convention as the existing `search` parameter), combined with `search` via AND. `CatalogScreen` gains a category-chip row, derived from whatever categories are present in the currently-loaded company list (not hardcoded, not a separate endpoint).

**Tech Stack:** Go (`database/sql`, Postgres array handling via `lib/pq.Array`), Postgres (`ALTER TABLE ... ADD COLUMN ... TEXT[]`), React Native/TypeScript.

All work happens in `/Users/frontend/workspace/me-github/kargo-directory`
(`backend/` and `app/`), plus a migration step against the deployed
backend (157.180.73.79:8102, DB `kargo_directory` — see
`my-servers/kargo-directory-deploy.md`).

## Global Constraints

- `categories` is nullable `TEXT[]` — a company with no categories set
  (NULL or empty array) matches every catalog listing when no category
  filter is active, and matches no category chip except "Hamısı" once one
  is (per spec: not excluded from the catalog, just untagged).
- `search` and `category` combine with AND semantics, not OR, when both
  are present.
- The category chip list is derived client-side from the currently-loaded
  companies' `categories` values — no new backend endpoint for "list all
  categories".
- Only one category can be active at a time (single-select chip row,
  same interaction model as `CompareTariffsScreen`'s existing
  service-type/delivery-location toggles).

---

### Task 1: Add categories column (schema + live DB)

**Files:**
- Modify: `backend/internal/db/schema.sql`
- Create: `backend/scripts/0007_add_categories_column.sql`

**Interfaces:**
- Produces: one new nullable `TEXT[]` column `categories` on `companies`.

- [ ] **Step 1: Update the schema file for fresh installs**

Modify `backend/internal/db/schema.sql` — add `categories` to the
`companies` table, after `android_store_url`:

```sql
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
    categories TEXT[],
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

- [ ] **Step 2: Write the standalone migration script for the live DB**

Create `backend/scripts/0007_add_categories_column.sql`:

```sql
ALTER TABLE companies ADD COLUMN IF NOT EXISTS categories TEXT[];
```

- [ ] **Step 3: Apply it to the local test DB**

```bash
psql "postgres://localhost:5432/kargo_directory_test?sslmode=disable" \
  -f /Users/frontend/workspace/me-github/kargo-directory/backend/scripts/0007_add_categories_column.sql
psql "postgres://localhost:5432/kargo_directory_test?sslmode=disable" -c "\d companies"
```

Expected: `\d companies` lists `categories` as `text[]`.

- [ ] **Step 4: Apply it to the live production DB**

```bash
DB_PASS='<from my-servers/kargo-directory-deploy.md>'
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory \
  -f /Users/frontend/workspace/me-github/kargo-directory/backend/scripts/0007_add_categories_column.sql
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory -c "\d companies"
```

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add backend/internal/db/schema.sql backend/scripts/0007_add_categories_column.sql
git commit -m "feat(backend): add categories column to companies table"
```

---

### Task 2: Thread categories through the Go backend

**Files:**
- Modify: `backend/internal/company/company.go`
- Modify: `backend/internal/company/repository.go`
- Modify: `backend/internal/company/repository_test.go`
- Modify: `backend/internal/company/handler.go`
- Modify: `backend/internal/company/handler_test.go`

**Interfaces:**
- Consumes: `categories` column from Task 1.
- Produces: `Company` struct gains `Categories []string` (JSON tag
  `categories`, `pq.StringArray` under the hood for scanning). `List`
  gains a `category string` parameter (empty = no filter). `GET
  /companies` gains a `category` query parameter.

- [ ] **Step 1: Write the failing test**

Add to `backend/internal/company/repository_test.go`:

```go
func TestList_FiltersByCategory(t *testing.T) {
	db := testDB(t)
	_, err := db.Exec(
		`INSERT INTO companies (name, categories) VALUES ($1, $2)`,
		"Logistika Co", pq.Array([]string{"logistika", "kuryer"}),
	)
	if err != nil {
		t.Fatalf("inserting company with categories: %v", err)
	}
	insertCompany(t, db, "Untagged Co") // existing helper, no categories set

	repo := company.NewRepository(db)
	got, err := repo.List(context.Background(), "", "logistika")
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(got) != 1 || got[0].Name != "Logistika Co" {
		t.Fatalf("expected only Logistika Co, got %+v", got)
	}
}

func TestList_CombinesSearchAndCategoryWithAND(t *testing.T) {
	db := testDB(t)
	db.Exec(`INSERT INTO companies (name, categories) VALUES ($1, $2)`,
		"Bakı Logistika", pq.Array([]string{"logistika"}))
	db.Exec(`INSERT INTO companies (name, categories) VALUES ($1, $2)`,
		"Gəncə Logistika", pq.Array([]string{"logistika"}))
	db.Exec(`INSERT INTO companies (name, categories) VALUES ($1, $2)`,
		"Bakı Kuryer", pq.Array([]string{"kuryer"}))

	repo := company.NewRepository(db)
	got, err := repo.List(context.Background(), "Bakı", "logistika")
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(got) != 1 || got[0].Name != "Bakı Logistika" {
		t.Fatalf("expected only Bakı Logistika, got %+v", got)
	}
}

func TestList_CompanyWithNoCategoriesIsExcludedFromCategoryFilter(t *testing.T) {
	db := testDB(t)
	insertCompany(t, db, "Untagged Co") // no categories

	repo := company.NewRepository(db)
	got, err := repo.List(context.Background(), "", "logistika")
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(got) != 0 {
		t.Fatalf("expected 0 results, got %d", len(got))
	}
}
```

Add `"github.com/lib/pq"` to this file's imports.

- [ ] **Step 2: Run the tests to verify they fail**

```bash
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/company/... -run TestList_FiltersByCategory -v
```

Expected: FAIL (build error) — `repo.List` called with 3 args, current
signature only takes 2.

- [ ] **Step 3: Update the Company struct**

Modify `backend/internal/company/company.go` — add the import and field:

```go
package company

import "github.com/lib/pq"

// Company is a single cargo company entry in the directory.
type Company struct {
	ID              string         `json:"id"`
	Name            string         `json:"name"`
	LogoURL         *string        `json:"logo_url"`
	Description     *string        `json:"description"`
	Phone           *string        `json:"phone"`
	Email           *string        `json:"email"`
	Website         *string        `json:"website"`
	IOSURLScheme    *string        `json:"ios_url_scheme"`
	IOSStoreURL     *string        `json:"ios_store_url"`
	AndroidPackage  *string        `json:"android_package"`
	AndroidStoreURL *string        `json:"android_store_url"`
	Categories      pq.StringArray `json:"categories"`
	CreatedAt       string         `json:"created_at"`
}
```

Note: `pq.StringArray` (not a plain `[]string`) is required for
`database/sql`'s `Scan` to correctly parse a Postgres `TEXT[]` — it
implements `sql.Scanner`. It still marshals to a normal JSON array.

- [ ] **Step 4: Update the repository's column list, scan, and List signature**

Modify `backend/internal/company/repository.go`:

```go
const companyColumns = `id, name, logo_url, description, phone, email, website, ios_url_scheme, ios_store_url, android_package, android_store_url, categories, created_at`

func scanCompany(row interface{ Scan(...any) error }) (Company, error) {
	var c Company
	err := row.Scan(
		&c.ID, &c.Name, &c.LogoURL, &c.Description, &c.Phone, &c.Email, &c.Website,
		&c.IOSURLScheme, &c.IOSStoreURL, &c.AndroidPackage, &c.AndroidStoreURL,
		&c.Categories, &c.CreatedAt,
	)
	return c, err
}

// List returns all companies, optionally filtered by a case-insensitive
// substring match on name and/or an exact category membership check. An
// empty search or category means "don't filter on that dimension" — the
// two filters combine with AND when both are non-empty.
func (r *Repository) List(ctx context.Context, search string, category string) ([]Company, error) {
	query := fmt.Sprintf(`SELECT %s FROM companies WHERE ($1 = '' OR lower(name) LIKE '%%' || lower($1) || '%%') AND ($2 = '' OR $2 = ANY(categories)) ORDER BY name`, companyColumns)
	rows, err := r.db.QueryContext(ctx, query, search, category)
	if err != nil {
		return nil, fmt.Errorf("querying companies: %w", err)
	}
	defer rows.Close()

	var companies []Company
	for rows.Next() {
		c, err := scanCompany(rows)
		if err != nil {
			return nil, fmt.Errorf("scanning company: %w", err)
		}
		companies = append(companies, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating companies: %w", err)
	}
	return companies, nil
}
```

`GetByID` also needs its `scanCompany` call to keep working — it already
calls the same shared `scanCompany` function, so no separate change is
needed there.

- [ ] **Step 5: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/company/... -v
```

Expected: FAIL still, because the handler and its own tests still call
`repo.List` with the old 2-arg signature — this is expected at this point
in the task; continue to Step 6.

- [ ] **Step 6: Write the failing handler test**

Add to `backend/internal/company/handler_test.go`:

```go
func TestListCompanies_FiltersByCategoryQueryParam(t *testing.T) {
	db := testDB(t)
	db.Exec(`INSERT INTO companies (name, categories) VALUES ($1, $2)`,
		"Logistika Co", pq.Array([]string{"logistika"}))
	insertCompany(t, db, "Untagged Co")

	handler := company.NewHandler(company.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/companies?category=logistika", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	var body struct {
		Data []company.Company `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &body)
	if len(body.Data) != 1 || body.Data[0].Name != "Logistika Co" {
		t.Fatalf("expected only Logistika Co, got %+v", body.Data)
	}
}
```

Add `"github.com/lib/pq"` to this file's imports.

- [ ] **Step 7: Update the handler to read and forward the category param**

Modify `backend/internal/company/handler.go`:

```go
	mux.HandleFunc("GET /companies", func(w http.ResponseWriter, r *http.Request) {
		search := r.URL.Query().Get("search")
		category := r.URL.Query().Get("category")
		companies, err := repo.List(r.Context(), search, category)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to list companies")
			return
		}
		if companies == nil {
			companies = []Company{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"data": companies})
	})
```

- [ ] **Step 8: Run the full company test suite to verify everything passes**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./internal/company/... -v
```

Expected: all tests PASS (existing tests + the new category ones).

- [ ] **Step 9: Run the full backend test suite (other packages call `company.NewHandler`/`List` too — verify nothing else broke)**

```bash
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/kargo-directory/backend
go test ./...
```

Expected: all tests PASS.

- [ ] **Step 10: Deploy the updated backend**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/backend
GOOS=linux GOARCH=amd64 go build -o /tmp/kargo-directory-backend ./cmd/server
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "systemctl stop kargo-directory-backend"
scp -i ~/.ssh/avtopulse_ed25519 /tmp/kargo-directory-backend root@157.180.73.79:/opt/kargo-directory-backend/kargo-directory-backend
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 \
  "chown kargo-directory:kargo-directory /opt/kargo-directory-backend/kargo-directory-backend && systemctl start kargo-directory-backend && sleep 1 && systemctl status kargo-directory-backend --no-pager | head -5"
```

Verify:

```bash
curl -s "https://kargo-directory-api.myteslahubs.com/companies" | head -c 300
```

Expected: response JSON now includes `"categories":null` (or an array if
already tagged) on each company object.

- [ ] **Step 11: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add backend/internal/company
git commit -m "feat(backend): add category filtering to GET /companies"
```

---

### Task 3: Add categories to the RN app's Company type and listCompanies

**Files:**
- Modify: `app/src/api/companyClient.ts`
- Modify: `app/src/api/companyClient.test.ts`

**Interfaces:**
- Consumes: `categories` JSON field from Task 2's backend response.
- Produces: `Company` interface gains `categories: string[]`.
  `listCompanies` gains an optional `category` parameter.

- [ ] **Step 1: Write the failing tests**

Modify `app/src/api/companyClient.test.ts` — add `categories: []` to the
existing "fetches all companies" fixture/expectation (search for
`ios_url_scheme` in this file — same pattern as when that field was
added), and add:

```ts
  it('includes categories in the mapped Company', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          id: '1',
          name: 'Logistika Co',
          logo_url: null,
          description: null,
          phone: null,
          email: null,
          website: null,
          ios_url_scheme: null,
          ios_store_url: null,
          android_package: null,
          android_store_url: null,
          categories: ['logistika', 'kuryer'],
        },
      }),
    });

    const result = await getCompany('1');

    expect(result.categories).toEqual(['logistika', 'kuryer']);
  });

  it('appends category to the query string when provided', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [] }) });

    await listCompanies(undefined, 'logistika');

    expect(global.fetch).toHaveBeenCalledWith(`${COMPANY_API_BASE}/companies?category=logistika`);
  });

  it('combines search and category in the query string', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [] }) });

    await listCompanies('kargo', 'logistika');

    expect(global.fetch).toHaveBeenCalledWith(`${COMPANY_API_BASE}/companies?search=kargo&category=logistika`);
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/api/companyClient.test.ts
```

Expected: FAIL — `result.categories` undefined; `listCompanies` called
with wrong arg count / URL mismatch.

- [ ] **Step 3: Update the Company interface, DTO, mapping, and listCompanies**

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
  categories: string[];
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
  categories: string[] | null;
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
    categories: dto.categories ?? [],
  };
}

export async function listCompanies(search?: string, category?: string): Promise<Company[]> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (category) params.set('category', category);
  const query = params.toString();
  const url = query ? `${COMPANY_API_BASE}/companies?${query}` : `${COMPANY_API_BASE}/companies`;
  const res = await fetch(url);
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.error ?? 'Şirkətlər yüklənə bilmədi.');
  }
  return (body.data as CompanyDTO[]).map(toCompany);
}
```

Note: `categories: dto.categories ?? []` normalizes a `null` (untagged
company, per Task 1's nullable column) to an empty array — the RN side
never has to null-check `company.categories` elsewhere.

`URLSearchParams` changes exact query string ordering/encoding versus the
old manual string concatenation — re-check Step 1's exact expected URLs
match what `URLSearchParams` actually produces (`search=kargo&category=logistika`,
alphabetical-insertion-order, no encoding needed for these plain-ASCII
test values) before treating a mismatch as this step being wrong; adjust
the test's expected string only if it's testing something
implementation-specific rather than the actual contract (the resulting
full URL, which is what matters).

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

Add `categories: []` to any flagged `Company` object literal (same
pattern as when `tariffUrl`/native-app-link fields were added — check
`CatalogScreen.test.tsx` and `CompanyDetailScreen.test.tsx` first, since
those hit this before).

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/api/companyClient.ts app/src/api/companyClient.test.ts
```

(Include any other files Step 5 touched in this same commit.)

```bash
git commit -m "feat(app): add categories field and category filter param to companyClient"
```

---

### Task 4: Add category chips to CatalogScreen

**Files:**
- Modify: `app/src/screens/CatalogScreen.tsx`
- Modify: `app/src/screens/CatalogScreen.test.tsx`

**Interfaces:**
- Consumes: `categories` field, `listCompanies`'s new `category` param
  (Task 3).
- Produces: no new exports — internal screen state only.

- [ ] **Step 1: Write the failing tests**

Modify `app/src/screens/CatalogScreen.test.tsx` — add `categories: []` to
the two existing `sampleCompanies` fixtures, and add a third sample with
categories for the new tests:

```tsx
const taggedCompany: companyClient.Company = {
  id: '3',
  name: 'Logistika Co',
  logoUrl: null,
  description: 'Beynəlxalq logistika',
  phone: null,
  email: null,
  website: null,
  iosUrlScheme: null,
  iosStoreUrl: null,
  androidPackage: null,
  androidStoreUrl: null,
  categories: ['logistika'],
};
```

Add these test cases:

```tsx
  it('renders a "Hamısı" chip plus one chip per distinct category found in the loaded companies', async () => {
    (companyClient.listCompanies as jest.Mock).mockResolvedValue([...sampleCompanies, taggedCompany]);

    const { findByText } = await render(<CatalogScreen onSelectCompany={jest.fn()} />);

    expect(await findByText('Hamısı')).toBeTruthy();
    expect(await findByText('logistika')).toBeTruthy();
  });

  it('re-fetches with the category when a category chip is tapped', async () => {
    (companyClient.listCompanies as jest.Mock).mockResolvedValue([...sampleCompanies, taggedCompany]);

    const { findByText } = await render(<CatalogScreen onSelectCompany={jest.fn()} />);
    const chip = await findByText('logistika');
    await fireEvent.press(chip);

    await waitFor(() => expect(companyClient.listCompanies).toHaveBeenCalledWith(undefined, 'logistika'));
  });

  it('clears the category filter when "Hamısı" is tapped', async () => {
    (companyClient.listCompanies as jest.Mock).mockResolvedValue([...sampleCompanies, taggedCompany]);

    const { findByText } = await render(<CatalogScreen onSelectCompany={jest.fn()} />);
    const chip = await findByText('logistika');
    await fireEvent.press(chip);
    await waitFor(() => expect(companyClient.listCompanies).toHaveBeenCalledWith(undefined, 'logistika'));

    const allChip = await findByText('Hamısı');
    await fireEvent.press(allChip);

    await waitFor(() => expect(companyClient.listCompanies).toHaveBeenLastCalledWith(undefined, undefined));
  });

  it('does not crash when a company has no categories', async () => {
    (companyClient.listCompanies as jest.Mock).mockResolvedValue(sampleCompanies); // categories: [] on both

    const { findByText } = await render(<CatalogScreen onSelectCompany={jest.fn()} />);

    expect(await findByText('Hamısı')).toBeTruthy();
  });
```

- [ ] **Step 2: Run the tests to verify the new ones fail**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CatalogScreen.test.tsx
```

Expected: the 3 new tests FAIL ("Hamısı"/"logistika" not found — no chip
row exists yet). The existing tests should still PASS once their
fixtures include `categories: []` per Step 1.

- [ ] **Step 3: Update the component**

Modify `app/src/screens/CatalogScreen.tsx`:

```tsx
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { View, TextInput, Text, FlatList, Pressable, StyleSheet } from 'react-native';
import { listCompanies, Company } from '../api/companyClient';

interface Props {
  onSelectCompany: (id: string) => void;
}

export function CatalogScreen({ onSelectCompany }: Props) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [error, setError] = useState<string | null>(null);

  const fetchCompanies = useCallback(async (term: string, cat: string | null) => {
    try {
      const result = await listCompanies(term === '' ? undefined : term, cat ?? undefined);
      setCompanies(result);
      setError(null);
    } catch {
      setError('Şirkətlər yüklənə bilmədi.');
    }
  }, []);

  useEffect(() => {
    fetchCompanies(search, category);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, category]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    companies.forEach((c) => c.categories.forEach((cat) => set.add(cat)));
    return Array.from(set).sort();
  }, [companies]);

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.searchInput}
        placeholder="Şirkət axtar..."
        placeholderTextColor="#888"
        value={search}
        onChangeText={setSearch}
      />
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.categoryRow}
        data={['__all__', ...availableCategories]}
        keyExtractor={(item) => item}
        renderItem={({ item }) => {
          const isAll = item === '__all__';
          const label = isAll ? 'Hamısı' : item;
          const isSelected = isAll ? category === null : category === item;
          return (
            <Pressable
              style={[styles.chip, isSelected && styles.chipSelected]}
              onPress={() => setCategory(isAll ? null : item)}
            >
              <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>{label}</Text>
            </Pressable>
          );
        }}
      />
      {error && <Text style={styles.error}>{error}</Text>}
      <FlatList
        data={companies}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => onSelectCompany(item.id)}>
            <Text style={styles.cardTitle}>{item.name}</Text>
            {item.description && <Text style={styles.cardDescription}>{item.description}</Text>}
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  searchInput: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
    color: '#111',
    backgroundColor: '#fff',
  },
  categoryRow: { marginBottom: 16, flexGrow: 0 },
  chip: {
    borderWidth: 1,
    borderColor: '#2563eb',
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginRight: 8,
  },
  chipSelected: { backgroundColor: '#2563eb' },
  chipText: { color: '#2563eb' },
  chipTextSelected: { color: 'white' },
  error: { color: 'red', marginBottom: 12 },
  card: { padding: 16, borderRadius: 8, backgroundColor: '#f3f4f6', marginBottom: 12 },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  cardDescription: { fontSize: 14, color: '#555', marginTop: 4 },
});
```

Note: `availableCategories` is derived from `companies` (the
currently-loaded, possibly-already-filtered list) rather than an
unfiltered full list — per spec, this is intentional ("derived from
whatever categories are actually present across the fetched companies").
A practical consequence: once a category filter is active, the chip row
still shows chips for categories present in that filtered subset, which
in practice is only the active one — this matches the spec's literal
wording and is an accepted, simple behavior for this iteration, not a
bug to fix here.

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest src/screens/CatalogScreen.test.tsx
```

Expected: all tests PASS (3 pre-existing + 4 new = 7 total).

- [ ] **Step 5: Run the full app test suite and type-check**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
npx jest
npx tsc --noEmit 2>&1 | grep -v "test.ts.*global"
```

Expected: all tests PASS, no new type errors.

- [ ] **Step 6: Manually tag a few companies with categories for a real smoke test**

```bash
DB_PASS='<from my-servers/kargo-directory-deploy.md>'
PGPASSWORD="$DB_PASS" psql -h 157.180.73.79 -U kargo_directory -d kargo_directory -c "
UPDATE companies SET categories = ARRAY['logistika'] WHERE name IN ('ASE Express', 'Aramex Azerbaijan', 'UPS Azerbaijan');
UPDATE companies SET categories = ARRAY['kuryer'] WHERE name IN ('Bakı Kuryer', 'Wolt Drive', 'Yango Delivery', 'Kuryer.az');
UPDATE companies SET categories = ARRAY['poçt'] WHERE name = 'Azerpost';
"
```

- [ ] **Step 7: Manual smoke test on device**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory/app
./run-device.sh
```

Manually verify on the device:
1. Open the catalog — confirm a horizontally-scrollable chip row appears
   below the search bar: "Hamısı", "kuryer", "logistika", "poçt"
   (alphabetical).
2. Tap "logistika" — confirm the list narrows to ASE Express, Aramex
   Azerbaijan, UPS Azerbaijan only.
3. Tap "Hamısı" — confirm the full catalog returns.
4. Type a search term while a category is selected — confirm both
   filters apply together (AND).

This tagging is real data left in place afterward (not test-only cleanup
to revert) — consistent with the spec's manual, out-of-band data-entry
pattern for company metadata.

- [ ] **Step 8: Commit**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory
git add app/src/screens/CatalogScreen.tsx app/src/screens/CatalogScreen.test.tsx
git commit -m "feat(app): add category filter chips to catalog screen"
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

- [ ] **Confirm the live API supports category filtering**

```bash
curl -s "https://kargo-directory-api.myteslahubs.com/companies?category=logistika" | python3 -m json.tool | grep '"name"'
```

Expected: only ASE Express, Aramex Azerbaijan, UPS Azerbaijan listed (per
Task 4 Step 6's tagging).

- [ ] **Confirm git status is clean**

```bash
cd /Users/frontend/workspace/me-github/kargo-directory && git status
```

Expected: nothing to commit.
