package listings

import (
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/cavadjava/muherrik/backend/internal/httpx"
)

// GET /api/stats/counts — live numbers for the design topbar ("🆕 Son 24 saat · 3"). Same visibility rules as the
// catalogue (hidden turbo.az imports excluded). Cached for 60 s: it is on every page.
var counts struct {
	sync.Mutex
	at  time.Time
	val map[string]int
}

func (h *Handler) statCounts(w http.ResponseWriter, r *http.Request) {
	counts.Lock()
	defer counts.Unlock()
	if counts.val == nil || time.Since(counts.at) > time.Minute {
		var all, new24, vip, credit, ev, barter, newCars int
		err := h.repo.db.QueryRow(r.Context(), `SELECT COUNT(*)::int,
			COUNT(*) FILTER (WHERE l.created_at > now() - INTERVAL '24 hours')::int,
			COUNT(*) FILTER (WHERE l.is_vip OR l.is_premium)::int,
			COUNT(*) FILTER (WHERE l.credit)::int,
			COUNT(*) FILTER (WHERE l.fuel = 'electric')::int,
			COUNT(*) FILTER (WHERE l.barter)::int,
			COUNT(*) FILTER (WHERE l.is_new)::int
			FROM listings l JOIN users u ON u.id = l.user_id WHERE l.status = 'active'`+notImported("l")).
			Scan(&all, &new24, &vip, &credit, &ev, &barter, &newCars)
		if err != nil {
			slog.Error("stat counts", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "server error")
			return
		}
		counts.val = map[string]int{"all": all, "new24": new24, "vip": vip, "credit": credit, "electric": ev, "barter": barter, "new_cars": newCars}
		counts.at = time.Now()
	}
	w.Header().Set("Cache-Control", "public, max-age=60")
	httpx.JSON(w, http.StatusOK, counts.val)
}
