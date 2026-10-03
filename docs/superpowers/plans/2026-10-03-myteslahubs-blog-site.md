# MyTeslaHubs Blog — Phase 2 (Site) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a public `/blog` section to the Next.js site: a list page with a two-level category/subcategory filter
and an article page, both reading from the `/api/blog/*` endpoints built in Phase 1.

**Architecture:** New route segment `app/[locale]/blog/` (list + `[slug]` detail), a new client component
`BlogFilters.jsx` for the chip filter, and a new pure module `app/markdown.js` that turns a post's Markdown body into
sanitized HTML. No backend changes. Two new npm dependencies: `marked` (Markdown → HTML) and `sanitize-html` (strips
anything unsafe from that HTML before it is ever rendered).

**Tech Stack:** Next.js 16 App Router (server components, `generateStaticParams`/`revalidate`), the existing
`localePath`/`stripLocale`/`pageMetadata` helpers, `node --test` for the pure-function unit test.

## Global Constraints

- Supported locales: `az` (default, unprefixed), `en`, `ru`, `uk`, `es`, `pl`, `fr` — every new user-facing string goes
  into all 7 `messages/*.json` files and must pass `node scripts/messages-check.mjs`.
- Backend base URL in server code is `process.env.BACKEND_URL || "https://myteslahubs.com"` (see
  `app/[locale]/magaza/page.js` for the exact pattern to copy).
- A post with no translation for the current language must not appear in the list, and its detail page must 404 —
  this is already enforced server-side by `GET /api/blog/posts` and `GET /api/blog/posts/{slug}`; the site does not
  need to re-check it, just trust the API's response (an empty list, or a non-200 from the detail endpoint).
- Category/subcategory **names** rendered on the site come directly from the API's `name` field (already
  locale-resolved with the `az` fallback) — never recompute a fallback client-side.
- Every new page/component follows the existing locale-prefix convention: build every internal link with
  `localePath(locale, "/path")`.
- `npm run build` must pass (it runs `node scripts/messages-check.mjs` via `prebuild`), and `npm test` (the
  `node --test tests/*.test.mjs` suite) must stay green.
