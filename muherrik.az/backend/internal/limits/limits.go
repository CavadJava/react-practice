// Package limits: per-user quotas against fraud / spam. Value resolution:
// user override (users.limits JSONB) → global admin value (site_settings "limit.<key>") → default.
// Every refusal is written to fraud_events ("limit.<key>") so the admin Fraud panel sees who hits walls.
package limits

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/auth"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
)

type Def struct {
	Key     string `json:"key"`
	Group   string `json:"group"`
	Label   string `json:"label"`
	Unit    string `json:"unit"`
	Default int    `json:"default"`
	Min     int    `json:"min"`
	Max     int    `json:"max"`
}

const (
	ListingPerDay          = "listing.per_day"
	ListingPerDayNew       = "listing.per_day_new"
	ListingMaxOpen         = "listing.max_open"
	ListingMaxPending      = "listing.max_pending"
	ListingEditsPerDay     = "listing.edits_per_day"
	ListingPricePerDay     = "listing.price_per_day"
	UploadPerHour          = "upload.per_hour"
	ChatNewPerDay          = "chat.new_per_day"
	ChatNewPerDayNew       = "chat.new_per_day_new"
	ChatMsgsPerMin         = "chat.msgs_per_min"
	RedeemPerWeek          = "points.redeem_per_week"
	ReferralPerMonth       = "referral.per_month"
	CreditPerDay           = "credit.per_day"
	PointsApprovedPerMonth = "points.approved_per_month"
	PointsSoldPerMonth     = "points.sold_per_month"

	NewAccountDays = 7 // "_new" limits apply to accounts younger than this
)

var Defs = []Def{
	{ListingPerDay, "Elanlar", "Gündə yeni elan", "elan / 24 saat", 5, 1, 500},
	{ListingPerDayNew, "Elanlar", "Gündə yeni elan — yeni hesab (7 gündən az)", "elan / 24 saat", 2, 1, 500},
	{ListingMaxOpen, "Elanlar", "Eyni anda aktiv + gözləyən elan", "elan", 10, 1, 5000},
	{ListingMaxPending, "Elanlar", "Eyni anda yoxlamada olan elan", "elan", 3, 1, 500},
	{ListingPricePerDay, "Elanlar", "Bir elanın qiymətini gündə dəyişmək", "dəfə / 24 saat", 3, 1, 50},
	{ListingEditsPerDay, "Elanlar", "Gündə elan redaktəsi", "redaktə / 24 saat", 15, 1, 1000},
	{UploadPerHour, "Şəkillər", "Saatda şəkil yükləmə", "şəkil / saat", 80, 10, 5000},
	{ChatNewPerDay, "Yazışma", "Gündə yeni söhbət", "söhbət / 24 saat", 20, 1, 1000},
	{ChatNewPerDayNew, "Yazışma", "Gündə yeni söhbət — yeni hesab (24 saatdan az)", "söhbət / 24 saat", 5, 1, 1000},
	{ChatMsgsPerMin, "Yazışma", "Dəqiqədə mesaj", "mesaj / dəqiqə", 20, 1, 200},
	{CreditPerDay, "Kredit", "Gündə kredit sorğusu", "sorğu / 24 saat", 5, 1, 200},
	{PointsApprovedPerMonth, "Bonus qazanma", "Ayda xal gətirən təsdiqlənmiş elan (+20, keyfiyyət +15)", "elan / 30 gün", 5, 0, 1000},
	{PointsSoldPerMonth, "Bonus qazanma", "Ayda xal gətirən satış (+30)", "satış / 30 gün", 3, 0, 1000},
	{RedeemPerWeek, "Bonus xərcləmə", "Həftədə xalla xidmət (VIP, Premium, İrəli çək)", "xidmət / 7 gün", 3, 0, 100},
	{ReferralPerMonth, "Bonus qazanma", "Ayda xal gətirən dəvət (+100)", "dəvət / 30 gün", 10, 0, 1000},
}

func def(k string) (Def, bool) {
	for _, d := range Defs {
		if d.Key == k {
			return d, true
		}
	}
	return Def{}, false
}

var (
	pool    *pgxpool.Pool
	mu      sync.Mutex
	global  map[string]int
	fetched time.Time
)

func Init(p *pgxpool.Pool) { pool = p }

