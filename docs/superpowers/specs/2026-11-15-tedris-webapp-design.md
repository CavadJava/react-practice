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
- React Router (client-side routing, `/:section/*`)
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
                             shows a dropdown of results linking to /<path>
    TopNav.jsx              - logo, grouped section dropdowns, theme toggle,
                             SearchBox
    Breadcrumb.jsx           - home icon + path pills
    PageToc.jsx              - right "On this page" list from H2/H3
  config/
    nav.js                   - top-level folder -> nav group mapping
  App.jsx                  - layout: TopNav on top; Sidebar | ContentView |
                             PageToc below; routes:
                              "/"             -> home page with group cards
                              "/:section/*"   -> ContentView for that path
scripts/
  generate-content.mjs
public/
  content/                (generated, mirrors source tree, .md files only)
```

## UI / Visual Style

Documentation-site look (VitePress-like), three-column layout. Reference:
an "Interview Roadmap" docs site screenshot provided by the user.

**Top navbar (full width, sticky, thin bottom border)**
- Left: logo square + two-line name ("Tədris" / "Webapp").
- Center-left: section links. With ~20 top-level folders, they are grouped
  into dropdowns so the bar stays on one line:
  - **Backend**: frontend-dev-course, design-pattern_springboot, kafka, go
  - **İnfrastruktur**: devops, kubernetes, linux
  - **Arxitektura**: arxitektura, algorithms
  - **İnterview**: interview-hazirliq
  - **Dillər**: english-*, ingilis-dili-baslangic, rus-dili-*
  - **Docs**: docs
  Group membership lives in one small config file (`src/config/nav.js`);
  any top-level folder not listed goes under a final "Digər" dropdown, so new
  folders still show up. The active group's label is blue.
- Right: theme toggle (light/dark, saved in `localStorage`) and a rounded
  search field with placeholder "Axtar" and a `⌘ K` hint. `⌘K` / `Ctrl+K`
  focuses it.

**Left sidebar (fixed width ~280px, own scroll, right border)**
- Shows only the tree of the currently open top-level folder, not all 20.
- Folders are rows with a chevron on the right (`>` closed, `v` open);
  files are indented child rows.
- Active row: light blue background, blue text.
- Labels use each file's H1 title, not its filename.

**Main content (centered, max width ~760px)**
- Breadcrumb: home icon, `>`, then path segments as blue pills.
- Large bold H1, a thin divider, then the rendered Markdown.
- Inline code: monospace with a light grey background and a 1px rounded
  border. Code blocks: same style, scroll horizontally.
- Tables, lists and blockquotes styled to match.

**Right "On this page" column (~220px, sticky)**
- Lists the page's H2 headings (H3 indented) with a thin left border.
- Clicking scrolls to the heading; the heading currently in view is blue.
- Hidden below ~1200px width; the left sidebar collapses into a hamburger
  menu below ~900px.

**Theme**
- Colors defined as CSS variables on `:root` with a dark-mode override:
  white background, near-black text, grey borders (`#e2e2e3`), blue accent
  (`#3b82f6`-ish). Dark mode: `#1b1b1f` background, light text, same accent.
- System font stack (Inter if available). No UI component library; plain CSS
  modules.

Routes become `/:section/*` (e.g. `/kafka/05-core-keywords/topic.md`); `/`
shows a simple home page with cards for each nav group.

## Data Flow

1. Run `npm run generate-content` → populates `public/content/`,
   `src/data/tree.json`, `src/data/search-index.json`.
2. App starts → `tree.json` is statically imported (small, always needed for
   the sidebar).
3. User clicks a file in the sidebar → router navigates to `/<path>` →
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
