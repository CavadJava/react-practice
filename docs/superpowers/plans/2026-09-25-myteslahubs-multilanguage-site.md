# MyTeslaHubs Multi-language — Plan 2: The English Site

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve myteslahubs.com in English under `/en/...` alongside the unchanged Azerbaijani URLs, with translated site copy, product data from `GET /api/products?lang=en` (untranslated products hidden), and orders that record the page language.

**Architecture:** Every public page moves under `app/[locale]/`, which is also the root layout (so `<html lang>` comes from the route param and pages stay statically prerendered). A `proxy.js` rewrites unprefixed URLs to `/az/...` internally (Azerbaijani URLs do not change) and redirects a visible `/az/...` back to the unprefixed URL. Site copy lives in `messages/az.json` and `messages/en.json`, checked for key/placeholder parity on every build. The admin login/logout routes live in a separate `(admin)` route group with their own root layout. One `LocaleLink` helper adds the language prefix to every internal link.

**Tech Stack:** Next.js 16.3.5 (App Router, `proxy.js`), React 19, `node:test` for the pure-logic tests, Playwright (temporary, outside the repo) for browser checks.

**Spec:** `docs/superpowers/specs/2026-09-25-myteslahubs-multilanguage-design.md` (sections 2, 3, 6 last bullet, 7). Plan 1 (backend + mobile admin) is already live: `?lang=` and the order `locale` field exist.

## Global Constraints

- Supported languages: `["az", "en"]`, defined once in `app/locales.js`; `az` is the default and has **no URL prefix** (`/magaza`); `en` is prefixed (`/en/magaza`).
- `/az` and `/az/...` must not be reachable as a duplicate: they redirect (308) to the unprefixed URL. Unknown first segments (`/xyz`, `/xyz/magaza`) are 404, never a silent Azerbaijani page.
- `/api`, `/_next`, `/admin-login`, `/admin-logout` and any path containing a dot (files) are excluded from the language proxy.
- Pages stay statically prerendered where they are today; nothing may call `headers()` to learn the language. (`/magaza` is dynamic already because of the admin cookie.)
- Language switcher: plain `<a>` links (full page load), preserving the query string and hash.
- Every internal link goes through `LocaleLink` (or `localePath`), never a raw `href="/..."` on a public page.
- Strings with variables use `{name}` placeholders in the message files, never concatenation. Everything user-visible on the public pages comes from `messages/*.json`, including form errors, geolocation messages, alt text and empty states.
- `messages/en.json` must have exactly the same keys and the same `{placeholders}` as `messages/az.json`, and no empty values — enforced by `scripts/messages-check.mjs`, which runs as `prebuild`. Message files contain only strings, arrays and objects (no booleans/numbers).
- A product with no translation is not shown in English (the API already enforces this); `/en/magaza` shows a "products are being prepared" message when the list is empty.
- The order form sends the page language as `locale`; the product snapshot on an order stays what the customer saw.
- Currency (₼/$), the Azerbaijani phone prefixes and the admin-only badge text on `/magaza` do not change.
- No credentials in this repo or in commands written into it.

---

## File Structure

**Create**
- `app/locales.js` — language list + pure helpers (`isLocale`, `localePath`, `stripLocale`, `resolveLocaleRoute`)
- `app/i18n/format.js` — `format("Order for {name}", { name })`
- `app/i18n/messages.js` — `getMessages(locale)` (imports both JSON files)
- `app/i18n/metadata.js` — `SITE_URL`, `pageMetadata(locale, path, { title, description })` (canonical + hreflang)
- `app/components/SiteShell.jsx` — `<html>` / head links / Navbar / Footer, shared by both root layouts
- `app/components/LocaleLink.jsx` — `next/link` that adds the language prefix
- `app/[locale]/layout.js` — root layout for public pages
- `app/(admin)/layout.js` — root layout for admin routes (no language switcher, `noindex`)
- `proxy.js` — language routing
- `messages/az.json`, `messages/en.json`
- `scripts/messages-check.mjs` — parity checker (importable + CLI)
- `tests/locales.test.mjs`, `tests/format.test.mjs`, `tests/messages.test.mjs`

**Move (git mv)**
- `app/page.js`, `app/page.module.css`, `app/magaza/`, `app/xidmet/`, `app/it-heller/`, `app/sarj-menteqeleri/`, `app/elaqe/`, `app/layiheler/`, `app/privacy/` → `app/[locale]/…`
- `app/admin-login/`, `app/admin-logout/` → `app/(admin)/…`

**Delete:** `app/layout.js` (replaced by the two root layouts)

**Modify:** `app/components/Navbar.jsx`, `Breadcrumb.jsx`, `PageHero.jsx`, `WhyUs.jsx`, `ContactForm.jsx`; every moved page; `app/[locale]/magaza/FilterChips.jsx`, `app/[locale]/magaza/page.module.css`; `app/[locale]/sarj-menteqeleri/xerite/ChargingMap.jsx`; `package.json` (`test`, `prebuild`)

---

## Task 1: Pure logic — language list, routing rules, message checker (tests first)

**Files:**
- Create: `app/locales.js`, `app/i18n/format.js`, `scripts/messages-check.mjs`
- Create (tests): `tests/locales.test.mjs`, `tests/format.test.mjs`, `tests/messages.test.mjs`
- Modify: `package.json`

**Interfaces:**
- Produces: `LOCALES`, `DEFAULT_LOCALE`, `isLocale(s)`, `localePath(locale, path)`, `stripLocale(pathname)`, `resolveLocaleRoute(pathname)` → `{action: "next"} | {action: "redirect"|"rewrite", pathname}`; `format(template, values)`; `flatten(value)`, `compareMessages(base, other)` → `string[]`, `checkAll(load?)` → `string[]`.

- [ ] **Step 0: Branch**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git checkout main && git checkout -b feature/multilanguage-site
```

- [ ] **Step 1: Write the failing tests**

Create `tests/locales.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import {
  LOCALES,
  DEFAULT_LOCALE,
  isLocale,
  localePath,
  stripLocale,
  resolveLocaleRoute,
} from "../app/locales.js";

test("language list", () => {
  assert.deepEqual(LOCALES, ["az", "en"]);
  assert.equal(DEFAULT_LOCALE, "az");
  assert.equal(isLocale("en"), true);
  assert.equal(isLocale("ru"), false);
  assert.equal(isLocale("EN"), false);
  assert.equal(isLocale(undefined), false);
});

test("localePath: default language has no prefix, others do", () => {
  assert.equal(localePath("az", "/"), "/");
  assert.equal(localePath("en", "/"), "/en");
  assert.equal(localePath("az", "/magaza"), "/magaza");
  assert.equal(localePath("en", "/magaza"), "/en/magaza");
  assert.equal(localePath("en", "/elaqe?category=order-sarj"), "/en/elaqe?category=order-sarj");
});

