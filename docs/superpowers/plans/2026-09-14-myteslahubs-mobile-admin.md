# MyTeslaHubs Mobile Admin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `GET /api/orders` endpoint to the existing Go backend, then build a new bare React Native admin app (`mobile-admin/`, inside the `myteslahubs-web` repo) that shows a PIN-protected, category-filterable list of customer order/contact submissions pulled live from `https://myteslahubs.com/api/orders`.

**Architecture:** The backend change is a small, additive extension of the existing `backend/store.go`/`handlers.go`/`main.go` files (no new files) — `GET /api/orders` reuses the same route registration as the existing `POST /api/orders`, branching on HTTP method. The mobile app is a self-contained bare React Native CLI project with exactly two screens managed by local component state (no navigation library needed): a PIN gate (backed by AsyncStorage) and an order list (backed by a single `fetch` to the live API, with client-side category filtering).

**Tech Stack:** Go (existing `pgx/v5` backend, no new dependencies). React Native (bare CLI, not Expo), `@react-native-async-storage/async-storage` for PIN persistence.

## Global Constraints

- Backend endpoint `GET /api/orders` is public/unauthenticated, matching the existing `POST /api/orders` and `GET /api/stations` — no new auth mechanism on the backend
- All security for the admin app lives entirely in the app's own PIN gate — never trust the network layer for access control here
- Mobile app project lives at `/Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/`
- API base URL is the fixed constant `https://myteslahubs.com/api` — no environment switching, no localhost fallback (this app only ever needs to see live production data)
- All UI copy is Azerbaijani
- No automated tests in this plan — verification is via running the app in a simulator/emulator and checking behavior visually

---

### Task 1: Backend — add `GET /api/orders`

**Files:**
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/backend/store.go`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/backend/handlers.go`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/backend/main.go`

**Interfaces:**
- Produces: `OrderRecord` struct (`ID int`, `Category string`, `Name string`, `Contact string`, `Message string`, `ProductName string`, `CreatedAt time.Time`); `(s *Store) ListOrders(ctx context.Context) ([]OrderRecord, error)`; `GET /api/orders` now returns a JSON array of orders (unchanged: `POST /api/orders` still creates one)

- [ ] **Step 1: Add `OrderRecord` and `ListOrders` to `store.go`**

Add this to the end of `backend/store.go` (keep everything else in the file unchanged):

```go
// OrderRecord is one row read back from the "order-*" categories in
// main_story — used by GET /api/orders (the mobile admin app's order list).
// Distinct from Order (used only for CreateOrder's input) because reading
// needs the id and created_at that writing never does.
type OrderRecord struct {
	ID          int
	Category    string
	Name        string
	Contact     string
	Message     string
	ProductName string
	CreatedAt   time.Time
}

func (s *Store) ListOrders(ctx context.Context) ([]OrderRecord, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, category, name, contact, message, product_name, created_at
		FROM main_story
		WHERE category LIKE 'order-%'
		ORDER BY created_at DESC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var orders []OrderRecord
	for rows.Next() {
		var o OrderRecord
		if err := rows.Scan(&o.ID, &o.Category, &o.Name, &o.Contact, &o.Message, &o.ProductName, &o.CreatedAt); err != nil {
			return nil, err
		}
		orders = append(orders, o)
	}
	return orders, rows.Err()
}
```

Add `"time"` to the existing `import` block at the top of `store.go`:
```go
import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)
```

- [ ] **Step 2: Add the list handler to `handlers.go`**

Add this to the end of `backend/handlers.go` (keep everything else in the file unchanged):

```go
type orderResponse struct {
	ID          int    `json:"id"`
	Category    string `json:"category"`
	Name        string `json:"name"`
	Contact     string `json:"contact"`
	Message     string `json:"message"`
	ProductName string `json:"productName"`
	CreatedAt   string `json:"createdAt"`
}

func (h *orderHandlers) list(w http.ResponseWriter, r *http.Request) {
	orders, err := h.store.ListOrders(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load orders.")
		return
	}

	out := make([]orderResponse, 0, len(orders))
	for _, o := range orders {
		out = append(out, orderResponse{
			ID:          o.ID,
			Category:    o.Category,
			Name:        o.Name,
			Contact:     o.Contact,
			Message:     o.Message,
			ProductName: o.ProductName,
			CreatedAt:   o.CreatedAt.Format(time.RFC3339),
		})
	}

	writeJSON(w, http.StatusOK, out)
}
```

Add `"time"` to the existing `import` block at the top of `handlers.go`:
```go
import (
	"encoding/json"
	"net/http"
	"time"
)
```

- [ ] **Step 3: Wire `GET /api/orders` into the existing route in `main.go`**

Find this exact block in `backend/main.go`:
```go
	mux.HandleFunc("/api/orders", withCORS(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
			return
		}
		orderH.create(w, r)
	}))
