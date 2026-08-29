# Map API (Core) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up a self-hosted, open-source-backed routing/geocoding/tile API for Azerbaijan (`mapapi.myteslahubs.com`), the first sub-project of a larger TomTom-independent maps platform idea.

**Architecture:** A thin Go gateway (`map-api-backend`, matching the existing `avtopulse-backend`/`autoparts-backend` pattern: go-chi router, `cmd/server` + `internal/` layout) proxies to three loopback-only backing services — OSRM (routing), Nominatim (geocoding), tileserver-gl (vector tiles) — running as Docker containers on `157.180.73.79`. Caddy is the only public entry point, reverse-proxying `mapapi.myteslahubs.com` to the gateway.

**Tech Stack:** Go 1.26, go-chi/chi v5, Docker + Docker Compose, OSRM (`osrm/osrm-backend`), Nominatim (`mediagis/nominatim`), tileserver-gl (`maptiler/tileserver-gl`), tilemaker (`ghcr.io/systemed/tilemaker`), Caddy, systemd.

## Global Constraints

- Geographic coverage: **Azerbaijan only** (bounding box lat 38.4–41.9, lon 44.8–50.6) — no other region in this iteration.
- No authentication, no rate limiting, no live traffic data, no developer portal, no fleet management — all explicitly deferred (see spec).
- Target host `157.180.73.79` has only 3.7GB RAM total and 13 other active services already running — every new container **must** have an explicit memory cap (`mem_limit` in compose / `--memory` on `docker run`) so it can only kill itself, never a sibling service.
- SSH access: `ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79`.
- Existing ports in use on the host (do not reuse): 22, 53, 80, 443, 2019, 3478, 5432, 8080, 8090, 8091, 8092, 8095, 8742, 8767, 8791, 9000, 9001.
- New ports assigned by this plan: gateway `127.0.0.1:8093`, OSRM `127.0.0.1:5000`, Nominatim `127.0.0.1:8094`, tileserver-gl `127.0.0.1:8096` — all loopback-only, never exposed on `0.0.0.0`.
- Module path: `github.com/CavadJava/map-api-backend`.
- Full spec: [`docs/superpowers/specs/2026-08-29-map-api-core-design.md`](../specs/2026-08-29-map-api-core-design.md).

---

### Task 1: Repo scaffold + minimal HTTP server

**Files:**
- Create: `map-api/go.mod`, `map-api/go.sum`
- Create: `map-api/.gitignore`
- Create: `map-api/README.md`
- Create: `map-api/cmd/server/main.go`

**Interfaces:**
- Produces: an `http.Handler` returned by `httpapi.NewRouter` (built in Task 6) that `main.go` will serve — for this task, a placeholder inline handler stands in so the binary is runnable end to end from the start.

- [ ] **Step 1: Create the repo and Go module**

```bash
mkdir -p /Users/frontend/workspace/me-github/map-api/cmd/server
cd /Users/frontend/workspace/me-github/map-api
git init
go mod init github.com/CavadJava/map-api-backend
go get github.com/go-chi/chi/v5@v5.3.2
```

- [ ] **Step 2: Write `.gitignore`**

```
/map-api-backend
*.env
deploy/data/
```

- [ ] **Step 3: Write a minimal `main.go` with a hardcoded `/health` so the binary runs**

```go
package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
)

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func main() {
	port := envOr("MAP_API_PORT", "8093")

	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"status": "not wired yet"})
	})

	log.Printf("map-api-backend listening on 127.0.0.1:%s", port)
	log.Fatal(http.ListenAndServe("127.0.0.1:"+port, mux))
}
```

- [ ] **Step 4: Build and smoke-test it**

Run:
```bash
cd /Users/frontend/workspace/me-github/map-api
go build -o /tmp/map-api-backend ./cmd/server
MAP_API_PORT=8093 /tmp/map-api-backend &
sleep 1
curl -s http://127.0.0.1:8093/health
kill %1
```
Expected: `go build` succeeds, curl prints `{"status":"not wired yet"}`.

- [ ] **Step 5: Write a short README**

```markdown
# map-api-backend

Self-hosted routing/geocoding/tiles API for Azerbaijan — open-source-backed
(OSRM + Nominatim + tileserver-gl), no TomTom dependency. First sub-project
of a larger maps-platform idea; see the design spec in `react-practice`'s
`docs/superpowers/specs/2026-08-29-map-api-core-design.md`.

## Endpoints
- `GET /route?from=lat,lon&to=lat,lon`
- `GET /search?q=<text>`
- `GET /tiles/{z}/{x}/{y}.pbf`
- `GET /health`

## Local development
```bash
go build ./cmd/server
go test ./...
```

## Deployment
See `deploy/README.md`.
```

- [ ] **Step 6: Commit**

```bash
cd /Users/frontend/workspace/me-github/map-api
git add -A
git commit -m "feat: scaffold map-api-backend Go module with stub /health"
```

---

### Task 2: OSRM client

**Files:**
- Create: `map-api/internal/osrm/client.go`
- Test: `map-api/internal/osrm/client_test.go`

**Interfaces:**
- Produces: `osrm.Coord{Lat, Lon float64}`, `osrm.Route{DistanceMeters, DurationSecs float64; Geometry [][]float64}`, `osrm.ErrNoRoute`, `osrm.NewClient(baseURL string) *osrm.Client`, `(*osrm.Client) CalculateRoute(ctx context.Context, from, to Coord) (*Route, error)`.

- [ ] **Step 1: Write the failing tests**

```go
// map-api/internal/osrm/client_test.go
package osrm

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCalculateRoute_Success(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{
			"code": "Ok",
			"routes": [{
				"distance": 12345.6,
				"duration": 987.6,
				"geometry": {"coordinates": [[49.8,40.4],[46.3,40.6]]}
			}]
		}`))
	}))
	defer server.Close()

	client := NewClient(server.URL)
	route, err := client.CalculateRoute(context.Background(), Coord{Lat: 40.4, Lon: 49.8}, Coord{Lat: 40.6, Lon: 46.3})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if route.DistanceMeters != 12345.6 {
		t.Errorf("expected distance 12345.6, got %f", route.DistanceMeters)
	}
	if route.DurationSecs != 987.6 {
		t.Errorf("expected duration 987.6, got %f", route.DurationSecs)
	}
	if len(route.Geometry) != 2 {
		t.Errorf("expected 2 geometry points, got %d", len(route.Geometry))
	}
}