// globals: admin values, cached 30 s
func globals(ctx context.Context) map[string]int {
	mu.Lock()
	defer mu.Unlock()
	if global != nil && time.Since(fetched) < 30*time.Second {
		return global
	}
	g := map[string]int{}
	if pool != nil {
		rows, err := pool.Query(ctx, `SELECT key, value FROM site_settings WHERE key LIKE 'limit.%'`)
		if err == nil {
			for rows.Next() {
				var k string
				var v int
				if rows.Scan(&k, &v) == nil {
					g[strings.TrimPrefix(k, "limit.")] = v
				}
			}
			rows.Close()
		}
	}
	global, fetched = g, time.Now()
	return g
}

func invalidate() { mu.Lock(); global = nil; mu.Unlock() }

// Global: admin value or default.
func Global(ctx context.Context, key string) int {
	if v, ok := globals(ctx)[key]; ok {
		return v
	}
	d, _ := def(key)
	return d.Default
}

// For: the effective limit for one user.
func For(ctx context.Context, uid int64, key string) int {
	if pool != nil && uid > 0 {
		var v *int
		_ = pool.QueryRow(ctx, `SELECT (limits->>$2)::int FROM users WHERE id = $1`, uid, key).Scan(&v)
		if v != nil {
			return *v
		}
	}
	return Global(ctx, key)
}

// Refuse writes the standard 429 and records the event. Use when a limit is hit.
func Refuse(w http.ResponseWriter, r *http.Request, uid int64, key string, limit int, msg string) {
	if pool != nil {
		b, _ := json.Marshal(map[string]any{"limit": limit, "path": r.URL.Path})
		_, _ = pool.Exec(r.Context(), `INSERT INTO fraud_events (user_id, kind, detail) VALUES ($1, $2, $3)`, uid, "limit."+key, b)
	}
	httpx.JSON(w, http.StatusTooManyRequests, map[string]any{"error": msg, "limit": key, "max": limit})
}

// ---- in-memory sliding windows (uploads, messages) ----

type window struct {
	mu   sync.Mutex
	hits map[int64][]time.Time
}

var windows = map[string]*window{}
var wmu sync.Mutex

// Allow records one hit for uid in a sliding window and reports whether it is within max.
func Allow(uid int64, key string, max int, per time.Duration) bool {
	wmu.Lock()
	w := windows[key]
	if w == nil {
		w = &window{hits: map[int64][]time.Time{}}
		windows[key] = w
	}
	wmu.Unlock()
	w.mu.Lock()
	defer w.mu.Unlock()
	cut := time.Now().Add(-per)
	recent := w.hits[uid][:0]
	for _, t := range w.hits[uid] {
		if t.After(cut) {
			recent = append(recent, t)
		}
	}
	if len(recent) >= max {
		w.hits[uid] = recent
		return false
	}
	w.hits[uid] = append(recent, time.Now())
	return true
}

// ---- listing checks (called by the listings package) ----

// CheckCreate returns "" when the user may post one more listing, else the refusal message.
func CheckCreate(ctx context.Context, uid int64) (key string, max int, msg string) {
	var created24, open, pending int
	var fresh bool
	err := pool.QueryRow(ctx, `SELECT
		(SELECT COUNT(*)::int FROM activity_log WHERE actor_kind = 'user' AND actor_id = $1::bigint::text AND action = 'listing.create'
		   AND at > now() - INTERVAL '24 hours'),
		(SELECT COUNT(*)::int FROM listings WHERE user_id = $1 AND status IN ('active','pending')),
		(SELECT COUNT(*)::int FROM listings WHERE user_id = $1 AND status = 'pending'),
		(SELECT created_at > now() - make_interval(days => $2) FROM users WHERE id = $1)`, uid, NewAccountDays).
		Scan(&created24, &open, &pending, &fresh)
	if err != nil {
		slog.Error("limits create", "err", err)
		return "", 0, ""
	}
	perDay := ListingPerDay
	if fresh {
		perDay = ListingPerDayNew
	}
	if m := For(ctx, uid, perDay); created24 >= m {
		return perDay, m, fmt.Sprintf("24 saatda ən çox %d elan yerləşdirmək olar. Sabah yenidən cəhd edin.", m)
	}
	if m := For(ctx, uid, ListingMaxPending); pending >= m {
		return ListingMaxPending, m, fmt.Sprintf("Yoxlamada %d elanınız var. Onlar təsdiqlənəndən sonra yenisini əlavə edin.", pending)
	}
	if m := For(ctx, uid, ListingMaxOpen); open >= m {
		return ListingMaxOpen, m, fmt.Sprintf("Eyni anda ən çox %d aktiv elanınız ola bilər. Satılanları “Ləğv et” edin.", m)
	}
	return "", 0, ""
}

