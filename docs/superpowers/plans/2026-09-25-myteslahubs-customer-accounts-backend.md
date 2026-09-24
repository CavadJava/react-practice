# MyTeslaHubs Customer Accounts — Plan 1: Backend

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or subagent-driven-development). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Go backend support for customer identity, saved addresses, physical products (`kind`), quantity/address-based physical orders and order status — spec sections 3–5, 8 of `docs/superpowers/specs/2026-09-25-myteslahubs-customer-accounts-design.md`.

**Architecture:** A new `CustomerAuth` (like `AdminAuth`) reads the `user_id` claim from the bearer JWT **without trusting it**, then asks identity-service `GET /users/{user_id}` with the same token; identity-service verifies signature and status and only allows a non-superadmin caller to read their *own* user, so a 200 with matching id proves the identity. New `/api/me/*` routes, extended `POST /api/orders`, admin `PUT /api/orders/{id}/status`, and a `kind` column on products.

**Tech Stack:** Go, pgx v5, existing `runMigrations`, integration tests via `scripts/test-backend.sh` (throwaway Postgres + fake identity server).

## Global Constraints

- Migration ids continue after `0014_add_order_locale`: `0015_create_customer_addresses`, `0016_add_product_kind`, `0017_add_order_customer_fields`. Use `IF NOT EXISTS`/`ADD COLUMN IF NOT EXISTS`; unqualified DDL (search_path `main-story`).
- `products.kind` ∈ `digital` (default, every existing product) | `physical`. Order `status` ∈ `new|accepted|delivered|cancelled`, default `new`.
- Physical-product orders: token **required** (401), `quantity` 1–20 (400), `addressId` must belong to the token's user (404 otherwise); server reads unit price (discount if `discountActive` and set) from the product row, computes the total, copies the address text into `delivery_address`; client-sent price/address text is ignored. Digital/guest orders behave exactly as before; a valid optional token only attaches `user_id`.
- A customer only ever reads/changes their own rows; someone else's id → 404, never 403 (no existence leak).
- Errors via `writeError`; success via `writeJSON`; no secrets in code or logs; existing `orders`/`products` JSON stays backward compatible (new fields only added).
- Commit after each task; messages end with `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`. Work on branch `feature/customer-accounts-backend` off `main`.

## File Structure

Create: `backend/customer_auth.go`, `backend/addresses.go`, `backend/customer_test.go`
Modify: `backend/migrations.go`, `backend/store.go` (Product.Kind, GetProduct, order fields, address + status methods), `backend/handlers.go` (createOrderRequest/orderResponse/productResponse/createProductRequest/updateProductRequest, order create logic, `me` orders + status handlers), `backend/main.go` (routes, wiring), `backend/translations_test.go` (harness: fake identity accepts customer JWTs; `orders` handler gets `customers`)

---

## Task 1: Migrations and store types

**Interfaces produced:** `Product.Kind string`; `Store.GetProduct(ctx, id) (Product, error)`; `Address{ID int; UserID, Label, FullAddress, Phone string; IsDefault bool}`; order columns `user_id, quantity, status, delivery_address, product_id, total_price`.

- [ ] Add the three migrations to `migrations.go` (tables/columns per spec §4; `product_id INT REFERENCES products(id) ON DELETE SET NULL`; partial unique index `customer_addresses_one_default_idx ON customer_addresses(user_id) WHERE is_default`).
- [ ] Add `Kind` to `Product`, read/write it in `ListProducts` (both queries), `CreateProduct`, and `productResponse` (`json:"kind"`); `createProductRequest.Kind` (empty → `digital`, other values → 400); `updateProductRequest.Kind *string` (validated the same way; counts as a valid field for the "at least one field" check) with a `Store.UpdateProductKind`.
- [ ] Add `Store.GetProduct` (any active or inactive row; `pgx.ErrNoRows` when missing).
- [ ] Test (`customer_test.go`): `TestProductKind` — default `digital` in list; create with `physical` shows `physical`; invalid kind → 400; `TestMigrationsAddCustomerColumns` — insert an order row and read back `status='new'`, `quantity=1`.
- [ ] Run `./scripts/test-backend.sh`, commit.