- `npm run lint` must report 0 errors in every file this plan touches (pre-existing warnings elsewhere, e.g.
  `no-img-element` on existing files, are not this plan's concern).

---

### Task 1: `renderMarkdown` — Markdown-to-sanitized-HTML pure function

**Files:**
- Create: `app/markdown.js`
- Test: `tests/markdown.test.mjs`
- Modify: `package.json` (add `marked` and `sanitize-html` dependencies)

**Interfaces:**
- Consumes: nothing project-specific — this is a leaf module.
- Produces: `export function renderMarkdown(markdown: string): string`, used by Task 4 (`app/[locale]/blog/[slug]/page.js`)
  to turn a post's `bodyMarkdown` into HTML before rendering it with `dangerouslySetInnerHTML`.

- [ ] **Step 1: Install the two dependencies**

```bash
npm install marked sanitize-html
```

Expected: `package.json`'s `dependencies` gains `marked` and `sanitize-html`; `package-lock.json` updates.

- [ ] **Step 2: Write the failing test**

Create `tests/markdown.test.mjs`:

```javascript
import test from "node:test";
import assert from "node:assert/strict";
import { renderMarkdown } from "../app/markdown.js";

test("renders a heading", () => {
  assert.equal(renderMarkdown("# Başlıq").trim(), "<h1>Başlıq</h1>");
});

test("renders bold and a list", () => {
  const html = renderMarkdown("**qalın** mətn\n\n- bir\n- iki");
  assert.match(html, /<strong>qalın<\/strong>/);
  assert.match(html, /<li>bir<\/li>/);
  assert.match(html, /<li>iki<\/li>/);
});

test("renders an image with its alt text", () => {
  const html = renderMarkdown("![Tesla şəkli](https://example.com/a.jpg)");
  assert.match(html, /<img[^>]*src="https:\/\/example\.com\/a\.jpg"/);
  assert.match(html, /alt="Tesla şəkli"/);
});

test("strips a raw script tag from the Markdown source", () => {
  const html = renderMarkdown("Mətn <script>alert(1)</script> daha mətn");
  assert.ok(!html.includes("<script"));
  assert.match(html, /Mətn/);
  assert.match(html, /daha mətn/);
});

test("strips an inline event handler from a raw HTML tag", () => {
  const html = renderMarkdown('<img src="x.jpg" onerror="alert(1)">');
  assert.ok(!html.includes("onerror"));
});

test("empty input renders to empty-ish output without throwing", () => {
  assert.doesNotThrow(() => renderMarkdown(""));
});
```

- [ ] **Step 3: Run the test to confirm it fails**

```bash
node --test tests/markdown.test.mjs
```
Expected: FAIL — `Cannot find module '../app/markdown.js'` (the file doesn't exist yet).

- [ ] **Step 4: Implement `app/markdown.js`**

```javascript
import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

// Admin-authored post bodies are plain Markdown (headings, bold, lists,
// images — see docs/api.md's "Blog" section). marked turns that into HTML;
// sanitize-html then strips anything unsafe (script tags, inline event
// handlers, etc.) before the result is ever set as innerHTML on the site.
// This is defense in depth: only the admin (already behind AdminAuth) can
// write this text, but a sanitize pass costs little and removes an entire
// class of "what if an admin account is compromised" worry.
const ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "br", "hr",
  "strong", "em", "b", "i", "s", "del",
  "ul", "ol", "li",
  "blockquote", "pre", "code",
  "a", "img",
];

const ALLOWED_ATTRIBUTES = {
  a: ["href", "title", "target", "rel"],
  img: ["src", "alt", "title"],
};

export function renderMarkdown(markdown) {
  const html = marked.parse(markdown || "", { async: false });
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTRIBUTES,
    // Only allow images/links over http(s) and relative paths — blocks
    // "javascript:" and "data:" URLs hiding in admin-pasted Markdown.
    allowedSchemes: ["http", "https"],
  });
}
```

- [ ] **Step 5: Run the test to confirm it passes**

```bash
node --test tests/markdown.test.mjs
```
Expected: all 6 tests PASS.

- [ ] **Step 6: Run the full site test suite**

```bash
npm test
```
Expected: every existing test plus the 6 new ones pass (the pre-Phase-2 baseline was 22 passing, 0 failing — this task
should bring the total to 28 passing, 0 failing).

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json app/markdown.js tests/markdown.test.mjs
git commit -m "feat(blog): markdown-to-sanitized-HTML renderer for post bodies

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 2: Blog strings in all 7 `messages/*.json` files

**Files:**
- Modify: `messages/az.json`, `messages/en.json`, `messages/ru.json`, `messages/uk.json`, `messages/es.json`,
  `messages/pl.json`, `messages/fr.json`
- Modify: `app/components/Navbar.jsx` (add the `blog` nav item)
- Modify: `app/components/SiteShell.jsx` (pass the new `nav.blog` string through, if needed — check first: `nav` is
  already passed as a whole object via `messages.nav`, so no change is likely needed here; verify with
  `grep -n "messages.nav" app/components/SiteShell.jsx` before assuming this file needs editing)

**Interfaces:**
- Consumes: nothing — this task only adds translated strings and a nav link.
- Produces: a `messages.<locale>.blog` object with these exact keys (every later task that needs site text references
  these names): `breadcrumb`, `eyebrow`, `title`, `description`, `allCategories`, `allSubcategories`, `empty`,
  `readMore`, `publishedOn` (a `{date}` placeholder), `byAuthor` (a `{name}` placeholder), `backToBlog`. Also adds
  `"blog": "Bloq"` (and its translations) to each file's existing `nav` object.

- [ ] **Step 1: Add the `nav.blog` key to every message file**

Each `messages/<locale>.json` has a top-level `"nav"` object (see `app/components/Navbar.jsx`'s `NAV_ITEMS`, which
reads `messages[item.key]` for `home`, `magaza`, `xidmet`, `itHeller`, `sarj`, plus `elaqe`/`menu` used elsewhere —
confirm the exact current key set with `grep -n '"nav"' -A10 messages/az.json` before editing, since it is a flat
object of `{home, magaza, xidmet, itHeller, sarj, elaqe, menu}`, not nested). Add a `"blog"` key to that same flat
object in all 7 files:

| locale | value |
| --- | --- |
| az | `"Bloq"` |
| en | `"Blog"` |
| ru | `"Блог"` |
| uk | `"Блог"` |
| es | `"Blog"` |
| pl | `"Blog"` |
| fr | `"Blog"` |

- [ ] **Step 2: Add the `blog` section to every message file**

Add a new top-level `"blog"` object to each of the 7 files (place it anywhere at the top level, e.g. right after the
existing `"magaza"` section, matching the file's existing indentation style):

`messages/az.json`:
```json
"blog": {
  "breadcrumb": "Bloq",
  "eyebrow": "BLOQ",
  "title": "Tesla Bloqu",
  "description": "Tesla avtomobilləri haqqında baxım, təmir, rəqəmsal yeniləmələr və xəbərlər.",
  "allCategories": "Hamısı",
  "allSubcategories": "Hamısı",
  "empty": "Hələ məqalə yoxdur.",
  "readMore": "Davamını oxu",
  "publishedOn": "{date} tarixində dərc olunub",
  "byAuthor": "Müəllif: {name}",
  "backToBlog": "Bloqa qayıt"
}
```

`messages/en.json`:
```json
"blog": {
  "breadcrumb": "Blog",
  "eyebrow": "BLOG",
  "title": "Tesla Blog",
  "description": "Maintenance, repair, digital upgrades and news about Tesla vehicles.",
  "allCategories": "All",
  "allSubcategories": "All",
  "empty": "No articles yet.",
  "readMore": "Read more",
  "publishedOn": "Published on {date}",
  "byAuthor": "By {name}",
  "backToBlog": "Back to blog"
}
```

`messages/ru.json`:
```json
"blog": {
  "breadcrumb": "Блог",
  "eyebrow": "БЛОГ",
  "title": "Блог о Tesla",
  "description": "Обслуживание, ремонт, цифровые обновления и новости об автомобилях Tesla.",
  "allCategories": "Все",
  "allSubcategories": "Все",
  "empty": "Пока нет статей.",
  "readMore": "Читать далее",
  "publishedOn": "Опубликовано {date}",
  "byAuthor": "Автор: {name}",
  "backToBlog": "Назад к блогу"
}
```

`messages/uk.json`:
```json
"blog": {
  "breadcrumb": "Блог",
  "eyebrow": "БЛОГ",
  "title": "Блог про Tesla",
  "description": "Обслуговування, ремонт, цифрові оновлення та новини про автомобілі Tesla.",
  "allCategories": "Усі",
  "allSubcategories": "Усі",
  "empty": "Поки немає статей.",
  "readMore": "Читати далі",
  "publishedOn": "Опубліковано {date}",
  "byAuthor": "Автор: {name}",
  "backToBlog": "Назад до блогу"
}
```

`messages/es.json`:
```json
"blog": {
  "breadcrumb": "Blog",
  "eyebrow": "BLOG",
  "title": "Blog de Tesla",
  "description": "Mantenimiento, reparación, actualizaciones digitales y noticias sobre los vehículos Tesla.",
  "allCategories": "Todas",
  "allSubcategories": "Todas",
  "empty": "Todavía no hay artículos.",
  "readMore": "Leer más",
  "publishedOn": "Publicado el {date}",
  "byAuthor": "Por {name}",
  "backToBlog": "Volver al blog"
}
```

`messages/pl.json`:
```json
"blog": {
  "breadcrumb": "Blog",
  "eyebrow": "BLOG",
  "title": "Blog Tesla",
  "description": "Konserwacja, naprawy, aktualizacje cyfrowe i wiadomości o samochodach Tesla.",
  "allCategories": "Wszystkie",
  "allSubcategories": "Wszystkie",
  "empty": "Jeszcze nie ma artykułów.",
  "readMore": "Czytaj dalej",
  "publishedOn": "Opublikowano {date}",
  "byAuthor": "Autor: {name}",
  "backToBlog": "Powrót do bloga"
}
```

`messages/fr.json`:
```json
"blog": {
  "breadcrumb": "Blog",
  "eyebrow": "BLOG",
  "title": "Blog Tesla",
  "description": "Entretien, réparation, mises à niveau numériques et actualités sur les véhicules Tesla.",
  "allCategories": "Toutes",
  "allSubcategories": "Toutes",
  "empty": "Pas encore d'articles.",
  "readMore": "Lire la suite",
  "publishedOn": "Publié le {date}",
  "byAuthor": "Par {name}",
  "backToBlog": "Retour au blog"
}
```

- [ ] **Step 3: Verify message-file parity**

```bash
node scripts/messages-check.mjs
```
Expected: no output (success) — if it reports a missing/extra key, fix the mismatched file and re-run.

- [ ] **Step 4: Add "Bloq" to the navbar**

Open `app/components/Navbar.jsx`. Find the `NAV_ITEMS` array:

```javascript
const NAV_ITEMS = [
  { href: "/", key: "home" },
  { href: "/magaza", key: "magaza" },
  { href: "/xidmet", key: "xidmet" },
  { href: "/it-heller", key: "itHeller" },
  { href: "/sarj-menteqeleri", key: "sarj" },
];
```

Add the blog entry right after `/magaza` (per the design spec's "inserted after Online Mağaza"):

```javascript
const NAV_ITEMS = [
  { href: "/", key: "home" },
  { href: "/magaza", key: "magaza" },
  { href: "/blog", key: "blog" },
  { href: "/xidmet", key: "xidmet" },
  { href: "/it-heller", key: "itHeller" },
  { href: "/sarj-menteqeleri", key: "sarj" },
];
```

This works unchanged because `Navbar` already reads `messages[item.key]` for every item, and `SiteShell.jsx` already
passes `messages.nav` (the whole flat object) as `Navbar`'s `messages` prop — `messages.nav.blog` exists now that
Step 1 added it. Confirm this by reading `app/components/SiteShell.jsx`'s `<Navbar messages={{ ...messages.nav, ... }}>`
line; if the nav prop is built differently than described here, adjust this step to match reality rather than
guessing.

- [ ] **Step 5: Verify the build**

```bash
npm run build
```
Expected: succeeds (this also re-runs `messages-check.mjs` via `prebuild`); the build output lists no `/blog` route
yet (Task 3 creates it) — that's expected at this point.

- [ ] **Step 6: Commit**

```bash
git add messages/*.json app/components/Navbar.jsx
git commit -m "feat(blog): add blog strings to all 7 languages and a navbar link

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 3: Blog list page with the two-level category/subcategory filter

**Files:**
- Create: `app/[locale]/blog/page.js`
- Create: `app/[locale]/blog/page.module.css`
- Create: `app/[locale]/blog/BlogFilters.jsx`
- Create: `app/[locale]/blog/BlogFilters.module.css`

**Interfaces:**
- Consumes: `localePath`, `DEFAULT_LOCALE` from `../../locales` (two directories up from `app/[locale]/blog/`, same
  relative depth `app/[locale]/magaza/page.js` uses); `getMessages` from `../../i18n/messages`; `pageMetadata` from
  `../../i18n/metadata`; `Breadcrumb` and `PageHero` from `../../components/Breadcrumb` and `../../components/PageHero`
  (same components `app/[locale]/magaza/page.js` uses — read that file first with
  `cat "app/[locale]/magaza/page.js"` to copy its exact import paths and prop shapes, since this task's page mirrors
  its structure closely); `BACKEND_URL` env var pattern (`process.env.BACKEND_URL || "https://myteslahubs.com"`).
- Produces: the `/blog` and `/<locale>/blog` routes; `BlogFilters` is consumed only by this page (not exported for
  reuse elsewhere), rendered as `<BlogFilters locale={locale} categories={categories} active={{category, subcategory}} messages={t} />`
  where `categories` is the raw array from `GET /api/blog/categories?lang=` (each with its own `subcategories` array,
  per Phase 1's `blogCategoryResponse` shape: `{id, slug, name, subcategories: [{id, slug, name}, ...]}`).

- [ ] **Step 1: Write `app/[locale]/blog/page.js`**

```javascript
import Breadcrumb from "../../components/Breadcrumb";
import PageHero from "../../components/PageHero";
import BlogFilters from "./BlogFilters";
import { DEFAULT_LOCALE, localePath } from "../../locales";
import { getMessages } from "../../i18n/messages";
import { pageMetadata } from "../../i18n/metadata";
import styles from "./page.module.css";

const BACKEND_URL = process.env.BACKEND_URL || "https://myteslahubs.com";

// Blog posts and categories live in the backend (see backend/blog.go), same
// as the store's products — revalidate keeps the page fresh after an admin
// edit without hitting the backend on every single request.
export const revalidate = 60;

async function getCategories(locale) {
  const query = locale === DEFAULT_LOCALE ? "" : `?lang=${locale}`;
  const response = await fetch(`${BACKEND_URL}/api/blog/categories${query}`, { next: { revalidate: 60 } });
  if (!response.ok) return [];
  return response.json();
}

async function getPosts(locale, categoryId, subcategoryId) {
  const params = new URLSearchParams();
  if (locale !== DEFAULT_LOCALE) params.set("lang", locale);
  if (categoryId) params.set("categoryId", String(categoryId));
  if (subcategoryId) params.set("subcategoryId", String(subcategoryId));
  const query = params.toString();
  const response = await fetch(`${BACKEND_URL}/api/blog/posts${query ? `?${query}` : ""}`, { next: { revalidate: 60 } });
  if (!response.ok) return [];
  return response.json();
}

export async function generateMetadata({ params }) {
  const { locale } = await params;
  const t = getMessages(locale).blog;
  return pageMetadata(locale, "/blog", { title: t.breadcrumb, description: t.description });
}

export default async function BlogPage({ params, searchParams }) {
  const { locale } = await params;
  const { category: categorySlug, subcategory: subcategorySlug } = await searchParams;
  const messages = getMessages(locale);
  const t = messages.blog;

  const categories = await getCategories(locale);
  const activeCategory = categories.find((c) => c.slug === categorySlug);
  const activeSubcategory = activeCategory?.subcategories?.find((sc) => sc.slug === subcategorySlug);
  const posts = await getPosts(locale, activeCategory?.id, activeSubcategory?.id);

  return (
    <>
      <Breadcrumb
        items={[{ href: localePath(locale, "/"), label: messages.nav.home }, { label: t.breadcrumb }]}
      />
      <PageHero eyebrow={t.eyebrow} title={t.title} description={t.description} />
      <div className={styles.content}>
        <BlogFilters
          locale={locale}
          categories={categories}
          activeCategorySlug={categorySlug}
          activeSubcategorySlug={subcategorySlug}
          messages={t}
        />
        {posts.length === 0 && <p className={styles.empty}>{t.empty}</p>}
        <div className={styles.grid}>
          {posts.map((post) => (
            <a key={post.id} className={styles.card} href={`${localePath(locale, "/blog")}/${post.slug}`}>
              {post.coverImageUrl ? (
                <img className={styles.cardImage} src={post.coverImageUrl} alt={post.title} />
              ) : (
                <div className={styles.cardImagePlaceholder} />
              )}
              <div className={styles.cardBody}>
                <h3>{post.title}</h3>
                {post.excerpt && <p className={styles.cardExcerpt}>{post.excerpt}</p>}
                <span className={styles.cardReadMore}>{t.readMore} →</span>
              </div>
            </a>
          ))}
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 2: Write `app/[locale]/blog/BlogFilters.jsx`**

```javascript
"use client";

import { useRouter } from "next/navigation";
import { localePath } from "../../locales";
import styles from "./BlogFilters.module.css";

// Two-level chip filter: a category row, and (only once a category is
// active) that category's subcategory row. Clicking a chip navigates to a
// new ?category=/&subcategory= URL — the server component re-fetches and
// re-renders, matching /magaza's existing filter-through-navigation pattern
// (no client-side post list is kept here).
export default function BlogFilters({ locale, categories, activeCategorySlug, activeSubcategorySlug, messages: t }) {
  const router = useRouter();
  const activeCategory = categories.find((c) => c.slug === activeCategorySlug);

  function go(categorySlug, subcategorySlug) {
    const base = localePath(locale, "/blog");
    const params = new URLSearchParams();
    if (categorySlug) params.set("category", categorySlug);
    if (subcategorySlug) params.set("subcategory", subcategorySlug);
    const query = params.toString();
    router.push(query ? `${base}?${query}` : base);
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.row}>
        <button
          type="button"
          className={!activeCategorySlug ? `${styles.chip} ${styles.chipActive}` : styles.chip}
          onClick={() => go(null, null)}
        >
          {t.allCategories}
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            className={c.slug === activeCategorySlug ? `${styles.chip} ${styles.chipActive}` : styles.chip}
            onClick={() => go(c.slug, null)}
          >
            {c.name}
          </button>
        ))}
      </div>
      {activeCategory && activeCategory.subcategories?.length > 0 && (
        <div className={styles.row}>
          <button
            type="button"
            className={!activeSubcategorySlug ? `${styles.chip} ${styles.chipActive}` : styles.chip}
            onClick={() => go(activeCategorySlug, null)}
          >
            {t.allSubcategories}
          </button>
          {activeCategory.subcategories.map((sc) => (
            <button
              key={sc.id}
              type="button"
              className={sc.slug === activeSubcategorySlug ? `${styles.chip} ${styles.chipActive}` : styles.chip}
              onClick={() => go(activeCategorySlug, sc.slug)}
            >
              {sc.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Write the CSS modules**

`app/[locale]/blog/BlogFilters.module.css` (copy `/magaza`'s `FilterChips.module.css` verbatim as a starting point,
then add the second-row spacing):

```css
.wrap {
  margin-bottom: 36px;
}

.row {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
}

.row + .row {
  margin-top: 12px;
}

.chip {
  font-size: .85rem;
  font-weight: 600;
  padding: 9px 18px;
  border-radius: 20px;
  border: 1px solid var(--line);
  color: var(--ink);
  cursor: pointer;
  background: #fff;
  font-family: inherit;
  line-height: normal;
  -webkit-appearance: none;
  appearance: none;
}

.chipActive {
  background: var(--ink);
  color: #fff;
  border-color: var(--ink);
}
```

`app/[locale]/blog/page.module.css` (copy the overall shape of `app/[locale]/magaza/page.module.css`'s `.content`,
`.shopGrid`/card styles — read that file first — and adapt class names to the ones used in Task 3 Step 1's JSX):

```css
.content {
  max-width: 1100px;
  margin: 0 auto;
  padding: 0 24px 64px;
}

.empty {
  text-align: center;
  color: var(--muted);
  padding: 40px 0;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 24px;
}

.card {
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  overflow: hidden;
  background: var(--bg-soft);
  text-decoration: none;
  color: inherit;
}

.cardImage {
  width: 100%;
  height: 180px;
  object-fit: cover;
}

.cardImagePlaceholder {
  width: 100%;
  height: 180px;
  background: linear-gradient(135deg, #5b6270, #0f1115);
}

.cardBody {
  padding: 18px 20px 20px;
}

.cardBody h3 {
  margin: 0 0 8px;
  font-size: 1.05rem;
}

.cardExcerpt {
  margin: 0 0 12px;
  font-size: .9rem;
  color: var(--muted);
}

.cardReadMore {
  font-size: .85rem;
  font-weight: 600;
  color: var(--red);
}
```

If `var(--red)` or `var(--bg-soft)` are not the actual token names in this codebase's `globals.css`, run
`grep -n '\-\-red\|\-\-bg-soft\|\-\-muted\|\-\-ink\|\-\-line' app/globals.css` first and use whatever names that
search turns up instead — don't invent new CSS custom properties when the file already defines equivalents.

- [ ] **Step 4: Build and manually verify the route exists**

```bash
npm run build 2>&1 | grep -E "blog|error" -i
```
Expected: the build output's route list includes `/blog` (and its per-language variants via `generateStaticParams`
inherited from the `[locale]` segment) with no error lines. If `BACKEND_URL` isn't reachable during the build (no
local backend running), the page still builds because `getCategories`/`getPosts` catch a non-OK response and return
`[]` — confirm there is no uncaught fetch rejection by checking the build log has no stack trace mentioning
`blog/page.js`.

- [ ] **Step 5: Lint**

```bash
npm run lint
```
Expected: 0 errors in the 4 new files (pre-existing warnings in unrelated files are fine).

- [ ] **Step 6: Commit**

```bash
git add "app/[locale]/blog/page.js" "app/[locale]/blog/page.module.css" "app/[locale]/blog/BlogFilters.jsx" "app/[locale]/blog/BlogFilters.module.css"
git commit -m "feat(blog): list page with two-level category/subcategory filter

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 4: Article detail page

**Files:**
- Create: `app/[locale]/blog/[slug]/page.js`
- Create: `app/[locale]/blog/[slug]/page.module.css`

**Interfaces:**
- Consumes: `renderMarkdown` from `../../../markdown` (Task 1); `localePath` from `../../../locales`; `getMessages`
  from `../../../i18n/messages`; `pageMetadata` from `../../../i18n/metadata`; the `GET /api/blog/posts/{slug}?lang=`
  endpoint, response shape `{id, slug, categoryId, subcategoryId, coverImageUrl, isPublished, publishedAt, authorName,
  sortOrder, title, excerpt, bodyMarkdown}` (Phase 1's `blogPostDetail`).
- Produces: the `/blog/{slug}` route; nothing consumed by a later task in this plan (this is the last page).

- [ ] **Step 1: Write `app/[locale]/blog/[slug]/page.js`**

```javascript
import { notFound } from "next/navigation";
import Link from "next/link";
import Breadcrumb from "../../../components/Breadcrumb";
import { renderMarkdown } from "../../../markdown";
import { DEFAULT_LOCALE, localePath } from "../../../locales";
import { getMessages } from "../../../i18n/messages";
import { pageMetadata } from "../../../i18n/metadata";
import { format } from "../../../i18n/format";
import styles from "./page.module.css";

const BACKEND_URL = process.env.BACKEND_URL || "https://myteslahubs.com";

async function getPost(locale, slug) {
  const query = locale === DEFAULT_LOCALE ? "" : `?lang=${locale}`;
  const response = await fetch(`${BACKEND_URL}/api/blog/posts/${encodeURIComponent(slug)}${query}`, {
    next: { revalidate: 60 },
  });
  if (!response.ok) return null;
  return response.json();
}

export async function generateMetadata({ params }) {
  const { locale, slug } = await params;
  const post = await getPost(locale, slug);
  if (!post) return {};
  return pageMetadata(locale, `/blog/${slug}`, { title: post.title, description: post.excerpt });
}

export default async function BlogPostPage({ params }) {
  const { locale, slug } = await params;
  const messages = getMessages(locale);
  const t = messages.blog;
  const post = await getPost(locale, slug);

  if (!post) notFound();

  const publishedDate = post.publishedAt
    ? new Date(post.publishedAt).toLocaleDateString(locale === "az" ? "az-AZ" : locale)
    : null;

  return (
    <>
      <Breadcrumb
        items={[
          { href: localePath(locale, "/"), label: messages.nav.home },
          { href: localePath(locale, "/blog"), label: t.breadcrumb },
          { label: post.title },
        ]}
      />
      <article className={styles.article}>
        {post.coverImageUrl && <img className={styles.cover} src={post.coverImageUrl} alt={post.title} />}
        <h1>{post.title}</h1>
        <div className={styles.meta}>
          {post.authorName && <span>{format(t.byAuthor, { name: post.authorName })}</span>}
          {publishedDate && <span>{format(t.publishedOn, { date: publishedDate })}</span>}
        </div>
        <div className={styles.body} dangerouslySetInnerHTML={{ __html: renderMarkdown(post.bodyMarkdown) }} />
        <Link className={styles.back} href={localePath(locale, "/blog")}>
          ← {t.backToBlog}
        </Link>
      </article>
    </>
  );
}
```

- [ ] **Step 2: Write `app/[locale]/blog/[slug]/page.module.css`**

```css
.article {
  max-width: 760px;
  margin: 0 auto;
  padding: 0 24px 64px;
}

.cover {
  width: 100%;
  max-height: 420px;
  object-fit: cover;
  border-radius: 12px;
  margin-bottom: 24px;
}

.article h1 {
  margin: 0 0 12px;
}

.meta {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  color: var(--muted);
  font-size: .85rem;
  margin-bottom: 28px;
}

.body {
  line-height: 1.7;
}

.body img {
  max-width: 100%;
  border-radius: 8px;
}

.back {
  display: inline-block;
  margin-top: 32px;
  font-weight: 600;
  color: var(--red);
  text-decoration: none;
}
```

As in Task 3, verify `var(--muted)` and `var(--red)` match `app/globals.css`'s real token names before relying on them.

- [ ] **Step 3: Build**

```bash
npm run build 2>&1 | tail -30
```
Expected: no errors. The `/blog/[slug]` route is dynamic (not statically generated, since posts are backend data with
no `generateStaticParams` here) — confirm the build output marks it `ƒ` (dynamic/on-demand) rather than erroring; this
matches how `app/[locale]/hesab/sifaris/page.js` (also reads `searchParams`/backend data per-request) is built in this
codebase.

- [ ] **Step 4: Lint**

```bash
npm run lint
```
Expected: 0 errors in the 2 new files.

- [ ] **Step 5: Run the full test suite one more time**

```bash
npm test
```
Expected: all tests pass (same count as the end of Task 1 — this task adds no new `node --test` files).

- [ ] **Step 6: Commit**

```bash
git add "app/[locale]/blog/[slug]/page.js" "app/[locale]/blog/[slug]/page.module.css"
git commit -m "feat(blog): article detail page with rendered Markdown body

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 5: Manual verification against a running backend, and docs

**Files:**
- Modify: `docs/features.md`
- Modify: `docs/i18n.md` (the "Sections of the files" list)

**Interfaces:**
- Consumes: nothing new.
- Produces: nothing consumed by a later task — this is the last task of Phase 1's site work.

- [ ] **Step 1: Start a local backend and the site against it, create a test post via curl**

This mirrors how earlier phases in this project were manually verified (see `docs/getting-started.md`'s "Trying
customer accounts locally" section for the general local-rig pattern: a throwaway Postgres + the Go backend + the
site, all pointed at each other instead of production).

```bash
cd backend && cp .env.example .env   # fill in a local DATABASE_URL per .env.example's instructions
go run . &
cd .. && BACKEND_URL=http://127.0.0.1:8099 npm run dev &
```

Then, with the backend's admin auth satisfied however local testing already does it in this project (see
`scripts/test-backend.sh`'s fake-identity approach, or use a real admin token if `ADMIN_USER_ID`/identity-service are
configured locally):

```bash
curl -s -X POST http://127.0.0.1:8099/api/blog/categories -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" -d '{"slug":"maintenance"}'
# -> note the returned "id"
curl -s -X PUT http://127.0.0.1:8099/api/blog/categories/<id>/translations/az \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"name":"Baxım"}'
curl -s -X POST http://127.0.0.1:8099/api/blog/subcategories -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" -d '{"categoryId":<id>,"slug":"oil-filter"}'
# -> note the returned subcategory "id"
curl -s -X PUT http://127.0.0.1:8099/api/blog/subcategories/<subId>/translations/az \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"name":"Yağ və filtr"}'
curl -s -X POST http://127.0.0.1:8099/api/blog/posts -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"slug":"test-post","categoryId":<id>,"subcategoryId":<subId>,"authorName":"Test"}'
# -> note the returned post "id"
curl -s -X PUT http://127.0.0.1:8099/api/blog/posts/<postId>/translations/az \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"title":"Test məqaləsi","excerpt":"Qısa təsvir","bodyMarkdown":"# Başlıq\n\nBu bir **test** məqaləsidir."}'
curl -s -X PUT http://127.0.0.1:8099/api/blog/posts/<postId> -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" -d '{"isPublished":true}'
```

- [ ] **Step 2: Open the pages in a browser and verify visually**

Visit `http://localhost:3000/blog` — expect to see the test post's card with its title and excerpt, and a "Baxım"
category chip. Click the category chip, expect a "Yağ və filtr" subcategory chip to appear. Click the post card,
expect `http://localhost:3000/blog/test-post` to show the rendered heading and bold text, the author, and a working
"back to blog" link.

- [ ] **Step 3: Update `docs/features.md`**

Find a sensible insertion point (e.g. after the "Online store" section — check with
`grep -n "^## " docs/features.md`) and add:

```markdown
## Blog

A public `/blog` section of Tesla-related articles. The admin creates categories and subcategories (each with its own
per-language name) and writes posts in Markdown, one translation per language, from the phone app (mobile-admin —
see the Mobile admin section). A post is visible on the site only once it is published **and** has a translation for
the visitor's language; otherwise it is simply absent, the same rule the store uses for untranslated products. The
list page (`/blog`) filters by category, then by that category's subcategories, with chip rows like the store's
category filter. The article page renders the post's Markdown body to HTML, sanitized before being displayed.
```

- [ ] **Step 4: Update `docs/i18n.md`**

Find the line listing message-file sections (`grep -n "Sections of the files" docs/i18n.md`) and add `blog` to the
list, e.g. changing:

```
Sections of the files: `meta`, `nav`, `common`, `home`, `magaza`, `xidmet`, `itHeller`, `sarj` (with `xerite`), `elaqe` (with `form`), `layiheler`, `account`, `cart`.
```

to:

```
Sections of the files: `meta`, `nav`, `common`, `home`, `magaza`, `blog`, `xidmet`, `itHeller`, `sarj` (with `xerite`), `elaqe` (with `form`), `layiheler`, `account`, `cart`.
```

(Read the actual current line first with the grep above — the exact section list may have changed since this plan was
written; add `blog` to whatever the real current list is, in the position that matches where it was inserted in
`messages/az.json` in Task 2.)

- [ ] **Step 5: Final full verification**

```bash
npm test
npm run lint
npm run build
```
Expected: all three succeed with no errors.

- [ ] **Step 6: Commit**

```bash
git add docs/features.md docs/i18n.md
git commit -m "docs: document the public blog section and its message-file entries

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

- [ ] **Step 7: Stop and report to the user**

This plan covers Phase 2 (site) only. Do not merge to `main`, deploy, or push without the user's explicit go-ahead
(this project's standing workflow: the user says "deploy"/"yes" before any merge/deploy/push). Report what was built,
and ask whether to proceed with Phase 3 (mobile admin: a Bloq tab for categories/subcategories and the post editor) or
merge/deploy Phases 1+2 together first (Phase 1's backend plan ended the same way and is sitting unmerged-to-deployed
pending this same decision, per the user's "mərhələ-mərhələ" workflow seen earlier in this project).