func CheckEdit(ctx context.Context, uid int64) (key string, max int, msg string) {
	var n int
	_ = pool.QueryRow(ctx, `SELECT COUNT(*)::int FROM activity_log WHERE actor_kind = 'user' AND actor_id = $1::bigint::text
		AND action = 'listing.edit' AND at > now() - INTERVAL '24 hours'`, uid).Scan(&n)
	if m := For(ctx, uid, ListingEditsPerDay); n >= m {
		return ListingEditsPerDay, m, fmt.Sprintf("24 saatda ən çox %d redaktə etmək olar.", m)
	}
	return "", 0, ""
}

// ---- HTTP ----

type Handler struct{ db *pgxpool.Pool }

func New(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

// RegisterUser: GET /api/me/limits — what applies to me (+ current listing usage)
func (h *Handler) RegisterUser(mux *http.ServeMux, require func(http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("GET /api/me/limits", require(func(w http.ResponseWriter, r *http.Request) {
		u := auth.FromContext(r.Context())
		out := map[string]int{}
		for _, d := range Defs {
			out[d.Key] = For(r.Context(), u.ID, d.Key)
		}
		var created24, open, pending int
		var fresh bool
		_ = h.db.QueryRow(r.Context(), `SELECT
			(SELECT COUNT(*)::int FROM activity_log WHERE actor_kind = 'user' AND actor_id = $1::bigint::text AND action = 'listing.create' AND at > now() - INTERVAL '24 hours'),
			(SELECT COUNT(*)::int FROM listings WHERE user_id = $1 AND status IN ('active','pending')),
			(SELECT COUNT(*)::int FROM listings WHERE user_id = $1 AND status = 'pending'),
			(SELECT created_at > now() - make_interval(days => $2) FROM users WHERE id = $1)`, u.ID, NewAccountDays).
			Scan(&created24, &open, &pending, &fresh)
		httpx.JSON(w, http.StatusOK, map[string]any{"limits": out,
			"usage": map[string]any{"created_24h": created24, "open": open, "pending": pending, "fresh": fresh}})
	}))
}

// Admin handlers (mounted by the admin package with its auth wrapper)

func (h *Handler) AdminGet(w http.ResponseWriter, r *http.Request, _ string) {
	vals := map[string]int{}
	for _, d := range Defs {
		vals[d.Key] = Global(r.Context(), d.Key)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"defs": Defs, "values": vals})
}

func parse(w http.ResponseWriter, r *http.Request) (map[string]*int, bool) {
	var in map[string]*int
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<10)).Decode(&in); err != nil || len(in) == 0 {
		httpx.Error(w, http.StatusBadRequest, "limitlər göndərilməyib")
		return nil, false
	}
	for k, v := range in {
		d, ok := def(k)
		if !ok {
			httpx.Error(w, http.StatusBadRequest, "naməlum limit: "+k)
			return nil, false
		}
		if v != nil && (*v < d.Min || *v > d.Max) {
			httpx.Error(w, http.StatusBadRequest, fmt.Sprintf("%s: %d–%d arası olmalıdır", d.Label, d.Min, d.Max))
			return nil, false
		}
	}
	return in, true
}

