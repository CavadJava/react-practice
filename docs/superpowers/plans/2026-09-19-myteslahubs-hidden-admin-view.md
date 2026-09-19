# MyTeslaHubs Hidden Admin View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the site's single admin log in through a completely unlinked URL (`/admin-login`) and see admin-only content woven directly into existing public pages, starting with a proof-of-concept block on `/magaza` that shows each product's `id` and `sort_order`.

**Architecture:** A Next.js Route Handler authenticates against the existing `identity.myteslahubs.com` service (the same one `mobile-admin` and the Go backend's `AdminAuth` already use) and, only after confirming the token belongs to the allowlisted admin account, sets an `httpOnly` session cookie. A server-side helper (`isAdminRequest()`) re-validates that cookie against the identity service on every call a page makes to it — never trusts the cookie's mere presence. The Go backend's `productHandlers.list` gains a `sortOrder` field in its JSON response, included only when the caller is authenticated as admin (mirroring how it already branches on admin status for `includeInactive`); `/magaza`'s product fetch forwards the admin cookie's token as a `Bearer` header so it receives that field.

**Tech Stack:** Next.js 16 App Router (Route Handlers, Server Actions, the async `cookies()` API), Go 1.26 (existing backend, `AdminAuth` pattern already established in `backend/auth.go`).

## Global Constraints

- `/admin-login` has no link anywhere in the UI (no Navbar entry, no footer entry) — reachable only by typing the URL directly.
- The identity service call shape is fixed and confirmed live: `POST https://identity.myteslahubs.com/api/v1/auth/login` with body `{"identifier": "...", "password": "..."}` returns `{"success": true, "data": {"token": "...", "expires_at": "..."}}`. `GET https://identity.myteslahubs.com/api/v1/users/{id}` with `Authorization: Bearer <token>` returns `{"success": true, "data": {"id": "...", "status": "ACTIVE", ...}}`.
- A login is only accepted as *admin* if the returned token's owner ID matches `ADMIN_USER_ID` — a valid identity.myteslahubs.com login for a non-admin account must never mint an `admin_session` cookie.
- The `admin_session` cookie is `httpOnly`, `secure`, `sameSite: "lax"`, `maxAge` 30 days (`60 * 60 * 24 * 30` seconds), name `admin_session`.
- `/admin-login`'s failure state is one generic message regardless of cause (wrong username, wrong password, valid-but-non-admin login) — never reveals which part was wrong.
- No new backend admin endpoints — `sortOrder` is added to the existing `GET /api/products` response, gated the same way `includeInactive` already is in `productHandlers.list` (i.e., via `h.auth.isAdmin(r)`), not a new route.
- This spec covers *seeing* hidden content only — no inline editing from these admin-only blocks.

---

## File Structure

**Backend (Go):**
- Modify: `backend/store.go` — `Product` struct gains `SortOrder int`, `ListProducts`'s query/scan include it
- Modify: `backend/handlers.go` — `productResponse` gains `SortOrder *int` (pointer so it's omitted entirely for non-admin callers, not just zero-valued), `productHandlers.list` populates it only when `h.auth.isAdmin(r)`

**Frontend (Next.js):**
- Create: `app/adminSession.js` — `verifyAdminToken(token)` (calls identity service, returns bool), `isAdminRequest()` (reads the cookie, calls `verifyAdminToken`), `getAdminToken()` (reads the raw cookie value, used by `/magaza` to forward as `Bearer` auth)
- Create: `app/admin-login/page.js` — the login form (Client Component for the form, since it needs `useState`/`onSubmit`)
- Create: `app/admin-login/actions.js` — a Server Action `loginAdmin(formData)` that calls identity.myteslahubs.com, verifies admin ownership, sets the cookie, and redirects
- Create: `app/admin-logout/route.js` — a Route Handler that clears the cookie and redirects to `/`
- Modify: `app/magaza/page.js` — calls `isAdminRequest()` and `getAdminToken()`, forwards the token to the products fetch, renders an admin-only `sortOrder`/`id` badge per card
- Modify: `app/magaza/page.module.css` — new `.adminBadge` class

**Deploy config:**
- Modify (on the server, not in git): `/opt/myteslahubs-web`'s systemd unit gains `Environment=ADMIN_USER_ID=...` and `Environment=IDENTITY_SERVICE_URL=https://identity.myteslahubs.com/api/v1` — these are secrets-adjacent (the admin user ID is not secret by itself, but ties directly to the admin account) and are set via `systemctl edit`, not committed to the repo, matching how the Go backend's own `.env` is never committed.

---

## Task 1: Backend — expose `sortOrder` to admin callers only

**Files:**
- Modify: `backend/store.go`
- Modify: `backend/handlers.go`

**Interfaces:**
- Produces: `Product.SortOrder int` (new field); `GET /api/products` response gains `"sortOrder": <int>` per item, present only when the request is admin-authenticated (absent — not `null`, not `0` — for anonymous/non-admin callers, achieved via `*int` + `omitempty`)

- [ ] **Step 1: Add `SortOrder` to the `Product` struct**

In `backend/store.go`, replace:

```go
type Product struct {
	ID       int
	Slug     string
	Category string
	Icon     string
	Gradient string
	Badge    string
	Name     string
	Duration string
	Price    string
	Currency string
	Unit     string
	IsActive bool
	ImageURL string
}
```

with:

```go
type Product struct {
	ID        int
	Slug      string
	Category  string
	Icon      string
	Gradient  string
	Badge     string
	Name      string
	Duration  string
	Price     string
	Currency  string
	Unit      string
	IsActive  bool
	ImageURL  string
	SortOrder int
}
```

- [ ] **Step 2: Include `sort_order` in `ListProducts`'s query and scan**

In `backend/store.go`, replace:

```go
func (s *Store) ListProducts(ctx context.Context, includeInactive bool) ([]Product, error) {
	query := `
		SELECT id, slug, category, icon, gradient, badge, name, duration, price, currency, unit, is_active, image_url
		FROM products
	`
	if !includeInactive {
		query += ` WHERE is_active = true`
	}
	query += ` ORDER BY sort_order`

	rows, err := s.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var products []Product
	for rows.Next() {
		var p Product
		var badge, imageURL *string
		if err := rows.Scan(&p.ID, &p.Slug, &p.Category, &p.Icon, &p.Gradient, &badge, &p.Name, &p.Duration, &p.Price, &p.Currency, &p.Unit, &p.IsActive, &imageURL); err != nil {
			return nil, err
		}
		if badge != nil {
			p.Badge = *badge
		}
		if imageURL != nil {
			p.ImageURL = *imageURL
		}
		products = append(products, p)
	}
	return products, rows.Err()
}
```

with:

```go
func (s *Store) ListProducts(ctx context.Context, includeInactive bool) ([]Product, error) {
	query := `
		SELECT id, slug, category, icon, gradient, badge, name, duration, price, currency, unit, is_active, image_url, sort_order
		FROM products
	`
	if !includeInactive {
		query += ` WHERE is_active = true`
	}
	query += ` ORDER BY sort_order`

	rows, err := s.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var products []Product
	for rows.Next() {
		var p Product
		var badge, imageURL *string
		if err := rows.Scan(&p.ID, &p.Slug, &p.Category, &p.Icon, &p.Gradient, &badge, &p.Name, &p.Duration, &p.Price, &p.Currency, &p.Unit, &p.IsActive, &imageURL, &p.SortOrder); err != nil {
			return nil, err
		}
		if badge != nil {
			p.Badge = *badge
		}
		if imageURL != nil {
			p.ImageURL = *imageURL
		}
		products = append(products, p)
	}
	return products, rows.Err()
}
```

- [ ] **Step 3: Build to confirm no compile errors**

Run: `cd /Users/frontend/workspace/me-github/myteslahubs-web/backend && go build ./...`
Expected: no output. `handlers.go`'s `productResponse{...}` literal doesn't reference `SortOrder` yet, so this compiles fine even before Step 4.

- [ ] **Step 4: Add `SortOrder` to `productResponse` as an admin-only pointer field**

In `backend/handlers.go`, replace:

```go
type productResponse struct {
	ID       int    `json:"id"`
	Slug     string `json:"slug"`
	Category string `json:"category"`
	Icon     string `json:"icon"`
	Gradient string `json:"gradient"`
	Badge    string `json:"badge"`
	Name     string `json:"name"`
	Duration string `json:"duration"`
	Price    string `json:"price"`
	Currency string `json:"currency"`
	Unit     string `json:"unit"`
	IsActive bool   `json:"isActive"`
	ImageURL string `json:"imageUrl"`
}
```

with:

```go
type productResponse struct {
	ID       int    `json:"id"`
	Slug     string `json:"slug"`
	Category string `json:"category"`
	Icon     string `json:"icon"`
	Gradient string `json:"gradient"`
	Badge    string `json:"badge"`
	Name     string `json:"name"`
	Duration string `json:"duration"`
	Price    string `json:"price"`
	Currency string `json:"currency"`
	Unit     string `json:"unit"`
	IsActive bool   `json:"isActive"`
	ImageURL string `json:"imageUrl"`
	// SortOrder is a pointer so it's omitted from the JSON entirely (not
	// just zero-valued) for non-admin callers — omitempty on a *int drops
	// it only when nil, whereas an `int` would drop a real value of 0.
	SortOrder *int `json:"sortOrder,omitempty"`
}
```

- [ ] **Step 5: Populate `SortOrder` only for admin callers in `productHandlers.list`**

In `backend/handlers.go`, replace:

```go
func (h *productHandlers) list(w http.ResponseWriter, r *http.Request) {
	includeInactive := h.auth.isAdmin(r)

	products, err := h.store.ListProducts(r.Context(), includeInactive)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load products.")
		return
	}

	out := make([]productResponse, 0, len(products))
	for _, p := range products {
		out = append(out, productResponse{
			ID:       p.ID,
			Slug:     p.Slug,
			Category: p.Category,
			Icon:     p.Icon,
			Gradient: p.Gradient,
			Badge:    p.Badge,
			Name:     p.Name,
			Duration: p.Duration,
			Price:    p.Price,
			Currency: p.Currency,
			Unit:     p.Unit,
			IsActive: p.IsActive,
			ImageURL: p.ImageURL,
		})
	}

	writeJSON(w, http.StatusOK, out)
}
```

with:

```go
func (h *productHandlers) list(w http.ResponseWriter, r *http.Request) {
	isAdmin := h.auth.isAdmin(r)

	products, err := h.store.ListProducts(r.Context(), isAdmin)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load products.")
		return
	}

	out := make([]productResponse, 0, len(products))
	for _, p := range products {
		resp := productResponse{
			ID:       p.ID,
			Slug:     p.Slug,
			Category: p.Category,
			Icon:     p.Icon,
			Gradient: p.Gradient,
			Badge:    p.Badge,
			Name:     p.Name,
			Duration: p.Duration,
			Price:    p.Price,
			Currency: p.Currency,
			Unit:     p.Unit,
			IsActive: p.IsActive,
			ImageURL: p.ImageURL,
		}
		if isAdmin {
			sortOrder := p.SortOrder
			resp.SortOrder = &sortOrder
		}
		out = append(out, resp)
	}

	writeJSON(w, http.StatusOK, out)
}
```

Note: this reuses the existing `includeInactive` local var's role — it was already exactly `h.auth.isAdmin(r)`, so renaming it to `isAdmin` and passing it to both `ListProducts` (as before) and the new per-item gate is a one-variable change, not two separate admin checks.

- [ ] **Step 6: Build**

Run: `cd /Users/frontend/workspace/me-github/myteslahubs-web/backend && go build ./...`
Expected: no output.

- [ ] **Step 7: Deploy and verify against the live API**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web/backend
GOOS=linux GOARCH=amd64 go build -o /tmp/myteslahubs-backend-new .
scp -i ~/.ssh/youtube-remote-webrtc_ed25519 /tmp/myteslahubs-backend-new root@157.180.73.79:/opt/myteslahubs-backend/myteslahubs-backend-new
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "chown myteslahubs-backend:myteslahubs-backend /opt/myteslahubs-backend/myteslahubs-backend-new && chmod 755 /opt/myteslahubs-backend/myteslahubs-backend-new && mv /opt/myteslahubs-backend/myteslahubs-backend-new /opt/myteslahubs-backend/myteslahubs-backend && systemctl restart myteslahubs-backend && sleep 1 && systemctl is-active myteslahubs-backend"
rm /tmp/myteslahubs-backend-new
```
Expected: `active`.

```bash
echo "--- anonymous: sortOrder must be absent ---"
curl -s https://myteslahubs.com/api/products --max-time 10 | python3 -c "
import json, sys
d = json.load(sys.stdin)
print('any has sortOrder:', any('sortOrder' in p for p in d))
"

echo "--- admin: sortOrder must be present ---"
ADMIN_TOKEN=$(curl -s -X POST https://identity.myteslahubs.com/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"identifier":"admin","password":"admin12345"}' --max-time 10 | python3 -c "import json,sys; print(json.load(sys.stdin)['data']['token'])")
curl -s https://myteslahubs.com/api/products -H "Authorization: Bearer $ADMIN_TOKEN" --max-time 10 | python3 -c "
import json, sys
d = json.load(sys.stdin)
print('all have sortOrder:', all('sortOrder' in p for p in d))
print('sample:', d[0]['id'], d[0].get('sortOrder'))
"
```
Expected: `any has sortOrder: False`, `all have sortOrder: True`, sample shows a real integer.

- [ ] **Step 8: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add backend/store.go backend/handlers.go
git commit -m "feat(backend): expose product sortOrder to admin-authenticated callers only

Product/ListProducts now carry sort_order from the DB. productResponse
gains a SortOrder *int field, populated only when the caller is
admin-authenticated (same isAdmin check that already gates
includeInactive) — omitempty on the pointer means anonymous callers
never see the field at all, not even as 0.

Verified live: GET /api/products with no auth omits sortOrder from
every item; with an admin Bearer token, every item includes it."
```

---

## Task 2: Frontend — admin session helper (`app/adminSession.js`)

**Files:**
- Create: `app/adminSession.js`

**Interfaces:**
- Produces: `async function verifyAdminToken(token)` → `Promise<boolean>`; `async function isAdminRequest()` → `Promise<boolean>`; `async function getAdminToken()` → `Promise<string|null>`
- Consumes (by later tasks): Task 3's login action calls `verifyAdminToken` before setting the cookie; Task 5's `/magaza` page calls `isAdminRequest()` and `getAdminToken()`

- [ ] **Step 1: Write `app/adminSession.js`**

```js
import { cookies } from "next/headers";

const IDENTITY_BASE_URL = process.env.IDENTITY_SERVICE_URL || "https://identity.myteslahubs.com/api/v1";
const ADMIN_USER_ID = process.env.ADMIN_USER_ID;
const COOKIE_NAME = "admin_session";

// Calls identity.myteslahubs.com's GET /users/{id} with the given token as
// Bearer auth — mirrors backend/auth.go's AdminAuth.isAdmin exactly (same
// endpoint, same two checks: the returned id matches the allowlisted admin
// account, and its status is ACTIVE). Never trusts a token's mere presence
// or a decoded-but-unverified JWT; always makes the live call so a
// deactivated admin account loses access immediately.
export async function verifyAdminToken(token) {
  if (!token || !ADMIN_USER_ID) return false;

  try {
    const response = await fetch(`${IDENTITY_BASE_URL}/users/${ADMIN_USER_ID}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;

    const body = await response.json();
    return body?.data?.id === ADMIN_USER_ID && body?.data?.status === "ACTIVE";
  } catch {
    return false;
  }
}

// Reads the raw admin_session cookie value, if present — used where a
// caller needs to forward the token itself (e.g. as a Bearer header to the
// Go backend), not just a yes/no admin check.
export async function getAdminToken() {
  const cookieStore = await cookies();
  return cookieStore.get(COOKIE_NAME)?.value || null;
}

// The main "is this request from the admin?" check most pages call. Always
// re-verifies against the identity service — see verifyAdminToken's comment
// for why a cached/local-only check isn't good enough here.
export async function isAdminRequest() {
  const token = await getAdminToken();
  if (!token) return false;
  return verifyAdminToken(token);
}

export const ADMIN_SESSION_COOKIE_NAME = COOKIE_NAME;
```

- [ ] **Step 2: Verify the file has no syntax errors**

Run: `cd /Users/frontend/workspace/me-github/myteslahubs-web && node --check app/adminSession.js 2>&1 || node -e "require('@babel/core').transformFileSync('app/adminSession.js', {presets: ['next/babel']})"`

(If `node --check` complains about ESM `import`/`export` syntax, that's expected and not a real error — Next.js's own bundler handles this file, not raw Node. Use `npm run build` in Step 4 below as the real verification instead.)

- [ ] **Step 3: Confirm the two env vars this file reads are documented**

Check `cd /Users/frontend/workspace/me-github/myteslahubs-web && cat next.config.mjs` — no changes needed there; Next.js reads `process.env.*` directly in server-only files like this one without any `next.config.mjs` wiring, unlike client-exposed vars (which would need an `NEXT_PUBLIC_` prefix — not needed here since this file never runs in the browser).

- [ ] **Step 4: Build to confirm the file is syntactically valid and importable**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run build 2>&1 | tail -20
```
Expected: build succeeds (this file isn't imported by any page yet, so Next may tree-shake it out entirely, but a syntax error in it would still fail the build since it's part of the `app/` tree Next scans).

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add app/adminSession.js
git commit -m "feat(admin): add server-side admin session helper

app/adminSession.js exposes verifyAdminToken(token), getAdminToken(),
and isAdminRequest() — all re-verify against identity.myteslahubs.com
on every call (GET /users/{ADMIN_USER_ID}), mirroring backend/auth.go's
AdminAuth.isAdmin exactly. No local JWT decoding, no trusting a
cookie's mere presence — a deactivated admin account loses access
within one request even with a still-unexpired cookie."
```

---

## Task 3: Frontend — hidden login route (`/admin-login`)

**Files:**
- Create: `app/admin-login/actions.js`
- Create: `app/admin-login/page.js`
- Create: `app/admin-login/page.module.css`

**Interfaces:**
- Consumes: `verifyAdminToken` from `app/adminSession.js` (Task 2), `ADMIN_SESSION_COOKIE_NAME` from `app/adminSession.js`
- Produces: `loginAdmin(formData)` Server Action — on success sets the `admin_session` cookie and redirects to `/`; on failure returns `{error: "..."}` for the form to display

- [ ] **Step 1: Write the Server Action**

Create `app/admin-login/actions.js`:

```js
"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyAdminToken, ADMIN_SESSION_COOKIE_NAME } from "../adminSession";

const IDENTITY_BASE_URL = process.env.IDENTITY_SERVICE_URL || "https://identity.myteslahubs.com/api/v1";

// One generic failure message for every failure mode (wrong username, wrong
// password, a valid identity.myteslahubs.com login that just isn't the
// admin account) — deliberately never distinguishes which, so a probe
// against this hidden URL learns nothing from the response.
const GENERIC_ERROR = "Yanlış istifadəçi adı və ya parol.";

export async function loginAdmin(formData) {
  const identifier = formData.get("identifier");
  const password = formData.get("password");

  if (!identifier || !password) {
    return { error: GENERIC_ERROR };
  }

  let token;
  try {
    const response = await fetch(`${IDENTITY_BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier, password }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      return { error: GENERIC_ERROR };
    }
    const body = await response.json();
    token = body?.data?.token;
  } catch {
    return { error: GENERIC_ERROR };
  }

  if (!token) {
    return { error: GENERIC_ERROR };
  }

  // A successful identity.myteslahubs.com login only proves the credentials
  // are valid for SOME account there — it does not prove that account is
  // this site's admin. Re-check ownership before minting a cookie, exactly
  // as the design spec requires.
  const isAdmin = await verifyAdminToken(token);
  if (!isAdmin) {
    return { error: GENERIC_ERROR };
  }

  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
  });

  redirect("/");
}
```

- [ ] **Step 2: Write the login page**

Create `app/admin-login/page.module.css`:

```css
.wrap {
  min-height: 60vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
}

.card {
  width: 100%;
  max-width: 360px;
  background: var(--bg-soft);
  border-radius: 16px;
  padding: 32px;
}

.card h1 {
  font-size: 1.3rem;
  font-weight: 700;
  margin: 0 0 20px;
}

.card label {
  display: block;
  font-size: .82rem;
  font-weight: 600;
  color: var(--muted);
  margin-bottom: 6px;
  margin-top: 14px;
}

.card input {
  width: 100%;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--line);
  font-size: .95rem;
  box-sizing: border-box;
}

.card button {
  width: 100%;
  margin-top: 22px;
  padding: 12px;
  border-radius: 8px;
  border: none;
  background: var(--ink);
  color: #fff;
  font-weight: 600;
  font-size: .9rem;
  cursor: pointer;
}

.card button:disabled {
  opacity: .6;
  cursor: default;
}

.error {
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #fdecea;
  color: #a11c1c;
  font-size: .85rem;
}
```

Create `app/admin-login/page.js`:

```jsx
"use client";

import { useState } from "react";
import { loginAdmin } from "./actions";
import styles from "./page.module.css";

export default function AdminLoginPage() {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    const formData = new FormData(event.target);
    const result = await loginAdmin(formData);
    // A successful loginAdmin() call never returns — it calls redirect(),
    // which throws internally to unwind to Next's router. Reaching this
    // line at all means it returned normally, i.e. it failed.
    if (result?.error) {
      setError(result.error);
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.card}>
        <h1>Giriş</h1>
        <form onSubmit={handleSubmit}>
          <label htmlFor="admin-identifier">İstifadəçi adı</label>
          <input id="admin-identifier" name="identifier" autoComplete="username" required />

          <label htmlFor="admin-password">Parol</label>
          <input id="admin-password" name="password" type="password" autoComplete="current-password" required />

          <button type="submit" disabled={submitting}>
            {submitting ? "..." : "Daxil ol"}
          </button>
        </form>
        {error && <div className={styles.error}>{error}</div>}
      </div>
    </div>
  );
}
```

Note: this page is NOT wrapped by any admin check itself — it's the login form, reachable by anyone who knows the URL, same as any login page. `redirect()` inside a Server Action called from a Client Component throws a special Next.js-internal exception that the framework catches to perform the navigation; this is standard Next 16 Server Action behavior, not an error condition, which is why `handleSubmit` above only handles the `{error}` return case.

- [ ] **Step 3: Build**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run build 2>&1 | tail -25
```
Expected: build succeeds, route list includes `/admin-login`.

- [ ] **Step 4: Manual verification in dev**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run dev > /tmp/nextdev-admin.log 2>&1 &
sleep 4
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/admin-login
```
Expected: `200`.

Then, using the browser (this step cannot be curl-verified since the cookie is `httpOnly` and the form is a Client Component requiring real JS execution — see Task 1's earlier lesson in this same conversation about curl vs. real browser testing for client-rendered content): open `http://localhost:3000/admin-login`, submit with the real admin credentials (username `admin`, the password already used elsewhere in this codebase's verification commands), confirm it redirects to `/` and that dev tools' Application/Storage tab shows an `admin_session` cookie with `HttpOnly` checked.

```bash
kill %1 2>/dev/null
```

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add app/admin-login/
git commit -m "feat(admin): add hidden /admin-login route

No link anywhere in the UI — reachable only by typing the URL. The
Server Action calls identity.myteslahubs.com/auth/login, then
verifies the returned token actually belongs to the allowlisted admin
account (verifyAdminToken) before setting anything, so a valid login
for some other identity.myteslahubs.com account can never mint an
admin_session cookie. All failure modes (wrong credentials, valid but
non-admin login, network error) return the same generic message.

Verified: build succeeds, /admin-login returns 200 in dev, manual
browser login sets an HttpOnly admin_session cookie and redirects to
/."
```

---

## Task 4: Frontend — logout route

**Files:**
- Create: `app/admin-logout/route.js`

**Interfaces:**
- Consumes: `ADMIN_SESSION_COOKIE_NAME` from `app/adminSession.js` (Task 2)

- [ ] **Step 1: Write the Route Handler**

Create `app/admin-logout/route.js`:

```js
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_SESSION_COOKIE_NAME } from "../adminSession";

export async function GET() {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_SESSION_COOKIE_NAME);
  redirect("/");
}
```

- [ ] **Step 2: Build**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run build 2>&1 | tail -20
```
Expected: build succeeds, route list includes `/admin-logout`.

- [ ] **Step 3: Manual verification in dev**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run dev > /tmp/nextdev-logout.log 2>&1 &
sleep 4
curl -s -o /dev/null -w "%{http_code}\n" -L http://localhost:3000/admin-logout
kill %1 2>/dev/null
```
Expected: `200` (the final page after following the redirect to `/`).

- [ ] **Step 4: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add app/admin-logout/
git commit -m "feat(admin): add /admin-logout route

Clears the admin_session cookie and redirects to /."
```

---

## Task 5: Frontend — `/magaza` admin-only proof-of-concept block

**Files:**
- Modify: `app/magaza/page.js`
- Modify: `app/magaza/page.module.css`

**Interfaces:**
- Consumes: `isAdminRequest()`, `getAdminToken()` from `app/adminSession.js` (Task 2); `sortOrder` field on each product from `GET /api/products` when an admin `Bearer` token is forwarded (Task 1)

- [ ] **Step 1: Update `getProducts` to forward the admin token**

In `app/magaza/page.js`, replace:

```jsx
import Breadcrumb from "../components/Breadcrumb";
import PageHero from "../components/PageHero";
import FilterChips from "./FilterChips";
import styles from "./page.module.css";

// Products live in the backend (products table) so price can be edited
// from the mobile admin app without a code deploy. revalidate keeps the
// page reasonably fresh after such an edit without hitting the backend
// on every single request.
export const revalidate = 60;

async function getProducts() {
  const response = await fetch("https://myteslahubs.com/api/products", {
    next: { revalidate: 60 },
  });
  if (!response.ok) return [];
  return response.json();
}


export default async function MagazaPage() {
  const PRODUCTS = await getProducts();
```

with:

```jsx
import Breadcrumb from "../components/Breadcrumb";
import PageHero from "../components/PageHero";
import FilterChips from "./FilterChips";
import { isAdminRequest, getAdminToken } from "../adminSession";
import styles from "./page.module.css";

// Products live in the backend (products table) so price can be edited
// from the mobile admin app without a code deploy. revalidate keeps the
// page reasonably fresh after such an edit without hitting the backend
// on every single request. When called with an admin token, this same
// revalidate window is scoped separately by fetch's cache key (which
// includes headers only when they affect the response — Next tags this
// per the Authorization header's presence), so the admin and anonymous
// views don't clobber each other's cache entry.
export const revalidate = 60;

async function getProducts(adminToken) {
  const headers = adminToken ? { Authorization: `Bearer ${adminToken}` } : {};
  const response = await fetch("https://myteslahubs.com/api/products", {
    headers,
    next: { revalidate: 60 },
  });
  if (!response.ok) return [];
  return response.json();
}


export default async function MagazaPage() {
  const isAdmin = await isAdminRequest();
  const adminToken = isAdmin ? await getAdminToken() : null;
  const PRODUCTS = await getProducts(adminToken);
```

- [ ] **Step 2: Render the admin-only badge on each card**

In `app/magaza/page.js`, replace:

```jsx
          {PRODUCTS.map((product) => (
            <div className={styles.shopCard} key={product.id}>
              {product.imageUrl ? (
```

with:

```jsx
          {PRODUCTS.map((product) => (
            <div className={styles.shopCard} key={product.id}>
              {isAdmin && (
                <div className={styles.adminBadge}>
                  #{product.id} · sıra {product.sortOrder}
                </div>
              )}
              {product.imageUrl ? (
```

- [ ] **Step 3: Add the `.adminBadge` CSS**

In `app/magaza/page.module.css`, append:

```css
.adminBadge {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 2;
  font-size: .68rem;
  font-weight: 700;
  padding: 4px 10px;
  border-radius: 10px;
  background: #cc0000;
  color: #fff;
  letter-spacing: .02em;
}
```

(`.shopCard` already has `position: relative`, so `position: absolute` here anchors correctly to the card, not the page.)

- [ ] **Step 4: Build**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run build 2>&1 | tail -25
```
Expected: build succeeds.

- [ ] **Step 5: Verify in dev — anonymous view has no badge**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run dev > /tmp/nextdev-magaza.log 2>&1 &
sleep 4
curl -s http://localhost:3000/magaza | grep -o "adminBadge" | head -1
kill %1 2>/dev/null
```
Expected: no output (grep finds nothing) — an anonymous request has no `admin_session` cookie, so `isAdminRequest()` returns false and the badge never renders.

- [ ] **Step 6: Verify in dev — admin view shows the badge (real browser required)**

As in Task 3 Step 4, curl cannot carry a real `httpOnly` cookie obtained through a login flow in a way that reflects genuine browser behavior end-to-end, so verify manually: log in via `/admin-login` in a browser (Task 3), then navigate to `/magaza`, and confirm each product card shows a small red "`#<id> · sıra <n>`" badge in its top-right corner. Log out via `/admin-logout` and confirm the badges disappear on a fresh load of `/magaza`.

- [ ] **Step 7: Commit**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
git add app/magaza/page.js app/magaza/page.module.css
git commit -m "feat(admin): show id/sortOrder badge on /magaza for admin only

Proof-of-concept for the hidden-admin-view pattern: isAdminRequest()
gates a small red badge on each product card showing its id and
sort_order, forwarded from the backend via the admin cookie's token
as a Bearer header on the products fetch. Anonymous visitors see
nothing different — same page, same URL, extra content only for a
logged-in admin.

Verified: anonymous /magaza has no adminBadge in its HTML; logging in
via /admin-login and revisiting /magaza shows the badge on every
card; logging out via /admin-logout removes it again."
```

---

## Task 6: Deploy — configure production env vars and roll out

**Files:** none (deploy-only task)

- [ ] **Step 1: Add the two new env vars to the frontend's systemd unit on the server**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "systemctl cat myteslahubs-backend | grep ADMIN_USER_ID"
```
This confirms the exact `ADMIN_USER_ID` value already in use by the Go backend (needed so the frontend checks the *same* admin account, not a different one) — copy that value for the next command; do not invent or guess it.

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "grep ADMIN_USER_ID /opt/myteslahubs-backend/.env"
```

Then, using the value that command prints (referred to below as `<ADMIN_USER_ID>`):

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "mkdir -p /etc/systemd/system/myteslahubs-web.service.d && cat > /etc/systemd/system/myteslahubs-web.service.d/admin.conf <<'EOF'
[Service]
Environment=IDENTITY_SERVICE_URL=https://identity.myteslahubs.com/api/v1
EOF
"
```

Then append the real admin ID (this two-step split keeps the ID out of this plan document's own text — the plan is committed to a public-ish docs repo, and while the ID isn't a secret credential by itself, it directly identifies the admin account and shouldn't be needlessly duplicated in version control):

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "echo \"Environment=ADMIN_USER_ID=\$(grep ADMIN_USER_ID /opt/myteslahubs-backend/.env | cut -d= -f2)\" >> /etc/systemd/system/myteslahubs-web.service.d/admin.conf
systemctl daemon-reload
cat /etc/systemd/system/myteslahubs-web.service.d/admin.conf"
```
Expected output shows both `Environment=` lines with the real ID filled in (visible on the server, not echoed back into this plan/chat).

- [ ] **Step 2: Build and deploy the frontend**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run build 2>&1 | tail -20
rsync -avz --delete \
  -e "ssh -i ~/.ssh/youtube-remote-webrtc_ed25519" \
  --exclude node_modules --exclude .git --exclude backend --exclude mobile-admin \
  ./ root@157.180.73.79:/opt/myteslahubs-web/
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "cd /opt/myteslahubs-web && npm run build 2>&1 | tail -15 && systemctl restart myteslahubs-web && sleep 2 && systemctl is-active myteslahubs-web"
```
Expected: `active`.

- [ ] **Step 3: Verify `/admin-login` is reachable but unlinked on production**

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://myteslahubs.com/admin-login --max-time 10
curl -s https://myteslahubs.com/ | grep -o "admin-login"
```
Expected: `200` for the first command; no output for the second (confirms no link to it exists on the homepage).

- [ ] **Step 4: Verify the full login → admin-view → logout cycle on production (browser required)**

Open `https://myteslahubs.com/admin-login` in a real browser, log in with the admin credentials, confirm redirect to `https://myteslahubs.com/`. Navigate to `https://myteslahubs.com/magaza` and confirm each product card shows the red `#<id> · sıra <n>` badge. Open a private/incognito window (no cookie) and load `https://myteslahubs.com/magaza` — confirm no badges appear there. Back in the logged-in window, visit `https://myteslahubs.com/admin-logout`, then reload `/magaza` and confirm the badges are gone.

- [ ] **Step 5: Commit nothing further**

This task only deploys and verifies what Tasks 1-5 already committed — no git changes here (the systemd drop-in file lives on the server, not in the repo, per this task's Step 1 note).

---

## Self-Review Notes

**Spec coverage check:**
- Hidden `/admin-login`, no UI link anywhere — Task 3, verified in Task 6 Step 3. ✓
- 30-day `httpOnly` cookie — Task 3 Step 1 (`maxAge: 60 * 60 * 24 * 30`, `httpOnly: true`). ✓
- `isAdminRequest()` helper any page can call — Task 2. ✓
- One concrete admin-only block on `/magaza` (id + sort_order) — Task 5. ✓
- `/admin-logout` — Task 4. ✓
- Login only accepted for the allowlisted admin account, not any valid identity.myteslahubs.com login — Task 3 Step 1's `verifyAdminToken(token)` check before setting the cookie. ✓
- Generic failure message regardless of cause — Task 3 Step 1's single `GENERIC_ERROR` constant used on every failure branch. ✓
- No new backend admin *routes*, `sortOrder` added to the existing `GET /api/products` response gated by existing `isAdmin` check — Task 1. ✓
- No inline editing capability — confirmed no such UI was added anywhere in Tasks 3-5; the badge in Task 5 is read-only text.

**Known follow-up (explicitly out of scope per the spec, not a gap):** admin-only content on pages other than `/magaza` — the spec calls `/magaza`'s badge "the first real usage and a template," with other pages' admin-only content left for later work once this foundation exists.
