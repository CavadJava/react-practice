# Bank Links Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `GET /bank-links` backend endpoint and a new `BankLinksScreen` to `currency-rates/app`, replacing the static "Bank kursları" placeholder card with a real, tappable category→subcategory→results picker over the existing `bank_links` table.

**Architecture:** A new `internal/banklink` Go package (model + repository + handler, mirroring `internal/rate`'s shape) exposes all `bank_links` rows over `GET /bank-links`. On the RN side, navigation is introduced to `currency-rates/app` for the first time (`@react-navigation/native` + `native-stack`), turning it from a single-screen app into a two-screen app: `RateListScreen` (now navigates on "Bank kursları" tap) → `BankLinksScreen` (fetches once, filters client-side by category then subcategory).

**Tech Stack:** Go 1.26 (`net/http`, `database/sql`), React Native (`@react-navigation/native` 7.x, `native-stack` 7.x, `react-native-screens`, `react-native-safe-area-context` — already a dependency) — matching the exact versions already pinned in `job-listings/app/package.json`.

## Global Constraints

- `GET /bank-links` returns ALL rows, unfiltered — filtering happens
  client-side in the RN app (17 rows total as of this writing, well
  within "just fetch it all" territory).
- `subcategory` is nullable end-to-end (Go `*string`, TS `string |
  null`) — a row with no subcategory only ever matches the "Hamısı"
  filter, never gets its own chip, and displays as "Ümumi" in results.
- No auth on the new endpoint, matching every other endpoint in this
  sub-project.
- No write endpoint for `bank_links` — data entry stays manual/seeded,
  unchanged from the original `bank_links` spec.

---

### Task 1: banklink model + repository with tests

**Files:**
- Create: `currency-rates/backend/internal/banklink/banklink.go`
- Create: `currency-rates/backend/internal/banklink/repository.go`
- Test: `currency-rates/backend/internal/banklink/repository_test.go`

**Interfaces:**
- Produces:
  ```go
  type BankLink struct {
  	ID          string  `json:"id"`
  	BankName    string  `json:"bank_name"`
  	Category    string  `json:"category"`
  	Subcategory *string `json:"subcategory"`
  	URL         string  `json:"url"`
  }

  type Repository struct{ db *sql.DB }
  func NewRepository(db *sql.DB) *Repository
  func (r *Repository) List(ctx context.Context) ([]BankLink, error)
  ```

- [ ] **Step 1: Write the model**

Create `currency-rates/backend/internal/banklink/banklink.go`:

```go
package banklink

// BankLink is one bank's link to a specific product page (e.g. a
// credit or deposit product), optionally classified by subcategory.
type BankLink struct {
	ID          string  `json:"id"`
	BankName    string  `json:"bank_name"`
	Category    string  `json:"category"`
	Subcategory *string `json:"subcategory"`
	URL         string  `json:"url"`
}
```

- [ ] **Step 2: Write the failing repository test**

Create `currency-rates/backend/internal/banklink/repository_test.go`:

```go
package banklink_test

import (
	"context"
	"database/sql"
	"os"
	"testing"

	_ "github.com/lib/pq"

	"github.com/cavadjava/currency-rates-backend/internal/banklink"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("CURRENCY_RATES_TEST_DB")
	if dsn == "" {
		t.Skip("CURRENCY_RATES_TEST_DB not set, skipping repository tests")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatalf("opening test db: %v", err)
	}
	if _, err := conn.Exec("TRUNCATE bank_links"); err != nil {
		t.Fatalf("truncating bank_links: %v", err)
	}
	t.Cleanup(func() { conn.Close() })
	return conn
}

func insertBankLink(t *testing.T, db *sql.DB, bankName, category string, subcategory *string, url string) {
	t.Helper()
	_, err := db.Exec(
		`INSERT INTO bank_links (bank_name, category, subcategory, url) VALUES ($1, $2, $3, $4)`,
		bankName, category, subcategory, url,
	)
	if err != nil {
		t.Fatalf("inserting bank_link: %v", err)
	}
}

func strPtr(s string) *string { return &s }

func TestList_ReturnsAllRows(t *testing.T) {
	db := testDB(t)
	insertBankLink(t, db, "Unibank", "kredit", strPtr("consumer_loan"), "https://unibank.az/en/loans/view/22/cash_loans")
	insertBankLink(t, db, "Kapital Bank", "depozit", nil, "https://birbank.az/deposits")

	repo := banklink.NewRepository(db)
	got, err := repo.List(context.Background())
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(got) != 2 {
		t.Fatalf("expected 2 bank links, got %d: %+v", len(got), got)
	}
}

func TestList_PreservesNullSubcategory(t *testing.T) {
	db := testDB(t)
	insertBankLink(t, db, "Kapital Bank", "depozit", nil, "https://birbank.az/deposits")

	repo := banklink.NewRepository(db)
	got, err := repo.List(context.Background())
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected 1 bank link, got %d", len(got))
	}
	if got[0].Subcategory != nil {
		t.Fatalf("expected nil subcategory, got %v", *got[0].Subcategory)
	}
}

func TestList_ReturnsPopulatedFields(t *testing.T) {
	db := testDB(t)
	insertBankLink(t, db, "Unibank", "kredit", strPtr("mortgage"), "https://unibank.az/en/loans/view/24/mortgage_loan")

	repo := banklink.NewRepository(db)
	got, err := repo.List(context.Background())
	if err != nil {
		t.Fatalf("List returned error: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected 1 bank link, got %d", len(got))
	}
	bl := got[0]
	if bl.BankName != "Unibank" || bl.Category != "kredit" || bl.URL != "https://unibank.az/en/loans/view/24/mortgage_loan" {
		t.Fatalf("unexpected fields: %+v", bl)
	}
	if bl.Subcategory == nil || *bl.Subcategory != "mortgage" {
		t.Fatalf("expected subcategory 'mortgage', got %v", bl.Subcategory)
	}
}
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
export CURRENCY_RATES_TEST_DB="postgres://localhost:5432/currency_rates_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/banklink/... -v
```

Expected: FAIL — `banklink.NewRepository` undefined (package doesn't
exist yet).

- [ ] **Step 4: Write the repository**

Create `currency-rates/backend/internal/banklink/repository.go`:

```go
package banklink

import (
	"context"
	"database/sql"
	"fmt"
)

// Repository provides read access to the bank_links table.
type Repository struct {
	db *sql.DB
}

// NewRepository builds a Repository backed by db.
func NewRepository(db *sql.DB) *Repository {
	return &Repository{db: db}
}

// List returns every bank_links row, unfiltered.
func (r *Repository) List(ctx context.Context) ([]BankLink, error) {
	query := `SELECT id, bank_name, category, subcategory, url FROM bank_links ORDER BY category, subcategory, bank_name`
	rows, err := r.db.QueryContext(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("querying bank_links: %w", err)
	}
	defer rows.Close()

	var links []BankLink
	for rows.Next() {
		var bl BankLink
		if err := rows.Scan(&bl.ID, &bl.BankName, &bl.Category, &bl.Subcategory, &bl.URL); err != nil {
			return nil, fmt.Errorf("scanning bank_link: %w", err)
		}
		links = append(links, bl)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating bank_links: %w", err)
	}
	return links, nil
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/banklink/... -v
```

Expected: all 3 tests PASS.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/backend/internal/banklink/banklink.go currency-rates/backend/internal/banklink/repository.go currency-rates/backend/internal/banklink/repository_test.go
git commit -m "feat(currency-rates): add bank_links model and repository"
```

---

### Task 2: banklink HTTP handler + wire into server

**Files:**
- Create: `currency-rates/backend/internal/banklink/handler.go`
- Test: `currency-rates/backend/internal/banklink/handler_test.go`
- Modify: `currency-rates/backend/cmd/server/main.go`

**Interfaces:**
- Consumes: `banklink.Repository`, `banklink.BankLink` (Task 1).
- Produces: `func NewHandler(repo *Repository) http.Handler`, registering
  `GET /bank-links`.

- [ ] **Step 1: Write the failing handler test**

Create `currency-rates/backend/internal/banklink/handler_test.go`:

```go
package banklink_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/cavadjava/currency-rates-backend/internal/banklink"
)

