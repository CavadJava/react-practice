// Package rewards: bonus points instead of payments. Points are earned only for actions an admin or
// the system can verify (approved listing, real sale) — never for messages, views or logins, so
// they cannot be farmed with junk activity. Points are spent on Bump / VIP / Premium.
package rewards

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/auth"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/limits"
	"github.com/cavadjava/muherrik/backend/internal/notify"
)

// Earning rules (points). Monthly caps stop "post 100 junk listings" farming.
const (
	PtsApproved = 20 // listing approved by admin (cap: limits.PointsApprovedPerMonth)
	PtsQuality  = 15 // approved with ≥8 photos and ≥100-char description
	PtsSold     = 30 // marked sold after being active ≥3 days (cap: limits.PointsSoldPerMonth)
	PtsRejected = -20
)

type Offer struct {
	Kind  string `json:"kind"`
	Title string `json:"title"`
	Cost  int    `json:"cost"`
	Days  int    `json:"days"`
}

var Offers = []Offer{
	{"bump", "İrəli çək (siyahının başına)", 60, 0},
	{"vip", "VIP — 7 gün", 200, 7},
	{"premium", "Premium — 7 gün", 400, 7},
}

func offer(kind string) (Offer, bool) {
	for _, o := range Offers {
		if o.Kind == kind {
			return o, true
		}
	}
	return Offer{}, false
}

var pool *pgxpool.Pool

func Init(p *pgxpool.Pool) { pool = p }

// grant inserts one ledger row; duplicate (user, reason, ref) is silently ignored. Blocked users earn nothing.
func grant(ctx context.Context, uid int64, delta int, reason string, ref int64, capPer30 int) {
	if pool == nil || uid == 0 {
		return
	}
	tag, err := pool.Exec(ctx, `INSERT INTO points_ledger (user_id, delta, reason, ref_id)
		SELECT $1::bigint, $2::int, $3::varchar, $4::bigint FROM users u
		WHERE u.id = $1 AND u.blocked_at IS NULL AND u.phone IS DISTINCT FROM '+994000000000'
		  AND ($5::int = 0 OR (SELECT COUNT(*) FROM points_ledger p WHERE p.user_id = $1 AND p.reason = $3::varchar
		                  AND p.created_at > now() - INTERVAL '30 days') < $5)
		ON CONFLICT DO NOTHING`, uid, delta, reason, ref, capPer30)
	if err != nil {
		slog.Error("points grant", "reason", reason, "err", err)
		return
	}
	slog.Info("points grant", "user", uid, "reason", reason, "ref", ref, "delta", delta, "rows", tag.RowsAffected())
	if tag.RowsAffected() == 1 {
		notifyPoints(ctx, uid, delta, reason, ref)
	}
}

// notifyPoints: approval/rejection already get their own listing notification, so only the
// "standalone" earnings are announced here.
func notifyPoints(ctx context.Context, uid int64, delta int, reason string, ref int64) {
	title := map[string]string{
		"listing.sold":     "🎉 Satış üçün +%d xal qazandınız",
		"referral.inviter": "🎁 Dəvət etdiyiniz dost elan yerləşdirdi: +%d xal",
		"referral.invitee": "🎁 Dəvətlə qoşulma bonusu: +%d xal",
		"listing.quality":  "⭐ Keyfiyyətli elan bonusu: +%d xal",
	}[reason]
	if title == "" {
		return
	}
	notify.Send(ctx, uid, notify.N{Kind: "points", Title: fmt.Sprintf(title, delta),
		Body: "Xalları VIP, Premium və ya İrəli çək üçün istifadə edə bilərsiniz.", Link: "/elanlarim",
		Dedupe: fmt.Sprintf("points:%s:%d", reason, ref)})
}

// GiftNotify is used by the admin "± Xal" action.
func GiftNotify(ctx context.Context, uid int64, delta int, note string) {
	title := fmt.Sprintf("🎁 Masinbaz sizə %d xal hədiyyə etdi", delta)
	if delta < 0 {
		title = fmt.Sprintf("Balansınızdan %d xal çıxıldı", -delta)
	}
	notify.Send(ctx, uid, notify.N{Kind: "points", Title: title, Body: note, Link: "/elanlarim"})
}