func TestCalculateRoute_NoRoute(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"code": "NoRoute", "routes": []}`))
	}))
	defer server.Close()

	client := NewClient(server.URL)
	_, err := client.CalculateRoute(context.Background(), Coord{Lat: 40.4, Lon: 49.8}, Coord{Lat: 40.6, Lon: 46.3})
	if err != ErrNoRoute {
		t.Fatalf("expected ErrNoRoute, got %v", err)
	}
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/frontend/workspace/me-github/map-api && go test ./internal/osrm/...`
Expected: FAIL — package doesn't compile (`Client`, `Coord`, etc. undefined).

- [ ] **Step 3: Write the implementation**

```go
// map-api/internal/osrm/client.go
package osrm

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"
)

// Coord is a WGS84 latitude/longitude pair.
type Coord struct {
	Lat float64
	Lon float64
}

// Route is the result of a routing request.
type Route struct {
	DistanceMeters float64     `json:"distance_meters"`
	DurationSecs   float64     `json:"duration_seconds"`
	Geometry       [][]float64 `json:"geometry"` // [ [lon, lat], ... ]
}

// ErrNoRoute is returned when OSRM has no route between the two points.
var ErrNoRoute = errors.New("no route found")

// Client talks to a locally-running OSRM osrm-routed instance.
type Client struct {
	BaseURL string // e.g. "http://127.0.0.1:5000"
	HTTP    *http.Client
}

func NewClient(baseURL string) *Client {
	return &Client{
		BaseURL: baseURL,
		HTTP:    &http.Client{Timeout: 5 * time.Second},
	}
}

type osrmResponse struct {
	Code   string `json:"code"`
	Routes []struct {
		Distance float64 `json:"distance"`
		Duration float64 `json:"duration"`
		Geometry struct {
			Coordinates [][]float64 `json:"coordinates"`
		} `json:"geometry"`
	} `json:"routes"`
}

func (c *Client) CalculateRoute(ctx context.Context, from, to Coord) (*Route, error) {
	url := fmt.Sprintf("%s/route/v1/driving/%f,%f;%f,%f?overview=full&geometries=geojson",
		c.BaseURL, from.Lon, from.Lat, to.Lon, to.Lat)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}

	resp, err := c.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("osrm request failed: %w", err)
	}
	defer resp.Body.Close()

	var parsed osrmResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, fmt.Errorf("osrm response decode failed: %w", err)
	}

	if parsed.Code != "Ok" || len(parsed.Routes) == 0 {
		return nil, ErrNoRoute
	}

	r := parsed.Routes[0]
	return &Route{
		DistanceMeters: r.Distance,
		DurationSecs:   r.Duration,
		Geometry:       r.Geometry.Coordinates,
	}, nil
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `go test ./internal/osrm/... -v`
Expected: both tests PASS.

- [ ] **Step 5: Commit**

```bash
git add internal/osrm
git commit -m "feat: add OSRM routing client"
```

---

### Task 3: Nominatim client

**Files:**
- Create: `map-api/internal/nominatim/client.go`
- Test: `map-api/internal/nominatim/client_test.go`

**Interfaces:**
- Produces: `nominatim.Place{DisplayName string; Lat, Lon float64}`, `nominatim.NewClient(baseURL string) *nominatim.Client`, `(*nominatim.Client) Search(ctx context.Context, query string) ([]Place, error)`.

- [ ] **Step 1: Write the failing tests**

```go
// map-api/internal/nominatim/client_test.go
package nominatim

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSearch_Success(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("q") != "Bakı" {
			t.Errorf("expected q=Bakı, got %q", r.URL.Query().Get("q"))
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`[{"display_name": "Bakı, Azərbaycan", "lat": "40.4093", "lon": "49.8671"}]`))
	}))
	defer server.Close()

	client := NewClient(server.URL)
	places, err := client.Search(context.Background(), "Bakı")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(places) != 1 {
		t.Fatalf("expected 1 place, got %d", len(places))
	}
	if places[0].DisplayName != "Bakı, Azərbaycan" {
		t.Errorf("unexpected display name: %q", places[0].DisplayName)
	}
	if places[0].Lat != 40.4093 {
		t.Errorf("expected lat 40.4093, got %f", places[0].Lat)
	}
}

func TestSearch_Empty(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`[]`))
	}))
	defer server.Close()

	client := NewClient(server.URL)
	places, err := client.Search(context.Background(), "xyzxyzxyz")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(places) != 0 {
		t.Errorf("expected 0 places, got %d", len(places))
	}
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `go test ./internal/nominatim/...`
Expected: FAIL — package doesn't compile.

- [ ] **Step 3: Write the implementation**

```go
// map-api/internal/nominatim/client.go
package nominatim

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"time"
)

type Place struct {
	DisplayName string  `json:"display_name"`
	Lat         float64 `json:"lat,string"`
	Lon         float64 `json:"lon,string"`
}

type Client struct {
	BaseURL string // e.g. "http://127.0.0.1:8094"
	HTTP    *http.Client
}

func NewClient(baseURL string) *Client {
	return &Client{BaseURL: baseURL, HTTP: &http.Client{Timeout: 5 * time.Second}}
}

func (c *Client) Search(ctx context.Context, query string) ([]Place, error) {
	u := fmt.Sprintf("%s/search?q=%s&format=jsonv2&addressdetails=0",
		c.BaseURL, url.QueryEscape(query))

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}

	resp, err := c.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("nominatim request failed: %w", err)
	}
	defer resp.Body.Close()

	var places []Place
	if err := json.NewDecoder(resp.Body).Decode(&places); err != nil {
		return nil, fmt.Errorf("nominatim response decode failed: %w", err)
	}

	return places, nil
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `go test ./internal/nominatim/... -v`
Expected: both tests PASS.

- [ ] **Step 5: Commit**

```bash
git add internal/nominatim
git commit -m "feat: add Nominatim search client"
```

---

### Task 4: Tileserver client

**Files:**
- Create: `map-api/internal/tiles/client.go`
- Test: `map-api/internal/tiles/client_test.go`

**Interfaces:**
- Produces: `tiles.ErrTileNotFound`, `tiles.NewClient(baseURL string) *tiles.Client`, `(*tiles.Client) Fetch(ctx context.Context, z, x, y int) ([]byte, error)`.

- [ ] **Step 1: Write the failing tests**

```go
// map-api/internal/tiles/client_test.go
package tiles

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestFetch_Success(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/data/azerbaijan/10/620/310.pbf" {
			t.Errorf("unexpected path: %s", r.URL.Path)
		}
		w.Write([]byte("fake-tile-bytes"))
	}))
	defer server.Close()

	client := NewClient(server.URL)
	data, err := client.Fetch(context.Background(), 10, 620, 310)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !bytes.Equal(data, []byte("fake-tile-bytes")) {
		t.Errorf("unexpected tile data: %q", data)
	}
}

