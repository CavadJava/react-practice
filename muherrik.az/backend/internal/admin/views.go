package admin

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/listings"
)

// ---------- İstifadəçilər ----------

type userRow struct {
	ID        int64          `json:"id"`
	Name      *string        `json:"name"`
	Email     *string        `json:"email"`
	Phone     *string        `json:"phone"`
	Identity  *string        `json:"identity_user_id"`
	CreatedAt time.Time      `json:"created_at"`
	LastLogin *time.Time     `json:"last_login_at"`
	Counts    map[string]int `json:"counts"`
	Total     int            `json:"total"`
}

// GET /api/admin/users?q=&page= — site users (the turbo.az placeholder owner is excluded)
func (h *Handler) users(w http.ResponseWriter, r *http.Request, _ string) {
	q := r.URL.Query()
	page, limit, _ := httpx.Paging(r, 30, 100)
	search := "%" + strings.TrimSpace(q.Get("q")) + "%"
	sqlText := `
		SELECT u.id, u.full_name, u.email, u.phone, u.identity_user_id::text, u.created_at, u.last_login_at,
		       COALESCE(c.counts, '{}'::jsonb), COALESCE(c.total, 0), COUNT(*) OVER()
		FROM users u
		LEFT JOIN LATERAL (
		  SELECT jsonb_object_agg(st, n) AS counts, SUM(n)::int AS total FROM (
		    SELECT CASE WHEN status::text = 'expired' THEN 'sold' ELSE status::text END AS st, COUNT(*)::int AS n
		    FROM listings WHERE user_id = u.id AND status <> 'draft' GROUP BY 1) x
		) c ON true
		WHERE u.phone IS DISTINCT FROM $1
		  AND ($2 = '%%' OR u.full_name ILIKE $2 OR u.email ILIKE $2 OR u.phone ILIKE $2)
		ORDER BY COALESCE(u.last_login_at, u.created_at) DESC, u.id DESC
		LIMIT $3 OFFSET $4`
	args := []any{listings.ImportPhone, search, limit, (page - 1) * limit}
	rows, err := h.db.Query(r.Context(), sqlText, args...)
	if err != nil {
		h.serverError(w, err)
		return
	}
	defer rows.Close()
	out := []userRow{}
	total := 0
	for rows.Next() {
		var u userRow
		var counts []byte
		if err := rows.Scan(&u.ID, &u.Name, &u.Email, &u.Phone, &u.Identity, &u.CreatedAt, &u.LastLogin, &counts, &u.Total, &total); err != nil {
			h.serverError(w, err)
			return
		}
		_ = json.Unmarshal(counts, &u.Counts)
		out = append(out, u)
	}
	if len(out) == 0 && page > 1 {
		total = httpx.TotalFallback(r.Context(), h.db, sqlText, args...)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": out, "total": total, "page": page, "limit": limit})
}

// ---------- Jurnal ----------

type logRow struct {
	ID        int64           `json:"id"`
	At        time.Time       `json:"at"`
	Kind      string          `json:"actor_kind"`
	ActorID   *string         `json:"actor_id"`
	ActorName *string         `json:"actor_name"`
	Action    string          `json:"action"`
	ListingID *int64          `json:"listing_id"`
	Listing   *string         `json:"listing"` // "BMW 530, 2026" while the listing still exists
	Details   json.RawMessage `json:"details"`
}

// GET /api/admin/activity?kind=admin|user&action=listing.reject&listing_id=&user_id=&page=
func (h *Handler) activity(w http.ResponseWriter, r *http.Request, _ string) {
	q := r.URL.Query()
	page, limit, _ := httpx.Paging(r, 50, 200)
	lid, _ := strconv.ParseInt(q.Get("listing_id"), 10, 64)
	uid := q.Get("user_id")
	sqlText := `
		SELECT a.id, a.at, a.actor_kind, a.actor_id, a.actor_name, a.action, a.listing_id,
		       CASE WHEN l.id IS NOT NULL THEN b.name || ' ' || m.name || ', ' || l.year END,
		       COALESCE(a.details, 'null'::jsonb), COUNT(*) OVER()
		FROM activity_log a
		LEFT JOIN listings l ON l.id = a.listing_id
		LEFT JOIN brands b ON b.id = l.brand_id
		LEFT JOIN models m ON m.id = l.model_id
		WHERE ($1 = '' OR a.actor_kind = $1) AND ($2 = '' OR a.action = $2)
		  AND ($3 = 0 OR a.listing_id = $3) AND ($4 = '' OR (a.actor_kind = 'user' AND a.actor_id = $4))
		ORDER BY a.at DESC, a.id DESC LIMIT $5 OFFSET $6`
	args := []any{q.Get("kind"), q.Get("action"), lid, uid, limit, (page - 1) * limit}
	rows, err := h.db.Query(r.Context(), sqlText, args...)
	if err != nil {
		h.serverError(w, err)
		return
	}
	defer rows.Close()
	out := []logRow{}
	total := 0
	for rows.Next() {
		var e logRow
		if err := rows.Scan(&e.ID, &e.At, &e.Kind, &e.ActorID, &e.ActorName, &e.Action, &e.ListingID, &e.Listing, &e.Details, &total); err != nil {
			h.serverError(w, err)
			return
		}
		out = append(out, e)
	}
	if len(out) == 0 && page > 1 {
		total = httpx.TotalFallback(r.Context(), h.db, sqlText, args...)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": out, "total": total, "page": page, "limit": limit})
}

// DELETE /api/admin/users/{id} — removes a site user with their listings, sessions and dealer row
// (FK cascades). Refused for the turbo.az placeholder owner and for users with payment records.
func (h *Handler) deleteUser(w http.ResponseWriter, r *http.Request, admin string) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid id")
		return
	}
	ctx := r.Context()
	var name, email, phone, ident *string
	var payments int
	err = h.db.QueryRow(ctx, `SELECT full_name, email, phone, identity_user_id::text,
		(SELECT COUNT(*) FROM payments p WHERE p.user_id = u.id)::int FROM users u WHERE u.id = $1`, id).
		Scan(&name, &email, &phone, &ident, &payments)
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "istifadəçi tapılmadı")
		return
	}
	if phone != nil && *phone == listings.ImportPhone {
		httpx.Error(w, http.StatusForbidden, "turbo.az idxal hesabını silmək olmaz")
		return
	}
	if payments > 0 {
		httpx.Error(w, http.StatusConflict, "bu istifadəçinin ödəniş qeydləri var — maliyyə tarixçəsi silinə bilməz")
		return
	}

	var urls []string
	var nListings int
	err = h.db.QueryRow(ctx, `WITH imgs AS (
		  SELECT COALESCE(array_agg(i.url), '{}') AS u FROM listing_images i JOIN listings l ON l.id = i.listing_id WHERE l.user_id = $1),
		  n AS (SELECT COUNT(*)::int AS c FROM listings WHERE user_id = $1),
		  del AS (DELETE FROM users WHERE id = $1 RETURNING id)
		SELECT (SELECT u FROM imgs), (SELECT c FROM n) FROM del`, id).Scan(&urls, &nListings)
	if err != nil {
		h.serverError(w, err)
		return
	}
	files := 0
	if h.DeleteFiles != nil && len(urls) > 0 {
		files, _ = h.DeleteFiles(ctx, urls)
	}
	det := map[string]any{"user_id": id, "listings": nListings, "images": len(urls)}
	for k, v := range map[string]*string{"name": name, "email": email, "phone": phone, "identity": ident} {
		if v != nil {
			det[k] = *v
		}
	}
	activity.Admin(ctx, admin, "user.delete", 0, det)
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "deleted": true, "listings": nListings, "files_deleted": files})
}