```

Replace it with:
```go
	mux.HandleFunc("/api/orders", withCORS(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodPost:
			orderH.create(w, r)
		case http.MethodGet:
			orderH.list(w, r)
		default:
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
		}
	}))
```

- [ ] **Step 4: Build and verify locally**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/backend
go build -o /tmp/backend-check .
echo "build exit: $?"
```

Expected: exit code 0.

- [ ] **Step 5: Run against local Postgres and verify both GET and POST still work**

```bash
lsof -ti:8099 | xargs -r kill 2>/dev/null
PORT=8099 DATABASE_URL='postgres://localhost:5432/teslahubs?sslmode=disable&options=-csearch_path%3D%22main-story%22' /tmp/backend-check &
sleep 1

curl -s http://127.0.0.1:8099/api/orders
echo
curl -s -X POST http://127.0.0.1:8099/api/orders \
  -H "Content-Type: application/json" \
  -d '{"category":"order-xidmet","name":"Plan Verify","contact":"plan@test.com","message":"list endpoint check","productName":""}'
echo
curl -s http://127.0.0.1:8099/api/orders

kill %1
rm -f /tmp/backend-check
```

Expected: the first GET returns a JSON array (possibly containing rows from earlier manual testing sessions, that's fine). The POST returns `{"id": N}`. The second GET returns an array that now includes the "Plan Verify" row as its first (most recent) element, with `"createdAt"` present as an ISO 8601 string.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add backend/
git commit -m "feat(backend): add GET /api/orders for the mobile admin app's order list"
```

---

### Task 2: Deploy the updated backend to production

**Files:** none (server-side deploy only)

- [ ] **Step 1: Build the Linux binary and copy it to the server**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/backend
GOOS=linux GOARCH=amd64 go build -o myteslahubs-backend .
scp -i ~/.ssh/youtube-remote-webrtc_ed25519 myteslahubs-backend root@157.180.73.79:/opt/myteslahubs-backend/myteslahubs-backend
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "chown myteslahubs-backend:myteslahubs-backend /opt/myteslahubs-backend/myteslahubs-backend && chmod 755 /opt/myteslahubs-backend/myteslahubs-backend"
rm myteslahubs-backend
```

- [ ] **Step 2: Restart the service and verify**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "systemctl restart myteslahubs-backend && sleep 2 && systemctl status myteslahubs-backend --no-pager | head -10"
```

Expected: `Active: active (running)`.

- [ ] **Step 3: Verify live through Cloudflare**

```bash
curl -s https://myteslahubs.com/api/orders | head -c 500
echo
```

Expected: a JSON array of existing order rows (the ones created during earlier live-verification testing of the web/backend integration plan should still be there, e.g. "Live Verification" / "Live Browser Test").

- [ ] **Step 4: No commit needed** (server-side deploy step only, code already committed in Task 1)

---

### Task 3: Scaffold the React Native admin app

**Files:**
- Create: `/Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/` (new bare React Native CLI project)

**Interfaces:**
- Produces: a runnable bare React Native project named `MyTeslaHubsAdmin` at `mobile-admin/`, with `@react-native-async-storage/async-storage` installed

- [ ] **Step 1: Scaffold the project**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npx react-native@latest init MyTeslaHubsAdmin --directory mobile-admin --skip-install
cd mobile-admin
npm install
```

- [ ] **Step 2: Install AsyncStorage**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin
npm install @react-native-async-storage/async-storage
```

- [ ] **Step 3: Install iOS pods**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/ios
pod install
```

Expected: pods install without error (this machine already has Xcode 26.2 and CocoaPods 1.16.2 available).

- [ ] **Step 4: Verify the untouched scaffold builds and runs in the iOS simulator**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin
npx react-native run-ios
```

Expected: the default React Native "Welcome" screen launches in the iOS Simulator with no build errors. Stop the Metro bundler process once confirmed (Ctrl+C in that terminal, or close the simulator).

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add mobile-admin/
git commit -m "chore(mobile-admin): scaffold bare React Native CLI project with AsyncStorage"
```

---

### Task 4: PIN gate screen

**Files:**
- Create: `/Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/src/PinGate.js`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/App.tsx` (replace scaffold content)

**Interfaces:**
- Produces: `PinGate` component — props `{ onUnlocked: () => void }`. Internally: checks AsyncStorage key `"admin_pin"` on mount; if absent, shows a "set PIN" flow (enter + confirm, both 4 digits); if present, shows an "enter PIN" flow; on success calls `onUnlocked()`.
- Consumed by: `App.tsx` (Task 4), which renders `PinGate` until unlocked, then renders `OrdersScreen` (Task 5)

- [ ] **Step 1: Write `mobile-admin/src/PinGate.js`**

```jsx
import React, {useEffect, useState} from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const PIN_KEY = 'admin_pin';
const PIN_LENGTH = 4;

export default function PinGate({onUnlocked}) {
  const [mode, setMode] = useState('loading'); // loading | set | confirm | enter
  const [pendingPin, setPendingPin] = useState('');
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    AsyncStorage.getItem(PIN_KEY).then(storedPin => {
      setMode(storedPin ? 'enter' : 'set');
    });
  }, []);

  function handleSubmit() {
    setError('');

    if (input.length !== PIN_LENGTH) {
      setError(`PIN ${PIN_LENGTH} rəqəm olmalıdır.`);
      return;
    }

    if (mode === 'set') {
      setPendingPin(input);
      setInput('');
      setMode('confirm');
      return;
    }

    if (mode === 'confirm') {
      if (input !== pendingPin) {
        setError('PIN-lər uyğun gəlmir. Yenidən cəhd edin.');
        setPendingPin('');
        setInput('');
        setMode('set');
        return;
      }
      AsyncStorage.setItem(PIN_KEY, input).then(() => {
        onUnlocked();
      });
      return;
    }

    if (mode === 'enter') {
      AsyncStorage.getItem(PIN_KEY).then(storedPin => {
        if (input === storedPin) {
          onUnlocked();
        } else {
          setError('PIN yanlışdır.');
          setInput('');
        }
      });
    }
  }

  if (mode === 'loading') {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.title}>Yüklənir...</Text>
      </SafeAreaView>
    );
  }

  const title =
    mode === 'set'
      ? 'Admin PIN Təyin Et'
      : mode === 'confirm'
      ? 'PIN-i Təsdiqlə'
      : 'PIN Daxil Et';

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      <TextInput
        style={styles.input}
        value={input}
        onChangeText={text => setInput(text.replace(/[^0-9]/g, '').slice(0, PIN_LENGTH))}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={PIN_LENGTH}
        placeholder="****"
        autoFocus
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <TouchableOpacity style={styles.button} onPress={handleSubmit}>
        <Text style={styles.buttonText}>Davam Et</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 24,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 24,
    color: '#0f1115',
  },
  input: {
    borderWidth: 1,
    borderColor: '#e7e8ec',
    borderRadius: 8,
    padding: 14,
    fontSize: 24,
    letterSpacing: 8,
    textAlign: 'center',
    width: 160,
    marginBottom: 12,
  },
  error: {
    color: '#a11c1c',
    marginBottom: 12,
    fontSize: 14,
  },
  button: {
    backgroundColor: '#cc0000',
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 8,
  },
  buttonText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
  },
});
```

- [ ] **Step 2: Replace `mobile-admin/App.tsx` in full**

```tsx
import React, {useState} from 'react';
import PinGate from './src/PinGate';
import OrdersScreen from './src/OrdersScreen';

