# MyTeslaHubs — Hidden Admin View Design

## Goal

Let the site's admin log in through a completely unlinked URL and, once
logged in, see admin-only content inline on the same public pages regular
visitors already browse — not a separate dashboard, a hidden extra layer on
top of existing pages.

## Scope

1. A hidden login route (`/admin-login`) authenticating against the existing
   `identity.myteslahubs.com` service — the same admin account the
   mobile-admin app already uses.
2. A 30-day `httpOnly` session cookie set on successful login.
3. A small server-side helper (`isAdminRequest()`) any page can call to
   decide whether to render its admin-only block.
4. One concrete admin-only block, added to `/magaza`, as the first real
   usage and a template for adding more later: each product card shows an
   admin-only overlay with its raw `id` and current `sort_order` — deliberately
   minimal, chosen only to prove the plumbing end-to-end. Additional
   admin-only content on other pages is out of scope for this spec and will
   be follow-up work once this foundation exists.
5. A `/admin-logout` route to clear the cookie.

## Out of scope

- Any new backend (Go) admin endpoints — this reuses the existing
  `identity.myteslahubs.com` login API and the existing `AdminAuth` pattern's
  *idea*, but implemented in Next.js since the cookie must be set/read on the
  Next.js side, not the Go API side.
- A visible "Login" link anywhere in the UI — `/admin-login` is reached only
  by typing it directly.
- Role-based permissions — same as the rest of this codebase, there is a
  single operator account, not a role system.
- Editing capability from these admin-only blocks (e.g. no inline "save"
  buttons) — this spec only covers *seeing* hidden content, not editing
  it from the public site. Editing already lives in the mobile-admin app.

## Authentication flow

`/admin-login` is a normal page (not under any existing layout section,
reachable at that exact path, no nav link anywhere) with a username/password
form. On submit:

1. A Next.js Route Handler (`app/admin-login/actions.js`'s server action, or
   `app/api/admin-session/route.js` — implementation detail for the plan)
   calls `POST https://identity.myteslahubs.com/api/v1/auth/login` with
   `{identifier, password}`, exactly like the mobile-admin app's own login.
   The response shape is `{success: true, data: {token: "...", ...}}` —
   confirmed against the live identity service during prior work on this
   codebase (used the same call to mint a test admin token when verifying
   the product-translations endpoints).
2. On success, the identity service returns a token at `data.token`. The
   Next.js server checks that the token actually belongs to the allowlisted
   admin account (calls `GET /api/v1/users/{ADMIN_USER_ID}` with it as
   `Bearer` auth, same check `isAdminRequest()` does later — see below) before
   setting anything, so a valid-but-non-admin identity.myteslahubs.com login
   can never mint an admin_session cookie. Only then does it set an
   `httpOnly`, `secure`, `sameSite: lax` cookie (name: `admin_session`)
   containing that token, `maxAge` 30 days.
3. On failure (wrong credentials, or the account isn't the allowlisted admin
   ID), the login page shows a generic "Yanlış istifadəçi adı və ya parol"
   error — never distinguishes "wrong password" from "wrong username" from
   "not an admin", so the failure path leaks no information to someone
   probing the hidden URL.
4. After login, redirect to `/` (the homepage) — there is no dedicated admin
   landing page, since the whole point is that admin content is woven into
   the existing pages.

`/admin-logout` clears the cookie and redirects to `/`.

## Checking admin status on a page

A helper, `app/adminSession.js`:

```js
export async function isAdminRequest() {
  const token = (await cookies()).get("admin_session")?.value;
  if (!token) return false;
  // calls identity.myteslahubs.com/api/v1/users/{ADMIN_USER_ID} with this
  // token as Bearer auth, same live-status re-check AdminAuth.isAdmin does
  // in the Go backend — never trusts the cookie's mere presence, always
  // re-verifies against the identity service on every call.
  ...
}
```

Any Server Component page calls `const isAdmin = await isAdminRequest();` and
conditionally renders an admin-only block. This makes a live network call to
the identity service on every page load where it's used — acceptable given
this site's traffic level and the 5-second timeout pattern already used in
the Go backend's own `AdminAuth`.

## Data flow for the /magaza proof-of-concept block

`/magaza`'s existing `getProducts()` call already returns each product's
`id`; `sort_order` is not currently in the public API response shape
(`productResponse` in the Go backend omits it deliberately, since ordering is
an internal admin concern). Two options for the plan to decide between:

- **(a)** Add `sortOrder` to `productResponse` unconditionally (it's not
  sensitive) and just gate *rendering* it client-side by `isAdmin` — simpler,
  one Go backend change.
- **(b)** Have the Go backend include `sortOrder` in the JSON response only
  when the request is itself authenticated as admin (mirroring how
  `includeInactive` already branches on `isAdmin` in `productHandlers.list`)
  — more consistent with the existing "admin gets more" pattern in that
  handler, but requires the Next.js page's server-side product fetch to
  forward the admin cookie's token as a `Bearer` header to the Go API.

Recommended: **(b)**, since it keeps the "extra data only for admin" logic
in one place (the Go handler) rather than splitting it between a public API
response and client-side JS gating, and it matches the codebase's existing
convention in `productHandlers.list`.

## Security notes

- The cookie is `httpOnly` so it can't be read or exfiltrated via XSS in
  client-side JS.
- `isAdminRequest()` re-validates against the identity service on every
  call rather than trusting a decoded JWT locally — consistent with the Go
  backend's existing `AdminAuth.isAdmin`, and means a revoked/deactivated
  admin account loses access within one request even with a still-unexpired
  cookie.
- `/admin-login`'s failure message is intentionally generic (see above).
- No rate limiting is added to `/admin-login` in this spec — the existing
  identity service itself is assumed to already rate-limit login attempts
  (as it does for the mobile-admin app and driving-app's login gate per
  prior work); if it doesn't, that's a gap in the identity service itself,
  not something to duplicate here.
