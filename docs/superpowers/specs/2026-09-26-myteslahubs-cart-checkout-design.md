# MyTeslaHubs — Cart, Checkout Popup, Order Statuses and Cargo Addresses (Design)

Date: 2026-09-26
Repo affected: `myteslahubs-web` (site + Go backend + mobile-admin). Builds on the customer-accounts work
(`2026-09-25-myteslahubs-customer-accounts-design.md`), which is live.

Reference: a saved Shopify checkout (RAVPower) was analysed; sections adopted: contact, ship-to with default address and
"use a different address", shipping notice, payment, tip, order summary with quantity badges and dynamic totals.
Left out: discount codes, Shop Pay/PayPal, card-field iframes, tracking pixels.

## 1. Goal

A customer collects several store products in a **cart**, confirms them in a **checkout popup** (approve / cancel / X), and the
order is created as **Pending**. The operator contacts the customer, approves, and moves the order through further statuses.
Delivery addresses can be **cargo-company addresses** (forwarder boxes), which the site recommends.

## 2. Decisions

| Topic | Decision |
| --- | --- |
| Cart | Kept in the browser (localStorage); guests may add; login is required at confirmation and the cart survives the login round trip |
| Popup buttons | **Təsdiq et** creates the order; **İmtina** and **X** close the popup and keep the cart |
| Order status | `pending` → `processing` → `shipped` → `delivered`; `cancelled` from any active status. Forward only; `delivered` and `cancelled` are final |
| Who moves status | New orders start `pending` automatically. The admin moves the rest. The customer may cancel while `pending` |
| Existing orders | `new` → `pending`, `accepted` → `processing`; `delivered` / `cancelled` unchanged |
| Payment | No online payment. The customer picks how they will pay: `after_contact` (default), `bank_transfer`, `cash_on_delivery`. No card data is ever collected |
| Tip | Optional: 0 / 3% / 6% / 9% / custom amount (not more than the subtotal); added to the total and stored as its own line |
| Shipping fee | None. The popup states delivery in 20–25 business days for physical goods |
| Currency | One currency per order (`₼` or `$`); adding a product of the other currency to a non-empty cart is refused with a polite message |
| Digital-only cart | The Ship-to section is hidden; the profile phone is the contact |
| Cargo addresses | Address kind `personal` or `cargo`; cargo companies are admin-managed; the customer adds only their **cargo code** (mandatory); recipient name and line 2 are composed from templates; a cargo address may be abroad |
| Notifications | Operator push per new order (`Yeni Satış`, now with item count and total). No customer push in this scope |
| Privacy | No real company, person, phone or code is seeded anywhere; sample data is fictional |

## 3. Data model

New migrations after `0019`:

- `0020_order_items`: `order_items(id, order_id → main_story(id) ON DELETE CASCADE, product_id → products(id) ON DELETE SET NULL,
  product_name, product_category, product_duration, unit_price NUMERIC(12,2), currency, quantity INT, line_total NUMERIC(12,2))`.
  `main_story` gains `subtotal NUMERIC(12,2)`, `tip_amount NUMERIC(12,2) NOT NULL DEFAULT 0`, `currency TEXT`, `payment_method TEXT`.
  For an order with items, `product_name` holds a summary (`"Gemini Advanced +2"`) and `total_price` the grand total text, so the
  existing admin list keeps working.
- `0021_order_status_pending`: replace the status CHECK with `pending|processing|shipped|delivered|cancelled`; default `pending`;
  update existing rows (`new`→`pending`, `accepted`→`processing`).
- `0022_cargo_companies`: `cargo_companies(id, name, stamp, country, line1, city, state, zip, phone, work_hours, property_type,
  recipient_template, line2_template, is_active, sort_order)`.
- `0023_address_kind`: `customer_addresses` gains `kind TEXT NOT NULL DEFAULT 'personal'` (`personal|cargo`),
  `cargo_company_id INT REFERENCES cargo_companies(id) ON DELETE SET NULL`, `cargo_code TEXT`.