// OnApproved: called after admin approval (single or bulk).
func OnApproved(ctx context.Context, listingIDs ...int64) {
	if pool == nil || len(listingIDs) == 0 {
		return
	}
	rows, err := pool.Query(ctx, `SELECT l.id, l.user_id,
		(SELECT COUNT(*) FROM listing_images i WHERE i.listing_id = l.id) >= 8 AND length(COALESCE(l.description, '')) >= 100
		FROM listings l WHERE l.id = ANY($1)`, listingIDs)
	if err != nil {
		slog.Error("points approved", "err", err)
		return
	}
	type row struct {
		id, uid int64
		quality bool
	}
	var rs []row
	for rows.Next() {
		var x row
		if err := rows.Scan(&x.id, &x.uid, &x.quality); err != nil {
			slog.Error("points approved scan", "err", err)
			continue
		}
		rs = append(rs, x)
	}
	rows.Close()
	for _, x := range rs {
		grant(ctx, x.uid, PtsApproved, "listing.approved", x.id, limits.For(ctx, x.uid, limits.PointsApprovedPerMonth))
		if x.quality {
			grant(ctx, x.uid, PtsQuality, "listing.quality", x.id, limits.For(ctx, x.uid, limits.PointsApprovedPerMonth))
		}
		payReferral(ctx, x.uid)
	}
}

// OnRejected: penalty, once per listing.
func OnRejected(ctx context.Context, listingIDs ...int64) {
	if pool == nil || len(listingIDs) == 0 {
		return
	}
	rows, err := pool.Query(ctx, `SELECT id, user_id FROM listings WHERE id = ANY($1)`, listingIDs)
	if err != nil {
		return
	}
	pairs, _ := pgx.CollectRows(rows, func(r pgx.CollectableRow) ([2]int64, error) {
		var p [2]int64
		return p, r.Scan(&p[0], &p[1])
	})
	for _, p := range pairs {
		grant(ctx, p[1], PtsRejected, "listing.rejected", p[0], 0)
	}
}

// OnSold: only if the listing was approved and live ≥3 days (instant "sold" farming earns nothing).
func OnSold(ctx context.Context, uid, listingID int64) {
	if pool == nil {
		return
	}
	var ok bool
	_ = pool.QueryRow(ctx, `SELECT moderated_at IS NOT NULL AND moderated_at < now() - INTERVAL '3 days'
		FROM listings WHERE id = $1 AND user_id = $2`, listingID, uid).Scan(&ok)
	if ok {
		grant(ctx, uid, PtsSold, "listing.sold", listingID, limits.For(ctx, uid, limits.PointsSoldPerMonth))
	}
}

func Balance(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, uid int64) int {
	var b int
	_ = q.QueryRow(ctx, `SELECT COALESCE(SUM(delta), 0)::int FROM points_ledger WHERE user_id = $1`, uid).Scan(&b)
	return b
}