func TestFetch_NotFound(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
	}))
	defer server.Close()

	client := NewClient(server.URL)
	_, err := client.Fetch(context.Background(), 1, 1, 1)
	if err != ErrTileNotFound {
		t.Fatalf("expected ErrTileNotFound, got %v", err)
	}
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `go test ./internal/tiles/...`
Expected: FAIL — package doesn't compile.

- [ ] **Step 3: Write the implementation**

```go
// map-api/internal/tiles/client.go
package tiles

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"
)

var ErrTileNotFound = errors.New("tile not found")

type Client struct {
	BaseURL string // e.g. "http://127.0.0.1:8096"
	HTTP    *http.Client
}

func NewClient(baseURL string) *Client {
	return &Client{BaseURL: baseURL, HTTP: &http.Client{Timeout: 5 * time.Second}}
}

func (c *Client) Fetch(ctx context.Context, z, x, y int) ([]byte, error) {
	url := fmt.Sprintf("%s/data/azerbaijan/%d/%d/%d.pbf", c.BaseURL, z, x, y)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}

	resp, err := c.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("tileserver request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		return nil, ErrTileNotFound
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("tileserver returned status %d", resp.StatusCode)
	}

	return io.ReadAll(resp.Body)
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `go test ./internal/tiles/... -v`
Expected: both tests PASS.

- [ ] **Step 5: Commit**

```bash
git add internal/tiles
git commit -m "feat: add tileserver-gl tile client"
```

---

### Task 5: Health checker

**Files:**
- Create: `map-api/internal/health/health.go`
- Test: `map-api/internal/health/health_test.go`

**Interfaces:**
- Consumes: nothing from earlier tasks (pings raw URLs, not the typed clients).
- Produces: `health.Status{OSRM, Nominatim, Tileserver bool}` with method `AllUp() bool`, `health.NewChecker(osrmURL, nominatimURL, tileserverURL string) *health.Checker`, `(*health.Checker) Check(ctx context.Context) Status`.

- [ ] **Step 1: Write the failing tests**

```go
// map-api/internal/health/health_test.go
package health

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCheck_AllUp(t *testing.T) {
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	defer up.Close()

	checker := NewChecker(up.URL, up.URL, up.URL)
	status := checker.Check(context.Background())

	if !status.AllUp() {
		t.Errorf("expected all services up, got %+v", status)
	}
}

func TestCheck_OneDown(t *testing.T) {
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	defer up.Close()

	down := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	downURL := down.URL
	down.Close() // closed server: connections fail immediately

	checker := NewChecker(downURL, up.URL, up.URL)
	status := checker.Check(context.Background())

	if status.OSRM {
		t.Errorf("expected OSRM down, got up")
	}
	if !status.Nominatim || !status.Tileserver {
		t.Errorf("expected other services up, got %+v", status)
	}
	if status.AllUp() {
		t.Errorf("expected AllUp() false when one service is down")
	}
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `go test ./internal/health/...`
Expected: FAIL — package doesn't compile.

- [ ] **Step 3: Write the implementation**

```go
// map-api/internal/health/health.go
package health

import (
	"context"
	"net/http"
	"time"
)

type Status struct {
	OSRM       bool `json:"osrm"`
	Nominatim  bool `json:"nominatim"`
	Tileserver bool `json:"tileserver"`
}

func (s Status) AllUp() bool {
	return s.OSRM && s.Nominatim && s.Tileserver
}

// Checker pings each backing service's own lightweight endpoint.
type Checker struct {
	OSRMBaseURL       string
	NominatimBaseURL  string
	TileserverBaseURL string
	HTTP              *http.Client
}

func NewChecker(osrmURL, nominatimURL, tileserverURL string) *Checker {
	return &Checker{
		OSRMBaseURL:       osrmURL,
		NominatimBaseURL:  nominatimURL,
		TileserverBaseURL: tileserverURL,
		HTTP:              &http.Client{Timeout: 3 * time.Second},
	}
}

func (c *Checker) ping(ctx context.Context, url string) bool {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return false
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	return resp.StatusCode < 500
}

func (c *Checker) Check(ctx context.Context) Status {
	return Status{
		OSRM:       c.ping(ctx, c.OSRMBaseURL+"/route/v1/driving/0,0;0.01,0.01"),
		Nominatim:  c.ping(ctx, c.NominatimBaseURL+"/status.php"),
		Tileserver: c.ping(ctx, c.TileserverBaseURL+"/"),
	}
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `go test ./internal/health/... -v`
Expected: both tests PASS.

- [ ] **Step 5: Commit**

```bash
git add internal/health
git commit -m "feat: add backing-services health checker"
```

---

### Task 6: HTTP router wiring all endpoints + bounding-box validation

**Files:**
- Create: `map-api/internal/httpapi/errors.go`
- Create: `map-api/internal/httpapi/router.go`
- Test: `map-api/internal/httpapi/router_test.go`
- Modify: `map-api/cmd/server/main.go` (replace the Task 1 stub with the real router)

**Interfaces:**
- Consumes: `osrm.NewClient`/`Coord`/`CalculateRoute`/`ErrNoRoute` (Task 2), `nominatim.NewClient`/`Search` (Task 3), `tiles.NewClient`/`Fetch`/`ErrTileNotFound` (Task 4), `health.NewChecker`/`Check`/`Status.AllUp` (Task 5).
- Produces: `httpapi.Deps{OSRM, Nominatim, Tiles, Health}`, `httpapi.NewRouter(d Deps) http.Handler`.

- [ ] **Step 1: Write the failing router tests**

```go
// map-api/internal/httpapi/router_test.go
package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/CavadJava/map-api-backend/internal/health"
	"github.com/CavadJava/map-api-backend/internal/nominatim"
	"github.com/CavadJava/map-api-backend/internal/osrm"
	"github.com/CavadJava/map-api-backend/internal/tiles"
)