export default function App() {
  const [unlocked, setUnlocked] = useState(false);

  if (!unlocked) {
    return <PinGate onUnlocked={() => setUnlocked(true)} />;
  }

  return <OrdersScreen />;
}
```

Note: this imports `OrdersScreen` from `./src/OrdersScreen`, which does not exist until Task 5 — the app will fail to compile until Task 5 is also done. This is expected; Task 4's own verification step (below) temporarily stubs it out to test the PIN flow in isolation, then Task 5 provides the real file.

- [ ] **Step 3: Temporarily stub `OrdersScreen` to verify the PIN flow in isolation**

Create a throwaway `mobile-admin/src/OrdersScreen.js`:
```jsx
import React from 'react';
import {View, Text} from 'react-native';

export default function OrdersScreen() {
  return (
    <View style={{flex: 1, justifyContent: 'center', alignItems: 'center'}}>
      <Text>PIN qəbul edildi (Task 5 real siyahını qurur)</Text>
    </View>
  );
}
```

- [ ] **Step 4: Run in the iOS simulator and verify the PIN flow**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin
npx react-native run-ios
```

In the simulator: confirm the "Admin PIN Təyin Et" screen appears first (fresh install, no PIN set yet). Enter a 4-digit PIN, tap "Davam Et" — confirm it moves to "PIN-i Təsdiqlə". Enter a DIFFERENT 4-digit PIN — confirm the error "PIN-lər uyğun gəlmir..." appears and it returns to the set-PIN screen. Enter a PIN, confirm with the SAME PIN — confirm it navigates to the stub screen ("PIN qəbul edildi...").

