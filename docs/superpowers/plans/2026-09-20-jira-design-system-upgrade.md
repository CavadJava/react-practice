# jira Design System Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade `jira`'s flat two-token dark CSS to a richer, AutoParts-style design system (three-layer surfaces, full spacing/shadow/radius scale, two-font typography, motion details) while keeping jira's blue accent and dark-only theme, with zero behavior or JSX structure changes.

**Architecture:** A single full rewrite of `frontend/src/index.css` with the new token set and richer component rules, plus a `<link>` addition to `frontend/index.html` for the two Google Fonts. No component files change.

**Tech Stack:** Plain CSS custom properties, Google Fonts (Inter, Space Grotesk) — same stack as the reference (`me-github/auto-parts/src/styles/globals.css`), no new dependencies.

## Global Constraints

- Token values (from the spec, copied verbatim):
  ```
  --bg-primary: #0d1117
  --bg-secondary: #161b22
  --bg-elevated: #1c2333
  --border: #30363d
  --border-strong: #3d4457
  --accent: #3b82f6
  --accent-strong: #2563eb
  --accent-soft: rgba(59, 130, 246, 0.14)
  --accent-medium: rgba(59, 130, 246, 0.32)
  --accent-solidish: rgba(59, 130, 246, 0.92)
  --text-primary: #e6edf3
  --text-secondary: #8b949e
  --text-tertiary: #6e7681
  --error: #f85149
  --success: #3fb950
  --radius-sm: 6px
  --radius: 10px
  --radius-lg: 14px
  --radius-xl: 20px
  --shadow-sm: 0 1px 3px rgba(0, 0, 0, 0.3)
  --shadow-md: 0 4px 18px rgba(0, 0, 0, 0.32), 0 1px 2px rgba(0, 0, 0, 0.22)
  --shadow-lg: 0 14px 44px rgba(0, 0, 0, 0.4), 0 2px 10px rgba(0, 0, 0, 0.26)
  --shadow-glow: 0 0 0 1px var(--accent-medium), 0 8px 30px var(--accent-soft)
  --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif
  --font-display: 'Space Grotesk', 'Inter', -apple-system, sans-serif
  --space-1: 4px through --space-20: 80px (4px-based scale, same as AutoParts)
  ```
- No light-mode theme — dark-only, unlike the reference's `[data-theme='carvana']` variant.
- CSS-only change: no JSX structural changes to `Layout.jsx`, `LoginPage.jsx`, `ProjectsPage.jsx`, `ProjectDetailPage.jsx`, `ProjectForm.jsx`, `MemberForm.jsx`, `MemberRow.jsx`.
- Every existing test must keep passing unmodified — tests select by label text, id, role, and visible text, never by CSS class or computed style, so a pure CSS/token change cannot break them.
- Google Fonts loaded via `<link>` in `index.html`, matching AutoParts's exact URL pattern: `family=Inter:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;600;700`.

---

## File Structure

```
frontend/
  index.html          — modified: add Google Fonts <link> tags
  src/
    index.css          — full rewrite: new token names/values, richer rules
```

---

## Task 1: New design tokens and Google Fonts

**Files:**
- Modify: `frontend/index.html`
- Modify: `frontend/src/index.css` (full rewrite)

**Interfaces:**
- Produces: all CSS custom properties listed in Global Constraints above, consumed by every existing class selector in the same file (`.card`, `.auth-page`, `.auth-card`, `.tab-nav`, `.tab-button`, `.layout`, `.topbar`, `.sidebar`, `.layout-content`, `.project-list`, `.project-list-item`, `.project-key`, plus bare element selectors `body`, `a`, `button`, `input`/`textarea`/`select`, `label`, `form`, `table`/`th`/`td`, `.error`).

This is a CSS-only task — no failing-test cycle applies (CSS has no
unit-testable behavior of its own). Verify via Step 3 (existing suite
still green) and Step 4 (visual/manual check), matching how the prior
CSS-only redesign task in this repo was verified.

