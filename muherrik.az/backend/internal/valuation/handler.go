package valuation

import (
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/httpx"
)

// ImportPhone marks turbo.az imports (placeholder owner) — they count toward market stats
// but have no public page, so they're returned with visible=false.
const ImportPhone = "+994000000000"

type Handler struct{ db *pgxpool.Pool }

func New(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/valuation", h.get)
}

// GET /api/valuation?brand=Toyota&model=Camry&year=2018&km=150000
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	brand, model := q.Get("brand"), q.Get("model")
	year, _ := strconv.Atoi(q.Get("year"))
	km, _ := strconv.Atoi(q.Get("km"))
	if brand == "" || model == "" || year < 1950 || year > time.Now().Year()+1 {
		httpx.Error(w, http.StatusBadRequest, "marka, model və il seçin")
		return
	}
	if km < 0 || km > 2_000_000 {
		km = 0
	}

	rows, err := h.db.Query(r.Context(), `
		SELECT l.id, b.name || ' ' || m.name, c.name,
		       COALESCE((SELECT i.url FROM listing_images i WHERE i.listing_id = l.id ORDER BY i.position LIMIT 1), ''),
		       u.phone IS DISTINCT FROM $4, l.year, l.mileage_km, l.price_azn::int
		FROM listings l
		JOIN brands b ON b.id = l.brand_id
		JOIN models m ON m.id = l.model_id
		JOIN cities c ON c.id = l.city_id
		JOIN users  u ON u.id = l.user_id
		WHERE l.status = 'active' AND b.name = $1 AND m.name = $2 AND l.year BETWEEN $3 - 1 AND $3 + 1
		  AND l.price_azn > 0
		LIMIT 2000`, brand, model, year, ImportPhone)
	if err != nil {
		slog.Error("valuation", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "server error")
		return
	}
	defer rows.Close()
	comps := []Comp{}
	for rows.Next() {
		var c Comp
		if err := rows.Scan(&c.ID, &c.Title, &c.City, &c.Image, &c.Visible, &c.Year, &c.Km, &c.PriceAZN); err != nil {
			slog.Error("valuation scan", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "server error")
			return
		}
		comps = append(comps, c)
	}
	if err := rows.Err(); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "server error")
		return
	}
	v := ComputeFor(comps, year, km)
	w.Header().Set("Cache-Control", "public, max-age=120")
	httpx.JSON(w, http.StatusOK, v)
}