func testRouter(t *testing.T) http.Handler {
	t.Helper()

	osrmServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"code":"Ok","routes":[{"distance":100,"duration":60,"geometry":{"coordinates":[[49.8,40.4],[49.9,40.5]]}}]}`))
	}))
	t.Cleanup(osrmServer.Close)

	nominatimServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`[{"display_name":"Bakı","lat":"40.4093","lon":"49.8671"}]`))
	}))
	t.Cleanup(nominatimServer.Close)

	tilesServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte("tile-bytes"))
	}))
	t.Cleanup(tilesServer.Close)

	deps := Deps{
		OSRM:      osrm.NewClient(osrmServer.URL),
		Nominatim: nominatim.NewClient(nominatimServer.URL),
		Tiles:     tiles.NewClient(tilesServer.URL),
		Health:    health.NewChecker(osrmServer.URL, nominatimServer.URL, tilesServer.URL),
	}
	return NewRouter(deps)
}

func TestRouteHandler_Success(t *testing.T) {
	router := testRouter(t)
	req := httptest.NewRequest(http.MethodGet, "/route?from=40.4,49.8&to=40.5,49.9", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestRouteHandler_OutOfBounds(t *testing.T) {
	router := testRouter(t)
	// Paris — well outside Azerbaijan's bounding box.
	req := httptest.NewRequest(http.MethodGet, "/route?from=48.85,2.35&to=40.5,49.9", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
}

func TestSearchHandler_MissingQuery(t *testing.T) {
	router := testRouter(t)
	req := httptest.NewRequest(http.MethodGet, "/search", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
}

func TestSearchHandler_Success(t *testing.T) {
	router := testRouter(t)
	req := httptest.NewRequest(http.MethodGet, "/search?q=Bakı", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestTileHandler_Success(t *testing.T) {
	router := testRouter(t)
	req := httptest.NewRequest(http.MethodGet, "/tiles/10/620/310.pbf", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestHealthHandler_Success(t *testing.T) {
	router := testRouter(t)
	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `go test ./internal/httpapi/...`
Expected: FAIL — package doesn't compile (`Deps`, `NewRouter` undefined).

- [ ] **Step 3: Write `errors.go`**

```go
// map-api/internal/httpapi/errors.go
package httpapi

import (
	"encoding/json"
	"net/http"
)

type errorResponse struct {
	Error string `json:"error"`
}

func writeError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(errorResponse{Error: message})
}
```

- [ ] **Step 4: Write `router.go`**

```go
// map-api/internal/httpapi/router.go
package httpapi

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"

	"github.com/CavadJava/map-api-backend/internal/health"
	"github.com/CavadJava/map-api-backend/internal/nominatim"
	"github.com/CavadJava/map-api-backend/internal/osrm"
	"github.com/CavadJava/map-api-backend/internal/tiles"
	"github.com/go-chi/chi/v5"
)

// Azerbaijan's approximate bounding box (WGS84).
const (
	minLat = 38.4
	maxLat = 41.9
	minLon = 44.8
	maxLon = 50.6
)

type Deps struct {
	OSRM      *osrm.Client
	Nominatim *nominatim.Client
	Tiles     *tiles.Client
	Health    *health.Checker
}

func NewRouter(d Deps) http.Handler {
	r := chi.NewRouter()

	r.Get("/health", healthHandler(d.Health))
	r.Get("/route", routeHandler(d.OSRM))
	r.Get("/search", searchHandler(d.Nominatim))
	r.Get("/tiles/{z}/{x}/{y}.pbf", tileHandler(d.Tiles))

	return r
}

func parseCoord(raw string) (osrm.Coord, bool) {
	parts := strings.Split(raw, ",")
	if len(parts) != 2 {
		return osrm.Coord{}, false
	}
	lat, err1 := strconv.ParseFloat(strings.TrimSpace(parts[0]), 64)
	lon, err2 := strconv.ParseFloat(strings.TrimSpace(parts[1]), 64)
	if err1 != nil || err2 != nil {
		return osrm.Coord{}, false
	}
	return osrm.Coord{Lat: lat, Lon: lon}, true
}

func inAzerbaijan(c osrm.Coord) bool {
	return c.Lat >= minLat && c.Lat <= maxLat && c.Lon >= minLon && c.Lon <= maxLon
}

func routeHandler(client *osrm.Client) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		from, ok := parseCoord(r.URL.Query().Get("from"))
		if !ok || !inAzerbaijan(from) {
			writeError(w, http.StatusBadRequest, "invalid or out-of-range 'from' coordinate")
			return
		}
		to, ok := parseCoord(r.URL.Query().Get("to"))
		if !ok || !inAzerbaijan(to) {
			writeError(w, http.StatusBadRequest, "invalid or out-of-range 'to' coordinate")
			return
		}

		route, err := client.CalculateRoute(r.Context(), from, to)
		if err == osrm.ErrNoRoute {
			writeError(w, http.StatusNotFound, "no route found")
			return
		}
		if err != nil {
			writeError(w, http.StatusServiceUnavailable, "routing service unavailable")
			return
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(route)
	}
}

func searchHandler(client *nominatim.Client) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query().Get("q")
		if strings.TrimSpace(q) == "" {
			writeError(w, http.StatusBadRequest, "'q' query parameter is required")
			return
		}

		places, err := client.Search(r.Context(), q)
		if err != nil {
			writeError(w, http.StatusServiceUnavailable, "search service unavailable")
			return
		}
		if len(places) == 0 {
			writeError(w, http.StatusNotFound, "no results found")
			return
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(places)
	}
}