func TestGetBankLinks_ReturnsAllRows(t *testing.T) {
	db := testDB(t)
	insertBankLink(t, db, "Unibank", "kredit", strPtr("consumer_loan"), "https://unibank.az/en/loans/view/22/cash_loans")
	insertBankLink(t, db, "Kapital Bank", "depozit", nil, "https://birbank.az/deposits")

	handler := banklink.NewHandler(banklink.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/bank-links", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Data []banklink.BankLink `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decoding response: %v", err)
	}
	if len(body.Data) != 2 {
		t.Fatalf("expected 2 bank links, got %d", len(body.Data))
	}
}

func TestGetBankLinks_ReturnsEmptyArrayWhenNoRows(t *testing.T) {
	db := testDB(t)

	handler := banklink.NewHandler(banklink.NewRepository(db))
	req := httptest.NewRequest(http.MethodGet, "/bank-links", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Data []banklink.BankLink `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &body)
	if body.Data == nil || len(body.Data) != 0 {
		t.Fatalf("expected an empty array, got %+v", body.Data)
	}
}
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
export CURRENCY_RATES_TEST_DB="postgres://localhost:5432/currency_rates_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/banklink/... -v
```

Expected: FAIL — `banklink.NewHandler` undefined.

- [ ] **Step 3: Write the handler**

Create `currency-rates/backend/internal/banklink/handler.go`:

```go
package banklink

import (
	"encoding/json"
	"net/http"
)

// NewHandler builds an http.Handler serving:
//   GET /bank-links -> every bank_links row, unfiltered
func NewHandler(repo *Repository) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /bank-links", func(w http.ResponseWriter, r *http.Request) {
		links, err := repo.List(r.Context())
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to list bank links")
			return
		}
		if links == nil {
			links = []BankLink{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"data": links})
	})

	return mux
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(body)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]any{"error": message})
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./internal/banklink/... -v
```

Expected: all 4 tests PASS (3 repository + 2 handler — wait, 3 + 2 = 5;
count is: `TestList_ReturnsAllRows`, `TestList_PreservesNullSubcategory`,
`TestList_ReturnsPopulatedFields`, `TestGetBankLinks_ReturnsAllRows`,
`TestGetBankLinks_ReturnsEmptyArrayWhenNoRows` = 5 total).

- [ ] **Step 5: Wire the handler into the server**

Modify `currency-rates/backend/cmd/server/main.go` — add the
`banklink` import and mount its handler at `/bank-links`:

```go
package main

import (
	"log"
	"net/http"
	"os"

	"github.com/cavadjava/currency-rates-backend/internal/banklink"
	"github.com/cavadjava/currency-rates-backend/internal/db"
	"github.com/cavadjava/currency-rates-backend/internal/rate"
	"github.com/cavadjava/currency-rates-backend/internal/stats"
)

func main() {
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		log.Fatal("DATABASE_URL is required")
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8104"
	}

	conn, err := db.Connect(databaseURL)
	if err != nil {
		log.Fatalf("connecting to database: %v", err)
	}
	defer conn.Close()

	rateRepo := rate.NewRepository(conn)
	statsRepo := stats.NewRepository(conn)
	bankLinkRepo := banklink.NewRepository(conn)

	mux := http.NewServeMux()
	mux.Handle("/", rate.NewHandler(rateRepo))
	mux.Handle("/views", stats.NewHandler(statsRepo))
	mux.Handle("/stats", stats.NewHandler(statsRepo))
	mux.Handle("/bank-links", banklink.NewHandler(bankLinkRepo))

	log.Printf("currency-rates-backend listening on :%s", port)
	if err := http.ListenAndServe(":"+port, mux); err != nil {
		log.Fatal(err)
	}
}
```

- [ ] **Step 6: Verify the server builds and serves the new endpoint**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go build ./...
export CURRENCY_RATES_TEST_DB="postgres://localhost:5432/currency_rates_test?sslmode=disable"
DATABASE_URL="$CURRENCY_RATES_TEST_DB" PORT=8104 go run ./cmd/server &
sleep 2
curl -s http://localhost:8104/bank-links | head -c 500
echo
kill %1
```

Expected: JSON array of the real seeded bank_links rows (Unibank +
Kapital Bank, 17 rows total, from the local test DB's already-seeded
data).

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/backend/internal/banklink/handler.go currency-rates/backend/internal/banklink/handler_test.go currency-rates/backend/cmd/server/main.go
git commit -m "feat(currency-rates): add GET /bank-links HTTP handler"
```

---

### Task 3: Deploy the backend update

**Files:** none (deploy-only task, no new repo files).

**Interfaces:**
- Consumes: the updated `cmd/server` binary from Task 2.

This task changes a production service — confirm with the user before
running it, per this workspace's established operating rules, since it
restarts a live backend other work (the RN app, once deployed) will
depend on.

- [ ] **Step 1: Build and deploy the updated server binary**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
GOOS=linux GOARCH=amd64 go build -o /tmp/currency-rates-backend ./cmd/server
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "systemctl stop currency-rates-backend"
scp -i ~/.ssh/avtopulse_ed25519 /tmp/currency-rates-backend root@157.180.73.79:/opt/currency-rates-backend/currency-rates-backend
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 \
  "chown currency-rates:currency-rates /opt/currency-rates-backend/currency-rates-backend && systemctl start currency-rates-backend"
```

- [ ] **Step 2: Verify the new endpoint is live**

```bash
curl -s --resolve currency-rates-api.myteslahubs.com:443:104.21.28.145 https://currency-rates-api.myteslahubs.com/bank-links | python3 -m json.tool | head -30
```

(Using `--resolve` with the known Cloudflare IP as a fallback in case
this Mac's own local DNS cache is stale, per this project's own history
— the domain itself already resolves and has a valid cert from the
earlier deploy.)

Expected: the real 17 seeded bank_links rows (Unibank + Kapital Bank),
including both `subcategory` values and the one `null` row.

- [ ] **Step 3: Update the server doc**

Add a short note to
`/Users/frontend/workspace/me-github/my-servers/currency-rates-deploy.md`
under a new "## Updates" section (or append to "Deploying updates" if
one already exists) recording that `GET /bank-links` was added
2026-09-21, no new port/service/timer — same running process, just a
new route.

---

### Task 4: Add navigation to the RN app

**Files:**
- Modify: `currency-rates/app/package.json` (new dependencies)
- Create: `currency-rates/app/src/navigation/RootNavigator.tsx`
- Modify: `currency-rates/app/App.tsx`

**Interfaces:**
- Consumes: `RateListScreen` (existing).
- Produces: `RootNavigator` component, a `RootStackParamList` type with
  `RateList: undefined` and `BankLinks: undefined` routes (`BankLinks`
  takes no params — it fetches its own data on mount, per the spec).

- [ ] **Step 1: Install navigation dependencies**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npm install @react-navigation/native@^7.4.1 @react-navigation/native-stack@^7.19.2 react-native-screens@^4.28.0
cd ios && pod install
```

(Exact versions matched to what `job-listings/app/package.json` already
pins, for consistency across the repo's three sub-projects.
`react-native-safe-area-context` is already a dependency — no need to
reinstall it.)

- [ ] **Step 2: Write RootNavigator (no RateListScreen changes yet — that's Task 5)**

Create `currency-rates/app/src/navigation/RootNavigator.tsx`. This
references `BankLinksScreen`, which doesn't exist until Task 6 — that's
expected; this file won't compile stand-alone until Task 6 lands, so
verification for this step is deferred to Task 6's own build check
(the plan's task ordering intentionally defers the compile-clean check
rather than stub out `BankLinksScreen` here and delete the stub later):

```tsx
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { RateListScreen } from '../screens/RateListScreen';
import { BankLinksScreen } from '../screens/BankLinksScreen';

export type RootStackParamList = {
  RateList: undefined;
  BankLinks: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen name="RateList" options={{ title: 'Valyuta Məzənnələri' }}>
          {({ navigation }) => <RateListScreen onOpenBankLinks={() => navigation.navigate('BankLinks')} />}
        </Stack.Screen>
        <Stack.Screen name="BankLinks" options={{ title: 'Bank Kursları' }}>
          {() => <BankLinksScreen />}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
}
```

- [ ] **Step 3: Wire RootNavigator into App.tsx**

Replace `currency-rates/app/App.tsx`'s contents:

```tsx
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RootNavigator } from './src/navigation/RootNavigator';

export default function App() {
  return (
    <SafeAreaProvider>
      <RootNavigator />
    </SafeAreaProvider>
  );
}
```

- [ ] **Step 4: Commit**

This commit will not build stand-alone (references `BankLinksScreen`,
which doesn't exist yet, and `RateListScreen` doesn't yet accept an
`onOpenBankLinks` prop) — that's expected per Step 2's note. Commit
Tasks 4-6 together instead:

Skip committing here; proceed directly to Task 5, then commit once
after Task 6 makes the tree buildable again. (This is the one
deliberate exception in this plan to "commit at the end of every task"
— navigation wiring, the screen it navigates to, and the prop it needs
are one atomic unit of working code, and an intermediate commit here
would leave `main` non-building if anyone checked it out mid-plan.)

---

### Task 5: bankLinkClient with tests

**Files:**
- Create: `currency-rates/app/src/api/bankLinkClient.ts`
- Test: `currency-rates/app/src/api/bankLinkClient.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const CURRENCY_API_BASE = 'https://currency-rates-api.myteslahubs.com';
  // (already exported from rateClient.ts/statsClient.ts — this file
  // re-declares the same constant value, matching the existing
  // per-client-file pattern in this app, not importing it from a
  // sibling client file)

  export interface BankLink {
    id: string;
    bankName: string;
    category: string;
    subcategory: string | null;
    url: string;
  }

  export async function listBankLinks(): Promise<BankLink[]>;
  ```

- [ ] **Step 1: Write the failing test**

Create `currency-rates/app/src/api/bankLinkClient.test.ts`:

```ts
import { listBankLinks, CURRENCY_API_BASE } from './bankLinkClient';

describe('listBankLinks', () => {
  afterEach(() => {
    (global.fetch as jest.Mock).mockReset();
  });

  it('fetches all bank links and maps snake_case to camelCase', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            id: '1',
            bank_name: 'Unibank',
            category: 'kredit',
            subcategory: 'consumer_loan',
            url: 'https://unibank.az/en/loans/view/22/cash_loans',
          },
          {
            id: '2',
            bank_name: 'Kapital Bank',
            category: 'depozit',
            subcategory: null,
            url: 'https://birbank.az/deposits',
          },
        ],
      }),
    });

    const result = await listBankLinks();

    expect(result).toEqual([
      {
        id: '1',
        bankName: 'Unibank',
        category: 'kredit',
        subcategory: 'consumer_loan',
        url: 'https://unibank.az/en/loans/view/22/cash_loans',
      },
      {
        id: '2',
        bankName: 'Kapital Bank',
        category: 'depozit',
        subcategory: null,
        url: 'https://birbank.az/deposits',
      },
    ]);
    expect(global.fetch).toHaveBeenCalledWith(`${CURRENCY_API_BASE}/bank-links`);
  });

  it('throws when the response is not ok', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'boom' }) });

    await expect(listBankLinks()).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest src/api/bankLinkClient.test.ts
```

Expected: FAIL — `Cannot find module './bankLinkClient'`.

- [ ] **Step 3: Write the implementation**

Create `currency-rates/app/src/api/bankLinkClient.ts`:

```ts
export const CURRENCY_API_BASE = 'https://currency-rates-api.myteslahubs.com';

export interface BankLink {
  id: string;
  bankName: string;
  category: string;
  subcategory: string | null;
  url: string;
}

interface BankLinkDTO {
  id: string;
  bank_name: string;
  category: string;
  subcategory: string | null;
  url: string;
}

export async function listBankLinks(): Promise<BankLink[]> {
  const res = await fetch(`${CURRENCY_API_BASE}/bank-links`);
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.error ?? 'Bank linkləri yüklənə bilmədi.');
  }
  return (body.data as BankLinkDTO[]).map((dto) => ({
    id: dto.id,
    bankName: dto.bank_name,
    category: dto.category,
    subcategory: dto.subcategory,
    url: dto.url,
  }));
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest src/api/bankLinkClient.test.ts
```

Expected: both tests PASS.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/app/src/api/bankLinkClient.ts currency-rates/app/src/api/bankLinkClient.test.ts
git commit -m "feat(currency-rates): add bankLinkClient API client"
```

---

### Task 6: BankLinksScreen with tests, finish navigation wiring, update RateListScreen

**Files:**
- Create: `currency-rates/app/src/screens/BankLinksScreen.tsx`
- Test: `currency-rates/app/src/screens/BankLinksScreen.test.tsx`
- Modify: `currency-rates/app/src/screens/RateListScreen.tsx`
- Modify: `currency-rates/app/src/screens/RateListScreen.test.tsx`

**Interfaces:**
- Consumes: `listBankLinks`, `BankLink` (Task 5's `bankLinkClient`).
- Produces: `BankLinksScreen` component (no props — fetches its own
  data), `RateListScreen` gains a required `onOpenBankLinks: () => void`
  prop.

- [ ] **Step 1: Write the failing BankLinksScreen tests**

Create `currency-rates/app/src/screens/BankLinksScreen.test.tsx`:

```tsx
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { BankLinksScreen } from './BankLinksScreen';
import * as bankLinkClient from '../api/bankLinkClient';

jest.mock('../api/bankLinkClient');

const sampleLinks: bankLinkClient.BankLink[] = [
  {
    id: '1',
    bankName: 'Unibank',
    category: 'kredit',
    subcategory: 'consumer_loan',
    url: 'https://unibank.az/en/loans/view/22/cash_loans',
  },
  {
    id: '2',
    bankName: 'Kapital Bank',
    category: 'kredit',
    subcategory: 'consumer_loan',
    url: 'https://ccl.birbank.az/az/order/GTKR',
  },
  {
    id: '3',
    bankName: 'Unibank',
    category: 'kredit',
    subcategory: 'mortgage',
    url: 'https://unibank.az/en/loans/view/24/mortgage_loan',
  },
  {
    id: '4',
    bankName: 'Kapital Bank',
    category: 'depozit',
    subcategory: null,
    url: 'https://birbank.az/deposits',
  },
  {
    id: '5',
    bankName: 'Unibank',
    category: 'depozit',
    subcategory: 'term_deposit',
    url: 'https://unibank.az/en/deposits/view/10/term_',
  },
];

describe('BankLinksScreen', () => {
  beforeEach(() => {
    (bankLinkClient.listBankLinks as jest.Mock).mockResolvedValue(sampleLinks);
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
  });

  afterEach(() => jest.restoreAllMocks());

  it('defaults to Kredit category and shows its bank links', async () => {
    const { findByText, queryByText } = await render(<BankLinksScreen />);

    expect(await findByText('Unibank')).toBeTruthy();
    expect(await findByText('Kapital Bank')).toBeTruthy();
    expect(queryByText('term_deposit')).toBeNull();
  });

  it('switching to Depozit shows depozit links instead', async () => {
    const { findByText, getByText, queryByText } = await render(<BankLinksScreen />);
    await findByText('Unibank');

    fireEvent.press(getByText('Depozit'));

    expect(await findByText('term_deposit')).toBeTruthy();
    expect(queryByText('consumer_loan')).toBeNull();
  });

  it('renders a Hamısı chip plus one chip per distinct subcategory in the active category', async () => {
    const { findByText } = await render(<BankLinksScreen />);

    expect(await findByText('Hamısı')).toBeTruthy();
    expect(await findByText('consumer_loan')).toBeTruthy();
    expect(await findByText('mortgage')).toBeTruthy();
  });

  it('tapping a subcategory chip narrows the results', async () => {
    const { findByText, getByText, queryByText } = await render(<BankLinksScreen />);
    await findByText('Unibank');

    fireEvent.press(getByText('mortgage'));

    expect(queryByText('Kapital Bank')).toBeNull();
    expect(await findByText('Unibank')).toBeTruthy();
  });

  it('tapping Hamısı clears the subcategory filter', async () => {
    const { findByText, getByText, queryByText } = await render(<BankLinksScreen />);
    await findByText('Unibank');
    fireEvent.press(getByText('mortgage'));
    await waitFor(() => expect(queryByText('Kapital Bank')).toBeNull());

    fireEvent.press(getByText('Hamısı'));

    expect(await findByText('Kapital Bank')).toBeTruthy();
  });

  it('a row with a null subcategory shows Ümumi and matches only Hamısı', async () => {
    const { findByText, getByText, queryByText } = await render(<BankLinksScreen />);
    await findByText('Unibank');

    fireEvent.press(getByText('Depozit'));

    expect(await findByText('Ümumi')).toBeTruthy();

    fireEvent.press(getByText('term_deposit'));

    expect(queryByText('Ümumi')).toBeNull();
  });

  it('tapping Bax opens the row url in the system browser', async () => {
    const { findByText, getAllByText } = await render(<BankLinksScreen />);
    await findByText('Unibank');

    const baxButtons = getAllByText('Bax');
    fireEvent.press(baxButtons[0]);

    await waitFor(() => expect(Linking.openURL).toHaveBeenCalled());
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest src/screens/BankLinksScreen.test.tsx
```

Expected: FAIL — `Cannot find module './BankLinksScreen'`.

- [ ] **Step 3: Write BankLinksScreen**

Create `currency-rates/app/src/screens/BankLinksScreen.tsx`:

```tsx
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, FlatList, Pressable, Linking, StyleSheet, ScrollView } from 'react-native';
import { listBankLinks, BankLink } from '../api/bankLinkClient';

const CATEGORIES: { key: string; label: string }[] = [
  { key: 'kredit', label: 'Kredit' },
  { key: 'depozit', label: 'Depozit' },
];

export function BankLinksScreen() {
  const [links, setLinks] = useState<BankLink[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState('kredit');
  const [subcategory, setSubcategory] = useState<string | null>(null);

  useEffect(() => {
    listBankLinks()
      .then(setLinks)
      .catch(() => setError('Bank linkləri yüklənə bilmədi.'));
  }, []);

  const categoryLinks = useMemo(() => links.filter((l) => l.category === category), [links, category]);

  const availableSubcategories = useMemo(() => {
    const set = new Set<string>();
    categoryLinks.forEach((l) => {
      if (l.subcategory) set.add(l.subcategory);
    });
    return Array.from(set).sort();
  }, [categoryLinks]);

  const results = useMemo(() => {
    if (subcategory === null) return categoryLinks;
    return categoryLinks.filter((l) => l.subcategory === subcategory);
  }, [categoryLinks, subcategory]);

  function selectCategory(key: string) {
    setCategory(key);
    setSubcategory(null);
  }

  return (
    <View style={styles.container}>
      <View style={styles.categoryRow}>
        {CATEGORIES.map((c) => {
          const isSelected = category === c.key;
          return (
            <Pressable
              key={c.key}
              style={[styles.categoryButton, isSelected && styles.categoryButtonSelected]}
              onPress={() => selectCategory(c.key)}
            >
              <Text style={[styles.categoryButtonText, isSelected && styles.categoryButtonTextSelected]}>
                {c.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
        {['__all__', ...availableSubcategories].map((item) => {
          const isAll = item === '__all__';
          const label = isAll ? 'Hamısı' : item;
          const isSelected = isAll ? subcategory === null : subcategory === item;
          return (
            <Pressable
              key={item}
              style={[styles.chip, isSelected && styles.chipSelected]}
              onPress={() => setSubcategory(isAll ? null : item)}
            >
              <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {error && <Text style={styles.error}>{error}</Text>}

      <FlatList
        data={results}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.resultCard}>
            <View style={styles.resultTextBlock}>
              <Text style={styles.bankName}>{item.bankName}</Text>
              <Text style={styles.subcategoryLabel}>{item.subcategory ?? 'Ümumi'}</Text>
            </View>
            <Pressable style={styles.baxButton} onPress={() => Linking.openURL(item.url)}>
              <Text style={styles.baxButtonText}>Bax</Text>
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

const ACCENT = '#0ea5a4';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f6f8', padding: 16 },
  categoryRow: { flexDirection: 'row', marginBottom: 12 },
  categoryButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ACCENT,
    alignItems: 'center',
    marginRight: 8,
  },
  categoryButtonSelected: { backgroundColor: ACCENT },
  categoryButtonText: { fontWeight: '700', color: ACCENT },
  categoryButtonTextSelected: { color: 'white' },
  chipRow: { marginBottom: 16, flexGrow: 0 },
  chip: {
    borderWidth: 1,
    borderColor: ACCENT,
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginRight: 8,
  },
  chipSelected: { backgroundColor: ACCENT },
  chipText: { color: ACCENT },
  chipTextSelected: { color: 'white' },
  error: { color: '#dc2626', marginBottom: 12 },
  resultCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  resultTextBlock: { flex: 1 },
  bankName: { fontSize: 15, fontWeight: '700', color: '#111827' },
  subcategoryLabel: { fontSize: 12, color: '#6b7280', marginTop: 2 },
  baxButton: { backgroundColor: ACCENT, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 16 },
  baxButtonText: { color: 'white', fontWeight: '700' },
});
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest src/screens/BankLinksScreen.test.tsx
```

Expected: all 7 tests PASS.

- [ ] **Step 5: Update RateListScreen to accept the navigation prop**

Read `currency-rates/app/src/screens/RateListScreen.tsx` in full first,
since Task-time edits from the earlier redesign (live clock, 2-column
rate grid, etc.) are already in place — this step only touches the
"Bank kursları" placeholder card, not the rest of the file.

The current placeholder card is rendered by mapping over
`PLACEHOLDER_FEATURES`, all 5 entries treated identically (title,
description, "Tezliklə" badge, non-interactive). Split "Bank kursları"
out of that array into its own, separately-rendered, tappable card:

1. Remove the `{ title: 'Bank kursları', description: '...' }` entry
   from the `PLACEHOLDER_FEATURES` array (keep the other 4 entries:
   Tarixi qrafik, Valyuta konvertoru, Çarpaz məzənnə, Qızıl və neft
   qiymətləri).
2. Add a new prop to the component: `interface Props { onOpenBankLinks:
   () => void }` and change the export to `export function
   RateListScreen({ onOpenBankLinks }: Props)`.
3. Render a new, separate card above the `PLACEHOLDER_FEATURES.map(...)`
   block:
   ```tsx
   <Pressable style={styles.placeholderCard} onPress={onOpenBankLinks}>
     <View style={styles.placeholderTextBlock}>
       <Text style={styles.placeholderTitle}>Bank kursları</Text>
       <Text style={styles.placeholderDescription}>
         Banklar üzrə alış/satış məzənnələrinin müqayisəsi
       </Text>
     </View>
   </Pressable>
   ```
   (Reuses the existing `placeholderCard`/`placeholderTextBlock`/
   `placeholderTitle`/`placeholderDescription` styles already defined in
   the file — only the "Tezliklə" badge `<Text>` is omitted here, since
   this card is no longer a placeholder. Import `Pressable` from
   `react-native` if it isn't already imported in this file — check the
   existing import line first and extend it rather than adding a
   duplicate import.)

- [ ] **Step 6: Update RateListScreen's test file for the new prop**

`currency-rates/app/src/screens/RateListScreen.test.tsx` currently
renders `<RateListScreen />` with no props in every test — every one of
those call sites needs an `onOpenBankLinks={jest.fn()}` prop now (a
required prop with no default), or the tests will fail with a
TypeScript prop-mismatch even where behavior wasn't otherwise affected.
Read the file, then:

1. Add `onOpenBankLinks={jest.fn()}` to every `<RateListScreen />` call
   site.
2. Add one new test after the existing 5, verifying the new tappable
   behavior:
   ```tsx
   it('calls onOpenBankLinks when the Bank kursları card is tapped', async () => {
     const onOpenBankLinks = jest.fn();
     const { findByText } = await render(<RateListScreen onOpenBankLinks={onOpenBankLinks} />);

     const card = await findByText('Bank kursları');
     fireEvent.press(card);

     expect(onOpenBankLinks).toHaveBeenCalled();
   });
   ```
   This requires `fireEvent` to be imported from
   `@testing-library/react-native` in this test file — check the
   existing import line (currently `import { render, waitFor } from
   '@testing-library/react-native';`) and extend it to `import {
   render, waitFor, fireEvent } from '@testing-library/react-native';`.
3. Update the existing "renders all 5 static placeholder cards..." test
   — it currently expects `findByText('Bank kursları')` as one of the 5;
   since "Bank kursları" is no longer in `PLACEHOLDER_FEATURES`, keep
   that specific assertion (the card still renders, just not as part of
   the placeholder loop) but be aware the test's own name/comment about
   "5 static placeholder cards" is now slightly inaccurate — rename it
   to `'renders the Bank kursları card and the 4 remaining static
   placeholder cards'` for clarity, and adjust its body if needed to
   assert on the 4 truly-static titles (Tarixi qrafik, Valyuta
   konvertoru, Çarpaz məzənnə, Qızıl və neft qiymətləri) plus "Bank
   kursları" separately.

- [ ] **Step 7: Run the full RateListScreen test suite to verify it still passes**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest src/screens/RateListScreen.test.tsx
```

Expected: all tests PASS (5 original + 1 new = 6).

- [ ] **Step 8: Run the full app test suite (this is also where Task 4's RootNavigator finally compiles cleanly)**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest
npx tsc --noEmit
```

Expected: all tests PASS. (The pre-existing `global` TypeScript
complaint in `*.test.ts` files is the same known, harmless gap
documented in this repo's other two sub-projects — not a regression.)

- [ ] **Step 9: Commit Tasks 4, 5, and 6 together**

This is the single commit that makes the navigation + new screen +
updated RateListScreen buildable as one unit (per Task 4's note):

```bash
cd /Users/frontend/workspace/me-github/muqayise-az
git add currency-rates/app/package.json currency-rates/app/package-lock.json currency-rates/app/ios/Podfile.lock currency-rates/app/src/navigation/RootNavigator.tsx currency-rates/app/App.tsx currency-rates/app/src/api/bankLinkClient.ts currency-rates/app/src/api/bankLinkClient.test.ts currency-rates/app/src/screens/BankLinksScreen.tsx currency-rates/app/src/screens/BankLinksScreen.test.tsx currency-rates/app/src/screens/RateListScreen.tsx currency-rates/app/src/screens/RateListScreen.test.tsx
git commit -m "feat(currency-rates): add BankLinksScreen with category/subcategory picker

Introduces navigation to the app for the first time (RateListScreen ->
BankLinksScreen). The 'Bank kursları' placeholder card is now
tappable, opening a screen where the user picks Kredit/Depozit, then
narrows by subcategory chip, and taps 'Bax' to open a bank's page in
the system browser."
```

---

### Task 7: Manual smoke test on the real device

**Files:** none.

- [ ] **Step 1: Build and run on the device**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
./run-device.sh
```

- [ ] **Step 2: Verify by hand**

1. App opens to `RateListScreen` as before (stats panel, live clock, 5
   currency cards).
2. The "Bank kursları" card no longer shows "Tezliklə əlavə olunacaq" —
   tapping it navigates to a new screen titled "Bank Kursları".
3. That screen defaults to "Kredit" selected, showing chips for each
   distinct kredit subcategory present (consumer_loan, mortgage,
   credit_line, microloan, advance, deposit_secured_loan,
   micro_business_loan) plus "Hamısı".
4. Results list shows bank cards (Unibank/Kapital Bank rows) with a
   "Bax" button each; tapping one opens the real bank URL in Safari.
5. Tapping "Depozit" switches to deposit subcategories/results,
   including a "Ümumi" row for Kapital Bank's general deposits page
   (the one row with no subcategory).
6. Tapping a subcategory chip narrows results to just that product
   type across both banks (when both offer it, e.g. "consumer_loan"
   shows both Unibank and Kapital Bank); tapping "Hamısı" restores the
   full category's results.
7. Navigating back (native back button/swipe) returns to
   `RateListScreen` with its state intact (stats/rates still shown, no
   re-fetch flicker beyond what the existing screen already does on
   its own mount — this step is a smoke-test observation, not a new
   requirement to build caching for).

---

## Final Verification

- [ ] **Run the full backend test suite**

```bash
export CURRENCY_RATES_TEST_DB="postgres://localhost:5432/currency_rates_test?sslmode=disable"
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/backend
go test ./...
```

- [ ] **Run the full app test suite**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/currency-rates/app
npx jest
```

- [ ] **Confirm kargo-directory and job-listings are unaffected**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az/kargo-directory/backend
export KARGO_DIRECTORY_TEST_DB="postgres://localhost:5432/kargo_directory_test?sslmode=disable"
go test ./...
cd /Users/frontend/workspace/me-github/muqayise-az/kargo-directory/app
npx jest

cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/backend
export JOB_LISTINGS_TEST_DB="postgres://localhost:5432/job_listings_test?sslmode=disable"
go test ./...
cd /Users/frontend/workspace/me-github/muqayise-az/job-listings/app
npx jest
```

- [ ] **Confirm the live GET /bank-links endpoint works end-to-end**

```bash
curl -s --resolve currency-rates-api.myteslahubs.com:443:104.21.28.145 https://currency-rates-api.myteslahubs.com/bank-links | python3 -m json.tool | head -30
```

- [ ] **Confirm git status is clean**

```bash
cd /Users/frontend/workspace/me-github/muqayise-az && git status
```

- [ ] **Update the repo README's `currency-rates` section**: change the
  RN app structure diagram to show two screens instead of one, note
  that navigation was added, and change the "Known gaps" bullet about
  "Bank-specific buy/sell rates ... are all UI-only placeholders" to
  reflect that bank links are now a real, browsable feature (though
  still no rate-comparison numbers — just links to each bank's own
  page, per this plan's scope).