// PUT /api/admin/limits {"listing.per_day": 5, "chat.new_per_day": null (= default)}
func (h *Handler) AdminPut(w http.ResponseWriter, r *http.Request, admin string) {
	in, ok := parse(w, r)
	if !ok {
		return
	}
	for k, v := range in {
		var err error
		if v == nil {
			_, err = h.db.Exec(r.Context(), `DELETE FROM site_settings WHERE key = $1`, "limit."+k)
		} else {
			_, err = h.db.Exec(r.Context(), `INSERT INTO site_settings (key, value, updated_by, updated_at) VALUES ($1, to_jsonb($2::int), $3, now())
				ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, "limit."+k, *v, admin)
		}
		if err != nil {
			slog.Error("limits put", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "server error")
			return
		}
	}
	invalidate()
	activity.Admin(r.Context(), admin, "limits.update", 0, map[string]any{"changed": in})
	h.AdminGet(w, r, admin)
}

// GET /api/admin/users/{id}/limits — overrides + effective values
func (h *Handler) AdminUserGet(w http.ResponseWriter, r *http.Request, _ string) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	var raw []byte
	if err := h.db.QueryRow(r.Context(), `SELECT limits FROM users WHERE id = $1`, id).Scan(&raw); err != nil {
		httpx.Error(w, http.StatusNotFound, "istifadəçi tapılmadı")
		return
	}
	over := map[string]int{}
	_ = json.Unmarshal(raw, &over)
	eff := map[string]int{}
	for _, d := range Defs {
		eff[d.Key] = For(r.Context(), id, d.Key)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"defs": Defs, "overrides": over, "effective": eff, "points": h.points(r, id)})
}

// PUT /api/admin/users/{id}/limits {"listing.max_open": 100, "listing.per_day": null (= remove override)}
func (h *Handler) AdminUserPut(w http.ResponseWriter, r *http.Request, admin string) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	in, ok := parse(w, r)
	if !ok {
		return
	}
	for k, v := range in {
		q := `UPDATE users SET limits = limits - $2 WHERE id = $1`
		args := []any{id, k}
		if v != nil {
			q = `UPDATE users SET limits = limits || jsonb_build_object($2::text, $3::int) WHERE id = $1`
			args = append(args, *v)
		}
		if _, err := h.db.Exec(r.Context(), q, args...); err != nil {
			slog.Error("user limits put", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "server error")
			return
		}
	}
	activity.Admin(r.Context(), admin, "user.limits", 0, map[string]any{"user_id": id, "changed": in})
	h.AdminUserGet(w, r, admin)
}

type pointsEntry struct {
	Delta  int       `json:"delta"`
	Reason string    `json:"reason"`
	RefID  int64     `json:"ref_id"`
	Note   *string   `json:"note"`
	At     time.Time `json:"at"`
}

// points: the user's balance, what they used of each earning/spending quota, and recent history.
func (h *Handler) points(r *http.Request, uid int64) map[string]any {
	ctx := r.Context()
	var bal, earned, spent, approved, sold, referral, redeemWeek int
	_ = h.db.QueryRow(ctx, `SELECT
		COALESCE(SUM(delta), 0)::int,
		COALESCE(SUM(delta) FILTER (WHERE delta > 0), 0)::int,
		COALESCE(-SUM(delta) FILTER (WHERE reason LIKE 'redeem.%'), 0)::int,
		COUNT(*) FILTER (WHERE reason = 'listing.approved' AND created_at > now() - INTERVAL '30 days')::int,
		COUNT(*) FILTER (WHERE reason = 'listing.sold' AND created_at > now() - INTERVAL '30 days')::int,
		COUNT(*) FILTER (WHERE reason = 'referral.inviter' AND created_at > now() - INTERVAL '30 days')::int,
		COUNT(*) FILTER (WHERE reason LIKE 'redeem.%' AND created_at > now() - INTERVAL '7 days')::int
		FROM points_ledger WHERE user_id = $1`, uid).Scan(&bal, &earned, &spent, &approved, &sold, &referral, &redeemWeek)
	hist := []pointsEntry{}
	rows, err := h.db.Query(ctx, `SELECT delta, reason, ref_id, note, created_at FROM points_ledger WHERE user_id = $1 ORDER BY id DESC LIMIT 15`, uid)
	if err == nil {
		for rows.Next() {
			var e pointsEntry
			if rows.Scan(&e.Delta, &e.Reason, &e.RefID, &e.Note, &e.At) == nil {
				hist = append(hist, e)
			}
		}
		rows.Close()
	}
	return map[string]any{
		"balance": bal, "earned": earned, "spent": spent, "history": hist,
		"usage": map[string]int{
			PointsApprovedPerMonth: approved, PointsSoldPerMonth: sold, ReferralPerMonth: referral, RedeemPerWeek: redeemWeek,
		},
	}
}
