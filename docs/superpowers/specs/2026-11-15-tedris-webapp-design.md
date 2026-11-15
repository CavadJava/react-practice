# tedris-webapp — Design Spec

Date: 2026-11-15

## Purpose

A personal learning portal (React SPA) that browses and searches all Markdown
notes stored in `/Volumes/EVO/DEVELOPMENT/workspace/ios-project-practices`
(algorithms, architecture, design patterns, devops, go, kafka, kubernetes,
linux, interview prep, language-learning notes, etc. — ~2750 `.md` files
across ~20 top-level topic folders). Single user, no auth, no backend.

## Tech Stack

- Vite + React (JavaScript, matching the rest of this repo's exercises)
- React Router (client-side routing, `/view/:path*`)
- `react-markdown` for rendering Markdown content
- No state-management library needed; local component state + URL is enough
- No external search library — a plain substring/fuzzy matcher over a small
  pre-built index is sufficient at this scale (~2750 entries)

## Content Pipeline (build-time, not runtime)

A Node script, `scripts/generate-content.mjs`, run manually via
`npm run generate-content`:

1. Recursively scans the source root
   (`/Volumes/EVO/DEVELOPMENT/workspace/ios-project-practices`), following the
   same relative folder structure, collecting every `*.md` file.
2. Copies each file verbatim into `public/content/<same-relative-path>.md`.
3. Builds `src/data/tree.json` — the folder/file tree used for the sidebar:
   ```json
   {
     "name": "kafka",
     "path": "kafka",
     "type": "folder",
     "children": [
       { "name": "00-icmal", "path": "kafka/00-icmal.md", "type": "file", "title": "..." },
       { "type": "folder", "name": "05-core-keywords", "children": [...] }
     ]
   }
   ```
   - `title` for a file = first `# H1` heading found in the file, falling
     back to the filename (slug de-kebabed) if no H1 exists.
   - Folders with zero `.md` descendants are skipped.
4. Builds `src/data/search-index.json` — one entry per file:
   ```json
   { "path": "kafka/00-icmal.md", "title": "...", "excerpt": "first ~300 chars of plain text, markdown syntax stripped" }
   ```
5. Both JSON outputs are small (title/excerpt only, not full text), kept well
   under ~2MB combined even at ~2750 files.
6. The script is idempotent and safe to re-run; it overwrites
   `public/content/`, `src/data/tree.json`, and `src/data/search-index.json`
   on every run. It does not watch for changes — rerun manually after editing
   source notes.

## App Structure

```
src/
  data/
    tree.json            (generated)
    search-index.json    (generated)
  components/
    Sidebar.jsx           - recursive folder/file tree, collapsible folders,
                             highlights the active file
    ContentView.jsx        - fetches public/content/<path>, renders with
                             react-markdown, shows "Fayl tapılmadı" on 404
    SearchBox.jsx           - lazy-loads search-index.json on first use,
                             filters by substring match against title+excerpt,
                             shows a dropdown of results linking to /view/:path
  App.jsx                  - layout: sidebar + search box on the left,
                             ContentView on the right; routes:
                              "/"             -> empty state ("bir fayl seçin")
                              "/view/*"       -> ContentView for that path
scripts/
  generate-content.mjs
public/
  content/                (generated, mirrors source tree, .md files only)
```

## Data Flow

1. Run `npm run generate-content` → populates `public/content/`,
   `src/data/tree.json`, `src/data/search-index.json`.
2. App starts → `tree.json` is statically imported (small, always needed for
   the sidebar).
3. User clicks a file in the sidebar → router navigates to `/view/<path>` →
   `ContentView` fetches `/content/<path>` and renders it.
4. User types in the search box → `search-index.json` is fetched once (lazy,
   cached in memory) → results filtered client-side → clicking a result
   navigates the same way as a sidebar click.

## Error Handling

- `ContentView` fetch failure (404/network) → render a simple "Fayl
  tapılmadı" message instead of crashing.
- `generate-content.mjs` skips unreadable files/folders with a console
  warning rather than aborting the whole run.
- Empty folders (no `.md` anywhere under them) are excluded from `tree.json`
  entirely so the sidebar never shows dead ends.

## Testing

- `generate-content.mjs` is verified manually against a small fixture
  subfolder before running against the full source tree (no automated test
  harness needed for a one-off build script).
- `Sidebar`, `ContentView`, and `SearchBox` get basic render/interaction
  tests with Vitest + React Testing Library if those are already configured
  in this repo; otherwise this is skipped rather than introducing new test
  infra for a personal tool.

## Out of Scope (YAGNI)

- No authentication, no multi-user features, no progress tracking.
- No full-text search (title + excerpt only).
- No live file-watching / auto-rebuild on source changes.
- No SSR/SEO — this is a local personal tool.
