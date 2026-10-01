# Movie Tap — Design Spec

## Purpose

A React Native app for browsing and watching movies, backed by our own API (not a scrape of a third-party site). Content style/reference: zipfilmizle.org-type listing pages (title, synopsis, poster, genre tags, rating, external player links).

Project location: `/Users/frontend/workspace/me-github/education-apps/movie-tap/`
- `moviesreactnativeapp/` — the Expo RN app
- `backend/` — new Node.js/Express + Postgres API (sibling folder)

## Architecture

Two independent pieces:

1. **Backend** — Node.js/Express + Postgres, standalone service exposing a REST API for movies.
2. **RN app** — Expo + TypeScript, consumes the backend API over HTTP, plays external embed links via WebView.

No scraping. No self-hosted video files. Each movie stores an `embed_url` pointing at an external player (iframe-style link, e.g. a VIDMOLY-style URL), matching how reference sites like zipfilmizle.org link out to third-party players.

## Backend

**Stack:** Node.js, Express, Postgres (pg or an ORM like Prisma/Knex — Prisma recommended for schema migrations).

**Schema — `movies` table:**
- `id` (serial/uuid, PK)
- `title` (text)
- `slug` (text, unique)
- `poster_url` (text)
- `synopsis` (text)
- `year` (int)
- `genre` (text[] or a `movie_genres` join table if genre list grows)
- `imdb_rating` (numeric, nullable)
- `embed_url` (text) — the external player link used for playback
- `created_at` (timestamp, default now())

**Endpoints:**
- `GET /movies` — list movies. Query params: `q` (search by title, case-insensitive partial match), `genre` (filter by genre)
- `GET /movies/:id` — single movie detail
- `POST /movies` — admin add. No auth for MVP (internal use only — see Known Gaps)

**Error handling:** standard REST error shape `{ error: string }` with appropriate HTTP status codes (404 for missing movie, 400 for bad input).

**Testing:** supertest-based route tests covering list (with/without filters), detail (found/not-found), and create (valid/invalid payload).

## React Native App

**Stack:** Expo, TypeScript, React Navigation (native stack), `react-native-webview`.

**Screens:**
- `HomeScreen` — poster grid (FlatList, 2 columns), pull-to-refresh, search bar, genre filter chips. Fetches `GET /movies` with current `q`/`genre` params.
- `MovieDetailScreen` — poster, title, synopsis, year, genre tags, IMDB rating, "İzlə" (Watch) button navigating to the player.
- `PlayerScreen` — WebView loading the movie's `embed_url`. Shows a fallback message on load failure.

**Data layer:** `api.ts` service module wrapping `fetch` calls to the backend, base URL from an env var (`.env` via `expo-constants` or `react-native-dotenv`).

**State:** local component state + simple fetch hooks (no global state library needed for this scope — YAGNI).

**Error/empty/loading states:** each screen handles loading spinner, empty-result message, and fetch-error message with a retry action.

**Testing:** Jest + React Native Testing Library for:
- HomeScreen renders movie list from mocked API response
- Search input filters the request params correctly
- Genre filter chip selection updates the request params
- MovieDetailScreen renders movie fields correctly
- PlayerScreen renders WebView with the correct `embed_url`

## Known Gaps (acceptable for MVP)

- `POST /movies` has no authentication. Acceptable since it's used internally (via curl/Postman) for now. Add an API-key header before this is ever exposed publicly.
- No user accounts, favorites, or watch history — out of scope for this iteration.
- No admin UI — movies are added via direct API calls.

## Out of Scope

- Scraping any third-party site.
- Self-hosting/transcoding video files.
- User authentication/accounts.