func tileHandler(client *tiles.Client) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		z, errZ := strconv.Atoi(chi.URLParam(r, "z"))
		x, errX := strconv.Atoi(chi.URLParam(r, "x"))
		y, errY := strconv.Atoi(chi.URLParam(r, "y"))
		if errZ != nil || errX != nil || errY != nil {
			writeError(w, http.StatusBadRequest, "invalid tile coordinates")
			return
		}

		data, err := client.Fetch(r.Context(), z, x, y)
		if err == tiles.ErrTileNotFound {
			writeError(w, http.StatusNotFound, "tile not found")
			return
		}
		if err != nil {
			writeError(w, http.StatusServiceUnavailable, "tile service unavailable")
			return
		}

		w.Header().Set("Content-Type", "application/x-protobuf")
		w.Write(data)
	}
}

func healthHandler(checker *health.Checker) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		status := checker.Check(r.Context())
		w.Header().Set("Content-Type", "application/json")
		if !status.AllUp() {
			w.WriteHeader(http.StatusServiceUnavailable)
		}
		json.NewEncoder(w).Encode(status)
	}
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `go test ./internal/httpapi/... -v`
Expected: all 6 tests PASS.

- [ ] **Step 6: Wire the real router into `main.go`**

```go
// map-api/cmd/server/main.go
package main

import (
	"log"
	"net/http"
	"os"

	"github.com/CavadJava/map-api-backend/internal/health"
	"github.com/CavadJava/map-api-backend/internal/httpapi"
	"github.com/CavadJava/map-api-backend/internal/nominatim"
	"github.com/CavadJava/map-api-backend/internal/osrm"
	"github.com/CavadJava/map-api-backend/internal/tiles"
)

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func main() {
	port := envOr("MAP_API_PORT", "8093")
	osrmURL := envOr("MAP_API_OSRM_URL", "http://127.0.0.1:5000")
	nominatimURL := envOr("MAP_API_NOMINATIM_URL", "http://127.0.0.1:8094")
	tilesURL := envOr("MAP_API_TILES_URL", "http://127.0.0.1:8096")

	deps := httpapi.Deps{
		OSRM:      osrm.NewClient(osrmURL),
		Nominatim: nominatim.NewClient(nominatimURL),
		Tiles:     tiles.NewClient(tilesURL),
		Health:    health.NewChecker(osrmURL, nominatimURL, tilesURL),
	}

	router := httpapi.NewRouter(deps)

	log.Printf("map-api-backend listening on 127.0.0.1:%s (osrm=%s nominatim=%s tiles=%s)",
		port, osrmURL, nominatimURL, tilesURL)
	log.Fatal(http.ListenAndServe("127.0.0.1:"+port, router))
}
```

- [ ] **Step 7: Full build + full test suite**

Run:
```bash
cd /Users/frontend/workspace/me-github/map-api
go build ./...
go test ./...
```
Expected: build succeeds, all tests across all packages PASS.

- [ ] **Step 8: Commit**

```bash
git add internal/httpapi cmd/server/main.go
git commit -m "feat: wire full router with bounding-box validation into main"
```

---

### Task 7: Backing-services Docker Compose + one-time data pipeline script

**Files:**
- Create: `map-api/deploy/docker-compose.yml`
- Create: `map-api/deploy/setup-data.sh`
- Create: `map-api/deploy/README.md`

**Interfaces:**
- Produces (for Task 9 to consume): a `docker compose` stack exposing OSRM on `127.0.0.1:5000`, Nominatim on `127.0.0.1:8094`, tileserver-gl on `127.0.0.1:8096` — the same URLs `main.go`'s `MAP_API_OSRM_URL`/`MAP_API_NOMINATIM_URL`/`MAP_API_TILES_URL` defaults point at.

These files are only **written** in this task; they are **run** on the server in Task 9.

- [ ] **Step 1: Write `docker-compose.yml`**

```yaml
# map-api/deploy/docker-compose.yml
services:
  osrm:
    image: osrm/osrm-backend:v5.27.1
    command: osrm-routed --algorithm mld /data/azerbaijan-latest.osrm
    volumes:
      - ./data/osrm:/data
    ports:
      - "127.0.0.1:5000:5000"
    mem_limit: 512m
    restart: unless-stopped

  nominatim:
    image: mediagis/nominatim:4.5
    environment:
      PBF_PATH: /data/azerbaijan.osm.pbf
      IMPORT_WIKIPEDIA: "false"
      NOMINATIM_PASSWORD: nominatim
    volumes:
      - ./data/osm/azerbaijan.osm.pbf:/data/azerbaijan.osm.pbf:ro
      - nominatim-data:/var/lib/postgresql/14/main
    ports:
      - "127.0.0.1:8094:8080"
    mem_limit: 2g
    shm_size: 256mb
    restart: unless-stopped

  tileserver:
    image: maptiler/tileserver-gl:v4.10.0
    command: --mbtiles /data/azerbaijan.mbtiles
    volumes:
      - ./data/tiles:/data
    ports:
      - "127.0.0.1:8096:8080"
    mem_limit: 256m
    restart: unless-stopped

volumes:
  nominatim-data:
```

- [ ] **Step 2: Write `setup-data.sh`**