- [ ] **Step 1: Add Google Fonts links to index.html**

```html
<!-- frontend/index.html -->
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      rel="stylesheet"
      href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;600;700&display=swap"
    />
    <title>frontend</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
```

This mirrors `me-github/auto-parts/index.html`'s exact `<link>` pattern
(preconnect to both Google Fonts domains, then the stylesheet link with
the same weight list and `display=swap`).

- [ ] **Step 2: Rewrite index.css with the new token system and richer rules**

```css
/* frontend/src/index.css */
:root {
  /* Surfaces — three layers, not two: primary (page), secondary
     (sidebar/topbar), elevated (cards float above both) */
  --bg-primary: #0d1117;
  --bg-secondary: #161b22;
  --bg-elevated: #1c2333;
  --border: #30363d;
  --border-strong: #3d4457;

  /* Accent — blue, jira's identity, with soft/medium/solidish rgba
     variants for glows, focus rings, and hover backgrounds */
  --accent: #3b82f6;
  --accent-strong: #2563eb;
  --accent-soft: rgba(59, 130, 246, 0.14);
  --accent-medium: rgba(59, 130, 246, 0.32);
  --accent-solidish: rgba(59, 130, 246, 0.92);

  --text-primary: #e6edf3;
  --text-secondary: #8b949e;
  --text-tertiary: #6e7681;

  --error: #f85149;
  --success: #3fb950;

  --radius-sm: 6px;
  --radius: 10px;
  --radius-lg: 14px;
  --radius-xl: 20px;

  --shadow-sm: 0 1px 3px rgba(0, 0, 0, 0.3);
  --shadow-md: 0 4px 18px rgba(0, 0, 0, 0.32), 0 1px 2px rgba(0, 0, 0, 0.22);
  --shadow-lg: 0 14px 44px rgba(0, 0, 0, 0.4), 0 2px 10px rgba(0, 0, 0, 0.26);
  --shadow-glow: 0 0 0 1px var(--accent-medium), 0 8px 30px var(--accent-soft);

  --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --font-display: 'Space Grotesk', 'Inter', -apple-system, sans-serif;

  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --space-10: 40px;
  --space-12: 48px;
  --space-16: 64px;
  --space-20: 80px;
}

*, *::before, *::after {
  box-sizing: border-box;
}

html {
  scroll-behavior: smooth;
}

body {
  background-color: var(--bg-primary);
  background-image:
    radial-gradient(ellipse 80% 50% at 50% -20%, var(--accent-soft), transparent),
    radial-gradient(ellipse 60% 40% at 100% 0%, rgba(59, 130, 246, 0.08), transparent);
  background-attachment: fixed;
  margin: 0;
  padding: 0;
  color: var(--text-primary);
  font-family: var(--font-sans);
  font-size: 15px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

h1, h2, h3, h4 {
  font-family: var(--font-display);
  letter-spacing: -0.02em;
  line-height: 1.15;
}

a {
  color: var(--accent);
  text-decoration: none;
}

a:hover {
  text-decoration: underline;
}

::selection {
  background: var(--accent-soft);
  color: var(--text-primary);
}

/* Scrollbar polish */
::-webkit-scrollbar {
  width: 10px;
  height: 10px;
}
::-webkit-scrollbar-track {
  background: var(--bg-primary);
}
::-webkit-scrollbar-thumb {
  background: var(--border-strong);
  border-radius: 10px;
}
::-webkit-scrollbar-thumb:hover {
  background: var(--text-tertiary);
}

.error {
  color: var(--error);
  background: rgba(248, 81, 73, 0.1);
  border: 1px solid rgba(248, 81, 73, 0.3);
  border-radius: var(--radius-sm);
  padding: var(--space-2) var(--space-3);
  margin: var(--space-2) 0;
}

/* Forms */

input, textarea, select {
  font-family: inherit;
  font-size: 0.95rem;
  padding: var(--space-2) var(--space-3);
  background: var(--bg-elevated);
  color: var(--text-primary);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

input:focus, textarea:focus, select:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

input::placeholder, textarea::placeholder {
  color: var(--text-tertiary);
}

label {
  font-size: 0.85rem;
  color: var(--text-secondary);
  margin-bottom: 0.15rem;
}

form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-width: 360px;
  margin-bottom: var(--space-6);
}

/* Buttons */

button {
  font-family: inherit;
  font-size: 0.95rem;
  font-weight: 600;
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--bg-elevated);
  color: var(--text-primary);
  cursor: pointer;
  transition: opacity 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
}

button:hover:not(:disabled) {
  border-color: var(--accent);
  box-shadow: var(--shadow-sm);
}

button:active:not(:disabled) {
  opacity: 0.85;
}

button:disabled {
  opacity: 0.6;
  cursor: default;
}

button[type="submit"] {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
  align-self: flex-start;
}

button[type="submit"]:hover:not(:disabled) {
  background: var(--accent-strong);
  border-color: var(--accent-strong);
  box-shadow: var(--shadow-glow);
}

/* Cards — elevated surface, lifts off the sidebar/topbar's secondary layer */

.card {
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: var(--space-4) var(--space-5);
  box-shadow: var(--shadow-sm);
}

/* Auth (LoginPage) */

.auth-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
}

.auth-card {
  width: 100%;
  max-width: 380px;
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  padding: var(--space-8);
  box-shadow: var(--shadow-lg);
}

.auth-card h1 {
  margin-top: 0;
}

.tab-nav {
  display: flex;
  gap: var(--space-2);
  margin-bottom: var(--space-5);
  border-bottom: 1px solid var(--border);
}

.tab-button {
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  padding: var(--space-2) var(--space-1);
  color: var(--text-secondary);
}

.tab-button:hover:not(:disabled) {
  border-color: transparent;
  color: var(--text-primary);
  box-shadow: none;
}

.tab-button:disabled {
  color: var(--text-primary);
  border-bottom-color: var(--accent);
  opacity: 1;
}

/* Layout (sidebar + topbar) */

.layout {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3) var(--space-5);
  border-bottom: 1px solid var(--border);
  background: var(--bg-secondary);
}

.topbar .wordmark {
  font-family: var(--font-display);
  font-weight: 600;
  font-size: 1.15rem;
  color: var(--text-primary);
}

.layout-body {
  display: flex;
  flex: 1;
}

.sidebar {
  width: 200px;
  flex-shrink: 0;
  background: var(--bg-secondary);
  border-right: 1px solid var(--border);
  padding: var(--space-4) 0;
}

.sidebar a {
  display: block;
  padding: var(--space-2) var(--space-5);
  color: var(--text-secondary);
  border-radius: 0;
}

.sidebar a:hover {
  color: var(--text-primary);
  text-decoration: none;
  background: var(--accent-soft);
}

.layout-content {
  flex: 1;
  padding: var(--space-6) var(--space-8);
  max-width: 900px;
}

/* Project list */

.project-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  list-style: none;
  padding: 0;
}

.project-list-item {
  display: block;
  transition: box-shadow 0.15s ease, border-color 0.15s ease;
}

.project-list-item:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
}

.project-key {
  color: var(--text-secondary);
  font-size: 0.85rem;
}

/* Tables */

table {
  border-collapse: collapse;
  width: 100%;
}

th, td {
  text-align: left;
  padding: var(--space-3) var(--space-2);
  border-bottom: 1px solid var(--border);
}

th {
  color: var(--text-secondary);
  font-weight: 500;
  font-size: 0.85rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
```