test("stripLocale removes a leading language segment only", () => {
  assert.equal(stripLocale("/"), "/");
  assert.equal(stripLocale("/en"), "/");
  assert.equal(stripLocale("/en/magaza"), "/magaza");
  assert.equal(stripLocale("/az/magaza"), "/magaza");
  assert.equal(stripLocale("/magaza"), "/magaza");
  assert.equal(stripLocale("/engine"), "/engine"); // "en" prefix of a longer segment is not a language
});

test("resolveLocaleRoute", () => {
  assert.deepEqual(resolveLocaleRoute("/"), { action: "rewrite", pathname: "/az" });
  assert.deepEqual(resolveLocaleRoute("/magaza"), { action: "rewrite", pathname: "/az/magaza" });
  assert.deepEqual(resolveLocaleRoute("/sarj-menteqeleri/xerite"), {
    action: "rewrite",
    pathname: "/az/sarj-menteqeleri/xerite",
  });
  assert.deepEqual(resolveLocaleRoute("/en"), { action: "next" });
  assert.deepEqual(resolveLocaleRoute("/en/magaza"), { action: "next" });
  assert.deepEqual(resolveLocaleRoute("/az"), { action: "redirect", pathname: "/" });
  assert.deepEqual(resolveLocaleRoute("/az/"), { action: "redirect", pathname: "/" });
  assert.deepEqual(resolveLocaleRoute("/az/magaza"), { action: "redirect", pathname: "/magaza" });
  // unknown first segments are rewritten under /az and 404 there
  assert.deepEqual(resolveLocaleRoute("/xyz"), { action: "rewrite", pathname: "/az/xyz" });
});
```

Create `tests/format.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { format } from "../app/i18n/format.js";

test("format fills {placeholders}", () => {
  assert.equal(format("Order for {name}", { name: "Tesla NFC Card" }), "Order for Tesla NFC Card");
  assert.equal(format("{a} and {b}", { a: 1, b: "x" }), "1 and x");
});

test("format leaves unknown placeholders and plain text alone", () => {
  assert.equal(format("Hello {who}", {}), "Hello {who}");
  assert.equal(format("No placeholders"), "No placeholders");
});
```

Create `tests/messages.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { flatten, compareMessages, checkAll } from "../scripts/messages-check.mjs";

test("flatten walks objects and arrays", () => {
  assert.deepEqual(flatten({ a: { b: ["x", "y"] }, c: "z" }), {
    "a.b[0]": "x",
    "a.b[1]": "y",
    c: "z",
  });
});

test("identical structure has no problems", () => {
  const base = { a: "Salam {name}", list: ["x", "y"] };
  const other = { a: "Hello {name}", list: ["p", "q"] };
  assert.deepEqual(compareMessages(base, other), []);
});

test("reports missing, extra, empty and placeholder problems", () => {
  const base = { a: "one", b: "Hi {name}", c: "three", list: ["x", "y"] };
  const other = { a: "", b: "Hi {who}", list: ["p"], extra: "e" };
  const problems = compareMessages(base, other);
  assert.ok(problems.includes("empty value: a"), problems.join("|"));
  assert.ok(problems.includes("placeholder mismatch: b"), problems.join("|"));
  assert.ok(problems.includes("missing key: c"), problems.join("|"));
  assert.ok(problems.includes("missing key: list[1]"), problems.join("|"));
  assert.ok(problems.includes("extra key: extra"), problems.join("|"));
});