```bash
#!/usr/bin/env bash
# One-time (re-runnable) data pipeline for the Map API backing services.
# Run this ON THE SERVER, from inside deploy/, BEFORE `docker compose up`.
#
# Produces:
#   data/osrm/azerbaijan-latest.osrm(.*)  — OSRM routing graph
#   data/tiles/azerbaijan.mbtiles         — vector tiles
#   data/osm/azerbaijan.osm.pbf           — copy of the input extract
#     (Nominatim's own first-boot import reads this directly — no separate
#     step needed for it here; see docker-compose.yml's PBF_PATH.)
#
# Usage: OSM_PBF=/path/to/azerbaijan-260828.osm.pbf ./setup-data.sh
#
# NOTE: OSRM's exact CLI flags/output filenames can shift slightly between
# osrm-backend versions. If osrm-extract/-partition/-customize errors out,
# run `docker run --rm osrm/osrm-backend:v5.27.1 osrm-extract --help` first
# to confirm current flag names before adjusting this script.

set -euo pipefail

OSM_PBF="${OSM_PBF:?Set OSM_PBF to the path of the Azerbaijan .osm.pbf extract}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

mkdir -p "$SCRIPT_DIR/data/osm" "$SCRIPT_DIR/data/osrm" "$SCRIPT_DIR/data/tiles"

cp "$OSM_PBF" "$SCRIPT_DIR/data/osm/azerbaijan.osm.pbf"

echo "==> [1/4] osrm-extract (car profile)"
docker run --rm -v "$SCRIPT_DIR/data/osm:/data" \
  osrm/osrm-backend:v5.27.1 \
  osrm-extract -p /opt/car.lua /data/azerbaijan.osm.pbf

mv "$SCRIPT_DIR"/data/osm/azerbaijan.osrm* "$SCRIPT_DIR/data/osrm/"

echo "==> [2/4] osrm-partition"
docker run --rm -v "$SCRIPT_DIR/data/osrm:/data" \
  osrm/osrm-backend:v5.27.1 \
  osrm-partition /data/azerbaijan.osrm

echo "==> [3/4] osrm-customize"
docker run --rm -v "$SCRIPT_DIR/data/osrm:/data" \
  osrm/osrm-backend:v5.27.1 \
  osrm-customize /data/azerbaijan.osrm

# docker-compose.yml expects the fixed name azerbaijan-latest.osrm* — link it.
for f in "$SCRIPT_DIR"/data/osrm/azerbaijan.osrm*; do
  ext="${f#"$SCRIPT_DIR"/data/osrm/azerbaijan}"
  ln -sf "$(basename "$f")" "$SCRIPT_DIR/data/osrm/azerbaijan-latest$ext"
done

echo "==> [4/4] tilemaker (vector tiles)"
docker run --rm -v "$SCRIPT_DIR/data/osm:/data" -v "$SCRIPT_DIR/data/tiles:/out" \
  ghcr.io/systemed/tilemaker:master \
  /data/azerbaijan.osm.pbf --output /out/azerbaijan.mbtiles

echo "==> Done. Start services with: docker compose up -d"
echo "==> Nominatim's own import will run on its first container start —"
echo "    tail its log with: docker compose logs -f nominatim"
```

- [ ] **Step 3: Make it executable and write `deploy/README.md`**

```bash
cd /Users/frontend/workspace/me-github/map-api
chmod +x deploy/setup-data.sh
```

```markdown
# deploy/

- `setup-data.sh` — one-time (re-runnable) data pipeline. Run on the server:
  `OSM_PBF=/path/to/azerbaijan.osm.pbf ./setup-data.sh`
- `docker-compose.yml` — the three backing services (OSRM, Nominatim,
  tileserver-gl), all loopback-only. Start with `docker compose up -d`
  after `setup-data.sh` completes.
- `deploy.sh` — builds and ships the Go gateway binary (see below).
- `map-api-backend.service` — systemd unit for the gateway.
```

- [ ] **Step 4: Validate the compose file's syntax locally**

Run: `cd /Users/frontend/workspace/me-github/map-api/deploy && docker compose config`
Expected: prints the resolved config with no errors (this only validates YAML/schema — it does not require the actual data files to exist yet).

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/map-api
git add deploy/docker-compose.yml deploy/setup-data.sh deploy/README.md
git commit -m "feat: add backing-services compose stack and data pipeline script"
```

---

### Task 8: Gateway deploy script + systemd unit

**Files:**
- Create: `map-api/deploy/deploy.sh`
- Create: `map-api/deploy/map-api-backend.service`

**Interfaces:**
- Consumes: `cmd/server` (Task 1/6), builds it via `go build`.

- [ ] **Step 1: Write `map-api-backend.service`**

```ini
# map-api/deploy/map-api-backend.service
[Unit]
Description=map-api-backend Go service
After=network.target

[Service]
Type=simple
User=youtube-remote
WorkingDirectory=/opt/map-api-backend
ExecStart=/opt/map-api-backend/map-api-backend
Environment=MAP_API_PORT=8093
Environment=MAP_API_OSRM_URL=http://127.0.0.1:5000
Environment=MAP_API_NOMINATIM_URL=http://127.0.0.1:8094
Environment=MAP_API_TILES_URL=http://127.0.0.1:8096
Restart=on-failure
RestartSec=2

[Install]
WantedBy=multi-user.target
```

- [ ] **Step 2: Write `deploy.sh`**

```bash
#!/usr/bin/env bash
# Deploys map-api-backend (Go gateway) to the shared VPS. Backing services
# (OSRM, Nominatim, tileserver-gl) are managed separately via
# `docker compose` in this same deploy/ directory — see setup-data.sh and
# docker-compose.yml. This script only builds and ships the Go gateway.
#
# Idempotent: safe to re-run any time to ship the latest code.

set -euo pipefail

SERVER="${SERVER:-root@157.180.73.79}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/youtube-remote-webrtc_ed25519}"
REMOTE_DIR="${REMOTE_DIR:-/opt/map-api-backend}"
SERVICE_USER="${SERVICE_USER:-youtube-remote}"
SERVICE_NAME="${SERVICE_NAME:-map-api-backend}"
DOMAIN="${DOMAIN:-mapapi.myteslahubs.com}"
LOCAL_PORT="${LOCAL_PORT:-8093}"

LOCAL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

SSH_OPTS=(-i "$SSH_KEY" -o StrictHostKeyChecking=accept-new)

ssh_() {
  ssh "${SSH_OPTS[@]}" "$SERVER" "$@"
}

echo "==> [1/5] Cross-compiling map-api-backend for linux/amd64"

BINARY="$(mktemp)"
trap 'rm -f "$BINARY"' EXIT

(
  cd "$LOCAL_DIR"
  GOOS=linux GOARCH=amd64 go build -o "$BINARY" ./cmd/server
)