- [ ] **Step 3: Run the full existing test suite to confirm nothing broke**

Run: `cd frontend && npm test`
Expected: all 39 existing tests pass unmodified — this is a CSS/token-name
change only, and no test queries by class or computed style.

- [ ] **Step 4: Manual visual check via local dev server**

Run: `cd frontend && npm run dev:go`, then open `http://localhost:5173/login`
(a backend does not need to be running for this — you're checking that
the CSS/fonts load correctly, not exercising login).

Expected:
- Page background shows the subtle blue radial gradient, not a flat color.
- Headings ("jira" on the login card) render in Space Grotesk (visibly
  different letter shapes from the body text — check via browser devtools'
  computed font-family on the `<h1>`, or visually compare against the
  paragraph text below it).
- No 404s in the network tab for the Google Fonts requests.
- No CSS parse errors in the terminal running `vite`.

If a headless browser is available in this environment (as used for prior
smoke tests in this project), run one automated check instead of/alongside
the manual one:

```js
// verify the font actually loaded and applied
const h1Font = await page.evaluate(() => getComputedStyle(document.querySelector('h1')).fontFamily)
console.log(h1Font) // expect it to contain "Space Grotesk"
```

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/index.html frontend/src/index.css
git commit -m "style(frontend): upgrade to AutoParts-style layered design tokens"
```

---

## Task 2: Deploy to production

**Files:**
- None (build + deploy only)

**Interfaces:**
- None — ships Task 1's already-committed code.

- [ ] **Step 1: Build the frontend for production**

Run: `cd frontend && npm run build`
Expected: build succeeds; the CSS bundle size should grow noticeably
(the prior redesign's CSS bundle was ~3.15KB gzipped ~1.03KB — expect a
further increase given the added rules, though the fonts themselves are
loaded externally via `<link>`, not bundled).

- [ ] **Step 2: Deploy dist/ to the production server**

Run:
```bash
rsync -avz -e "ssh -i ~/.ssh/youtube-remote-webrtc_ed25519" \
  frontend/dist/ root@157.180.73.79:/opt/jira-frontend/dist/
