# MyTeslaHubs Push Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a new order/contact submission is created via `POST /api/orders`, send a real-time push notification to the iPhone running the `mobile-admin` React Native app, via Firebase Cloud Messaging (FCM).

**Architecture:** The backend gets a new `device_tokens` table and a `POST /api/register-device` endpoint. `POST /api/orders` (already existing) is extended to, after a successful DB write, fire-and-forget a push to every registered device token via FCM's HTTP v1 API, authenticated with a Google Service Account using OAuth2 (`golang.org/x/oauth2/google`) — no full Firebase Admin SDK, to keep the dependency footprint small and consistent with this backend's existing minimal-dependency style (just `pgx` today). The mobile app adds `@react-native-firebase/app` + `@react-native-firebase/messaging`, requests notification permission on launch, obtains its FCM token, and registers it with the backend.

**Tech Stack:** Go (`golang.org/x/oauth2/google` added to the existing `pgx`-only backend). React Native: `@react-native-firebase/app`, `@react-native-firebase/messaging`.

## Global Constraints

- iOS only — no Android push handling in this plan (the mobile app currently only targets iOS in practice; Android build artifacts exist from the RN scaffold but push is out of scope for them here)
- FCM authentication uses a Google Service Account JSON, referenced by the backend via an environment variable pointing at a file path (`FCM_SERVICE_ACCOUNT_FILE`) — the file itself is never committed to git
- Notification failures must never affect the `POST /api/orders` HTTP response — the order write succeeds and returns to the caller regardless of whether the push send succeeds
- All new DB objects live in the existing `main-story` schema (same `search_path`-based connection as `main_story`)
- This plan has THREE manual, non-code steps the user must complete outside this codebase before Task 5 (backend deploy) and Task 8 (mobile app can actually receive a push) will work: creating the Firebase project, adding the iOS app + downloading `GoogleService-Info.plist`, and generating the Service Account JSON. Each is called out explicitly in the task list below, in the order they're needed.
- No automated tests in this plan — verification is via live device testing (a push notification must actually arrive on a physical iPhone; the iOS Simulator cannot receive real APNs pushes for most flows, so Task 9's final verification requires a physical device, not the Simulator used throughout the rest of this project)

---

### Task 1: MANUAL — Create the Firebase project and iOS app registration

**Files:** none (this task happens entirely in the Firebase and Apple Developer web consoles)

This task has no code for an implementer to write. It exists as a plan step so the sequencing is clear and later tasks aren't blocked without warning.

- [ ] **Step 1: Create a new Firebase project**

Go to https://console.firebase.google.com, click "Add project", name it (e.g. "MyTeslaHubs Admin"), complete the wizard (Google Analytics is optional, not needed for this plan).

- [ ] **Step 2: Register an iOS app in the Firebase project**

In the Firebase project, click "Add app" → iOS. Use the bundle ID already set in the mobile app: check `mobile-admin/ios/MyTeslaHubsAdmin.xcodeproj/project.pbxproj` for the current `PRODUCT_BUNDLE_IDENTIFIER` (as of this plan, it is `org.reactjs.native.example.MyTeslaHubsAdmin` — the RN scaffold's default; keep it as-is, or change it now in both Firebase and Xcode if you want a real bundle ID before this app is ever distributed — either is fine for this plan's purposes, but it must match exactly between Firebase and the Xcode project).

- [ ] **Step 3: Download `GoogleService-Info.plist`**

Firebase will offer this file for download after registering the iOS app. Save it somewhere you can find it for Task 6 — do not add it to the repo yet, that happens in Task 6.

- [ ] **Step 4: Generate an APNs Auth Key in your Apple Developer account**

Go to https://developer.apple.com/account → Certificates, Identifiers & Profiles → Keys → create a new key with "Apple Push Notifications service (APNs)" enabled. Download the `.p8` file (Apple only lets you download it once — save it securely) and note the Key ID and your Team ID.

- [ ] **Step 5: Upload the APNs key to Firebase**

In the Firebase console, go to Project Settings → Cloud Messaging → Apple app configuration → APNs Authentication Key → upload the `.p8` file along with the Key ID and Team ID from Step 4. Without this step, Firebase cannot deliver pushes to iOS at all — this is the step most commonly missed.

- [ ] **Step 6: Generate a Service Account JSON for backend authentication**

In the Firebase console, go to Project Settings → Service Accounts → "Generate new private key". This downloads a JSON file. Save it somewhere accessible for Task 5 (server deploy) — do not commit it to any repo.

---

### Task 2: Backend — `device_tokens` table and `POST /api/register-device`

**Files:**
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/backend/migrations.go`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/backend/store.go`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/backend/handlers.go`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/backend/main.go`

**Interfaces:**
- Produces: `(s *Store) RegisterDevice(ctx context.Context, token string) error`; `(s *Store) ListDeviceTokens(ctx context.Context) ([]string, error)`; `POST /api/register-device` route

- [ ] **Step 1: Add the migration**

Add this new migration entry to the `migrations` slice in `backend/migrations.go` (append after the existing `0002_seed_stations` entry, keep everything else in the file unchanged):

```go
	{
		id: "0003_create_device_tokens",
		sql: `
			CREATE TABLE device_tokens (
				id SERIAL PRIMARY KEY,
				token TEXT UNIQUE NOT NULL,
				created_at TIMESTAMPTZ NOT NULL DEFAULT now()
			);
		`,
	},
```

- [ ] **Step 2: Add store methods to `store.go`**

Add this to the end of `backend/store.go` (keep everything else unchanged):

```go
func (s *Store) RegisterDevice(ctx context.Context, token string) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO device_tokens (token)
		VALUES ($1)
		ON CONFLICT (token) DO NOTHING
	`, token)
	return err
}