Fully quit the app (not just background it) and relaunch from the simulator's home screen. Confirm this time it shows "PIN Daxil Et" (not "Təyin Et", since a PIN is now stored). Enter the wrong PIN — confirm "PIN yanlışdır." appears. Enter the correct PIN — confirm it reaches the stub screen.

- [ ] **Step 5: Commit** (the stub `OrdersScreen.js` is committed here and will be overwritten by Task 5 — this is fine, it's a real intermediate state)

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add mobile-admin/
git commit -m "feat(mobile-admin): add PIN gate screen with AsyncStorage-backed set/confirm/enter flow"
```

---

### Task 5: Orders list screen

**Files:**
- Create: `/Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/src/OrdersScreen.js` (overwrites Task 4's stub)
- Create: `/Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/src/CategoryFilter.js`

**Interfaces:**
- Consumes: `GET https://myteslahubs.com/api/orders` (Task 1/2) — response `[{id, category, name, contact, message, productName, createdAt}, ...]`
- Produces: `OrdersScreen` — no props, self-contained screen. `CategoryFilter` — props `{ categories: string[], active: string, onChange: (category: string) => void }`, a horizontal row of pressable chips.

- [ ] **Step 1: Write `mobile-admin/src/CategoryFilter.js`**

```jsx
import React from 'react';
import {ScrollView, TouchableOpacity, Text, StyleSheet} from 'react-native';

export default function CategoryFilter({categories, active, onChange}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.row}
      contentContainerStyle={styles.rowContent}>
      {categories.map(category => (
        <TouchableOpacity
          key={category.value}
          style={[styles.chip, active === category.value && styles.chipActive]}
          onPress={() => onChange(category.value)}>
          <Text
            style={[
              styles.chipText,
              active === category.value && styles.chipTextActive,
            ]}>
            {category.label}
          </Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    maxHeight: 56,
    borderBottomWidth: 1,
    borderBottomColor: '#e7e8ec',
  },
  rowContent: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#e7e8ec',
    marginRight: 8,
  },
  chipActive: {
    backgroundColor: '#0f1115',
    borderColor: '#0f1115',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0f1115',
  },
  chipTextActive: {
    color: '#fff',
  },
});
```

- [ ] **Step 2: Write `mobile-admin/src/OrdersScreen.js`** (overwrites Task 4's stub file)

```jsx
import React, {useCallback, useEffect, useState} from 'react';
import {
  View,
  Text,
  FlatList,
  RefreshControl,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
} from 'react-native';
import CategoryFilter from './CategoryFilter';

const API_URL = 'https://myteslahubs.com/api/orders';

const CATEGORIES = [
  {value: 'all', label: 'Hamısı'},
  {value: 'order-magaza', label: 'Mağaza'},
  {value: 'order-xidmet', label: 'Xidmət'},
  {value: 'order-it-heller', label: 'IT Həllər'},
  {value: 'order-sarj', label: 'Şarj'},
  {value: 'order-elaqe', label: 'Əlaqə'},
];

const CATEGORY_LABELS = Object.fromEntries(
  CATEGORIES.filter(c => c.value !== 'all').map(c => [c.value, c.label]),
);

function formatDate(isoString) {
  const date = new Date(isoString);
  return date.toLocaleString('az-AZ', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function OrdersScreen() {
  const [orders, setOrders] = useState([]);
  const [activeCategory, setActiveCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);

  const loadOrders = useCallback(() => {
    setError(false);
    return fetch(API_URL)
      .then(response => {
        if (!response.ok) throw new Error('bad response');
        return response.json();
      })
      .then(data => {
        setOrders(data || []);
      })
      .catch(() => {
        setError(true);
      });
  }, []);

  useEffect(() => {
    loadOrders().finally(() => setLoading(false));
  }, [loadOrders]);

  function handleRefresh() {
    setRefreshing(true);
    loadOrders().finally(() => setRefreshing(false));
  }

  const visibleOrders =
    activeCategory === 'all'
      ? orders
      : orders.filter(o => o.category === activeCategory);

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.header}>Sifarişlər</Text>
      <CategoryFilter
        categories={CATEGORIES}
        active={activeCategory}
        onChange={setActiveCategory}
      />

      {loading ? (
        <View style={styles.centerBox}>
          <Text>Yüklənir...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <Text style={styles.errorText}>Yüklənə bilmədi.</Text>
          <TouchableOpacity style={styles.retryButton} onPress={loadOrders}>
            <Text style={styles.retryButtonText}>Yenidən Cəhd Et</Text>
          </TouchableOpacity>
        </View>
      ) : visibleOrders.length === 0 ? (
        <View style={styles.centerBox}>
          <Text>Hələ sifariş yoxdur.</Text>
        </View>
      ) : (
        <FlatList
          data={visibleOrders}
          keyExtractor={item => String(item.id)}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }
          renderItem={({item}) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.cardName}>{item.name}</Text>
                <Text style={styles.badge}>
                  {CATEGORY_LABELS[item.category] || item.category}
                </Text>
              </View>
              <Text style={styles.cardContact}>{item.contact}</Text>
              {item.productName ? (
                <Text style={styles.cardProduct}>{item.productName}</Text>
              ) : null}
              {item.message ? (
                <Text style={styles.cardMessage}>{item.message}</Text>
              ) : null}
              <Text style={styles.cardDate}>{formatDate(item.createdAt)}</Text>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  header: {
    fontSize: 22,
    fontWeight: '700',
    padding: 16,
    color: '#0f1115',
  },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  errorText: {
    color: '#a11c1c',
  },
  retryButton: {
    backgroundColor: '#0f1115',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#fff',
    fontWeight: '600',
  },
  list: {
    padding: 12,
  },
  card: {
    borderWidth: 1,
    borderColor: '#e7e8ec',
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
    backgroundColor: '#f7f8fa',
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0f1115',
  },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#fff',
    backgroundColor: '#cc0000',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
  },
  cardContact: {
    fontSize: 13,
    color: '#5b6270',
    marginBottom: 4,
  },
  cardProduct: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0f1115',
    marginBottom: 4,
  },
  cardMessage: {
    fontSize: 13,
    color: '#0f1115',
    marginBottom: 6,
  },
  cardDate: {
    fontSize: 11,
    color: '#5b6270',
  },
});
```

- [ ] **Step 3: Run in the iOS simulator and verify against the live backend**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin
npx react-native run-ios
```

Go through the PIN flow (or reuse the PIN set in Task 4's test if the simulator's app data persisted). Once past the PIN gate, confirm:
- The order list loads real data from `https://myteslahubs.com/api/orders` (should include the "Live Verification" / "Live Browser Test" / "Plan Verify" rows created during earlier testing)
- Each card shows name, contact, category badge, product name (when present), message, and a formatted date
- Tapping a category chip (e.g. "Mağaza") filters the list to only matching rows; tapping "Hamısı" restores the full list
- Pull down on the list to trigger `RefreshControl` — confirm the loading spinner appears and the list reloads

- [ ] **Step 4: Verify the empty/error states are reachable in principle** (no code change — this is a read-through check, not a live test, since forcing a real network failure or an empty backend isn't practical here)

Confirm by reading the code that: `error` renders a retry button wired to `loadOrders`, and an empty (but successful) response renders "Hələ sifariş yoxdur." — both paths exist in `OrdersScreen.js` as written above.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add mobile-admin/
git commit -m "feat(mobile-admin): add orders list screen with category filter and pull-to-refresh"
```

---

### Task 6: Final verification pass

**Files:** none (verification-only task)

- [ ] **Step 1: Full fresh-install flow**

Delete the app from the simulator entirely (long-press the app icon → remove), then run:
```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin
npx react-native run-ios
```

Confirm the complete flow works end to end on a truly fresh install: set PIN → confirm PIN → orders list loads → filter works → pull-to-refresh works.

- [ ] **Step 2: Verify the backend's POST path still works unaffected by Task 1's changes**

```bash
curl -s -X POST https://myteslahubs.com/api/orders \
  -H "Content-Type: application/json" \
  -d '{"category":"order-sarj","name":"Final Check","contact":"final@test.com","message":"end to end plan verification","productName":""}'
echo
```

Expected: `{"id": <some number>}`.

- [ ] **Step 3: Confirm the new row appears in the mobile app**

In the simulator, pull-to-refresh the orders list (filtered to "Hamısı" or "Şarj"). Confirm the "Final Check" order now appears at the top of the list.

- [ ] **Step 4: No commit needed** (verification only, no code changes expected unless a bug surfaces — if one does, fix it, verify again, and commit the fix with a message describing what was found)