```

- [ ] **Step 3: Verify the live site**

Run: `curl -s -o /dev/null -w "%{http_code}\n" https://jira.myteslahubs.com/`
Expected: `200`.

If a headless browser is available (as used for the prior two rounds of
production verification on this project), do one real pass: load
`/login`, confirm the new gradient background and Space Grotesk heading
font render, confirm zero console errors. This is the same verification
pattern already proven reliable against production for this project
(identity-service and the sidebar/topbar layout were both verified this
way already).

- [ ] **Step 4: Update the deploy notes**

Append a short dated note to `me-github/my-servers/jira-myteslahubs-deploy.md`
recording the design-token upgrade and its date, following the same
pattern as the two prior dated sections in that file (identity-service
login, dark-mode business redesign). This file is a plain cache, not a
git repo — edit and save directly, no commit needed for it specifically.

---

## Self-Review Notes

- **Spec coverage:** token system (Task 1 Step 2), Google Fonts (Task 1
  Step 1), body gradient/heading font/button motion/card elevation/
  scrollbar/selection (all in Task 1 Step 2's CSS), deploy (Task 2) —
  every spec section has a task.
- **No placeholders:** every step has literal, complete code — the full
  `index.css` rewrite is given in full, not described.
- **Type/token consistency:** every token name used in the component rules
  (`.card`, `.auth-card`, `.topbar`, `.sidebar`, etc.) is defined in the
  `:root` block above it in the same file — verified by re-reading the
  full CSS block for undefined `var(--...)` references before finalizing
  this plan. No old token names (`--bg`, `--bg-secondary` used alone,
  `--text`, `--text-muted`, `--accent-hover`) remain anywhere in the new
  file — all replaced by their new equivalents (`--bg-primary`/
  `--bg-secondary`/`--bg-elevated`, `--text-primary`/`--text-secondary`/
  `--text-tertiary`, `--accent-strong`).
