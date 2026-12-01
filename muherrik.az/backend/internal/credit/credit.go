// Package credit: buying a car on credit.
//   - GET  /api/credit/config               public: the estimate parameters the calculator starts from
//   - POST /api/credit/requests             buyer asks a seller about buying a listing on credit
//   - GET  /api/me/credit-requests          my requests and their status
//   - admin: list/status/config (mounted from the admin package)
//
// We are not a lender: rates here are an admin-set ESTIMATE shown to help the buyer plan. The request is
// delivered to the seller as a normal chat message (so it goes through the usual conversation, bell
// notification and anti-spam rules) and is also listed for admins.
package credit

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/auth"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/limits"
	"github.com/cavadjava/muherrik/backend/internal/notify"
)

const importPhone = "+994000000000" // turbo.az placeholder owner — nobody to talk to

type Config struct {
	Rate       float64 `json:"rate"`         // estimated annual interest, %
	MinDownPct int     `json:"min_down_pct"` // smallest allowed down payment, % of price
	MaxTerm    int     `json:"max_term"`     // months
	MinTerm    int     `json:"min_term"`
}

var defaults = Config{Rate: 16, MinDownPct: 20, MaxTerm: 84, MinTerm: 6}

const maxLoanShare = 0.9 // down payment may not exceed 90% — below that it is no longer a credit

type Handler struct{ db *pgxpool.Pool }

