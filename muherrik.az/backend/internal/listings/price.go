package listings

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/limits"
)

// Owner price changes. Every change lands in price_history through the trg_listings_price_history trigger
// (db/migrations/002 + 022); the handler only tags it as source='owner' for that transaction.
// A price-only change keeps an active listing active (no new moderation) — same rule as the full edit form.

const maxPrice = 10_000_000

// bigChange: more than ±50% at once is usually a typo (an extra or missing zero) — the owner has to confirm it.
const bigChange = 0.5

// GET /api/me/listings/{id}/prices — current price + full history (any status, owner only)
func (h *Handler) minePrices(w http.ResponseWriter, r *http.Request) {
	id, u, ok := ownID(w, r)
	if !ok {
		return
	}
	var price, azn float64
	var cur, status string
	err := h.repo.db.QueryRow(r.Context(), `SELECT price::float8, currency::text, price_azn::float8, status::text FROM listings WHERE id = $1 AND user_id = $2`,
		id, u.ID).Scan(&price, &cur, &azn, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "elan tapılmadı")
		return
	} else if err != nil {
		h.priceFail(w, err)
		return
	}
	hist, err := h.repo.PriceHistory(r.Context(), id)
	if err != nil {
		h.priceFail(w, err)
		return
	}
	var used int
	_ = h.repo.db.QueryRow(r.Context(), `SELECT COUNT(*)::int FROM price_history WHERE listing_id = $1 AND source = 'owner' AND changed_at > now() - INTERVAL '24 hours'`, id).Scan(&used)
	httpx.JSON(w, http.StatusOK, map[string]any{"price": price, "currency": cur, "price_azn": azn, "status": status, "history": hist,
		"changes_today": used, "changes_limit": limits.For(r.Context(), u.ID, limits.ListingPricePerDay)})
}

// POST /api/me/listings/{id}/price {"price":38500,"currency":"AZN","confirm":false}
func (h *Handler) minePrice(w http.ResponseWriter, r *http.Request) {
	id, u, ok := ownID(w, r)
	if !ok {
		return
	}
	var in struct {
		Price    float64 `json:"price"`
		Currency string  `json:"currency"`
		Confirm  bool    `json:"confirm"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid JSON")
		return
	}
	if in.Currency == "" {
		in.Currency = "AZN"
	}
	rate, okCur := toAZN[in.Currency]
	if !okCur {
		httpx.Error(w, http.StatusUnprocessableEntity, "valyuta AZN, USD və ya EUR olmalıdır")
		return
	}
	in.Price = math.Round(in.Price*100) / 100
	if in.Price <= 0 || in.Price > maxPrice {
		httpx.Error(w, http.StatusUnprocessableEntity, "qiymət 0-dan böyük və 10 000 000-dan az olmalıdır")
		return
	}
	ctx := r.Context()

	var oldPrice, oldAZN float64
	var oldCur, status string
	err := h.repo.db.QueryRow(ctx, `SELECT price::float8, currency::text, price_azn::float8, status::text FROM listings WHERE id = $1 AND user_id = $2`,
		id, u.ID).Scan(&oldPrice, &oldCur, &oldAZN, &status)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.Error(w, http.StatusNotFound, "elan tapılmadı")
		return
	case err != nil:
		h.priceFail(w, err)
		return
	case status != "active" && status != "pending":
		httpx.Error(w, http.StatusConflict, "yalnız aktiv və ya yoxlamada olan elanın qiyməti dəyişdirilə bilər")
		return
	case oldPrice == in.Price && oldCur == in.Currency:
		httpx.Error(w, http.StatusUnprocessableEntity, "yeni qiymət indiki ilə eynidir")
		return
	}
	newAZN := math.Round(in.Price*rate*100) / 100

	if oldAZN > 0 && !in.Confirm {
		if ratio := newAZN / oldAZN; ratio < 1-bigChange || ratio > 1+bigChange {
			httpx.JSON(w, http.StatusConflict, map[string]any{"need_confirm": true, "change_pct": math.Round((ratio-1)*1000) / 10,
				"error": fmt.Sprintf("Qiymət %s%.0f%% dəyişir. Rəqəmi yoxlayın (artıq və ya əskik sıfır?) və təsdiqləyin.", sign(ratio-1), math.Abs((ratio-1)*100))})
			return
		}
	}

	var today int
	_ = h.repo.db.QueryRow(ctx, `SELECT COUNT(*)::int FROM price_history WHERE listing_id = $1 AND source = 'owner' AND changed_at > now() - INTERVAL '24 hours'`, id).Scan(&today)
	if m := limits.For(ctx, u.ID, limits.ListingPricePerDay); today >= m {
		limits.Refuse(w, r, u.ID, limits.ListingPricePerDay, m, fmt.Sprintf("Bir elanın qiymətini 24 saatda ən çox %d dəfə dəyişmək olar.", m))
		return
	}

	tx, err := h.repo.db.Begin(ctx)
	if err != nil {
		h.priceFail(w, err)
		return
	}
	defer tx.Rollback(ctx)
	// tag the trigger's price_history row as the owner's change (transaction-local)
	if _, err := tx.Exec(ctx, `SELECT set_config('masinbaz.price_source', 'owner', true)`); err != nil {
		h.priceFail(w, err)
		return
	}
	tag, err := tx.Exec(ctx, `UPDATE listings SET price = $3, currency = $4::currency, price_azn = $5, updated_at = now()
		WHERE id = $1 AND user_id = $2 AND status IN ('active','pending')`, id, u.ID, in.Price, in.Currency, newAZN)
	if err != nil {
		h.priceFail(w, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Error(w, http.StatusConflict, "elan dəyişdirilə bilmədi")
		return
	}
	if err := tx.Commit(ctx); err != nil {
		h.priceFail(w, err)
		return
	}
	activity.User(ctx, u.ID, u.Name, "listing.price", id, map[string]any{
		"from": oldPrice, "from_currency": oldCur, "to": in.Price, "to_currency": in.Currency, "from_azn": oldAZN, "to_azn": newAZN})

	hist, _ := h.repo.PriceHistory(ctx, id)
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "price": in.Price, "currency": in.Currency, "price_azn": newAZN, "status": status,
		"history": hist, "changes_today": today + 1, "changes_limit": limits.For(ctx, u.ID, limits.ListingPricePerDay)})
}

func sign(v float64) string {
	if v > 0 {
		return "+"
	}
	return "−"
}

func (h *Handler) priceFail(w http.ResponseWriter, err error) {
	slog.Error("owner price", "err", err)
	httpx.Error(w, http.StatusInternalServerError, "server error")
}