echo "==> [2/5] Syncing source (for reference) to $SERVER:$REMOTE_DIR"

ssh_ "mkdir -p '$REMOTE_DIR'"

rsync -az \
  --exclude .git \
  --exclude '*.env' \
  --exclude 'deploy/data' \
  -e "ssh ${SSH_OPTS[*]}" \
  "$LOCAL_DIR"/internal/ "$SERVER:$REMOTE_DIR/internal/"

rsync -az \
  -e "ssh ${SSH_OPTS[*]}" \
  "$LOCAL_DIR"/cmd/ "$SERVER:$REMOTE_DIR/cmd/"

rsync -az \
  -e "ssh ${SSH_OPTS[*]}" \
  "$LOCAL_DIR"/go.mod "$LOCAL_DIR"/go.sum \
  "$SERVER:$REMOTE_DIR/"

echo "==> [3/5] Shipping the new binary (staged, not yet live)"

scp "${SSH_OPTS[@]}" "$BINARY" "$SERVER:$REMOTE_DIR/map-api-backend.new"

ssh_ "
  chown '$SERVICE_USER:$SERVICE_USER' '$REMOTE_DIR/map-api-backend.new'
  chmod +x '$REMOTE_DIR/map-api-backend.new'
"

echo "==> [4/5] Swapping in the new binary and restarting the service"

ssh_ "
  mv '$REMOTE_DIR/map-api-backend' '$REMOTE_DIR/map-api-backend.bak' 2>/dev/null || true
  mv '$REMOTE_DIR/map-api-backend.new' '$REMOTE_DIR/map-api-backend'
  systemctl restart '$SERVICE_NAME'
"

echo "==> [5/5] Verifying the service came back up"

sleep 2
ssh_ "systemctl is-active '$SERVICE_NAME'" || {
  echo "XƏTA: $SERVICE_NAME restart-dan sonra active deyil. Rollback üçün:" >&2
  echo "  ssh -i $SSH_KEY $SERVER \"mv $REMOTE_DIR/map-api-backend.bak $REMOTE_DIR/map-api-backend && systemctl restart $SERVICE_NAME\"" >&2
  exit 1
}
ssh_ "curl -s -o /dev/null -w '    local health check: %{http_code}\n' http://127.0.0.1:$LOCAL_PORT/health"

echo "==> Done: https://$DOMAIN/"
```

- [ ] **Step 3: Make it executable**

```bash
cd /Users/frontend/workspace/me-github/map-api
chmod +x deploy/deploy.sh
```

- [ ] **Step 4: Cross-compile locally as a dry run (doesn't touch the server)**

Run:
```bash
cd /Users/frontend/workspace/me-github/map-api
GOOS=linux GOARCH=amd64 go build -o /tmp/map-api-backend-linux ./cmd/server
file /tmp/map-api-backend-linux
```
Expected: `ELF 64-bit LSB executable, x86-64` — confirms the cross-compile step `deploy.sh` relies on actually works on this machine.

- [ ] **Step 5: Commit**

```bash
git add deploy/deploy.sh deploy/map-api-backend.service
git commit -m "feat: add gateway deploy script and systemd unit"
```

---

### Task 9: Bring up backing services on the server

**Files:** none (remote operations only — this task runs the artifacts from Task 7 against the real server).

**Interfaces:**
- Consumes: `deploy/docker-compose.yml`, `deploy/setup-data.sh` (Task 7), the already-downloaded `/Users/frontend/Downloads/azerbaijan-260828.osm.pbf`.

- [ ] **Step 1: Upload the OSM extract to the server**

```bash
scp -i ~/.ssh/youtube-remote-webrtc_ed25519 \
  /Users/frontend/Downloads/azerbaijan-260828.osm.pbf \
  root@157.180.73.79:/tmp/azerbaijan-260828.osm.pbf
```

- [ ] **Step 2: Upload the deploy/ directory (compose file + script) to the server**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "mkdir -p /opt/map-api-backend/deploy"
rsync -az -e "ssh -i ~/.ssh/youtube-remote-webrtc_ed25519" \
  /Users/frontend/workspace/me-github/map-api/deploy/docker-compose.yml \
  /Users/frontend/workspace/me-github/map-api/deploy/setup-data.sh \
  root@157.180.73.79:/opt/map-api-backend/deploy/
```

- [ ] **Step 3: Run the data pipeline on the server, watching RAM live**

