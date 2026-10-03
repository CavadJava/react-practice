# MyTeslaHubs — Blog (Design)

Date: 2026-10-03
Repo affected: `myteslahubs-web` (site + Go backend + mobile-admin).

## 1. Goal

A blog of Tesla-related articles under category/subcategory, built inside the existing project so it can be split into
its own service later without rewriting its core logic.

## 2. Decisions

| Topic | Decision |
| --- | --- |
| Where it lives | Inside the existing Go backend (`myteslahubs-backend`), in its own files (`blog.go`, its own migrations), under its own `/api/blog/*` prefix and its own tables (`blog_posts`, `blog_post_translations`) — not mixed with product/order code, so moving it to a separate service later is a matter of lifting these files and tables out |
| Who writes | Admin only, from the phone app (mobile-admin), a new **Bloq** tab — same pattern as product translations |
| Categories | Admin-managed, like product categories: the admin creates, edits and deletes categories and subcategories, each with its own per-language name, and assigns one of each to a post |
| Post text | Markdown (title, bold, lists, images) written in mobile-admin; the site renders it to HTML |
| Languages | Per-post translations, one row per language, same model as product translations: a post with no translation for a language does not appear in that language |
| Publishing | A post has a published/draft flag; only published posts (with a translation for the requested language) are public |

## 3. Categories (admin-managed)

Categories and subcategories are admin-created content, not a fixed code list — the same shape as product categories,
but as their own rows so a subcategory can belong to a category and both can carry a slug and per-language names.

- A **category** has a `slug` (used in URLs and filters, e.g. `maintenance`) and a name per language.
- A **subcategory** belongs to exactly one category, has its own `slug` (unique within that category) and a name per
  language.
- The admin creates/edits/deletes both from the phone app's Bloq tab. There is no seeded starter list; the admin's
  first real task after this ships is creating their own categories (e.g. the five discussed in planning: Baxım və
  Qulluq, Təmir və Diaqnostika, Rəqəmsal Yeniləmələr, Alış-Veriş Bələdçisi, Xəbərlər və Trendlər — these are no longer
  hard-coded anywhere, just a suggested starting point for the admin to type in).
- **Missing translation fallback:** if a category/subcategory has no name in the requested language, its Azerbaijani
  (`az`) name is shown instead (admin-facing lists always show every language that exists, with `az` as a readable
  anchor). This fallback applies only to category/subcategory **names** shown in chips/badges — a **post** itself
  still follows the strict per-post-translation rule (section 4): a post absent from a language stays absent there,
  it is never shown through a fallback to another language's post text.
- Deleting a category/subcategory that still has posts attached is refused (400) until the admin reassigns or deletes
  those posts first — same "don't silently orphan data" posture as the rest of the backend.

## 4. Data model

New migrations after `0027`:

- `0028_blog_categories`: `blog_categories(id, slug TEXT UNIQUE NOT NULL, sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now())`.
- `0029_blog_category_translations`: `blog_category_translations(id, category_id INT NOT NULL REFERENCES
  blog_categories(id) ON DELETE CASCADE, locale TEXT NOT NULL, name TEXT NOT NULL, UNIQUE(category_id, locale))`.
- `0030_blog_subcategories`: `blog_subcategories(id, category_id INT NOT NULL REFERENCES blog_categories(id) ON DELETE
  CASCADE, slug TEXT NOT NULL, sort_order INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(category_id, slug))`.
- `0031_blog_subcategory_translations`: `blog_subcategory_translations(id, subcategory_id INT NOT NULL REFERENCES
  blog_subcategories(id) ON DELETE CASCADE, locale TEXT NOT NULL, name TEXT NOT NULL, UNIQUE(subcategory_id, locale))`.