// POST /api/admin/listings/{id}/promo {"vip":true,"premium":false} — admin-only VIP / Premium.
// Customers cannot set these (not part of CreateInput / owner edit).
func (h *Handler) promo(w http.ResponseWriter, r *http.Request, admin string) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid id")
		return
	}
	var in struct {
		VIP     *bool `json:"vip"`
		Premium *bool `json:"premium"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in); err != nil || (in.VIP == nil && in.Premium == nil) {
		httpx.Error(w, http.StatusBadRequest, "vip və ya premium göndərin")
		return
	}
	var vip, prem bool
	err = h.db.QueryRow(r.Context(), `UPDATE listings SET
		is_vip = COALESCE($2, is_vip), is_premium = COALESCE($3, is_premium),
		boosted_at = CASE WHEN COALESCE($2, false) OR COALESCE($3, false) THEN now() ELSE boosted_at END, updated_at = now()
		WHERE id = $1 AND status NOT IN ('draft') RETURNING is_vip, is_premium`, id, in.VIP, in.Premium).Scan(&vip, &prem)
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "elan tapılmadı")
		return
	}
	activity.Admin(r.Context(), admin, "listing.promo", id, map[string]any{"vip": vip, "premium": prem})
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "is_vip": vip, "is_premium": prem})
}