func New(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

// Monthly is the annuity payment for `principal` over n months at `annualPct` % per year.
func Monthly(principal, annualPct float64, n int) float64 {
	if n <= 0 || principal <= 0 {
		return 0
	}
	r := annualPct / 100 / 12
	if r == 0 {
		return principal / float64(n)
	}
	return principal * r / (1 - math.Pow(1+r, -float64(n)))
}

func round2(v float64) float64 { return math.Round(v*100) / 100 }

func (h *Handler) Config(ctx context.Context) Config {
	c := defaults
	rows, err := h.db.Query(ctx, `SELECT key, value::text FROM site_settings WHERE key LIKE 'credit.%'`)
	if err != nil {
		slog.Error("credit config", "err", err)
		return c
	}
	defer rows.Close()
	for rows.Next() {
		var k, v string
		if rows.Scan(&k, &v) != nil {
			continue
		}
		f, err := strconv.ParseFloat(strings.Trim(v, `"`), 64)
		if err != nil {
			continue
		}
		switch k {
		case "credit.rate":
			c.Rate = f
		case "credit.min_down_pct":
			c.MinDownPct = int(f)
		case "credit.max_term":
			c.MaxTerm = int(f)
		}
	}
	return c
}

func (h *Handler) Register(mux *http.ServeMux, require func(http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("GET /api/credit/config", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		httpx.JSON(w, http.StatusOK, h.Config(r.Context()))
	})
	mux.HandleFunc("POST /api/credit/requests", require(h.create))
	mux.HandleFunc("GET /api/me/credit-requests", require(h.mine))
}

type createIn struct {
	ListingID  int64   `json:"listing_id"`
	Down       float64 `json:"down_payment"` // AZN
	TermMonths int     `json:"term_months"`
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	ctx := r.Context()
	var in createIn
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<10)).Decode(&in); err != nil || in.ListingID <= 0 {
		httpx.Error(w, http.StatusBadRequest, "listing_id tələb olunur")
		return
	}
	cfg := h.Config(ctx)

	var sellerID int64
	var price float64
	var sellerPhone *string
	var title string
	err := h.db.QueryRow(ctx, `SELECT l.user_id, l.price_azn::float8, u.phone, b.name || ' ' || m.name || ', ' || l.year
		FROM listings l JOIN users u ON u.id = l.user_id JOIN brands b ON b.id = l.brand_id JOIN models m ON m.id = l.model_id
		WHERE l.id = $1 AND l.status = 'active'`, in.ListingID).Scan(&sellerID, &price, &sellerPhone, &title)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.Error(w, http.StatusNotFound, "elan tapılmadı və ya aktiv deyil")
		return
	case err != nil:
		h.fail(w, err)
		return
	case sellerPhone != nil && *sellerPhone == importPhone:
		httpx.Error(w, http.StatusUnprocessableEntity, "bu elanın satıcısı ilə saytdan əlaqə mümkün deyil")
		return
	case sellerID == u.ID:
		httpx.Error(w, http.StatusUnprocessableEntity, "öz elanınıza kredit sorğusu göndərə bilməzsiniz")
		return
	}

	// validate against the SERVER's rules — the browser calculator is only a preview
	minDown := price * float64(cfg.MinDownPct) / 100
	if in.Down < minDown-0.5 || in.Down > price*maxLoanShare+0.5 {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": fmt.Sprintf("ilkin ödəniş %s – %s ₼ arasında olmalıdır (qiymətin %d%%–%d%%-i)",
			az(minDown), az(price*maxLoanShare), cfg.MinDownPct, int(maxLoanShare*100))})
		return
	}
	if in.TermMonths < cfg.MinTerm || in.TermMonths > cfg.MaxTerm {
		httpx.Error(w, http.StatusUnprocessableEntity, fmt.Sprintf("müddət %d–%d ay arasında olmalıdır", cfg.MinTerm, cfg.MaxTerm))
		return
	}

	// anti-abuse: daily quota (admin-tunable) and one request per listing per 24 h
	var today int
	var last *time.Time
	_ = h.db.QueryRow(ctx, `SELECT
		(SELECT COUNT(*)::int FROM credit_requests WHERE user_id = $1 AND created_at > now() - INTERVAL '24 hours'),
		(SELECT created_at FROM credit_requests WHERE listing_id = $2 AND user_id = $1)`, u.ID, in.ListingID).Scan(&today, &last)
	if last != nil && time.Since(*last) < 24*time.Hour {
		httpx.Error(w, http.StatusConflict, "bu elan üçün sorğunu artıq göndərmisiniz — cavabı Mesajlar bölməsində gözləyin")
		return
	}
	if m := limits.For(ctx, u.ID, limits.CreditPerDay); today >= m {
		limits.Refuse(w, r, u.ID, limits.CreditPerDay, m, fmt.Sprintf("24 saatda ən çox %d kredit sorğusu göndərmək olar.", m))
		return
	}

	loan := price - in.Down
	monthly := round2(Monthly(loan, cfg.Rate, in.TermMonths))
	var id int64
	if err := h.db.QueryRow(ctx, `INSERT INTO credit_requests (listing_id, user_id, seller_id, price_azn, down_azn, term_months, annual_rate, monthly_azn)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		ON CONFLICT (listing_id, user_id) DO UPDATE SET price_azn = EXCLUDED.price_azn, down_azn = EXCLUDED.down_azn, term_months = EXCLUDED.term_months,
			annual_rate = EXCLUDED.annual_rate, monthly_azn = EXCLUDED.monthly_azn, status = 'new', created_at = now(), updated_at = now()
		RETURNING id`, in.ListingID, u.ID, sellerID, round2(price), round2(in.Down), in.TermMonths, cfg.Rate, monthly).Scan(&id); err != nil {
		h.fail(w, err)
		return
	}

	conv := h.sendToSeller(ctx, u, sellerID, in.ListingID, fmt.Sprintf(
		"Salam! Bu maşını kreditlə almaq istəyirəm.\nQiymət: %s ₼ · İlkin ödəniş: %s ₼ (%d%%) · Müddət: %d ay\nTəxmini aylıq ödəniş: %s ₼ (illik ~%s%%).\nKredit və ya hissə-hissə ödəniş şərtləriniz barədə məlumat verə bilərsinizmi?",
		az(price), az(in.Down), int(math.Round(in.Down/price*100)), in.TermMonths, az(monthly), trimFloat(cfg.Rate)))

	activity.User(ctx, u.ID, u.Name, "credit.request", in.ListingID, map[string]any{"down": in.Down, "term": in.TermMonths, "monthly": monthly})
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": id, "monthly": monthly, "loan": round2(loan), "total": round2(monthly * float64(in.TermMonths)),
		"conversation_id": conv, "listing": title})
}

// sendToSeller puts the request into the buyer↔seller conversation (creating it when needed) and rings the
// seller's bell — the same rows and notification the chat package produces for a normal message.
func (h *Handler) sendToSeller(ctx context.Context, u *auth.User, sellerID, listingID int64, text string) int64 {
	var conv int64
	if err := h.db.QueryRow(ctx, `INSERT INTO conversations (listing_id, buyer_id, seller_id) VALUES ($1, $2, $3)
		ON CONFLICT (listing_id, buyer_id) DO UPDATE SET last_message_at = now() RETURNING id`, listingID, u.ID, sellerID).Scan(&conv); err != nil {
		slog.Error("credit: conversation", "err", err)
		return 0
	}
	if _, err := h.db.Exec(ctx, `INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, $3)`, conv, u.ID, text); err != nil {
		slog.Error("credit: message", "err", err)
		return conv
	}
	name := u.Name
	if name == "" {
		name = "İstifadəçi"
	}
	notify.Send(ctx, sellerID, notify.N{Kind: "chat.message", Title: "💳 " + name + " kreditlə almaq istəyir", Body: text,
		Link: "/mesajlar?c=" + strconv.FormatInt(conv, 10), Dedupe: "chat:" + strconv.FormatInt(conv, 10), Refresh: true})
	return conv
}