## Task 2: Customer auth

**Interface produced:** `newCustomerAuth(identityBaseURL string) *CustomerAuth`; `(*CustomerAuth).userID(r *http.Request) (string, bool)`; `(*CustomerAuth).require(next func(http.ResponseWriter, *http.Request, string)) http.HandlerFunc`.

- [ ] Test first: extend the harness fake identity — token `admin-token` keeps current behavior; any other bearer token is a fake JWT `x.<base64url {"user_id":"cust-…"}>.y`; the fake answers `GET /users/{id}` with 200 `{"success":true,"data":{"id":id,"status":"ACTIVE"}}` only when the path id equals the token's `user_id` (mirrors identity-service's self-only rule), else 403. Add helper `customerToken(id string) string`.
- [ ] Tests: valid token → `userID` returns id; missing header / garbage token / token whose claim names another user (forged) → not ok; `require` writes 401 when not ok.
- [ ] Implement `customer_auth.go`: split token on `.`, base64url-decode the payload, read `user_id`, call `GET {identity}/users/{id}` with the caller's `Authorization`, 5s client timeout, require 200, `data.id == id`, `data.status == "ACTIVE"`.
- [ ] Run tests, commit.

## Task 3: Addresses API

**Interfaces produced:** Store `ListAddresses(ctx, userID)`, `CreateAddress`, `UpdateAddress`, `DeleteAddress`, `GetAddress(ctx, userID, id)`; routes `GET/POST /api/me/addresses`, `PUT/DELETE /api/me/addresses/{id}`.

- [ ] Tests: create two addresses (first becomes default automatically; creating another with `isDefault:true` moves the default); list returns only own; update/delete of another user's id → 404; deleting the default promotes the oldest remaining; missing `label` or `fullAddress` → 400; no token → 401.
- [ ] Implement store methods with transactions for default handling, and `addresses.go` handlers (JSON keys `id,label,fullAddress,phone,isDefault`); wire routes in `main.go` with `customerAuth.require`.
- [ ] Run tests, commit.

## Task 4: Physical orders, my orders, status

**Interfaces produced:** `createOrderRequest{ProductID *int, AddressID *int, Quantity int}`; `orderResponse` gains `status, quantity, deliveryAddress, totalPrice, userId`; `GET /api/me/orders`; `PUT /api/orders/{id}/status` (admin) body `{"status":"accepted"}`.

- [ ] Tests: physical order without token → 401; with token but foreign/unknown `addressId` → 404; quantity 0 or 21 → 400; success → stored `quantity`, `delivery_address` = address text, `total_price` = unit price (discounted when active) × quantity formatted `"%.2f <currency>"`, client-sent `productPrice`/`address` ignored, `user_id` set; digital product guest order unchanged (no token, 201); digital order with token attaches `user_id`; `GET /api/me/orders` returns only the caller's orders, newest first, and 401 without a token; status update: admin ok (204), non-admin 401, invalid status 400, unknown id 404.
- [ ] Implement: in `orderHandlers.create`, when `ProductID` is set load the product (missing → 400) and branch on `Kind`; add `customers *CustomerAuth` to `orderHandlers`; extend `Store.CreateOrder`/`Order`/`OrderRecord`/`ListOrders`; add `Store.ListOrdersByUser`, `Store.UpdateOrderStatus`; parse prices with `strconv.ParseFloat` after replacing `,` with `.` (unparsable price → 500 with a clear log line, never a wrong total).
- [ ] Wire `/api/me/orders` and `/api/orders/{id}/status` in `main.go`, run the full suite (`./scripts/test-backend.sh`), `go vet ./...`, commit.

## Task 5: Rollout

- [ ] Merge to `main`, `./scripts/deploy.sh backend` (auto-rollback on failed health check), verify `GET /api/products` still 200 and includes `kind`, `GET /api/me/addresses` → 401 without a token, push.