In one terminal, start a monitoring loop:
```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 \
  "while true; do date; free -h; sleep 30; done"
```
In another, run the pipeline (the Nominatim container's own first-boot import happens later, in Step 4 — this step only builds OSRM data and tiles):
```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "
  cd /opt/map-api-backend/deploy
  OSM_PBF=/tmp/azerbaijan-260828.osm.pbf ./setup-data.sh
"
```
Expected: script completes, `data/osrm/azerbaijan-latest.osrm` and `data/tiles/azerbaijan.mbtiles` both exist. If free memory in the monitoring loop drops below ~200MB at any point, stop immediately (Ctrl+C the pipeline) and report before continuing — do not proceed to Step 4 in that case.

- [ ] **Step 4: Start the backing-services stack**

`setup-data.sh` already copied the extract into `deploy/data/osm/azerbaijan.osm.pbf`
in Step 3 (that's the exact path `docker-compose.yml`'s Nominatim volume mount
expects) — no need to copy it again here.

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "
  cd /opt/map-api-backend/deploy
  docker compose up -d
"
```
Keep the `free -h` monitoring loop from Step 3 running during Nominatim's first-boot import (this is the most RAM-intensive moment). Watch its progress:
```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 \
  "cd /opt/map-api-backend/deploy && docker compose logs -f nominatim"
```
Expected: log eventually shows `Please add a wrapper script ... Nominatim is ready` (or equivalent import-complete message). This can take from several minutes up to ~30 minutes depending on server load — do not kill it early on log inactivity alone, only on an actual OOM/error message or the monitoring loop showing free memory near zero.

- [ ] **Step 5: Verify all three backing services respond, from the server itself**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "
  echo '--- OSRM ---'
  curl -s 'http://127.0.0.1:5000/route/v1/driving/49.8671,40.4093;46.3628,40.6828?overview=false'
  echo
  echo '--- Nominatim ---'
  curl -s 'http://127.0.0.1:8094/search?q=Bak%C4%B1&format=jsonv2' | head -c 300
  echo
  echo '--- tileserver-gl ---'
  curl -s -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:8096/
"
```
Expected: OSRM returns `"code":"Ok"` with a real route, Nominatim returns a non-empty JSON array with a Baku result, tileserver-gl returns `HTTP 200`.

- [ ] **Step 6: Clean up the temp upload**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "rm -f /tmp/azerbaijan-260828.osm.pbf"
```

No commit for this task — it's a remote-only operation with no local file changes. Note the outcome (import duration, any RAM warnings) in the plan's progress notes / PR description when this task finishes.

---

### Task 10: Deploy the Go gateway and verify it end-to-end (localhost)

**Files:** none (deployment only, using artifacts already committed in Tasks 1–8).

**Interfaces:**
- Consumes: `deploy/deploy.sh`, `deploy/map-api-backend.service` (Task 8); the live backing services from Task 9.

- [ ] **Step 1: Install the systemd unit**

```bash
scp -i ~/.ssh/youtube-remote-webrtc_ed25519 \
  /Users/frontend/workspace/me-github/map-api/deploy/map-api-backend.service \
  root@157.180.73.79:/etc/systemd/system/map-api-backend.service

ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "
  systemctl daemon-reload
  systemctl enable map-api-backend
"
```

- [ ] **Step 2: Run the deploy script**

```bash
cd /Users/frontend/workspace/me-github/map-api
./deploy/deploy.sh
```
Expected: script prints `local health check: 200` and exits 0. If it exits non-zero, follow the rollback command it prints.

- [ ] **Step 3: Verify each real endpoint from the server's own localhost**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 '
  echo "--- /health ---"
  curl -s http://127.0.0.1:8093/health
  echo
  echo "--- /route Baku->Ganja ---"
  curl -s "http://127.0.0.1:8093/route?from=40.4093,49.8671&to=40.6828,46.3628"
  echo
  echo "--- /search Bakı ---"
  curl -s "http://127.0.0.1:8093/search?q=Bak%C4%B1"
  echo
  echo "--- /tiles (a tile covering Baku, zoom 10) ---"
  curl -s -o /dev/null -w "HTTP %{http_code}\n" http://127.0.0.1:8093/tiles/10/620/310.pbf
'
```
Expected: `/health` shows all three `true`; `/route` returns a plausible distance (roughly 350-450km road distance Baku→Ganja) and duration; `/search` returns at least one Baku result; `/tiles` returns `HTTP 200`.

No commit for this task — deployment/verification only.

---

### Task 11: Public exposure — Caddy site block + Cloudflare DNS + final smoke test

**Files:** none locally (server-side Caddy config; Cloudflare DNS is manual, dashboard-only).

- [ ] **Step 1: Add the Caddy site block**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "
  cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-\$(date +%Y%m%d%H%M%S)-map-api
"
```

```bash
CADDY_SNIPPET="$(mktemp)"
cat > "$CADDY_SNIPPET" <<'EOF'

mapapi.myteslahubs.com {
	reverse_proxy 127.0.0.1:8093
}
EOF

scp -i ~/.ssh/youtube-remote-webrtc_ed25519 "$CADDY_SNIPPET" \
  root@157.180.73.79:/tmp/map-api-caddy-snippet.txt

ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "
  if ! grep -q 'mapapi.myteslahubs.com' /etc/caddy/Caddyfile; then
    cat /tmp/map-api-caddy-snippet.txt >> /etc/caddy/Caddyfile
  fi
  rm -f /tmp/map-api-caddy-snippet.txt
  caddy fmt --overwrite /etc/caddy/Caddyfile
  caddy validate --config /etc/caddy/Caddyfile
  systemctl reload caddy
"
rm -f "$CADDY_SNIPPET"
```
Expected: `caddy validate` prints no errors, `systemctl reload caddy` succeeds.

- [ ] **Step 2: Ask the user to add the Cloudflare DNS record**

This step cannot be automated (no Cloudflare API/dashboard access — see the
[`map.myteslahubs.com` outage incident](../../../../me-github/my-servers/myteslahubs-server.md)
for why this matters). Tell the user:

> Cloudflare dashboard → DNS → add an **A record**: `mapapi` → `157.180.73.79`,
> Proxy status **Proxied** (orange cloud) — never "DNS only".

Wait for the user to confirm this is done before continuing.

- [ ] **Step 3: Verify public HTTPS access end-to-end**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 '
  echo "--- from the server itself ---"
  curl -s -o /dev/null -w "HTTP %{http_code}\n" https://mapapi.myteslahubs.com/health
'
```
(The assistant's own local sandbox may have no outbound HTTPS to arbitrary hosts — running the check from the server itself, as shown, mirrors the pattern already used for `map.myteslahubs.com`'s incident above.)

Expected: `HTTP 200`. If it times out or returns an error, check (in order): Cloudflare DNS record is Proxied not DNS-only (`dig +short mapapi.myteslahubs.com @1.1.1.1` should return a Cloudflare IP, not `157.180.73.79`), then `systemctl status caddy`, then `systemctl status map-api-backend`.

- [ ] **Step 4: Run the full smoke-test suite from the spec, publicly**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 '
  BASE=https://mapapi.myteslahubs.com
  echo "--- /health ---"; curl -s $BASE/health; echo
  echo "--- /route Baku->Ganja ---"; curl -s "$BASE/route?from=40.4093,49.8671&to=40.6828,46.3628"; echo
  echo "--- /search Bakı ---"; curl -s "$BASE/search?q=Bak%C4%B1"; echo
  echo "--- /tiles ---"; curl -s -o /dev/null -w "HTTP %{http_code}\n" "$BASE/tiles/10/620/310.pbf"
'
```
Expected: same results as Task 10 Step 3, now reachable over the public domain.

No local commit for this task (server/DNS config only). This completes the plan — `mapapi.myteslahubs.com` is now a live, working replacement core for TomTom's routing/search/tiles APIs, scoped to Azerbaijan.
