# MyTeslaHubs — Customer Accounts, Addresses and Physical Products (Design)

Date: 2026-09-25
Repo affected: `myteslahubs-web` (site + Go backend + mobile-admin). Specs/plans live here in `react-practice`.

## 1. Goal

Let a customer register and log in on myteslahubs.com, keep several delivery addresses on a profile, pick a product from a new **physical** category in the store, and place an order that is tied to their account. Existing digital products keep the current guest order form.

## 2. Decisions (from the discussion)

| Question | Decision |
| --- | --- |
| Account system | Reuse **platform-identity-service** (`identity.myteslahubs.com`); no new password store |
| Login identifier | E-mail (or username) + password. Phone is an optional profile field |
| Addresses | **Several saved addresses** per customer (label, address, phone, one default) |
| New category | Category **kind**: `digital` (default, all existing products) or `physical` (delivery) |
| Login required? | Physical products: **login required**. Digital products: guest order stays as today |
| Order shape | One order = one product with a **quantity** (no cart in this scope) |
| Order status | `new` → `accepted` → `delivered` / `cancelled`; visible to the customer, changed by admin in the mobile app |

Assumption made without an explicit answer: the customer sees order status in their profile (default chosen; change if wrong).

## 3. Architecture

- Register and login are done by identity-service (`POST /auth/register` with name, username, email, optional phone, password; `POST /auth/login` with identifier + password → token). Identity-service stores **no address**.
- The site calls them from Next server actions and keeps the token in an **httpOnly cookie** (same approach as the admin session in `app/adminSession.js`); the token never reaches browser JS.
- The Go backend validates the token against identity-service (same mechanism as `AdminAuth`). A new customer check accepts any valid, active user and never grants admin rights.
- New public pages under `app/[locale]/hesab/...` in all 7 languages: `giris` (login), `qeydiyyat` (register), and `/hesab` (profile, addresses, orders). Navbar shows "Login" or "My account".

## 4. Data model (site database, `main-story` schema)

New migrations, following the existing `runMigrations` convention (`NNNN_snake_case`, `IF NOT EXISTS` where adopting is possible):

- `customer_addresses`: `id SERIAL PK`, `user_id TEXT NOT NULL` (identity-service user id), `label TEXT NOT NULL`, `full_address TEXT NOT NULL`, `phone TEXT`, `is_default BOOLEAN NOT NULL DEFAULT false`, `created_at TIMESTAMPTZ DEFAULT now()`; index on `user_id`; at most one default per user (partial unique index).
- `products.kind TEXT NOT NULL DEFAULT 'digital'` with a CHECK (`digital` | `physical`). Kind is stored per product; the admin gives all products of a physical category the same kind.
- Orders table (`main_story`): add `user_id TEXT` (NULL for guests), `quantity INT NOT NULL DEFAULT 1`, `status TEXT NOT NULL DEFAULT 'new'` (CHECK in `new|accepted|delivered|cancelled`), `delivery_address TEXT` (snapshot copied at order time so later profile edits do not change past orders), `total_price` is computed by the server (see §5).

## 5. API (Go backend)

Customer endpoints (customer token required; a customer only ever touches their own rows — someone else's id returns 404):

- `GET /api/me/addresses`, `POST /api/me/addresses`, `PUT /api/me/addresses/{id}`, `DELETE /api/me/addresses/{id}`, with `is_default` handling (first address becomes default; deleting the default promotes another).
- `GET /api/me/orders`: number, product snapshot, quantity, total, status, address snapshot, created time, in the order's language.

Existing endpoints:

- `POST /api/orders`: unchanged for `digital` products and guests. For a `physical` product the request **must** carry a valid customer token (else 401), `addressId` and `quantity` (1–20). The server loads the address by id **for that user**, copies it to `delivery_address`, reads price/discount from the product row and computes the total itself; client-sent price/address text is ignored for physical orders.
- `PUT /api/orders/{id}/status` (admin only): sets one of the four statuses.
- Product create/update/list responses gain `kind`; admin create/update accepts it. The public list returns it so the site can pick the right form.
- Rate limits: register/login forms on the site side (identity-service already limits); order creation keeps its limiter.

## 6. Site behavior

1. **Register** (`/hesab/qeydiyyat`): name, username, e-mail, optional phone, password (identity-service minimum applies). On success the user is logged in automatically.
2. **Login** (`/hesab/giris`): identifier + password. Wrong credentials show one generic message that does not say which part was wrong. `?next=` returns the user to the product they came from.
3. **Profile** (`/hesab`): profile info, address list (add / edit / delete / set default), order list with status.
4. **Store**: a physical product's button leads to an order form with quantity and a saved-address picker and a live total; a logged-out visitor is sent to login first, then back. Digital products keep the current contact form. No saved address yet → the form links to "add an address".
5. Expired token → redirect to login with `?next=`.
6. All new strings go into `messages/<locale>.json` for all 7 languages; the existing parity check enforces it. Order confirmation reuses the `#0001` order number.

## 7. Mobile admin

- Product editor: a "Type" selector (digital / physical). Physical is only shown in the store for the physical category once the products exist.
- Order card: shows quantity and delivery address for physical orders; buttons to set status (`accepted`, `delivered`, `cancelled`). Admin UI stays Azerbaijani.

## 8. Security and errors

- Token only in an httpOnly, secure cookie; the backend trusts identity-service for identity and never stores passwords.
- Ownership check on every `/api/me/*` row; server-side price and address for physical orders.
- Generic login error; no user enumeration on login.
- Invalid quantity / unknown or foreign address / missing token → 400 / 404 / 401 with clear messages.

## 9. Testing

- Go integration tests (throwaway Postgres, fake identity server as in `translations_test.go`): address CRUD and default rules; foreign-address access → 404; physical order without token → 401; server-computed total; digital guest order unchanged; status change admin-only; migrations adopt an existing table.
- Node tests: message-file parity (already automatic).
- Playwright: register → login → add address → order a physical product → see status in profile; guest digital order still works; logged-out physical order redirects to login and returns.

## 10. Delivery phases (each deployed separately)

1. **Backend**: migrations, address + order + status APIs, tests.
2. **Site**: register/login/profile/addresses, physical order flow, 7-language strings.
3. **Mobile admin**: product kind selector, order status/address view; Release build to the phone.

## 11. Out of scope

Cart with several products, online payment, password reset/e-mail verification (identity-service concern), delivery-fee calculation, stock levels.