// ExpireLoop turns off point-bought VIP/Premium when their time is up (admin-set ones have no *_until).
func ExpireLoop(ctx context.Context) {
	t := time.NewTicker(5 * time.Minute)
	defer t.Stop()
	for {
		if pool != nil {
			expireTick(ctx)
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

func expireTick(ctx context.Context) {
	// 1) point-bought VIP / Premium that ran out → off + notify owner
	rows, err := pool.Query(ctx, `WITH x AS (
			SELECT id, user_id, vip_until < now() AS v, premium_until < now() AS p FROM listings
			WHERE vip_until < now() OR premium_until < now() FOR UPDATE)
		UPDATE listings l SET
			is_vip = CASE WHEN x.v THEN false ELSE l.is_vip END, vip_until = CASE WHEN x.v THEN NULL ELSE l.vip_until END,
			is_premium = CASE WHEN x.p THEN false ELSE l.is_premium END, premium_until = CASE WHEN x.p THEN NULL ELSE l.premium_until END
		FROM x WHERE l.id = x.id RETURNING l.id, x.user_id, COALESCE(x.v, false), COALESCE(x.p, false)`)
	if err != nil {
		if !errors.Is(err, context.Canceled) {
			slog.Error("promo expire", "err", err)
		}
		return
	}
	type ex struct {
		id, uid int64
		v, p    bool
	}
	done, _ := pgx.CollectRows(rows, func(r pgx.CollectableRow) (ex, error) {
		var e ex
		return e, r.Scan(&e.id, &e.uid, &e.v, &e.p)
	})
	for _, e := range done {
		what := "VIP"
		if e.p && !e.v {
			what = "Premium"
		} else if e.p && e.v {
			what = "VIP və Premium"
		}
		notify.Send(ctx, e.uid, notify.N{Kind: "promo.expired", Title: fmt.Sprintf("⌛ №%d elanınızın %s müddəti bitdi", e.id, what),
			Body: "Xalla yenidən aktivləşdirə bilərsiniz.", Link: "/elanlarim"})
	}

	// 2) listings expiring within 3 days → one reminder per expiry date
	rows, err = pool.Query(ctx, `SELECT l.id, l.user_id, b.name || ' ' || m.name, l.expires_at FROM listings l
		JOIN brands b ON b.id = l.brand_id JOIN models m ON m.id = l.model_id JOIN users u ON u.id = l.user_id
		WHERE l.status = 'active' AND l.expires_at BETWEEN now() AND now() + INTERVAL '3 days' AND u.phone IS DISTINCT FROM '+994000000000'`)
	if err != nil {
		return
	}
	type soon struct {
		id, uid int64
		title   string
		at      time.Time
	}
	ss, _ := pgx.CollectRows(rows, func(r pgx.CollectableRow) (soon, error) {
		var s soon
		return s, r.Scan(&s.id, &s.uid, &s.title, &s.at)
	})
	for _, s := range ss {
		notify.Send(ctx, s.uid, notify.N{Kind: "listing.expiring",
			Title: fmt.Sprintf("⏰ %s elanınızın müddəti %s bitir", s.title, s.at.Format("02.01")),
			Body:  "Maşın hələ satılmayıbsa, “Mənim elanlarım”da “1 ay uzat” düyməsi ilə müddəti artırın.", Link: "/elanlarim",
			Dedupe: fmt.Sprintf("expiring:%d:%s", s.id, s.at.Format("2006-01-02"))})
	}
}

// ---- HTTP (customer) ----

type Handler struct{ db *pgxpool.Pool }

func New(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

func (h *Handler) Register(mux *http.ServeMux, require func(http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("GET /api/me/points", require(h.mine))
	mux.HandleFunc("POST /api/me/listings/{id}/promote", require(h.promote))
	mux.HandleFunc("GET /api/me/referral", require(h.referral))
	mux.HandleFunc("GET /api/referral/{code}", h.lookup) // public: invite landing
	mux.HandleFunc("POST /api/me/referral", require(h.claim))
}

type Entry struct {
	Delta  int       `json:"delta"`
	Reason string    `json:"reason"`
	RefID  int64     `json:"ref_id"`
	Note   *string   `json:"note"`
	At     time.Time `json:"at"`
}

func (h *Handler) mine(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	rows, err := h.db.Query(r.Context(), `SELECT delta, reason, ref_id, note, created_at FROM points_ledger
		WHERE user_id = $1 ORDER BY id DESC LIMIT 50`, u.ID)
	if err != nil {
		h.fail(w, err)
		return
	}
	hist, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Entry, error) {
		var e Entry
		return e, r.Scan(&e.Delta, &e.Reason, &e.RefID, &e.Note, &e.At)
	})
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"balance": Balance(r.Context(), h.db, u.ID), "history": hist, "offers": Offers,
		"rules": map[string]int{"approved": PtsApproved, "quality": PtsQuality, "sold": PtsSold, "rejected": PtsRejected,
			"approved_cap": limits.For(r.Context(), u.ID, limits.PointsApprovedPerMonth), "sold_cap": limits.For(r.Context(), u.ID, limits.PointsSoldPerMonth), "redeem_per_week": limits.For(r.Context(), u.ID, limits.RedeemPerWeek)},
	})
}

// POST /api/me/listings/{id}/promote {"kind":"bump|vip|premium"} — spend points on my active listing.
func (h *Handler) promote(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid id")
		return
	}
	var in struct {
		Kind string `json:"kind"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in)
	o, ok := offer(in.Kind)
	if !ok {
		httpx.Error(w, http.StatusBadRequest, "naməlum xidmət")
		return
	}
	ctx := r.Context()
	tx, err := h.db.Begin(ctx)
	if err != nil {
		h.fail(w, err)
		return
	}
	defer tx.Rollback(ctx)
	// lock the user row: two parallel requests cannot spend the same points
	var blocked bool
	if err := tx.QueryRow(ctx, `SELECT blocked_at IS NOT NULL FROM users WHERE id = $1 FOR UPDATE`, u.ID).Scan(&blocked); err != nil {
		h.fail(w, err)
		return
	}
	if blocked {
		httpx.Error(w, http.StatusForbidden, "hesabınız bloklanıb")
		return
	}
	var vip, prem bool
	var bumped *time.Time
	err = tx.QueryRow(ctx, `SELECT is_vip, is_premium, boosted_at FROM listings WHERE id = $1 AND user_id = $2 AND status = 'active'`,
		id, u.ID).Scan(&vip, &prem, &bumped)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "elan tapılmadı və ya aktiv deyil")
		return
	} else if err != nil {
		h.fail(w, err)
		return
	}
	switch {
	case o.Kind == "vip" && vip, o.Kind == "premium" && prem:
		httpx.Error(w, http.StatusConflict, "bu xidmət elanda artıq aktivdir")
		return
	case o.Kind == "bump" && bumped != nil && time.Since(*bumped) < 24*time.Hour:
		httpx.Error(w, http.StatusConflict, "elanı 24 saatda bir dəfə irəli çəkmək olar")
		return
	}
	var week int
	_ = tx.QueryRow(ctx, `SELECT COUNT(*) FROM points_ledger WHERE user_id = $1 AND reason LIKE 'redeem.%'
		AND created_at > now() - INTERVAL '7 days'`, u.ID).Scan(&week)
	if mw := limits.For(ctx, u.ID, limits.RedeemPerWeek); week >= mw {
		httpx.Error(w, http.StatusTooManyRequests, fmt.Sprintf("həftədə ən çox %d xidmət aktivləşdirmək olar", mw))
		return
	}
	if bal := Balance(ctx, tx, u.ID); bal < o.Cost {
		httpx.Error(w, http.StatusPaymentRequired, "kifayət qədər xal yoxdur ("+strconv.Itoa(bal)+" / "+strconv.Itoa(o.Cost)+")")
		return
	}
	if _, err := tx.Exec(ctx, `INSERT INTO points_ledger (user_id, delta, reason, ref_id) VALUES ($1, $2, $3, $4)`,
		u.ID, -o.Cost, "redeem."+o.Kind, id); err != nil {
		h.fail(w, err)
		return
	}
	q := map[string]string{
		"bump":    `UPDATE listings SET boosted_at = now() WHERE id = $1`,
		"vip":     `UPDATE listings SET is_vip = true, vip_until = now() + make_interval(days => $2), boosted_at = now() WHERE id = $1`,
		"premium": `UPDATE listings SET is_premium = true, premium_until = now() + make_interval(days => $2), boosted_at = now() WHERE id = $1`,
	}[o.Kind]
	args := []any{id}
	if o.Days > 0 {
		args = append(args, o.Days)
	}
	if _, err := tx.Exec(ctx, q, args...); err != nil {
		h.fail(w, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		h.fail(w, err)
		return
	}
	activity.User(ctx, u.ID, u.Name, "listing.promote", id, map[string]any{"kind": o.Kind, "cost": o.Cost})
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true, "kind": o.Kind, "balance": Balance(ctx, h.db, u.ID)})
}

func (h *Handler) fail(w http.ResponseWriter, err error) {
	slog.Error("rewards", "err", err)
	httpx.Error(w, http.StatusInternalServerError, "server error")
}
