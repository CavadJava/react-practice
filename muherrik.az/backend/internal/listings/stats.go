package listings

import (
	"context"
	"net/http"
	"strings"

	"github.com/cavadjava/muherrik/backend/internal/httpx"
)

// ModelStat is one row of GET /api/stats/models?brand=Tesla.
type ModelStat struct {
	Model         string   `json:"model"`
	ActiveCount   int      `json:"active_count"`
	MedianNowAZN  *float64 `json:"median_now_azn"`
	Median30dAZN  *float64 `json:"median_30d_azn"`
	ChangePct     *float64 `json:"change_pct"`
	SoldCount     int      `json:"sold_count"`
	AvgDaysToSell *float64 `json:"avg_days_to_sell"`
}

// Requires db/migrations/003_last_seen.sql (removed_at column).
const modelStatsSQL = `
WITH base AS (
  SELECT l.id, l.model_id, l.status, l.price_azn, l.created_at, l.removed_at
  FROM listings l JOIN brands b ON b.id = l.brand_id
  WHERE ($1 = '' OR b.name = $1) AND l.status IN ('active', 'sold')
),
past AS ( -- listings alive 30 days ago, with their price at that moment
  SELECT x.model_id,
    (SELECT p.price_azn FROM price_history p
      WHERE p.listing_id = x.id AND p.changed_at <= now() - interval '30 days'
      ORDER BY p.changed_at DESC, p.id DESC LIMIT 1) AS price
  FROM base x
  WHERE x.created_at <= now() - interval '30 days'
    AND (x.removed_at IS NULL OR x.removed_at > now() - interval '30 days')
),
past_m AS (
  SELECT model_id, percentile_cont(0.5) WITHIN GROUP (ORDER BY price)::float8 AS med
  FROM past WHERE price IS NOT NULL GROUP BY model_id
),
cur AS (
  SELECT model_id,
    COUNT(*) FILTER (WHERE status = 'active')::int AS active_n,
    (percentile_cont(0.5) WITHIN GROUP (ORDER BY price_azn) FILTER (WHERE status = 'active'))::float8 AS med,
    COUNT(*) FILTER (WHERE status = 'sold' AND removed_at IS NOT NULL)::int AS sold_n,
    (AVG(EXTRACT(EPOCH FROM removed_at - created_at) / 86400) FILTER (WHERE status = 'sold' AND removed_at IS NOT NULL))::float8 AS days
  FROM base GROUP BY model_id
)
SELECT m.name, c.active_n, c.med, pm.med, c.sold_n, c.days
FROM cur c JOIN models m ON m.id = c.model_id
LEFT JOIN past_m pm ON pm.model_id = c.model_id
ORDER BY c.active_n DESC, m.name`

func (r *Repo) ModelStats(ctx context.Context, brand string) ([]ModelStat, error) {
	rows, err := r.db.Query(ctx, modelStatsSQL, brand)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ModelStat{}
	for rows.Next() {
		var s ModelStat
		if err := rows.Scan(&s.Model, &s.ActiveCount, &s.MedianNowAZN, &s.Median30dAZN, &s.SoldCount, &s.AvgDaysToSell); err != nil {
			return nil, err
		}
		if s.MedianNowAZN != nil && s.Median30dAZN != nil && *s.Median30dAZN > 0 {
			v := float64(int(((*s.MedianNowAZN / *s.Median30dAZN)-1)*1000)) / 10
			s.ChangePct = &v
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (h *Handler) modelStats(w http.ResponseWriter, r *http.Request) {
	stats, err := h.repo.ModelStats(r.Context(), strings.TrimSpace(r.URL.Query().Get("brand")))
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, stats)
}