- `0032_blog_posts`: `blog_posts(id, slug TEXT UNIQUE NOT NULL, category_id INT NOT NULL REFERENCES
  blog_categories(id), subcategory_id INT NOT NULL REFERENCES blog_subcategories(id), cover_image_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT FALSE, published_at TIMESTAMPTZ, author_name TEXT,
  sort_order INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`. The server checks
  `subcategory.category_id == category_id` on every write (400 otherwise) — a subcategory cannot be attached to a
  post through the "wrong" category.
- `0033_blog_post_translations`: `blog_post_translations(id, post_id INT NOT NULL REFERENCES blog_posts(id) ON DELETE
  CASCADE, locale TEXT NOT NULL, title TEXT NOT NULL, excerpt TEXT NOT NULL, body_markdown TEXT NOT NULL,
  UNIQUE(post_id, locale))`.

A post is visible to the public exactly when `is_published` is true **and** it has a translation row for the requested
locale with non-empty `title` and `body_markdown` — mirroring how `product_translations` gates product visibility.
Its category/subcategory names use the fallback rule in section 3 regardless of the post's own translation state.

## 5. API

All under `/api/blog/`, in `backend/blog.go`, reusing the existing `AdminAuth`:

Categories and subcategories:
- `GET /api/blog/categories?lang=xx` — public: every category with its name in `lang` (falling back to `az` per
  section 3), each including its subcategories the same way.
- `POST /api/blog/categories` (admin) — `{slug}`; `PUT .../{id}` — `{slug, sortOrder}`; `DELETE .../{id}` — 400 if any
  post still references it.
- `PUT /api/blog/categories/{id}/translations/{locale}` (admin) — body `{name}`; empty `name` deletes that language's
  name (falls back to `az` on read, or to the slug if `az` itself was never set).
- The same four endpoints shaped as `/api/blog/subcategories` (`POST` body includes `categoryId`), plus its own
  `/api/blog/subcategories/{id}/translations/{locale}`.

Posts:
- `GET /api/blog/posts?lang=xx&categoryId=&subcategoryId=` — public: published posts with a translation for `lang`
  (default `az`), newest first (`published_at` desc), optionally filtered by category/subcategory id. With a valid
  admin token, unpublished posts are included too (for the phone app's list) and every post gets its
  `translatedLocales` (coverage dots, like products).
- `GET /api/blog/posts/{slug}?lang=xx` — one post's full translated content; 404 if unpublished+not-admin or missing
  the language.
- `POST /api/blog/posts` (admin) — `{slug, categoryId, subcategoryId, coverImageUrl, authorName}`; checks the
  subcategory belongs to the category (400 otherwise); slug must be unique, lowercase `[a-z0-9-]`, 3–80 chars.
- `PUT /api/blog/posts/{id}` (admin) — partial update of the post-level fields above plus `isPublished` (setting it
  true for the first time stamps `publishedAt`) and `sortOrder`.
- `DELETE /api/blog/posts/{id}` (admin).
- `PUT /api/blog/posts/{id}/translations/{locale}` (admin) — body `{title, excerpt, bodyMarkdown}`; empty `title`
  deletes that language's translation (same convention as product translations).

## 6. Site

**Files:**
- `app/[locale]/blog/page.js` — server component; fetches `GET /api/blog/categories?lang=` and
  `GET /api/blog/posts?lang=&categoryId=&subcategoryId=` (the latter two query params read from `searchParams`), lists
  cards newest first. Static with `revalidate = 60`, same caching approach as `/magaza`.
- `app/[locale]/blog/BlogFilters.jsx` — client component, a **two-level** chip filter: a category chip row (plus an
  "all" chip), and — only once a category is selected — a second row of that category's subcategory chips (plus an
  "all subcategories" chip). Clicking a chip updates the URL's `?category=`/`&subcategory=` (slugs, not ids; the page
  resolves slug → id against the categories response before calling the posts endpoint) and the server component
  re-renders; no client-side post filtering, matching `/magaza`'s existing pattern of filtering through a page
  re-render rather than an in-browser cache.