Templates use `{name}` (the customer's name) and `{code}` (their cargo code), e.g. recipient `"{name} {stamp}"`… exact text is
the admin's choice; the server only substitutes the two placeholders.

## 4. API

Orders:
- `POST /api/orders` (customer token) accepts `items: [{productId, quantity}]` (1–20 lines, quantity 1–20 each), `addressId`
  (required when any item is physical, must belong to the caller), `tipPercent` (0,3,6,9) **or** `tipAmount`, `paymentMethod`,
  `locale`. The old single `productId`+`quantity` body keeps working (treated as one item). The server reads every product row,
  rejects hidden/unknown products (400), mixed currencies (400), computes `subtotal`, `tip`, `total`, snapshots the items and the
  address text, creates the order as `pending` and returns `{id, orderNumber, total, currency}`.
- `PUT /api/orders/{id}/status` (admin) accepts only a legal next status; an illegal one is `409`.
- `POST /api/me/orders/{id}/cancel` (customer): only while `pending`, only own order (`404` otherwise).
- `GET /api/me/orders` and the admin list return items and the new fields.

Cargo companies:
- `GET /api/cargo-companies` public (active only, without templates' internals if none are sensitive; includes name, country,
  address fields, phone, work hours, property type, and the code field label).
- Admin CRUD: `GET/POST /api/cargo-companies/all`, `PUT/DELETE /api/cargo-companies/{id}`.

Addresses: `POST/PUT /api/me/addresses` accept `kind`. For `cargo` the body carries `cargoCompanyId`, `cargoCode` and the customer's
base name; the server derives line1, city, state, zip, country, phone from the company and composes recipient name and line 2 from
the templates. A missing/invalid code, unknown or inactive company is `400`.

## 5. Site

- Store cards: **"Səbətə at"** (replaces "Sifariş Ver"); a cart icon with the item count in the navbar; a cart page `/sebet`
  (lines with thumbnail/icon, quantity stepper, remove, running subtotal, stock/delivery notice).
- **Checkout popup** from the cart ("Sifarişi təsdiqlə"): contact (read only) · **Ship to** (default address summary with a
  "Default" badge, "Use a different address" expands the other addresses as radios and a "+ Add cargo address" action) ·
  delivery notice (20–25 business days) · **Payment** (the three options) · **Add tip** · **order summary** (lines with quantity
  badges, Subtotal, Tip, Total, updating live) · buttons **Təsdiq et / İmtina / X**. Focus is trapped and Escape closes.
- Address form and popup share an **address type** choice: personal, or cargo (recommended, with a friendly hint). Cargo: pick the
  company, fields fill and lock, the customer types the cargo code.
- After approval: redirect to `/hesab` with the order number; the cart is cleared. Statuses are shown with a small step tracker
  (Pending → Processing → Shipped → Delivered) or a "Cancelled" badge; a **Cancel** button appears while pending.
- All new text in the seven languages (`messages/*.json`, parity-checked).

## 6. Mobile admin

- Order card: customer name and **phone (tap to call)**, items list, tip, payment method, address text, and buttons for the legal
  next statuses (Processing, Shipped, Delivered, Cancel) with a confirmation.
- **Cargo companies** screen: list, add, edit, hide.
- Product editor: **kind** selector (digital/physical).
- A Release build to the phone after this phase.

## 7. Errors and safety

- Prices, totals, tip limits and addresses are always recomputed/validated on the server; the browser's numbers are a preview.
- A customer only touches their own orders and addresses (404 otherwise); status changes are admin-only except own pending cancel.
- Illegal status transition → 409; hidden product, mixed currency, empty cart → 400; no token → 401.
- Cargo code pattern: letters, digits, `-`, 3–30 characters.

## 8. Testing

Go integration tests (throwaway Postgres, fake identity): multi-item totals, tip rules, currency mixing, hidden products, address
ownership, cargo composition and validation, status machine (all legal and illegal transitions), cancel-own-pending, migration of
old statuses. Node tests for cart helpers. Browser checks: cart → popup → approve/cancel/X, address switching, cargo address,
cart survival through login, mobile layout.

## 9. Phases (each deployed separately)

1. **Backend:** migrations, order items, tip/payment, statuses, cancel, cargo companies, address kind + tests.
2. **Site:** cart, popup, cargo address UI, order tracker, 7-language strings.
3. **Mobile admin:** status buttons, phone tap-to-call, cargo companies screen, product kind, Release build.

## 10. Out of scope

Online card payment, discount codes, customer push/e-mail notifications, shipping fees, stock levels, order editing after creation.
