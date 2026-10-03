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
| Categories | A fixed list in code (not admin-editable), the admin only picks category + subcategory when writing a post |
| Post text | Markdown (title, bold, lists, images) written in mobile-admin; the site renders it to HTML |
| Languages | Per-post translations, one row per language, same model as product translations: a post with no translation for a language does not appear in that language |
| Publishing | A post has a published/draft flag; only published posts (with a translation for the requested language) are public |

## 3. Categories (fixed in code)

| Category (az) | key | Subcategories (az) | keys |
| --- | --- | --- | --- |
| Baxım və Qulluq | `maintenance` | Yağ və filtr, Qış/yay hazırlığı, Akkumulyator qulluğu | `oil-filter`, `seasonal-prep`, `battery-care` |
| Təmir və Diaqnostika | `repair` | Xəta kodları, Elektronika, Mexaniki nasazlıq | `error-codes`, `electronics`, `mechanical` |
| Rəqəmsal Yeniləmələr | `digital-upgrades` | Güc yeniləmələri, Proqram təminatı, Autopilot/FSD | `power`, `software`, `autopilot` |
| Alış-Veriş Bələdçisi | `buying-guide` | Model müqayisəsi, İkinci əl alış, Maliyyələşdirmə | `model-comparison`, `used-buying`, `financing` |
| Xəbərlər və Trendlər | `news` | Tesla dünyası, Bazar analizi | `tesla-world`, `market-analysis` |

Category and subcategory **names** (the labels above) are translated in `messages/*.json` (`blog.categories.<key>`,
`blog.subcategories.<key>`), since they are fixed UI text, not admin-entered content. The admin picks a subcategory
that belongs to the chosen category; the pairing above is enforced both in the phone app's picker and on the server.

## 4. Data model

New migrations after `0027`:

- `0028_blog_posts`: `blog_posts(id, slug TEXT UNIQUE NOT NULL, category TEXT NOT NULL, subcategory TEXT NOT NULL,
  cover_image_url TEXT, is_published BOOLEAN NOT NULL DEFAULT FALSE, published_at TIMESTAMPTZ, author_name TEXT,
  sort_order INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`.
- `0029_blog_post_translations`: `blog_post_translations(id, post_id INT NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
  locale TEXT NOT NULL, title TEXT NOT NULL, excerpt TEXT NOT NULL, body_markdown TEXT NOT NULL,
  UNIQUE(post_id, locale))`.

A post is visible to the public exactly when `is_published` is true **and** it has a translation row for the requested
locale with non-empty `title` and `body_markdown` — mirroring how `product_translations` gates product visibility.

## 5. API

All under `/api/blog/`, in `backend/blog.go`, reusing the existing `AdminAuth`:

- `GET /api/blog/posts?lang=xx&category=&subcategory=` — public: published posts with a translation for `lang`
  (default `az`), newest first (`published_at` desc), optionally filtered by category/subcategory. With a valid admin
  token, unpublished posts are included too (for the phone app's list) and every post gets its `translatedLocales`
  (coverage dots, like products).
- `GET /api/blog/posts/{slug}?lang=xx` — one post's full translated content; 404 if unpublished+not-admin or missing
  the language.
- `POST /api/blog/posts` (admin) — `{slug, category, subcategory, coverImageUrl, authorName}`; validates the
  category/subcategory pairing from the fixed table; slug must be unique, lowercase `[a-z0-9-]`, 3–80 chars.
- `PUT /api/blog/posts/{id}` (admin) — partial update of the post-level fields above plus `isPublished` (setting it
  true for the first time stamps `publishedAt`) and `sortOrder`.
- `DELETE /api/blog/posts/{id}` (admin).
- `PUT /api/blog/posts/{id}/translations/{locale}` (admin) — body `{title, excerpt, bodyMarkdown}`; empty `title`
  deletes that language's translation (same convention as product translations).

## 6. Site

- `app/[locale]/blog/page.js` — list page: category filter chips (reusing the `FilterChips` pattern from `/magaza`),
  cards with cover image, title, excerpt, category/subcategory badge, newest first.
  Static with `revalidate`, same caching approach as `/magaza`.
- `app/[locale]/blog/[slug]/page.js` — full article: cover image, title, author/date, rendered markdown body, a
  "back to blog" link. `generateMetadata` for SEO (title/description from the post).
  Markdown → HTML via a small dependency (e.g. `marked`) rendered server-side; output is sanitized (`sanitize-html` or
  equivalent) before being set as HTML, since the content is admin-authored but defense in depth costs little.
- Navbar gets a **Bloq** link (`nav.blog`), inserted after "Online Mağaza".
- A post with no translation for the current language is simply absent from that language's list (same rule as
  products); the article page 404s for an untranslated slug+language pair.
- All new site strings (empty state, category/subcategory names, "published on", "by", "back to blog", etc.) added to
  all 7 `messages/*.json` files, parity-checked as usual.

## 7. Mobile admin

- New **Bloq** tab (alongside Sifarişlər / Məhsullar / Kargo).
- Post list: title (base/az translation or slug), category/subcategory, published/draft badge, translation-coverage
  dots (reusing `LocaleTabs`' dot pattern), tap to edit, "+ Yeni məqalə".
- Editor: slug (locked after first save), category picker → subcategory picker (filtered to the chosen category),
  cover image (existing image-upload flow), author name, publish/unpublish toggle, then language tabs
  (`LocaleTabs`/`TranslationEditor` pattern) each with title, excerpt, and a multiline markdown body field.
- Delete with confirmation (same pattern as product force-delete).

## 8. Testing

Backend integration tests (`blog_test.go`, new file, using the existing `newTestEnv` harness): category/subcategory
pairing validation, slug uniqueness and format, admin-only writes, public list excludes unpublished and
untranslated-for-`lang` posts, translation delete-on-empty-title, `translatedLocales` reporting for the admin,
`GET /posts/{slug}` 404 rules. Site: markdown-to-HTML rendering is a pure function, covered by a `node --test` unit
test (`tests/blog.test.mjs`) for heading/bold/list/image/sanitization cases.

## 9. Phases (each deployed separately)

1. **Backend:** migrations, `blog.go` (CRUD + translations + public list/detail), category/subcategory table, tests.
2. **Site:** `/blog` list, `/blog/[slug]` article, navbar link, markdown rendering, 7-language strings.
3. **Mobile admin:** Bloq tab (list + editor + translations + publish toggle), Release build.

## 10. Out of scope

Comments, likes/reactions, author accounts beyond a free-text name, RSS feed, related-posts, search, scheduling future
publish dates beyond the manual publish toggle, admin-editable category list.