type MyRequest struct {
	ID         int64     `json:"id"`
	ListingID  int64     `json:"listing_id"`
	Title      string    `json:"title"`
	Price      float64   `json:"price_azn"`
	Down       float64   `json:"down_azn"`
	TermMonths int       `json:"term_months"`
	Monthly    float64   `json:"monthly_azn"`
	Status     string    `json:"status"`
	At         time.Time `json:"at"`
	Conv       *int64    `json:"conversation_id"`
}

func (h *Handler) mine(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	rows, err := h.db.Query(r.Context(), `SELECT c.id, c.listing_id, b.name || ' ' || m.name || ', ' || l.year, c.price_azn::float8, c.down_azn::float8,
		c.term_months, c.monthly_azn::float8, c.status, c.created_at,
		(SELECT id FROM conversations v WHERE v.listing_id = c.listing_id AND v.buyer_id = c.user_id)
		FROM credit_requests c JOIN listings l ON l.id = c.listing_id JOIN brands b ON b.id = l.brand_id JOIN models m ON m.id = l.model_id
		WHERE c.user_id = $1 ORDER BY c.created_at DESC LIMIT 50`, u.ID)
	if err != nil {
		h.fail(w, err)
		return
	}
	items, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (MyRequest, error) {
		var x MyRequest
		return x, row.Scan(&x.ID, &x.ListingID, &x.Title, &x.Price, &x.Down, &x.TermMonths, &x.Monthly, &x.Status, &x.At, &x.Conv)
	})
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": items})
}

// ---- admin (the admin package wraps these with its token auth) ----

type AdminRow struct {
	MyRequest
	UserID    int64   `json:"user_id"`
	UserName  *string `json:"user_name"`
	UserEmail *string `json:"user_email"`
	SellerID  int64   `json:"seller_id"`
	Rate      float64 `json:"annual_rate"`
}

