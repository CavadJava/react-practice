# Map API (Core) — Design

**Status:** Draft, awaiting spec review
**Date:** 2026-08-29
**Related:** deploys on [157.180.73.79](../../../../me-github/my-servers/myteslahubs-server.md) (shared with avtopulse-backend, autoparts-backend, bid-cars-bot, swiftplacesmap-backend, teslahubs-nav-backend, live-video-player, tesla-video-drive, youtube-remote-webrtc, coturn, Postgres, Caddy)

## 0. Origin & scope note

This is sub-project 1 of a larger idea: build a TomTom-like maps/routing/search
platform, entirely open-source-backed, that could eventually be offered to
external developers/companies as a B2B API — no dependency on TomTom itself.

That full idea bundles several independent subsystems (core map/routing/search
API, a developer portal with API keys/billing, live traffic data, fleet
management). Per the decomposition agreed with the user, **this spec covers
only the first, foundational piece: the core Map/Routing/Search API.** The
developer portal, live traffic, and fleet management are explicitly deferred
to their own future specs — see "Out of scope" below.

## 1. Overview

A self-hosted API exposing map tiles, turn-by-turn routing, and
geocoding/search for **Azerbaijan only**, built entirely on open-source
components (OSRM, Nominatim, tileserver-gl) behind a thin Go API gateway. No
authentication in this iteration — the API is open. No live traffic data.

## 2. Scope

**In scope:**
- Routing: `GET /route?from=lat,lon&to=lat,lon` → distance, duration, route
  geometry, for any two points inside Azerbaijan
- Geocoding/search: `GET /search?q=<text>` → matching addresses/POIs inside
  Azerbaijan
- Map tiles: `GET /tiles/{z}/{x}/{y}.pbf` → vector tiles covering Azerbaijan
- Health check: `GET /health` → status of all three backing services
- One-time (re-runnable) data pipeline: OSM extract → OSRM data + Nominatim
  import + vector tiles
- Deployment as a new `map-api-backend` systemd service + Caddy site block on
  `mapapi.myteslahubs.com`, following the existing project pattern on this
  host

**Out of scope (deferred to future sub-projects):**
- Developer portal: registration, API keys, usage dashboards, billing
  (a `my.tomtom.com`-style panel)
- Live/real-time traffic data (no viable data source identified — TomTom's
  own traffic product relies on probe data from millions of devices this
  project has no access to)
- Fleet management (WEBFLEET-style vehicle tracking)
- Any geographic coverage beyond Azerbaijan
- Authentication/rate limiting of any kind

## 3. Architecture

```
Internet → Cloudflare (Proxied) → Caddy (mapapi.myteslahubs.com)
                                        │
                              ┌─────────▼─────────┐
                              │  Go API Gateway    │  map-api-backend.service
                              │  /route /search    │  (same pattern as
                              │  /tiles/{z}/{x}/{y}│   avtopulse-backend,
                              │  /health           │   autoparts-backend)
                              └──┬──────┬──────┬───┘
                                 │      │      │        all bound to
                            ┌────▼─┐ ┌──▼───┐ ┌▼──────────┐  127.0.0.1 only
                            │ OSRM │ │Nomina│ │tileserver- │  (never exposed
                            │      │ │ tim  │ │    gl      │   directly)
                            └──────┘ └──┬───┘ └────────────┘
                                        │
                                 own Postgres+PostGIS
                                 (separate instance/DB
                                 from the shared cluster)
```

**Stack:** Go for the gateway (matches every other backend on this host).
OSRM, Nominatim, and tileserver-gl run as Docker containers, each launched
with a `--memory` cap so a runaway one can only kill itself, never the host's
other 13 services. Nominatim gets its **own** Postgres+PostGIS instance
(Docker container, not the shared `postgresql@18-main` cluster) — the
[SwiftPlacesMap DB-name collision](../../../../me-github/my-servers/myteslahubs-server.md)
incident showed that reusing the shared cluster risks name/role clashes with
unrelated existing projects.

**Resource constraint driving these choices:** the host has only 3.7GB RAM
total (371MB free at time of writing) and 22GB free disk. Restricting
coverage to Azerbaijan alone (not the wider Caucasus/Turkey region originally
considered) keeps the OSM extract, Nominatim DB, and tile set small enough
(~single-digit GB) to fit safely alongside the existing 13 services. This is
an explicitly accepted risk — the user chose to proceed on the existing
shared host rather than provision a new dedicated VPS.

## 4. Data pipeline

One-time setup, re-runnable via a single `setup.sh` script:

1. Download the Azerbaijan `.osm.pbf` extract from Geofabrik
2. `osrm-extract` → `osrm-partition` → `osrm-customize` to build the OSRM
   routing graph
3. Import the same extract into Nominatim's own Postgres+PostGIS instance
4. Generate vector tiles (`tilemaker`) into a `.mbtiles` file, served by
   tileserver-gl

Re-running `setup.sh` re-downloads the extract and rebuilds all three
artifacts from scratch — no incremental update in this iteration.

## 5. API surface (Gateway)

| Endpoint | Behavior |
|---|---|
| `GET /route?from=lat,lon&to=lat,lon` | Proxies to OSRM, returns JSON: distance (m), duration (s), route geometry |
| `GET /search?q=<text>` | Proxies to Nominatim, returns JSON list of matches (name, address, lat/lon) |
| `GET /tiles/{z}/{x}/{y}.pbf` | Proxies to tileserver-gl, returns the raw vector tile |
| `GET /health` | Pings all three backing services, returns per-service up/down |

No authentication. No rate limiting.

## 6. Error handling

- Backing service unreachable/times out → gateway returns `503` with a plain
  JSON error body
- No route found between two points, or no search results → `404`
- Malformed input (bad coordinate format, empty query, out-of-range lat/lon,
  coordinates outside Azerbaijan's bounding box) → `400`

## 7. Testing

Smoke tests using known-good Azerbaijan fixtures:
- `/route` between Baku and Ganja returns a plausible distance/duration
- `/search?q=Bakı` returns at least one result
- `/tiles/{z}/{x}/{y}.pbf` for a tile known to cover Baku returns valid vector
  tile bytes
- `/health` reflects each service's actual up/down state (verified by
  stopping one container and re-checking)

## 8. Deployment

- New systemd service `map-api-backend.service` (Go binary), mirroring the
  existing `autoparts-backend.service` / `avtopulse-backend.service` pattern
- New Caddy site block for `mapapi.myteslahubs.com`, Cloudflare DNS record
  added as **Proxied** (never DNS-only — see the
  [`map.myteslahubs.com` outage incident](../../../../me-github/my-servers/myteslahubs-server.md))
- Docker containers (OSRM, Nominatim, tileserver-gl, Nominatim's Postgres) all
  bind to `127.0.0.1` only
- Data pipeline run manually once during a low-traffic window, with `free -h`
  monitored live during the Nominatim import (the single most RAM-intensive
  step)
