package listings

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/limits"
	"github.com/cavadjava/muherrik/backend/internal/notify"
)

// Listing lifetime: a listing is active for ONE calendar month after approval (admin sets expires_at),
// then this loop moves it to status 'expired' — it disappears from the site and the owner is notified.
// The owner can renew it for another month ("Daha 1 ay aktivləşdir") without new moderation.

// Lifetime is the SQL interval used everywhere a listing (re)starts its active period.
const Lifetime = "1 month"

// renewWindow: an active listing can be extended this close to its end (before that there is nothing to extend).
const renewWindow = "3 days"

func ExpireLoop(ctx context.Context, db *pgxpool.Pool) {
	t := time.NewTicker(time.Minute)
	defer t.Stop()
	for {
		expireOnce(ctx, db)
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

func expireOnce(ctx context.Context, db *pgxpool.Pool) {
	rows, err := db.Query(ctx, `UPDATE listings l SET status = 'expired', updated_at = now()
		FROM brands b, models m
		WHERE l.status = 'active' AND l.expires_at <= now() AND b.id = l.brand_id AND m.id = l.model_id
		RETURNING l.id, l.user_id, b.name || ' ' || m.name || ', ' || l.year, l.expires_at`)
	if err != nil {
		if ctx.Err() == nil {
			slog.Error("listing expire", "err", err)
		}
		return
	}
	type ex struct {
		id, uid int64
		title   string
		at      time.Time
	}
	var done []ex
	for rows.Next() {
		var e ex
		if rows.Scan(&e.id, &e.uid, &e.title, &e.at) == nil {
			done = append(done, e)
		}
	}
	rows.Close()
	for _, e := range done {
		activity.Log(ctx, activity.Entry{Kind: "system", ActorName: "sistem", Action: "listing.expire", ListingID: e.id,
			Details: map[string]any{"expired_at": e.at}})
		notify.Send(ctx, e.uid, notify.N{Kind: "listing.expired", Title: "⌛ Elanınızın müddəti bitdi: " + e.title,
			Body: "Elan 1 aylıq müddəti başa çatdığı üçün saytda göstərilmir. Maşın hələ satılmayıbsa, “Mənim elanlarım”da bir kliklə daha 1 ay aktivləşdirin.",
			Link: "/elanlarim", Dedupe: fmt.Sprintf("expired:%d:%d", e.id, e.at.Unix())})
	}
	if len(done) > 0 {
		slog.Info("listings expired", "count", len(done))
	}
}

// POST /api/me/listings/{id}/renew — expired (or ending within 3 days) → active for one more month.
func (h *Handler) mineRenew(w http.ResponseWriter, r *http.Request) {
	id, u, ok := ownID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	// renewing an expired listing re-opens it, so it counts against the open-listings quota
	var open int
	var wasExpired bool
	_ = h.repo.db.QueryRow(ctx, `SELECT
		(SELECT COUNT(*)::int FROM listings WHERE user_id = $1 AND status IN ('active','pending')),
		EXISTS (SELECT 1 FROM listings WHERE id = $2 AND user_id = $1 AND status = 'expired')`, u.ID, id).Scan(&open, &wasExpired)
	if m := limits.For(ctx, u.ID, limits.ListingMaxOpen); wasExpired && open >= m {
		limits.Refuse(w, r, u.ID, limits.ListingMaxOpen, m, "Eyni anda ən çox "+strconv.Itoa(m)+" aktiv elanınız ola bilər. Satılanları “Ləğv et” edin.")
		return
	}
	var until time.Time
	err := h.repo.db.QueryRow(ctx, `UPDATE listings SET status = 'active', updated_at = now(),
			expires_at = GREATEST(now(), expires_at) + $3::interval
		WHERE id = $1 AND user_id = $2
		  AND (status = 'expired' OR (status = 'active' AND expires_at <= now() + $4::interval))
		RETURNING expires_at`, id, u.ID, Lifetime, renewWindow).Scan(&until)
	if err != nil {
		httpx.Error(w, http.StatusConflict, "elanı yalnız müddəti bitəndə və ya bitməsinə 3 gün qalmış uzatmaq olar")
		return
	}
	activity.User(ctx, u.ID, u.Name, "listing.renew", id, map[string]any{"until": until, "was_expired": wasExpired})
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "status": "active", "expires_at": until})
}
