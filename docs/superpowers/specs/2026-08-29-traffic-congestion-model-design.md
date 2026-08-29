# Traffic Congestion Model (Rule-Based) — Design

**Status:** Draft, awaiting spec review
**Date:** 2026-08-29
**Related:** [Map API (core) design](2026-08-29-map-api-core-design.md) — this is the 2nd sub-project of the same "TomTom without TomTom" idea. Code lives in the same repo: [map-api-backend](https://github.com/CavadJava/map-api-backend).

## 1. Overview

A rule-based congestion estimator: given a road type (from OSM's standard
`highway` classification) and a point in time, return a qualitative
congestion level and a numeric multiplier — with **no live traffic data
collection, no external data source, no database**. The rules are a small,
hand-authored table combining road type and a time-of-day/day-of-week
bucket (e.g. "primary road, weekday evening rush" → "high", 1.6×).

This is the first of three layers in the larger traffic idea (see the
parent map-api-core spec's "Out of scope" note). The other two —
integrating this into `/route`'s ETA, and a visual heatmap tile layer —
are explicitly deferred to their own future specs.

## 2. Scope

**In scope:**
- A rule table mapping (road type × time bucket) → congestion level +
  multiplier
- Road types: `motorway`, `trunk`, `primary`, `secondary`, `tertiary`,
  `residential` (OSM's own `highway` tag values, already used by the
  OSRM/tilemaker data this repo already ingests — no new data source)
- Time buckets: weekday morning rush (07:00–10:00), weekday evening rush
  (17:00–20:00), weekday off-peak (everything else on a weekday), weekend
  (all day Saturday/Sunday)
- New endpoint: `GET /traffic?road_type=<type>&at=<RFC3339, optional>`
- Congestion levels: `low`, `medium`, `high` (three levels — enough to be
  useful, simple enough to hand-author without guessing at false
  precision)

**Out of scope (deferred to future sub-projects):**
- Any real/live traffic data (no viable source — same conclusion as the
  parent spec)
- Per-specific-road-segment or per-city-hotspot overrides (e.g. "this
  exact intersection is always bad") — this iteration is deliberately
  generic, not Bakı-specific
- Integrating the multiplier into `/route`'s duration calculation
- Any visual/map representation (heatmap tile layer)
- Any admin UI for editing the rule table (it's a Go source-code table in
  this iteration — editing it means editing code and redeploying, same as
  any other config in this codebase)

## 3. Architecture

A new package, `internal/traffic`, in the existing `map-api-backend` repo
— no new repo, no new deploy target, no new backing service. It's pure
computation: a lookup table plus a function of (road type, time) →
(level, multiplier). Wired into the existing `httpapi` router alongside
`/route`, `/search`, `/tiles`.

```
GET /traffic?road_type=primary&at=... → internal/traffic.Lookup(roadType, when)
                                            (in-process, no I/O, no external calls)
```

## 4. Rule table (initial values)

Multipliers are illustrative starting points (1.0 = free-flowing,
authored from general knowledge, not measured) — expect to tune these
once real usage/feedback exists:

| Road type | Weekday rush (07-10, 17-20) | Weekday off-peak | Weekend |
|---|---|---|---|
| motorway / trunk | high (1.6×) | low (1.0×) | low (1.1×) |
| primary | high (1.7×) | medium (1.2×) | medium (1.3×) |
| secondary | medium (1.4×) | low (1.05×) | medium (1.2×) |
| tertiary | medium (1.3×) | low (1.0×) | low (1.1×) |
| residential | low (1.1×) | low (1.0×) | low (1.0×) |

## 5. API surface

`GET /traffic?road_type=<type>&at=<RFC3339 timestamp, optional>`

- `road_type` — required, one of the six OSM highway values above
- `at` — optional RFC3339 timestamp; defaults to the server's current time
  if omitted

Response, `200`:
```json
{ "road_type": "primary", "time_bucket": "weekday_rush_evening", "level": "high", "multiplier": 1.7 }
```

Errors:
- `400` — missing/unrecognized `road_type`, or malformed `at`

No `404`/`503` case — this endpoint has no backing service to fail; every
valid input has a defined answer.

## 6. Error handling

Same JSON error envelope as the rest of the API (`{"error": "..."}"`),
consistent with `/route`/`/search`/`/tiles`.

## 7. Testing

Unit tests over `internal/traffic.Lookup`: one case per (road type, time
bucket) combination in the table above (30 cases), plus boundary tests for
the time-bucket edges (e.g. 06:59 vs 07:00, Friday 23:59 vs Saturday
00:00) and the `400` cases at the router level (bad `road_type`, bad `at`
format).

## 8. Deployment

No new deploy step — this ships as part of the existing `map-api-backend`
binary via the existing `deploy/deploy.sh`. No new systemd service, no new
Docker container, no new port.