func (s *Store) ListDeviceTokens(ctx context.Context) ([]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT token FROM device_tokens`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var tokens []string
	for rows.Next() {
		var token string
		if err := rows.Scan(&token); err != nil {
			return nil, err
		}
		tokens = append(tokens, token)
	}
	return tokens, rows.Err()
}
```

- [ ] **Step 3: Add the handler to `handlers.go`**

Add this to the end of `backend/handlers.go` (keep everything else unchanged):

```go
type registerDeviceRequest struct {
	Token string `json:"token"`
}

type deviceHandlers struct {
	store *Store
}

func (h *deviceHandlers) register(w http.ResponseWriter, r *http.Request) {
	var req registerDeviceRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return
	}
	if req.Token == "" {
		writeError(w, http.StatusBadRequest, "token is required.")
		return
	}

	if err := h.store.RegisterDevice(r.Context(), req.Token); err != nil {
		writeError(w, http.StatusInternalServerError, "Could not register device.")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
```

- [ ] **Step 4: Wire the route into `main.go`**

Find this line in `backend/main.go`:
```go
	store := newStore(pool)
	orderH := &orderHandlers{store: store}
	stationH := &stationHandlers{store: store}
```

Replace with:
```go
	store := newStore(pool)
	orderH := &orderHandlers{store: store}
	stationH := &stationHandlers{store: store}
	deviceH := &deviceHandlers{store: store}
```

Then find the `mux.HandleFunc("/api/stations", ...)` block and add a new route immediately after its closing `}))`:

```go
	mux.HandleFunc("/api/register-device", withCORS(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed.")
			return
		}
		deviceH.register(w, r)
	}))
```

- [ ] **Step 5: Build and verify locally**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/backend
go build -o /tmp/backend-check .
echo "build exit: $?"
```

Expected: exit code 0.

- [ ] **Step 6: Run against local Postgres and verify the new endpoint**

```bash
lsof -ti:8099 | xargs -r kill 2>/dev/null
PORT=8099 DATABASE_URL='postgres://localhost:5432/teslahubs?sslmode=disable&options=-csearch_path%3D%22main-story%22' /tmp/backend-check > /tmp/backend-verify.log 2>&1 &
sleep 1
cat /tmp/backend-verify.log

curl -s -X POST http://127.0.0.1:8099/api/register-device \
  -H "Content-Type: application/json" \
  -d '{"token":"test-fcm-token-abc123"}' -w "\nstatus: %{http_code}\n"

# Registering the same token twice must not error (ON CONFLICT DO NOTHING)
curl -s -X POST http://127.0.0.1:8099/api/register-device \
  -H "Content-Type: application/json" \
  -d '{"token":"test-fcm-token-abc123"}' -w "\nstatus: %{http_code}\n"

kill %1
```

Expected: the migration log shows `applied migration: 0003_create_device_tokens`, both POSTs return `status: 204`, no errors.

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add backend/
git commit -m "feat(backend): add device_tokens table and POST /api/register-device"
```

---

### Task 3: Backend — FCM client (OAuth2 + HTTP v1 send)

**Files:**
- Create: `/Users/frontend/workspace/me-github/myteslahubs-web/backend/fcm.go`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/backend/config.go`

**Interfaces:**
- Produces: `Config.FCMServiceAccountFile string`, `Config.FCMProjectID string`; `type FCMClient struct{...}`; `newFCMClient(ctx context.Context, serviceAccountFile string) (*FCMClient, error)`; `(c *FCMClient) Send(ctx context.Context, token, title, body string) error`
- Consumed by: Task 4 (order-creation push trigger)

- [ ] **Step 1: Add the two new config fields to `config.go`**

Find this block in `backend/config.go`:
```go
type Config struct {
	Port        string
	DatabaseURL string
}
```
Replace with:
```go
type Config struct {
	Port        string
	DatabaseURL string

	FCMServiceAccountFile string
	FCMProjectID          string
}
```

Find this block:
```go
func loadConfig() (Config, error) {
	cfg := Config{
		Port:        getEnvDefault("PORT", "8099"),
		DatabaseURL: os.Getenv("DATABASE_URL"),
	}

	if cfg.DatabaseURL == "" {
		return cfg, fmt.Errorf("DATABASE_URL is required")
	}

	return cfg, nil
}
```
Replace with:
```go
func loadConfig() (Config, error) {
	cfg := Config{
		Port:        getEnvDefault("PORT", "8099"),
		DatabaseURL: os.Getenv("DATABASE_URL"),

		FCMServiceAccountFile: os.Getenv("FCM_SERVICE_ACCOUNT_FILE"),
		FCMProjectID:          os.Getenv("FCM_PROJECT_ID"),
	}

	if cfg.DatabaseURL == "" {
		return cfg, fmt.Errorf("DATABASE_URL is required")
	}

	// FCM config is intentionally NOT required here (unlike DatabaseURL) —
	// see main.go: if these are unset, the server still starts and orders
	// still save correctly, just without a push side-effect. This lets the
	// backend run locally/in dev before Task 1's Firebase setup exists.
	if (cfg.FCMServiceAccountFile == "") != (cfg.FCMProjectID == "") {
		return cfg, fmt.Errorf("FCM_SERVICE_ACCOUNT_FILE and FCM_PROJECT_ID must both be set, or both left unset")
	}

	return cfg, nil
}
```

- [ ] **Step 2: Add the OAuth2 dependency**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/backend
go get golang.org/x/oauth2/google
```

- [ ] **Step 3: Write `fcm.go`**

```go
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"

	"golang.org/x/oauth2/google"
)

// FCMClient sends push notifications via Firebase Cloud Messaging's HTTP v1
// API, authenticated with a Google Service Account (see the design spec's
// "Manual Addımlar" section for how that JSON file is produced — it is
// never committed to git, only referenced by file path via
// FCM_SERVICE_ACCOUNT_FILE). This avoids pulling in the full Firebase Admin
// SDK for what is otherwise a single HTTP POST per notification.
type FCMClient struct {
	projectID   string
	tokenSource oauth2TokenSource
}

// oauth2TokenSource is the minimal interface this file needs from
// golang.org/x/oauth2 — kept narrow so fcm_test.go (if ever added) can fake
// it without pulling in real Google credentials.
type oauth2TokenSource interface {
	Token() (*oauthToken, error)
}

type oauthToken struct {
	AccessToken string
}

// realTokenSource adapts golang.org/x/oauth2's TokenSource to this file's
// narrower interface.
type realTokenSource struct {
	inner interface {
		Token() (*struct {
			AccessToken string
		}, error)
	}
}

func newFCMClient(ctx context.Context, serviceAccountFile, projectID string) (*FCMClient, error) {
	data, err := os.ReadFile(serviceAccountFile)
	if err != nil {
		return nil, fmt.Errorf("reading FCM service account file: %w", err)
	}

	creds, err := google.CredentialsFromJSON(ctx, data, "https://www.googleapis.com/auth/firebase.messaging")
	if err != nil {
		return nil, fmt.Errorf("parsing FCM service account credentials: %w", err)
	}

	return &FCMClient{
		projectID:   projectID,
		tokenSource: googleTokenSourceAdapter{creds.TokenSource},
	}, nil
}

// googleTokenSourceAdapter wraps oauth2.TokenSource (from
// golang.org/x/oauth2) to satisfy this file's oauth2TokenSource interface.
type googleTokenSourceAdapter struct {
	inner interface {
		Token() (*struct {
			AccessToken string
		}, error)
	}
}

func (a googleTokenSourceAdapter) Token() (*oauthToken, error) {
	t, err := a.inner.Token()
	if err != nil {
		return nil, err
	}
	return &oauthToken{AccessToken: t.AccessToken}, nil
}

type fcmMessage struct {
	Message fcmMessageBody `json:"message"`
}

type fcmMessageBody struct {
	Token        string           `json:"token"`
	Notification fcmNotification  `json:"notification"`
}

type fcmNotification struct {
	Title string `json:"title"`
	Body  string `json:"body"`
}

func (c *FCMClient) Send(ctx context.Context, token, title, body string) error {
	accessToken, err := c.tokenSource.Token()
	if err != nil {
		return fmt.Errorf("getting FCM access token: %w", err)
	}

	payload := fcmMessage{Message: fcmMessageBody{
		Token: token,
		Notification: fcmNotification{
			Title: title,
			Body:  body,
		},
	}}
	body_, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshaling FCM payload: %w", err)
	}

	url := fmt.Sprintf("https://fcm.googleapis.com/v1/projects/%s/messages:send", c.projectID)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body_))
	if err != nil {
		return fmt.Errorf("building FCM request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+accessToken.AccessToken)
	req.Header.Set("Content-Type", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("sending FCM request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		respBody, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("FCM send failed (status %d): %s", resp.StatusCode, string(respBody))
	}

	return nil
}
```

**IMPORTANT — fix the adapter before building.** The `googleTokenSourceAdapter`/`realTokenSource` scaffolding above is deliberately written in a way that will NOT compile as-is: `google.CredentialsFromJSON` returns a `*google.Credentials` whose `TokenSource` field is `oauth2.TokenSource` (an interface with a real `Token() (*oauth2.Token, error)` method, where `oauth2.Token` is a concrete struct with many fields, not the two-field anonymous struct sketched above). Replace the interface gymnastics with the straightforward real type instead:

```go
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"

	"golang.org/x/oauth2"
	"golang.org/x/oauth2/google"
)

// FCMClient sends push notifications via Firebase Cloud Messaging's HTTP v1
// API, authenticated with a Google Service Account (see the design spec's
// "Manual Addımlar" section for how that JSON file is produced — it is
// never committed to git, only referenced by file path via
// FCM_SERVICE_ACCOUNT_FILE). This avoids pulling in the full Firebase Admin
// SDK for what is otherwise a single HTTP POST per notification.
type FCMClient struct {
	projectID   string
	tokenSource oauth2.TokenSource
}

func newFCMClient(ctx context.Context, serviceAccountFile, projectID string) (*FCMClient, error) {
	data, err := os.ReadFile(serviceAccountFile)
	if err != nil {
		return nil, fmt.Errorf("reading FCM service account file: %w", err)
	}

	creds, err := google.CredentialsFromJSON(ctx, data, "https://www.googleapis.com/auth/firebase.messaging")
	if err != nil {
		return nil, fmt.Errorf("parsing FCM service account credentials: %w", err)
	}

	return &FCMClient{
		projectID:   projectID,
		tokenSource: creds.TokenSource,
	}, nil
}

type fcmMessage struct {
	Message fcmMessageBody `json:"message"`
}

type fcmMessageBody struct {
	Token        string          `json:"token"`
	Notification fcmNotification `json:"notification"`
}

type fcmNotification struct {
	Title string `json:"title"`
	Body  string `json:"body"`
}

func (c *FCMClient) Send(ctx context.Context, token, title, body string) error {
	accessToken, err := c.tokenSource.Token()
	if err != nil {
		return fmt.Errorf("getting FCM access token: %w", err)
	}

	payload := fcmMessage{Message: fcmMessageBody{
		Token: token,
		Notification: fcmNotification{
			Title: title,
			Body:  body,
		},
	}}
	payloadBytes, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshaling FCM payload: %w", err)
	}

	url := fmt.Sprintf("https://fcm.googleapis.com/v1/projects/%s/messages:send", c.projectID)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payloadBytes))
	if err != nil {
		return fmt.Errorf("building FCM request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+accessToken.AccessToken)
	req.Header.Set("Content-Type", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("sending FCM request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		respBody, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("FCM send failed (status %d): %s", resp.StatusCode, string(respBody))
	}

	return nil
}
```

Use this second version — it is the actual file to create. (The first version above was shown only to make clear what NOT to do; do not leave both in the file.)

- [ ] **Step 4: Verify it compiles**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/backend
go build -o /tmp/backend-check .
echo "build exit: $?"
```

Expected: exit code 0. `newFCMClient` and `FCMClient.Send` are not called from anywhere yet (that's Task 4) — Go will not complain about unused functions (only unused imports/locals), so this should compile cleanly as dead code for now.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add backend/
git commit -m "feat(backend): add FCM HTTP v1 client (OAuth2 service-account auth)"
```

---

### Task 4: Backend — send push on order creation

**Files:**
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/backend/handlers.go`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/backend/main.go`

**Interfaces:**
- Consumes: `FCMClient.Send` (Task 3), `Store.ListDeviceTokens` (Task 2)
- Produces: `orderHandlers.fcm *FCMClient` field (nilable — nil means "FCM not configured, skip silently")

- [ ] **Step 1: Add an `fcm` field to `orderHandlers` and a category-label helper in `handlers.go`**

Find:
```go
type orderHandlers struct {
	store *Store
}
```
Replace with:
```go
type orderHandlers struct {
	store *Store
	fcm   *FCMClient // nil if FCM is not configured (see config.go) — pushes are skipped, not an error
}

// categoryPushLabel turns an order category value into the Azerbaijani
// label shown in a push notification's title, matching the labels the
// mobile app's CategoryFilter already uses for the same values.
var categoryPushLabel = map[string]string{
	"order-magaza":    "Mağaza",
	"order-xidmet":    "Xidmət",
	"order-it-heller": "IT Həllər",
	"order-sarj":      "Şarj",
	"order-elaqe":     "Əlaqə",
}
```

- [ ] **Step 2: Fire the push after a successful order write in `orderHandlers.create`**

Find this in `handlers.go`:
```go
	id, err := h.store.CreateOrder(r.Context(), Order{
		Category:    req.Category,
		Name:        req.Name,
		Contact:     req.Contact,
		Message:     req.Message,
		ProductName: req.ProductName,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not save order.")
		return
	}

	writeJSON(w, http.StatusCreated, createOrderResponse{ID: id})
}
```
Replace with:
```go
	id, err := h.store.CreateOrder(r.Context(), Order{
		Category:    req.Category,
		Name:        req.Name,
		Contact:     req.Contact,
		Message:     req.Message,
		ProductName: req.ProductName,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not save order.")
		return
	}

	writeJSON(w, http.StatusCreated, createOrderResponse{ID: id})

	// Fire-and-forget: a slow or failing FCM call must never add latency to
	// the response already sent above, or fail order creation if push
	// delivery has a problem. h.fcm is nil when FCM_SERVICE_ACCOUNT_FILE
	// isn't configured (see config.go) — order creation still works with no
	// push side-effect in that case, e.g. local dev before Task 1 is done.
	if h.fcm != nil {
		go h.sendOrderPush(req)
	}
}

func (h *orderHandlers) sendOrderPush(req createOrderRequest) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	tokens, err := h.store.ListDeviceTokens(ctx)
	if err != nil {
		log.Printf("push: listing device tokens failed: %v", err)
		return
	}

	label := categoryPushLabel[req.Category]
	if label == "" {
		label = req.Category
	}
	title := fmt.Sprintf("Yeni Sifariş — %s", label)
	body := req.Name
	if req.ProductName != "" {
		body = fmt.Sprintf("%s — %s", req.Name, req.ProductName)
	}

	for _, token := range tokens {
		if err := h.fcm.Send(ctx, token, title, body); err != nil {
			log.Printf("push: sending to token failed: %v", err)
		}
	}
}
```

- [ ] **Step 3: Add the new imports `handlers.go` needs**

Find:
```go
import (
	"encoding/json"
	"net/http"
	"time"
)
```
Replace with:
```go
import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"time"
)
```

- [ ] **Step 4: Wire the FCM client into `main.go`**

Find:
```go
	store := newStore(pool)
	orderH := &orderHandlers{store: store}
	stationH := &stationHandlers{store: store}
	deviceH := &deviceHandlers{store: store}
```
Replace with:
```go
	store := newStore(pool)

	var fcmClient *FCMClient
	if cfg.FCMServiceAccountFile != "" {
		fcmClient, err = newFCMClient(ctx, cfg.FCMServiceAccountFile, cfg.FCMProjectID)
		if err != nil {
			log.Fatalf("setting up FCM client: %v", err)
		}
		log.Printf("FCM push notifications enabled (project %s)", cfg.FCMProjectID)
	} else {
		log.Printf("FCM_SERVICE_ACCOUNT_FILE not set — push notifications disabled")
	}

	orderH := &orderHandlers{store: store, fcm: fcmClient}
	stationH := &stationHandlers{store: store}
	deviceH := &deviceHandlers{store: store}
```

- [ ] **Step 5: Build and verify locally (FCM disabled path)**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/backend
go build -o /tmp/backend-check .
echo "build exit: $?"

lsof -ti:8099 | xargs -r kill 2>/dev/null
PORT=8099 DATABASE_URL='postgres://localhost:5432/teslahubs?sslmode=disable&options=-csearch_path%3D%22main-story%22' /tmp/backend-check > /tmp/backend-verify2.log 2>&1 &
sleep 1
cat /tmp/backend-verify2.log

curl -s -X POST http://127.0.0.1:8099/api/orders \
  -H "Content-Type: application/json" \
  -d '{"category":"order-magaza","name":"Push Test No FCM","contact":"push@test.com","message":"","productName":"Test Product"}'
echo

kill %1
```

Expected: the log line `FCM_SERVICE_ACCOUNT_FILE not set — push notifications disabled` appears at startup. The POST still returns `{"id": N}` normally — order creation is unaffected by FCM being unconfigured. No panic, no crash (this confirms the `h.fcm != nil` guard works).

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add backend/
git commit -m "feat(backend): send FCM push to all registered devices when an order is created"
```

---

### Task 5: MANUAL + deploy — configure FCM secrets on the server and deploy

**Files:** none in the repo (server-side config + binary deploy)

- [ ] **Step 1: Copy the Service Account JSON (from Task 1, Step 6) to the server**

```bash
scp -i ~/.ssh/youtube-remote-webrtc_ed25519 /path/to/your/downloaded-service-account.json \
  root@157.180.73.79:/opt/myteslahubs-backend/fcm-service-account.json
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 \
  "chown myteslahubs-backend:myteslahubs-backend /opt/myteslahubs-backend/fcm-service-account.json && chmod 600 /opt/myteslahubs-backend/fcm-service-account.json"
```

Replace `/path/to/your/downloaded-service-account.json` with wherever you saved the file in Task 1.

- [ ] **Step 2: Add the two new env vars to the server's `.env`**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 << 'EOF'
cat >> /opt/myteslahubs-backend/.env << 'ENVEOF'
FCM_SERVICE_ACCOUNT_FILE=/opt/myteslahubs-backend/fcm-service-account.json
FCM_PROJECT_ID=REPLACE_WITH_YOUR_FIREBASE_PROJECT_ID
ENVEOF
EOF
```

Replace `REPLACE_WITH_YOUR_FIREBASE_PROJECT_ID` with the actual project ID shown in the Firebase console (Project Settings → General → "Project ID", not the display name) before running this — do not leave the placeholder in the real file. Then verify:

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "cat /opt/myteslahubs-backend/.env"
```

- [ ] **Step 3: Build and deploy the updated backend binary**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/backend
GOOS=linux GOARCH=amd64 go build -o myteslahubs-backend .
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "systemctl stop myteslahubs-backend"
scp -i ~/.ssh/youtube-remote-webrtc_ed25519 myteslahubs-backend root@157.180.73.79:/opt/myteslahubs-backend/myteslahubs-backend
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "chown myteslahubs-backend:myteslahubs-backend /opt/myteslahubs-backend/myteslahubs-backend && chmod 755 /opt/myteslahubs-backend/myteslahubs-backend && systemctl start myteslahubs-backend"
rm myteslahubs-backend
```

- [ ] **Step 4: Verify the service started with FCM enabled**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "sleep 2 && journalctl -u myteslahubs-backend -n 20 --no-pager"
```

Expected: the log line `FCM push notifications enabled (project <your-project-id>)` appears, no startup errors. If instead you see an error like "reading FCM service account file" or "parsing FCM service account credentials", re-check Steps 1-2 (file path, file permissions, or a corrupted/wrong JSON file).

- [ ] **Step 5: Verify `GET /api/orders` and `GET /api/stations` are unaffected**

```bash
curl -s https://myteslahubs.com/api/orders | head -c 200
echo
curl -s https://myteslahubs.com/api/stations | head -c 200
echo
```

Expected: both return their normal JSON, unrelated to this change.

- [ ] **Step 6: No commit needed** (server-side ops only — the code was already committed in Tasks 2-4)

---

### Task 6: MANUAL + code — add `GoogleService-Info.plist` and Firebase iOS SDK to the mobile app

**Files:**
- Create: `/Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/ios/MyTeslaHubsAdmin/GoogleService-Info.plist` (copied in manually, not written by code)
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/ios/MyTeslaHubsAdmin/AppDelegate.swift`
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/package.json` (via npm install, not hand-edited)

**Interfaces:**
- Produces: Firebase initialized at app launch, ready for Task 7's `messaging()` calls

- [ ] **Step 1: MANUAL — copy the downloaded `GoogleService-Info.plist` (from Task 1, Step 3) into the Xcode project**

```bash
cp /path/to/your/downloaded/GoogleService-Info.plist \
  /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/ios/MyTeslaHubsAdmin/GoogleService-Info.plist
```

Then open the project in Xcode (`open mobile-admin/ios/MyTeslaHubsAdmin.xcworkspace`) and drag `GoogleService-Info.plist` from Finder into the `MyTeslaHubsAdmin` group in Xcode's file navigator (right next to `Info.plist`), checking "Copy items if needed" and ensuring the `MyTeslaHubsAdmin` target is checked in "Add to targets". This step must be done in Xcode's UI — simply placing the file on disk is not enough, Xcode needs to register it as a build resource or `GoogleService-Info.plist` will not be found at runtime (a very common Firebase-iOS setup mistake).

- [ ] **Step 2: Install the Firebase RN packages**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin
npm install @react-native-firebase/app @react-native-firebase/messaging
```

- [ ] **Step 3: Update `AppDelegate.swift` to initialize Firebase**

Read the current file first:
```bash
cat /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/ios/MyTeslaHubsAdmin/AppDelegate.swift
```

Add `import FirebaseCore` near the top (alongside the existing imports), and add `FirebaseApp.configure()` as the first line inside `application(_:didFinishLaunchingWithOptions:)`, before any other setup already in that method. The exact surrounding code depends on the RN 0.87 template's generated Swift `AppDelegate` — insert these two additions without removing or reordering anything else already in the file.

- [ ] **Step 4: Reinstall pods (the new Firebase packages bring native iOS dependencies)**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/ios
pod install
```

Expected: pod count increases (Firebase/Core, Firebase/Messaging, GoogleUtilities, etc. get added). This step commonly takes several minutes — if it appears to hang past 5 minutes, that's normal for a first Firebase pod install, let it finish.

- [ ] **Step 5: Build and run — verify the app still launches with no crash**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin
npx react-native run-ios
```

Expected: the app builds and launches successfully, showing the existing orders list (no visible change yet — Firebase is initialized but nothing calls it until Task 7). If the build fails with a Firebase-related error, the most common cause is Step 1 not actually registering the plist as a build resource in Xcode — re-check that step.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add mobile-admin/
git commit -m "feat(mobile-admin): add Firebase iOS SDK and GoogleService-Info.plist, initialize on launch"
```

Note: `GoogleService-Info.plist` contains a Firebase API key and app IDs that are meant to be public/client-embedded (this is normal for Firebase — unlike a server secret, this file is designed to ship inside app bundles) — committing it is standard practice for Firebase projects and is not a credentials leak in the same sense as the backend's Service Account JSON, which must never be committed.

---

### Task 7: Mobile app — request permission, get FCM token, register with backend

**Files:**
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/src/OrdersScreen.js`

**Interfaces:**
- Consumes: `POST https://myteslahubs.com/api/register-device` (Task 2)
- Produces: no new exports — this is added as a `useEffect` inside the existing `OrdersScreen` component, since it's the app's only screen and always mounts on launch

- [ ] **Step 1: Add the Firebase messaging import and a registration effect to `OrdersScreen.js`**

Find the top of the file:
```js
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
```
Replace with:
```js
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
import messaging from '@react-native-firebase/messaging';
import CategoryFilter from './CategoryFilter';

const API_URL = 'https://myteslahubs.com/api/orders';
const REGISTER_DEVICE_URL = 'https://myteslahubs.com/api/register-device';

async function registerForPushNotifications() {
  const authStatus = await messaging().requestPermission();
  const enabled =
    authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
    authStatus === messaging.AuthorizationStatus.PROVISIONAL;

  if (!enabled) {
    console.log('Push notification permission not granted.');
    return;
  }

  const token = await messaging().getToken();
  await fetch(REGISTER_DEVICE_URL, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({token}),
  });
}
```

- [ ] **Step 2: Call it from a new `useEffect` inside the `OrdersScreen` component**

Find:
```js
  useEffect(() => {
    loadOrders().finally(() => setLoading(false));
  }, [loadOrders]);
```
Replace with:
```js
  useEffect(() => {
    loadOrders().finally(() => setLoading(false));
  }, [loadOrders]);

  useEffect(() => {
    registerForPushNotifications().catch(err => {
      console.log('Push registration failed:', err);
    });
  }, []);
```

- [ ] **Step 3: Add the iOS notification permission usage description**

Read the current `Info.plist`:
```bash
cat /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/ios/MyTeslaHubsAdmin/Info.plist
```

iOS does not require a custom `NSUserNotificationUsageDescription`-style string for the standard permission prompt the way camera/location do, so no Info.plist change is required for this specific permission. (This step intentionally does nothing beyond confirming that — it exists so the plan doesn't silently skip checking.)

- [ ] **Step 4: Build and run, verify the permission prompt appears**

**This step requires a physical iPhone, not the Simulator** — the iOS Simulator does not support real push notification permission/delivery for most Firebase Messaging flows. Connect a physical iPhone via USB, select it as the run target in Xcode or via:
```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin
npx react-native run-ios --device
```
(If `--device` without a name fails because multiple devices/simulators are available, pass `--device "Your iPhone's Name"` as shown in `xcrun xctrace list devices`.)

On first launch, confirm the standard iOS "MyTeslaHubsAdmin would like to send you notifications" prompt appears. Tap "Allow".

- [ ] **Step 5: Confirm registration reached the backend**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 \
  "sudo -u postgres psql -d teslahubs -c 'SELECT id, token, created_at FROM \"main-story\".device_tokens ORDER BY created_at DESC LIMIT 1;'"
```

Expected: one row with a long FCM token string and a recent `created_at`.

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add mobile-admin/
git commit -m "feat(mobile-admin): request notification permission and register FCM token on launch"
```

---

### Task 8: Mobile app — handle notification taps

**Files:**
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/App.tsx`

**Interfaces:**
- Consumes: `@react-native-firebase/messaging`'s `onNotificationOpenedApp` / `getInitialNotification`
- Produces: no behavior change beyond ensuring the app foregrounds/opens normally on a notification tap — since `OrdersScreen` is already the app's only screen, no navigation logic is needed, only confirming the listeners are wired so a background-tap doesn't leave the app in an unexpected state

- [ ] **Step 1: Read the current `App.tsx`**

```bash
cat /Users/frontend/workspace/me-github/myteslahubs-web/mobile-admin/App.tsx
```

- [ ] **Step 2: Add tap-handling listeners**

Replace the full contents of `App.tsx` with:
```tsx
import React, {useEffect} from 'react';
import messaging from '@react-native-firebase/messaging';
import OrdersScreen from './src/OrdersScreen';

export default function App() {
  useEffect(() => {
    // App opened by tapping a notification while backgrounded.
    const unsubscribe = messaging().onNotificationOpenedApp(remoteMessage => {
      console.log('Notification tapped (background):', remoteMessage);
    });

    // App launched fresh (was fully closed) by tapping a notification.
    messaging()
      .getInitialNotification()
      .then(remoteMessage => {
        if (remoteMessage) {
          console.log('Notification tapped (cold start):', remoteMessage);
        }
      });

    return unsubscribe;
  }, []);

  return <OrdersScreen />;
}
```

Note: this only logs the tap — it does not need to navigate anywhere, since `OrdersScreen` is already what renders either way (there is only one screen in this app). The listeners exist so tapping a notification is handled explicitly rather than left to whatever React Native's default behavior happens to be, and so a future screen (if one is ever added) has an obvious place to add real navigation.

- [ ] **Step 3: Build and run on the physical device again, send a real test push, and tap it**

First, get the device's registered token from Task 7's Step 5 DB query, then send a manual test push using the Firebase Cloud Messaging console (Firebase console → Engage → Messaging → "New campaign" → "Firebase Notification messages" → target "Single device" → paste the token) — put the app in the background on the phone, send the test message, confirm the notification appears in iOS's notification center, tap it, confirm the app opens and (via `npx react-native log-ios` or Xcode's console) the "Notification tapped" log line appears.

- [ ] **Step 4: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add mobile-admin/
git commit -m "feat(mobile-admin): handle notification taps (foreground/cold-start)"
```

---

### Task 9: Full end-to-end verification — real order triggers real push

**Files:** none (verification-only task)

- [ ] **Step 1: Confirm the physical iPhone has the app installed and running (foregrounded or backgrounded, not force-quit) with a registered token**

Re-run Task 7 Step 5's DB query if unsure whether a fresh token is registered.

- [ ] **Step 2: Submit a real order through the live website, not curl**

On any device's browser, visit `https://myteslahubs.com/magaza`, click "Sifariş Ver" on any product, fill in the `/elaqe` contact form with real-looking test data, and submit.

- [ ] **Step 3: Confirm the push notification arrives on the physical iPhone within a few seconds**

Expected: a notification appears with title "Yeni Sifariş — Mağaza" (or whichever category was used) and body "{the name you entered} — {the product name}".

- [ ] **Step 4: Tap the notification and confirm the app opens to the orders list, now showing the new order at the top**

- [ ] **Step 5: Confirm via `GET /api/orders` that the same order is present**

```bash
curl -s https://myteslahubs.com/api/orders | head -c 300
echo
```

- [ ] **Step 6: No commit needed** (verification only, no code changes expected unless a bug surfaces — if one does, fix it, re-verify Steps 2-5, and commit the fix with a message describing what was found)