test("checkAll prefixes each problem with its language", () => {
  const files = { az: { a: "x" }, en: {} };
  const problems = checkAll((locale) => files[locale]);
  assert.deepEqual(problems, ["[en] missing key: a"]);
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `node --test tests/*.test.mjs 2>&1 | tail -15`
Expected: FAIL — `Cannot find module '.../app/locales.js'` (and the other two modules).

- [ ] **Step 3: Implement**

Create `app/locales.js`:

```js
// The one list of site languages. "az" is the default and has no URL prefix.
// Adding a language: add its code here, add messages/<code>.json, and add it
// to backend/locales.go and mobile-admin/src/locales.js.
export const LOCALES = ["az", "en"];
export const DEFAULT_LOCALE = "az";

export function isLocale(value) {
  return LOCALES.includes(value);
}

// "/magaza" -> "/magaza" for az, "/en/magaza" for en. A query string is kept.
export function localePath(locale, path) {
  if (locale === DEFAULT_LOCALE) return path;
  if (path === "/") return `/${locale}`;
  return `/${locale}${path}`;
}

// Removes a leading language segment: "/en/magaza" -> "/magaza", "/en" -> "/".
// "/engine" is left alone (only a whole segment counts).
export function stripLocale(pathname) {
  const [, first = "", ...rest] = pathname.split("/");
  if (!isLocale(first)) return pathname;
  return rest.length ? "/" + rest.join("/") : "/";
}

// What the language proxy should do with a request path:
//  - "/en/..."        -> next (already prefixed)
//  - "/az/..."        -> redirect to the unprefixed URL (no duplicate URLs)
//  - anything else    -> rewrite to "/az/..." (the URL the visitor sees is unchanged)
export function resolveLocaleRoute(pathname) {
  const [, first = "", ...rest] = pathname.split("/");
  if (first === DEFAULT_LOCALE) {
    return { action: "redirect", pathname: stripLocale(pathname) === "/" || !rest.join("") ? "/" : "/" + rest.join("/") };
  }
  if (isLocale(first)) return { action: "next" };
  return { action: "rewrite", pathname: `/${DEFAULT_LOCALE}${pathname === "/" ? "" : pathname}` };
}
```

Create `app/i18n/format.js`:

```js
// format("Order for {name}", { name: "X" }) -> "Order for X". Placeholders
// with no value are left as written so a missing variable is visible.
export function format(template, values = {}) {
  return template.replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
}
```

Create `scripts/messages-check.mjs`:

```js
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LOCALES, DEFAULT_LOCALE } from "../app/locales.js";

// {a:{b:["x"]}} -> {"a.b[0]": "x"}
export function flatten(value, prefix = "", out = {}) {
  if (Array.isArray(value)) {
    value.forEach((item, i) => flatten(item, `${prefix}[${i}]`, out));
  } else if (value !== null && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      flatten(item, prefix ? `${prefix}.${key}` : key, out);
    }
  } else {
    out[prefix] = value;
  }
  return out;
}

const placeholders = (text) =>
  typeof text === "string"
    ? [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",")
    : "";

// Problems in `other` relative to `base`: missing/extra keys, empty values,
// and {placeholder} sets that differ.
export function compareMessages(base, other) {
  const problems = [];
  const a = flatten(base);
  const b = flatten(other);
  for (const key of Object.keys(a)) {
    if (!(key in b)) {
      problems.push(`missing key: ${key}`);
    } else if (typeof b[key] !== "string" || b[key].trim() === "") {
      problems.push(`empty value: ${key}`);
    } else if (placeholders(a[key]) !== placeholders(b[key])) {
      problems.push(`placeholder mismatch: ${key}`);
    }
  }
  for (const key of Object.keys(b)) {
    if (!(key in a)) problems.push(`extra key: ${key}`);
  }
  return problems;
}

const loadFromDisk = (locale) =>
  JSON.parse(readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), "utf8"));

export function checkAll(load = loadFromDisk) {
  const base = load(DEFAULT_LOCALE);
  const problems = [];
  for (const locale of LOCALES.filter((l) => l !== DEFAULT_LOCALE)) {
    for (const problem of compareMessages(base, load(locale))) {
      problems.push(`[${locale}] ${problem}`);
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = checkAll();
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log("messages OK");
}
```

- [ ] **Step 4: Simplify the redirect rule and run the tests**

`resolveLocaleRoute`'s redirect line above is needlessly convoluted. Replace it with the plain form (the tests define the behavior):

```js
  if (first === DEFAULT_LOCALE) {
    return { action: "redirect", pathname: stripLocale(pathname) };
  }
```

Run: `node --test tests/*.test.mjs 2>&1 | tail -15`
Expected: `# pass 8`, `# fail 0` (a `MODULE_TYPELESS_PACKAGE_JSON` warning is harmless). If Node refuses to load `app/locales.js` as ESM, rename it to `app/locales.mjs`, update the four imports (`tests/locales.test.mjs`, `scripts/messages-check.mjs`, and later `proxy.js`, `app/…`) accordingly, and continue.

- [ ] **Step 5: Add the npm test script**

In `package.json`, replace `"lint": "eslint"` with:

```json
    "lint": "eslint",
    "test": "node --test tests/*.test.mjs"
```

Run: `npm test 2>&1 | tail -6`
Expected: `# fail 0`.

- [ ] **Step 6: Commit**

```bash
git add app/locales.js app/i18n/format.js scripts/messages-check.mjs tests package.json
git commit -m "feat(i18n): language list, routing rules and message checker with tests

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 2: Message files and loader

**Files:**
- Create: `messages/az.json`, `messages/en.json`, `app/i18n/messages.js`, `app/i18n/metadata.js`
- Modify: `tests/messages.test.mjs`, `package.json`

**Interfaces:**
- Consumes: `LOCALES`, `DEFAULT_LOCALE`, `localePath` (Task 1); `checkAll` (Task 1).
- Produces: `getMessages(locale)` → the parsed JSON object (unknown locale → `notFound()`); `SITE_URL`; `pageMetadata(locale, path, { title, description })`. Message keys used by later tasks: `meta`, `nav`, `common.whyUs`, `home`, `magaza`, `xidmet`, `itHeller`, `sarj` (with `sarj.xerite`), `elaqe` (with `elaqe.form`), `layiheler`.

- [ ] **Step 1: Add the failing test**

Append to `tests/messages.test.mjs`:

```js
test("the real message files agree", () => {
  assert.deepEqual(checkAll(), []);
});
```

Run: `npm test 2>&1 | tail -8` — Expected: FAIL, `ENOENT ... messages/az.json`.

- [ ] **Step 2: Write `messages/az.json`**

```json
{
  "meta": {
    "siteName": "MyTeslaHubs",
    "title": "MyTeslaHubs",
    "description": "MyTeslaHubs — Avtomobil, IT və Enerji Həlləri"
  },
  "nav": {
    "home": "Ana Səhifə",
    "magaza": "Online Mağaza",
    "xidmet": "Xidmət",
    "itHeller": "IT Həllər",
    "sarj": "Şarj Məntəqələri",
    "elaqe": "Əlaqə"
  },
  "common": {
    "whyUs": "NİYƏ BİZ?"
  },
  "home": {
    "eyebrow": "MYTESLAHUBS QRUPU",
    "title": "Texnologiya, Avtomobil və Enerji Həllərində Etibarlı Tərəfdaşınız",
    "description": "Proqram təminatından tutmuş avtomobil servisinə və enerji infrastrukturuna qədər — bir ekosistem altında peşəkar həllər.",
    "ctaServices": "Xidmətlərimizə Bax",
    "ctaContact": "Bizimlə Əlaqə",
    "services": [
      {
        "href": "/magaza",
        "title": "Online Mağaza",
        "linkLabel": "Mağazaya bax →",
        "description": "Rəqəmsal abunəliklər (Gemini, Claude, Netflix) və Tesla-ya özəl rəqəmsal yeniləmələr — bir kataloqda.",
        "features": ["AI Abunəlikləri", "Tesla Rəqəmsal Yeniləmə", "CAN Bus Texnika"],
        "factStrong": "15+",
        "factText": "rəqəmsal məhsul və xidmət"
      },
      {
        "href": "/xidmet",
        "title": "Xidmət",
        "linkLabel": "Servisə bax →",
        "description": "Avtomobil və Tesla xidmətləri — servis, diaqnostika, orijinal ehtiyat hissələri, batareya xidməti.",
        "features": ["Diaqnostika", "Ehtiyat Hissələri", "Batareya Xidməti"],
        "factStrong": "15 dəqiqədə",
        "factText": "tam diaqnostika nəticəsi"
      },
      {
        "href": "/it-heller",
        "title": "IT Həllər",
        "linkLabel": "Sifariş ver →",
        "description": "Mobil və Web Tətbiq Hazırlanması — biznesiniz üçün fərdi proqram təminatı həlləri.",
        "features": ["iOS/Android", "Veb Platforma", "API İnteqrasiyası"],
        "factStrong": "50+",
        "factText": "tamamlanmış mobil/veb layihə"
      },
      {
        "href": "/sarj-menteqeleri",
        "title": "Şarj Məntəqələri",
        "linkLabel": "Ətraflı →",
        "description": "Şarj stansiyası quraşdırılması, CCS2/Charger kirayəsi və digər enerji həlləri (gələcəkdə genişlənəcək).",
        "features": ["Ev Şarjı", "Sürətli Şarj (DC)", "CCS2 Kirayə", "Charger Kirayə"],
        "factStrong": "30 dəqiqəyə",
        "factText": "tam şarj (DC sürətli stansiya ilə)"
      },
      {
        "href": "/layiheler",
        "title": "Layihələrim",
        "linkLabel": "Bütün proyektlər →",
        "description": "eSound, Nav, TV və digər canlı tətbiqlərimizin tam siyahısı və təsviri.",
        "features": ["eSound", "Nav", "TV", "Digər Layihələr"],
        "factStrong": "7+",
        "factText": "aktiv canlı layihə"
      }
    ],
    "stats": [
      { "num": "7+", "label": "Aktiv Layihə" },
      { "num": "1000+", "label": "Məmnun Müştəri" },
      { "num": "24/7", "label": "Texniki Dəstək" },
      { "num": "5+ il", "label": "Sektor Təcrübəsi" }
    ],
    "ctaBandTitle": "Layihənizi Birlikdə Quraq",
    "ctaBandText": "Xidmətlərimiz və ya əməkdaşlıq imkanları haqqında danışmaq üçün bizimlə əlaqə saxlayın.",
    "ctaBandButton": "Bizimlə Əlaqə"
  },
  "magaza": {
    "breadcrumb": "Online Mağaza",
    "eyebrow": "ONLINE MAĞAZA",
    "title": "Rəqəmsal Abunəliklər və Tesla Yeniləmələri",
    "description": "Gemini, Claude, Netflix kimi rəqəmsal abunəliklər və Tesla-ya özəl rəqəmsal güc/diaqnostika xidmətləri.",
    "orderButton": "Sifariş Ver",
    "allCategories": "Hamısı",
    "discountBadge": "ENDİRİM",
    "empty": "Hazırda məhsul yoxdur."
  },
  "xidmet": {
    "breadcrumb": "Xidmət",
    "eyebrow": "XİDMƏT",
    "title": "Tesla Üzrə İxtisaslaşmış Servis və Diaqnostika",
    "description": "Orijinal ehtiyat hissələri, peşəkar diaqnostika və tam texniki dəstək — bir dayanacaqda.",
    "ctaLabel": "Servis Sifariş Et",
    "services": [
      { "title": "Diaqnostika", "description": "Tam kompüter diaqnostikası ilə problemin dəqiq mənbəyini tapırıq." },
      { "title": "Təmir və Baxım", "description": "Planlı baxım və nasazlıq təmiri — orijinal hissələrlə." },
      { "title": "Ehtiyat Hissələri", "description": "Orijinal Tesla ehtiyat hissələrinin təminatı və quraşdırılması." },
      { "title": "Batareya Xidməti", "description": "Batareya sağlamlığının yoxlanılması və servis dəstəyi." }
    ],
    "whyUsTitle": "Etibarlı Komanda, Sürətli Xidmət",
    "whyUsPoints": [
      "Sertifikatlı Tesla texniki heyəti",
      "Orijinal ehtiyat hissə zəmanəti",
      "Şəffaf qiymətləndirmə, gizli xərc yoxdur",
      "24 saat ərzində ilkin cavab"
    ],
    "ctaBandTitle": "Aracınız üçün servis vaxtı planlaşdırın",
    "ctaBandText": "Komandamız sizinlə əlaqə saxlayıb ən uyğun vaxtı təyin edəcək.",
    "ctaBandButton": "İndi Sifariş Ver"
  },
  "itHeller": {
    "breadcrumb": "IT Həllər",
    "eyebrow": "IT HƏLLƏR",
    "title": "Biznesiniz üçün Fərdi Proqram Təminatı Həlləri",
    "description": "İdeyadan MVP-yə, sonra tam icraya qədər — mobil tətbiq, veb platforma və inteqrasiyalar.",
    "ctaLabel": "Layihəni Müzakirə Et",
    "servicesTitle": "Xidmətlərimiz",
    "servicesSubtitle": "Tələbinizə uyğun format seçin.",
    "services": [
      { "title": "Mobil Tətbiq (iOS/Android)", "description": "Native və ya cross-platform mobil tətbiq hazırlanması." },
      { "title": "Veb Platforma", "description": "Korporativ saytlar, admin panellər, daxili sistemlər." },
      { "title": "İnteqrasiya və API", "description": "Ödəniş sistemləri, xarici servislərlə inteqrasiya." },
      { "title": "Dəstək və İnkişaf", "description": "Buraxılışdan sonra davamlı texniki dəstək." }
    ],
    "processTitle": "Necə İşləyir?",
    "steps": [
      { "title": "Müzakirə", "description": "İhtiyaclarınızı dinləyirik" },
      { "title": "Təklif", "description": "Əhatə və qiymət təqdim edirik" },
      { "title": "İcra", "description": "Mərhələli inkişaf və test" },
      { "title": "Dəstək", "description": "Buraxılış sonrası dəstək" }
    ],
    "contactTitle": "Layihənizi Danışaq",
    "contactSubtitle": "Formu doldurun, komandamız sizinlə əlaqə saxlayacaq."
  },
  "sarj": {
    "breadcrumb": "Şarj Məntəqələri",
    "eyebrow": "ŞARJ MƏNTƏQƏLƏRİ",
    "title": "Şarj İnfrastrukturu və Enerji Həlləri",
    "description": "Ev, ofis və kommersiya obyektləri üçün şarj stansiyası layihələndirilməsi və quraşdırılması.",
    "ctaLabel": "Layihə Sifariş Et",
    "services": [
      { "title": "Ev Şarj Stansiyası", "description": "Fərdi evlər üçün Wallbox tipli şarj məntəqəsinin quraşdırılması." },
      { "title": "Kommersiya Həlləri", "description": "Ofis, ticarət mərkəzi və avtoparklar üçün çoxstansiyalı sistemlər." },
      { "title": "Sürətli Şarj (DC)", "description": "Yüksək güclü DC sürətli şarj stansiyalarının quraşdırılması." },
      { "title": "Enerji İnteqrasiyası", "description": "Günəş paneli və batareya saxlama sistemləri ilə inteqrasiya." },
      { "title": "CCS2 Adapter Kirayəsi", "description": "CCS2 şarj adapterinin qısa və uzunmüddətli kirayə xidməti." },
      { "title": "Portativ Charger Kirayəsi", "description": "Mobil/portativ şarj cihazlarının kirayə xidməti — səyahət və müvəqqəti ehtiyaclar üçün." }
    ],
    "whyUsTitle": "Etibarlı Layihələndirmə, Sürətli Quraşdırma",
    "whyUsPoints": [
      "Sertifikatlı elektrik mühəndisləri",
      "Bütün standartlara uyğun avadanlıq",
      "Layihədən sonra texniki dəstək",
      "Şəffaf qiymətləndirmə"
    ],
    "mapTitle": "Şarj Stansiyaları Xəritəsi",
    "mapText": "Quraşdırdığımız və xidmət göstərdiyimiz stansiyaların yerlərini ayrıca xəritə səhifəmizdə görün.",
    "mapButton": "Xəritəyə Bax",
    "ctaBandTitle": "Enerji layihənizi planlaşdırın",
    "ctaBandText": "Komandamız obyektinizə uyğun ən optimal həlli təklif edəcək.",
    "ctaBandButton": "İndi Sifariş Ver",
    "xerite": {
      "breadcrumb": "Xəritə",
      "eyebrow": "ŞARJ STANSİYALARI",
      "title": "Azərbaycanda Şarj Stansiyaları Xəritəsi",
      "description": "Bakı və digər şəhərlərdəki elektrik avtomobil şarj stansiyalarının yerləşdiyi nöqtələr. (Hazırda az sayda stansiya var.)",
      "activeBadge": "Aktiv",
      "loadError": "Şarj stansiyaları siyahısı yüklənə bilmədi. Zəhmət olmasa səhifəni yeniləyin."
    }
  },
  "elaqe": {
    "breadcrumb": "Əlaqə",
    "eyebrow": "ƏLAQƏ",
    "title": "Bizimlə Əlaqə Saxlayın",
    "description": "Sualınız, sifarişiniz və ya əməkdaşlıq təklifiniz üçün formu doldurun — komandamız ən qısa müddətdə geri dönəcək.",
    "infoItems": [
      { "title": "Telefon", "value": "+994 XX XXX XX XX" },
      { "title": "Email", "value": "info@myteslahubs.com" },
      { "title": "Ünvan", "value": "Bakı, Azərbaycan" },
      { "title": "Telegram", "value": "@myteslahubs" }
    ],
    "form": {
      "nameLabel": "Ad Soyad",
      "namePlaceholder": "Adınız",
      "phoneLabel": "Telefon",
      "addressLabel": "Ünvan",
      "addressPlaceholder": "Ünvanınız",
      "addressRequired": "Bu xidmət üçün ünvan mütləqdir.",
      "locateButton": "Cari məkanı əlavə et",
      "locateButtonLoading": "Məkan alınır...",
      "locateButtonDone": "Məkan əlavə edildi ✓",
      "locateButtonRetry": "Yenidən cəhd et",
      "photoLabel": "Şəkil",
      "photoUrlLabel": "və ya şəkil linkini yapışdırın",
      "photoChecking": "Şəkil yoxlanılır...",
      "photoAlt": "Seçilmiş şəkil",
      "messageLabel": "Mesajınız",
      "messagePlaceholder": "Qısa təsvir yazın...",
      "submitButton": "Göndər",
      "successMessage": "Mesajınız göndərildi. Komandamız ən qısa müddətdə sizinlə əlaqə saxlayacaq.",
      "orderNumber": "Sifariş nömrəniz: {number}.",
      "genericError": "Mesaj göndərilmədi. Zəhmət olmasa yenidən cəhd edin.",
      "networkError": "Mesaj göndərilmədi. İnternet bağlantınızı yoxlayın.",
      "locationUnsupported": "Bu cihazda məkan xidməti dəstəklənmir.",
      "locationInsecure": "Məkan xidməti yalnız təhlükəsiz (https) bağlantıda işləyir. Zəhmət olmasa saytı https:// ilə açın.",
      "locationDenied": "Məkan icazəsi verilmədi. \"Yenidən cəhd et\" düyməsinə basıb açılan pəncərədə \"İcazə ver\"i seçin. Pəncərə açılmırsa, brauzerin tənzimləmələrində bu sayt üçün məkan icazəsini aktivləşdirin.",
      "locationUnavailable": "Məkan müəyyən edilə bilmədi. Telefonda GPS/Məkan xidmətinin aktiv olduğunu yoxlayın.",
      "locationTimeout": "Məkan alınması vaxtı bitdi. Zəhmət olmasa yenidən cəhd edin.",
      "locationUnknown": "Məkan alınmadı. Yoxlayın: 1) brauzerin bu sayt üçün məkan icazəsi aktivdirmi, 2) telefonda GPS/Məkan xidməti açıqdırmı, 3) brauzerin özünə (məs. Chrome) telefonun tənzimləmələrində məkan icazəsi verilibmi.",
      "photoUnsupported": "Bu şəkil formatı dəstəklənmir. Zəhmət olmasa JPEG və ya PNG formatında şəkil seçin.",
      "photoUrlInvalid": "Zəhmət olmasa düzgün bir link daxil edin (http:// və ya https:// ilə).",
      "photoUrlBroken": "Bu link bir şəkil kimi açılmadı. Zəhmət olmasa linki yoxlayın.",
      "phoneInvalidPrefix": "Operator kodu düzgün deyil (məs. 50, 51, 55, 70, 77, 99).",
      "phoneInvalidFormat": "Zəhmət olmasa düzgün nömrə daxil edin (+994 XX XXX XX XX).",
      "productForOrder": "{name} üçün sifariş",
      "categoryLabels": {
        "order-xidmet": "Xidmət sifarişi",
        "order-it-heller": "IT Həllər sifarişi",
        "order-sarj": "Şarj Məntəqələri sifarişi"
      }
    }
  },
  "layiheler": {
    "breadcrumb": "Layihələrim",
    "eyebrow": "LAYİHƏLƏRİM",
    "title": "Canlı Layihələrimiz",
    "description": "MyTeslaHubs qrupunun aktiv tətbiq və platformalarına buradan keçid edin.",
    "projects": [
      { "title": "eSound", "description": "EV Sound FX-style driving simulator + musiqi platforması." },
      { "title": "Nav", "description": "Tesla brauzeri üçün phone-free turn-by-turn naviqasiya." },
      { "title": "TV", "description": "Tesla video streaming + müştəri hesabları platforması." }
    ]
  }
}
```

- [ ] **Step 3: Write `messages/en.json`**

```json
{
  "meta": {
    "siteName": "MyTeslaHubs",
    "title": "MyTeslaHubs",
    "description": "MyTeslaHubs — Automotive, IT and Energy Solutions"
  },
  "nav": {
    "home": "Home",
    "magaza": "Online Store",
    "xidmet": "Service",
    "itHeller": "IT Solutions",
    "sarj": "Charging Stations",
    "elaqe": "Contact"
  },
  "common": {
    "whyUs": "WHY US?"
  },
  "home": {
    "eyebrow": "MYTESLAHUBS GROUP",
    "title": "Your Trusted Partner in Technology, Automotive, and Energy Solutions",
    "description": "From software to automotive service and energy infrastructure — professional solutions under one ecosystem.",
    "ctaServices": "See Our Services",
    "ctaContact": "Contact Us",
    "services": [
      {
        "href": "/magaza",
        "title": "Online Store",
        "linkLabel": "Visit the store →",
        "description": "Digital subscriptions (Gemini, Claude, Netflix) and exclusive digital upgrades for Tesla — all in one catalog.",
        "features": ["AI Subscriptions", "Tesla Digital Upgrade", "CAN Bus Hardware"],
        "factStrong": "15+",
        "factText": "digital products and services"
      },
      {
        "href": "/xidmet",
        "title": "Service",
        "linkLabel": "See service →",
        "description": "Automotive and Tesla services — servicing, diagnostics, genuine parts, battery service.",
        "features": ["Diagnostics", "Genuine Parts", "Battery Service"],
        "factStrong": "In 15 minutes",
        "factText": "full diagnostic result"
      },
      {
        "href": "/it-heller",
        "title": "IT Solutions",
        "linkLabel": "Place an order →",
        "description": "Mobile and web application development — custom software solutions for your business.",
        "features": ["iOS/Android", "Web Platform", "API Integration"],
        "factStrong": "50+",
        "factText": "completed mobile/web projects"
      },
      {
        "href": "/sarj-menteqeleri",
        "title": "Charging Stations",
        "linkLabel": "Learn more →",
        "description": "Charging station installation, CCS2/charger rental, and other energy solutions (to be expanded further).",
        "features": ["Home Charging", "Fast Charging (DC)", "CCS2 Rental", "Charger Rental"],
        "factStrong": "In 30 minutes",
        "factText": "full charge (with a fast DC station)"
      },
      {
        "href": "/layiheler",
        "title": "Our Projects",
        "linkLabel": "All projects →",
        "description": "The full list and description of our active apps and platforms — eSound, Nav, TV, and more.",
        "features": ["eSound", "Nav", "TV", "Other Projects"],
        "factStrong": "7+",
        "factText": "active live projects"
      }
    ],
    "stats": [
      { "num": "7+", "label": "Active Projects" },
      { "num": "1000+", "label": "Happy Customers" },
      { "num": "24/7", "label": "Technical Support" },
      { "num": "5+ years", "label": "Industry Experience" }
    ],
    "ctaBandTitle": "Let's Build Your Project Together",
    "ctaBandText": "Contact us to discuss our services or partnership opportunities.",
    "ctaBandButton": "Contact Us"
  },
  "magaza": {
    "breadcrumb": "Online Store",
    "eyebrow": "ONLINE STORE",
    "title": "Digital Subscriptions and Tesla Upgrades",
    "description": "Digital subscriptions like Gemini, Claude, Netflix, and exclusive Tesla digital power/diagnostic services.",
    "orderButton": "Order Now",
    "allCategories": "All",
    "discountBadge": "SALE",
    "empty": "Our English catalog is being prepared. Please check back soon."
  },
  "xidmet": {
    "breadcrumb": "Service",
    "eyebrow": "SERVICE",
    "title": "Specialized Tesla Service and Diagnostics",
    "description": "Genuine parts, professional diagnostics, and full technical support — all in one place.",
    "ctaLabel": "Order Service",
    "services": [
      { "title": "Diagnostics", "description": "We find the exact source of the problem with a full computer diagnostic." },
      { "title": "Repair and Maintenance", "description": "Scheduled maintenance and fault repair — with genuine parts." },
      { "title": "Genuine Parts", "description": "Supply and installation of genuine Tesla parts." },
      { "title": "Battery Service", "description": "Battery health checks and service support." }
    ],
    "whyUsTitle": "A Reliable Team, Fast Service",
    "whyUsPoints": [
      "Certified Tesla technical staff",
      "Genuine parts warranty",
      "Transparent pricing, no hidden costs",
      "Initial response within 24 hours"
    ],
    "ctaBandTitle": "Schedule a service time for your vehicle",
    "ctaBandText": "Our team will contact you to arrange the most convenient time.",
    "ctaBandButton": "Order Now"
  },
  "itHeller": {
    "breadcrumb": "IT Solutions",
    "eyebrow": "IT SOLUTIONS",
    "title": "Custom Software Solutions for Your Business",
    "description": "From idea to MVP to full delivery — mobile apps, web platforms, and integrations.",
    "ctaLabel": "Discuss a Project",
    "servicesTitle": "Our Services",
    "servicesSubtitle": "Choose the format that fits your needs.",
    "services": [
      { "title": "Mobile App (iOS/Android)", "description": "Native or cross-platform mobile app development." },
      { "title": "Web Platform", "description": "Corporate sites, admin panels, internal systems." },
      { "title": "Integration and API", "description": "Payment systems, integration with external services." },
      { "title": "Support and Development", "description": "Ongoing technical support after launch." }
    ],
    "processTitle": "How It Works",
    "steps": [
      { "title": "Discussion", "description": "We listen to your needs" },
      { "title": "Proposal", "description": "We present scope and pricing" },
      { "title": "Delivery", "description": "Phased development and testing" },
      { "title": "Support", "description": "Post-launch support" }
    ],
    "contactTitle": "Let's Discuss Your Project",
    "contactSubtitle": "Fill out the form and our team will contact you."
  },
  "sarj": {
    "breadcrumb": "Charging Stations",
    "eyebrow": "CHARGING STATIONS",
    "title": "Charging Infrastructure and Energy Solutions",
    "description": "Design and installation of charging stations for homes, offices, and commercial properties.",
    "ctaLabel": "Order a Project",
    "services": [
      { "title": "Home Charging Station", "description": "Installation of a Wallbox-type charging point for private homes." },
      { "title": "Commercial Solutions", "description": "Multi-station systems for offices, shopping centers, and parking lots." },
      { "title": "Fast Charging (DC)", "description": "Installation of high-power DC fast charging stations." },
      { "title": "Energy Integration", "description": "Integration with solar panels and battery storage systems." },
      { "title": "CCS2 Adapter Rental", "description": "Short-term and long-term rental service for a CCS2 charging adapter." },
      { "title": "Portable Charger Rental", "description": "Rental service for mobile/portable charging devices — for travel and temporary needs." }
    ],
    "whyUsTitle": "Reliable Design, Fast Installation",
    "whyUsPoints": [
      "Certified electrical engineers",
      "Equipment that meets all standards",
      "Technical support after the project",
      "Transparent pricing"
    ],
    "mapTitle": "Charging Stations Map",
    "mapText": "See the locations of the stations we've installed and service on a dedicated map page.",
    "mapButton": "View Map",
    "ctaBandTitle": "Plan your energy project",
    "ctaBandText": "Our team will propose the most optimal solution for your property.",
    "ctaBandButton": "Order Now",
    "xerite": {
      "breadcrumb": "Map",
      "eyebrow": "CHARGING STATIONS",
      "title": "Map of Charging Stations in Azerbaijan",
      "description": "Locations of electric vehicle charging stations in Baku and other cities. (There are only a few stations at the moment.)",
      "activeBadge": "Active",
      "loadError": "The list of charging stations could not be loaded. Please refresh the page."
    }
  },
  "elaqe": {
    "breadcrumb": "Contact",
    "eyebrow": "CONTACT",
    "title": "Get in Touch With Us",
    "description": "Fill out the form for your question, order, or partnership proposal — our team will get back to you shortly.",
    "infoItems": [
      { "title": "Phone", "value": "+994 XX XXX XX XX" },
      { "title": "Email", "value": "info@myteslahubs.com" },
      { "title": "Address", "value": "Baku, Azerbaijan" },
      { "title": "Telegram", "value": "@myteslahubs" }
    ],
    "form": {
      "nameLabel": "Full Name",
      "namePlaceholder": "Your name",
      "phoneLabel": "Phone",
      "addressLabel": "Address",
      "addressPlaceholder": "Your address",
      "addressRequired": "An address is required for this service.",
      "locateButton": "Add current location",
      "locateButtonLoading": "Getting location...",
      "locateButtonDone": "Location added ✓",
      "locateButtonRetry": "Try again",
      "photoLabel": "Photo",
      "photoUrlLabel": "or paste an image link",
      "photoChecking": "Checking image...",
      "photoAlt": "Selected image",
      "messageLabel": "Your message",
      "messagePlaceholder": "Write a short description...",
      "submitButton": "Send",
      "successMessage": "Your message has been sent. Our team will get back to you shortly.",
      "orderNumber": "Your order number: {number}.",
      "genericError": "The message wasn't sent. Please try again.",
      "networkError": "The message wasn't sent. Check your internet connection.",
      "locationUnsupported": "Location services are not supported on this device.",
      "locationInsecure": "Location services only work over a secure (https) connection. Please open the site with https://.",
      "locationDenied": "Location permission was not granted. Tap \"Try again\" and choose \"Allow\" in the prompt. If no prompt appears, enable location access for this site in your browser settings.",
      "locationUnavailable": "Your location could not be determined. Check that GPS/Location services are turned on.",
      "locationTimeout": "Getting your location timed out. Please try again.",
      "locationUnknown": "Couldn't get your location. Check that: 1) location access is allowed for this site in your browser, 2) GPS/Location is turned on for your device, 3) your browser app (e.g. Chrome) has location permission in the device settings.",
      "photoUnsupported": "This image format isn't supported. Please choose a JPEG or PNG image.",
      "photoUrlInvalid": "Please enter a valid link (starting with http:// or https://).",
      "photoUrlBroken": "That link didn't open as an image. Please check the link.",
      "phoneInvalidPrefix": "Invalid operator code (e.g. 50, 51, 55, 70, 77, 99).",
      "phoneInvalidFormat": "Please enter a valid number (+994 XX XXX XX XX).",
      "productForOrder": "Order for {name}",
      "categoryLabels": {
        "order-xidmet": "Service order",
        "order-it-heller": "IT Solutions order",
        "order-sarj": "Charging Stations order"
      }
    }
  },
  "layiheler": {
    "breadcrumb": "Our Projects",
    "eyebrow": "OUR PROJECTS",
    "title": "Our Live Projects",
    "description": "Access the MyTeslaHubs group's active apps and platforms from here.",
    "projects": [
      { "title": "eSound", "description": "EV Sound FX-style driving simulator + music platform." },
      { "title": "Nav", "description": "Phone-free turn-by-turn navigation for Tesla's browser." },
      { "title": "TV", "description": "Tesla video streaming + customer accounts platform." }
    ]
  }
}
```

- [ ] **Step 4: Loader and metadata helper**

Create `app/i18n/messages.js`:

```js
import { notFound } from "next/navigation";
import az from "../../messages/az.json";
import en from "../../messages/en.json";

const MESSAGES = { az, en };

// The whole message tree for a language. An unknown language is a 404 — the
// route layer never lets one through, and a silent fallback would hide bugs.
export function getMessages(locale) {
  return MESSAGES[locale] ?? notFound();
}
```

Create `app/i18n/metadata.js`:

```js
import { LOCALES, DEFAULT_LOCALE, localePath } from "../locales";

export const SITE_URL = "https://myteslahubs.com";

// Per-page metadata: the canonical URL for this language plus hreflang
// alternates for every language (and x-default -> Azerbaijani), so search
// engines treat /magaza and /en/magaza as one page in two languages.
export function pageMetadata(locale, path, { title, description } = {}) {
  const languages = Object.fromEntries(LOCALES.map((l) => [l, localePath(l, path)]));
  languages["x-default"] = localePath(DEFAULT_LOCALE, path);
  return {
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    alternates: { canonical: localePath(locale, path), languages },
  };
}
```

- [ ] **Step 5: Run the tests, then enforce the check on every build**

Run: `npm test 2>&1 | tail -6` — Expected: `# fail 0` (including "the real message files agree").
Run: `node scripts/messages-check.mjs` — Expected: `messages OK`.

In `package.json`, add before `"build"`:

```json
    "prebuild": "node scripts/messages-check.mjs",
```

Prove the guard bites: temporarily delete the key `"discountBadge"` line from `messages/en.json`, run `npm run build 2>&1 | head -5` and expect `[en] missing key: magaza.discountBadge` and a non-zero exit before Next starts; then restore the line and re-run `node scripts/messages-check.mjs` (`messages OK`).

- [ ] **Step 6: Commit**

```bash
git add messages app/i18n package.json tests/messages.test.mjs
git commit -m "feat(i18n): az/en message files, loader, metadata helper and build-time parity check

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 3: Routing skeleton — root layouts, proxy, moved pages

Pages still show hard-coded Azerbaijani after this task; what changes is the URL structure. `/en/...` already resolves.

**Files:**
- Create: `proxy.js`, `app/components/SiteShell.jsx`, `app/[locale]/layout.js`, `app/(admin)/layout.js`
- Move: see File Structure
- Delete: `app/layout.js`
- Modify: relative imports inside the moved files

**Interfaces:**
- Consumes: `LOCALES`, `resolveLocaleRoute` (Task 1); `getMessages`, `SITE_URL` (Task 2).
- Produces: `<SiteShell locale messages showLanguageSwitcher>`; the route tree `app/[locale]/…` and `app/(admin)/…`.

- [ ] **Step 1: Move the files**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
mkdir -p "app/[locale]" "app/(admin)"
git mv app/page.js app/page.module.css "app/[locale]/"
for d in magaza xidmet it-heller sarj-menteqeleri elaqe layiheler privacy; do git mv "app/$d" "app/[locale]/$d"; done
git mv app/admin-login "app/(admin)/admin-login"
git mv app/admin-logout "app/(admin)/admin-logout"
git rm -q app/layout.js
```

- [ ] **Step 2: Fix the relative imports in the moved files**

```bash
python3 - <<'PYEOF'
import re, pathlib
def rewrite(path, pairs):
    p = pathlib.Path(path); s = p.read_text()
    for old, new in pairs:
        assert old in s, (path, old)
        s = s.replace(old, new)
    p.write_text(s)

# homepage: was app/page.js
rewrite("app/[locale]/page.js", [('from "./components/', 'from "../components/')])

# one level deeper: app/<dir>/page.js -> app/[locale]/<dir>/page.js
for d in ["magaza", "xidmet", "it-heller", "sarj-menteqeleri", "elaqe", "layiheler"]:
    p = pathlib.Path(f"app/[locale]/{d}/page.js"); s = p.read_text()
    s = s.replace('from "../components/', 'from "../../components/').replace('from "../adminSession"', 'from "../../adminSession"')
    p.write_text(s)

# the map page is two levels below [locale]
rewrite("app/[locale]/sarj-menteqeleri/xerite/page.js", [('from "../../components/', 'from "../../../components/')])

# admin routes now live in (admin)/
rewrite("app/(admin)/admin-login/actions.js", [('from "../adminSession"', 'from "../../adminSession"')])
rewrite("app/(admin)/admin-logout/route.js", [('from "../adminSession"', 'from "../../adminSession"')])
print("imports rewritten")
PYEOF
grep -rn 'from "\.\./components\|from "\./components\|adminSession"' "app/[locale]" "app/(admin)" | grep -v node_modules
```
Expected: every `components`/`adminSession` import now has the extra `../`; `privacy/page.js` has none (it only imports its own CSS).

- [ ] **Step 3: The shared shell**

Create `app/components/SiteShell.jsx`:

```jsx
import Navbar from "./Navbar";
import Footer from "./Footer";

// The <html> document shared by both root layouts (public pages and the
// hidden admin routes). Only the nav strings reach the client Navbar.
export default function SiteShell({ locale, messages, showLanguageSwitcher = true, children }) {
  return (
    <html lang={locale}>
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css"
          rel="stylesheet"
        />
      </head>
      <body>
        <Navbar
          locale={locale}
          messages={messages.nav}
          showLanguageSwitcher={showLanguageSwitcher}
        />
        {children}
        <Footer />
      </body>
    </html>
  );
}
```

- [ ] **Step 4: The two root layouts**

Create `app/[locale]/layout.js`:

```jsx
import "../globals.css";
import SiteShell from "../components/SiteShell";
import { LOCALES } from "../locales";
import { getMessages } from "../i18n/messages";
import { SITE_URL } from "../i18n/metadata";

// Only the listed languages exist: /xyz and /xyz/magaza are 404, and every
// page under here is prerendered per language.
export const dynamicParams = false;

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }) {
  const { locale } = await params;
  const meta = getMessages(locale).meta;
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: meta.title, template: `%s — ${meta.siteName}` },
    description: meta.description,
  };
}

export default async function LocaleLayout({ children, params }) {
  const { locale } = await params;
  return (
    <SiteShell locale={locale} messages={getMessages(locale)}>
      {children}
    </SiteShell>
  );
}
```

Create `app/(admin)/layout.js`:

```jsx
import "../globals.css";
import SiteShell from "../components/SiteShell";
import { getMessages } from "../i18n/messages";

export const metadata = {
  title: "MyTeslaHubs",
  robots: { index: false, follow: false },
};

// Hidden admin routes: Azerbaijani chrome, no language switcher (there is no
// /en/admin-login), and kept out of search indexes.
export default function AdminLayout({ children }) {
  return (
    <SiteShell locale="az" messages={getMessages("az")} showLanguageSwitcher={false}>
      {children}
    </SiteShell>
  );
}
```

- [ ] **Step 5: The language proxy**

Create `proxy.js`:

```js
import { NextResponse } from "next/server";
import { resolveLocaleRoute } from "./app/locales.js";

// Azerbaijani has no URL prefix: /magaza is served by app/[locale]/magaza
// with locale "az" through an internal rewrite, so its URL never changes.
// A visible /az/... is redirected back to the unprefixed URL so every page
// has exactly one Azerbaijani address.
export function proxy(request) {
  const route = resolveLocaleRoute(request.nextUrl.pathname);
  if (route.action === "next") return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = route.pathname;
  return route.action === "redirect"
    ? NextResponse.redirect(url, 308)
    : NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!_next|api|admin-login|admin-logout|.*\\..*).*)"],
};
```

- [ ] **Step 6: Give `Navbar` the new props (behavior unchanged for now)**

In `app/components/Navbar.jsx`, replace `export default function Navbar() {` with:

```jsx
export default function Navbar({ locale, messages, showLanguageSwitcher }) {
```

(Task 4 rewrites the component; this only keeps the props from being unknown in the meantime — unused arguments are fine.)

- [ ] **Step 7: Build and probe the routes**

```bash
npm run build 2>&1 | tail -22
```
Expected: a route table with `/[locale]` and `/[locale]/…` entries prerendered for `/az/...` and `/en/...`, `/admin-login` and `/admin-logout`, and no errors. No `tsconfig.json` or `next-env.d.ts` may appear in `git status` (that is why the proxy is `.js`).

```bash
(npx next start -p 3210 > /tmp/site-start.log 2>&1 &); sleep 4
for p in / /magaza /en /en/magaza /az /az/magaza /xyz /xyz/magaza /admin-login /nonexistent; do
  printf "%-14s %s  %s\n" "$p" "$(curl -s -o /tmp/probe.html -w '%{http_code}' http://localhost:3210$p)" "$(grep -o '<html lang="[a-z]*"' /tmp/probe.html | head -1)"
done
curl -s -o /dev/null -w 'redirect target for /az/magaza: %{redirect_url}\n' http://localhost:3210/az/magaza
lsof -ti:3210 | xargs kill
```
Expected:
```
/              200  <html lang="az"
/magaza        200  <html lang="az"
/en            200  <html lang="en"
/en/magaza     200  <html lang="en"
/az            308
/az/magaza     308
/xyz           404
/xyz/magaza    404
/admin-login   200  <html lang="az"
/nonexistent   404
redirect target for /az/magaza: http://localhost:3210/magaza
```
(The `/en/...` pages still show Azerbaijani text — expected at this stage.)

- [ ] **Step 8: Commit**

```bash
git add -A app proxy.js
git status --short | grep -v '^[RMAD] ' | grep -v '.claude' || true    # nothing unexpected
git commit -m "feat(i18n): route the site through [locale] with a language proxy

Public pages move under app/[locale]/ (also the root layout, so <html
lang> comes from the route param and pages stay static). proxy.js
rewrites unprefixed URLs to /az/... internally and redirects a visible
/az/... to the unprefixed URL; unknown languages 404. The hidden admin
routes get their own root layout under (admin).

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---