// GET /api/admin/credit/requests?status=new|processing|closed&page=&limit=
func (h *Handler) AdminList(w http.ResponseWriter, r *http.Request, _ string) {
	page, limit, offset := httpx.Paging(r, 20, 100)
	status := r.URL.Query().Get("status")
	sqlText := `SELECT c.id, c.listing_id, b.name || ' ' || m.name || ', ' || l.year, c.price_azn::float8, c.down_azn::float8, c.term_months,
		c.monthly_azn::float8, c.status, c.created_at, NULL::bigint, u.id, u.full_name, u.email, c.seller_id, c.annual_rate::float8, COUNT(*) OVER()
		FROM credit_requests c JOIN users u ON u.id = c.user_id JOIN listings l ON l.id = c.listing_id
		JOIN brands b ON b.id = l.brand_id JOIN models m ON m.id = l.model_id
		WHERE ($1 = '' OR c.status = $1) ORDER BY (c.status = 'closed'), c.created_at DESC, c.id LIMIT $2 OFFSET $3`
	args := []any{status, limit, offset}
	rows, err := h.db.Query(r.Context(), sqlText, args...)
	if err != nil {
		h.fail(w, err)
		return
	}
	defer rows.Close()
	items := []AdminRow{}
	total := 0
	for rows.Next() {
		var x AdminRow
		if err := rows.Scan(&x.ID, &x.ListingID, &x.Title, &x.Price, &x.Down, &x.TermMonths, &x.Monthly, &x.Status, &x.At, &x.Conv,
			&x.UserID, &x.UserName, &x.UserEmail, &x.SellerID, &x.Rate, &total); err != nil {
			h.fail(w, err)
			return
		}
		items = append(items, x)
	}
	if len(items) == 0 && page > 1 {
		total = httpx.TotalFallback(r.Context(), h.db, sqlText, args...)
	}
	var counts = map[string]int{"new": 0, "processing": 0, "closed": 0}
	if crows, err := h.db.Query(r.Context(), `SELECT status, COUNT(*)::int FROM credit_requests GROUP BY 1`); err == nil {
		for crows.Next() {
			var s string
			var n int
			if crows.Scan(&s, &n) == nil {
				counts[s] = n
			}
		}
		crows.Close()
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": items, "total": total, "page": page, "limit": limit, "counts": counts})
}

// POST /api/admin/credit/requests/{id}/status {"status":"processing"}
func (h *Handler) AdminStatus(w http.ResponseWriter, r *http.Request, admin string) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	var in struct {
		Status string `json:"status"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in)
	if in.Status != "new" && in.Status != "processing" && in.Status != "closed" {
		httpx.Error(w, http.StatusBadRequest, "status: new | processing | closed")
		return
	}
	var uid, lid int64
	var old string
	err := h.db.QueryRow(r.Context(), `UPDATE credit_requests c SET status = $2, updated_at = now()
		FROM (SELECT id, status FROM credit_requests WHERE id = $1 FOR UPDATE) o WHERE c.id = o.id
		RETURNING c.user_id, c.listing_id, o.status`, id, in.Status).Scan(&uid, &lid, &old)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "sorğu tapılmadı")
		return
	} else if err != nil {
		h.fail(w, err)
		return
	}
	if old != in.Status && in.Status == "processing" {
		notify.Send(r.Context(), uid, notify.N{Kind: "credit", Title: "💳 Kredit sorğunuz baxılır",
			Body: "Moderatorlar sorğunuzu nəzərdən keçirir. Satıcının cavabını Mesajlar bölməsində izləyin.", Link: "/kredit",
			Dedupe: fmt.Sprintf("credit:%d:%s:%d", id, in.Status, time.Now().Unix())})
	}
	activity.Admin(r.Context(), admin, "credit.status", lid, map[string]any{"request": id, "status": in.Status})
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "status": in.Status})
}

// GET /api/admin/credit/config
func (h *Handler) AdminConfigGet(w http.ResponseWriter, r *http.Request, _ string) {
	httpx.JSON(w, http.StatusOK, map[string]any{"config": h.Config(r.Context()), "defaults": defaults})
}

// PUT /api/admin/credit/config {"rate":17.5,"min_down_pct":20,"max_term":72}
func (h *Handler) AdminConfigPut(w http.ResponseWriter, r *http.Request, admin string) {
	var in struct {
		Rate       *float64 `json:"rate"`
		MinDownPct *int     `json:"min_down_pct"`
		MaxTerm    *int     `json:"max_term"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid JSON")
		return
	}
	set := map[string]float64{}
	if in.Rate != nil {
		if *in.Rate < 0 || *in.Rate > 60 {
			httpx.Error(w, http.StatusBadRequest, "illik faiz 0–60% arasında olmalıdır")
			return
		}
		set["credit.rate"] = round2(*in.Rate)
	}
	if in.MinDownPct != nil {
		if *in.MinDownPct < 0 || *in.MinDownPct > 80 {
			httpx.Error(w, http.StatusBadRequest, "minimum ilkin ödəniş 0–80% arasında olmalıdır")
			return
		}
		set["credit.min_down_pct"] = float64(*in.MinDownPct)
	}
	if in.MaxTerm != nil {
		if *in.MaxTerm < defaults.MinTerm || *in.MaxTerm > 120 {
			httpx.Error(w, http.StatusBadRequest, "maksimum müddət 6–120 ay arasında olmalıdır")
			return
		}
		set["credit.max_term"] = float64(*in.MaxTerm)
	}
	if len(set) == 0 {
		httpx.Error(w, http.StatusBadRequest, "dəyişiklik göndərilməyib")
		return
	}
	for k, v := range set {
		if _, err := h.db.Exec(r.Context(), `INSERT INTO site_settings (key, value, updated_by, updated_at) VALUES ($1, to_jsonb($2::float8), $3, now())
			ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, k, v, admin); err != nil {
			h.fail(w, err)
			return
		}
	}
	activity.Admin(r.Context(), admin, "credit.config", 0, map[string]any{"changed": set})
	h.AdminConfigGet(w, r, admin)
}

func (h *Handler) fail(w http.ResponseWriter, err error) {
	slog.Error("credit", "err", err)
	httpx.Error(w, http.StatusInternalServerError, "server error")
}

// az: 25000 → "25 000"
func az(v float64) string {
	s := strconv.FormatInt(int64(math.Round(v)), 10)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + " " + s[i:]
	}
	return s
}

func trimFloat(f float64) string { return strconv.FormatFloat(f, 'f', -1, 64) }