- `app/[locale]/blog/[slug]/page.js` — full article: cover image, title, author, published date, the rendered
  Markdown body, a "back to blog" link. `generateMetadata` for SEO (title/description from the post's `title`/`excerpt`).
- `app/markdown.js` — a pure function `renderMarkdown(markdown: string): string` using `marked` to parse and
  `sanitize-html` to clean the output before it is ever set as HTML, since the content is admin-authored but defense
  in depth costs little. New dependencies: `marked`, `sanitize-html`.
- `tests/markdown.test.mjs` — `node --test` coverage of `renderMarkdown` for headings, bold, lists, images, and a
  sanitization case (e.g. a raw `<script>` tag in the Markdown source must not survive).

**Behavior:**
- Navbar gets a **Bloq** link (`nav.blog`), inserted after "Online Mağaza".
- A post with no translation for the current language is simply absent from that language's list (same rule as
  products); the article page 404s for an untranslated slug+language pair. Category/subcategory chip and badge text
  comes straight from the API's already-resolved (fallback-applied) `name` — the site does no fallback logic itself.
- All new site strings that are fixed UI text (empty state, "published on", "by", "back to blog", etc.) are added to
  all 7 `messages/*.json` files, parity-checked as usual. Category/subcategory **names** are admin content from the
  API, not message-file entries.

## 7. Mobile admin

- New **Bloq** tab (alongside Sifarişlər / Məhsullar / Kargo), itself with two sub-screens:
  - **Kateqoriyalar**: flat list of categories (az name or slug, subcategory count), tap to expand its subcategories;
    "+ Yeni kateqoriya" / "+ Yeni alt-kateqoriya" create with a slug field, then the same `LocaleTabs`/translation-
    editor pattern as products to name it per language; delete with confirmation (blocked with an explanatory alert
    if posts still use it, matching the API's 400).
  - **Məqalələr** (the default sub-screen): list of posts — title (az translation or slug), category/subcategory
    names, published/draft badge, translation-coverage dots (reusing `LocaleTabs`' dot pattern), tap to edit,
    "+ Yeni məqalə".
- Post editor: slug (locked after first save), category picker → subcategory picker (options filtered to the chosen
  category, refetched from the categories screen's data), cover image (existing image-upload flow), author name,
  publish/unpublish toggle, then language tabs (`LocaleTabs`/`TranslationEditor` pattern) each with title, excerpt,
  and a multiline markdown body field.
- Delete with confirmation (same pattern as product force-delete).

## 8. Testing

Backend integration tests (`blog_test.go`, new file, using the existing `newTestEnv` harness): category/subcategory
CRUD and admin-only writes, subcategory-belongs-to-category validation on both category write and post write, slug
uniqueness and format (post, category, subcategory), delete-blocked-while-referenced for both categories (by
subcategories) and subcategories (by posts), translation delete-on-empty-name/-title, `az`-fallback for a missing
category/subcategory translation, public list excludes unpublished and untranslated-for-`lang` posts,
`translatedLocales` reporting for the admin, `GET /posts/{slug}` 404 rules. Site: markdown-to-HTML rendering is a pure
function, covered by a `node --test` unit test (`tests/blog.test.mjs`) for heading/bold/list/image/sanitization cases.

## 9. Phases (each deployed separately)

1. **Backend:** migrations (categories, subcategories, posts, their translations), `blog.go` (full CRUD + translations
   + public list/detail for categories, subcategories and posts), tests.
2. **Site:** `/blog` list, `/blog/[slug]` article, navbar link, markdown rendering, 7-language strings for fixed UI
   text (category/subcategory names come from the API).
3. **Mobile admin:** Bloq tab (Kateqoriyalar sub-screen + Məqalələr sub-screen with its editor, translations, publish
   toggle), Release build.

## 10. Out of scope

Comments, likes/reactions, author accounts beyond a free-text name, RSS feed, related-posts, search, scheduling future
publish dates beyond the manual publish toggle, reordering categories/subcategories beyond the stored `sortOrder`
(no drag-and-drop UI in this phase — set from the phone app as a number, if needed at all).
