// Package admin: moderation API — login with ADMIN_USERNAME/ADMIN_PASSWORD, then
// approve or reject pending listings. Disabled (routes not mounted) unless both env vars are set.
package admin

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/applog"
	"github.com/cavadjava/muherrik/backend/internal/banners"
	"github.com/cavadjava/muherrik/backend/internal/credit"
	"github.com/cavadjava/muherrik/backend/internal/design"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/layout"
	"github.com/cavadjava/muherrik/backend/internal/limits"
	"github.com/cavadjava/muherrik/backend/internal/listings"
	"github.com/cavadjava/muherrik/backend/internal/notify"
	"github.com/cavadjava/muherrik/backend/internal/rewards"
	"github.com/cavadjava/muherrik/backend/internal/settings"
)

const tokenTTL = 12 * time.Hour

type Handler struct {
	db         *pgxpool.Pool
	repo       *listings.Repo
	user, pass string
	secret     []byte // HMAC key for tokens; random per process → restart logs everyone out

	// DeleteFiles, when set, removes stored photo files after a listing is deleted (best effort).
	DeleteFiles func(ctx context.Context, urls []string) (int, error)
	// Upload, when set, stores an image (S3 or local disk) — used for ad banners.
	Upload http.HandlerFunc

	mu       sync.Mutex
	failures map[string][]time.Time // ip → recent failed logins
}

// New returns nil when credentials are not configured.
func New(db *pgxpool.Pool, repo *listings.Repo, user, pass string) *Handler {
	if user == "" || pass == "" {
		return nil
	}
	secret := make([]byte, 32)
	if _, err := rand.Read(secret); err != nil {
		panic(err)
	}
	return &Handler{db: db, repo: repo, user: user, pass: pass, secret: secret, failures: map[string][]time.Time{}}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/admin/login", h.login)
	mux.Handle("GET /api/admin/listings", h.auth(h.list))
	mux.Handle("GET /api/admin/counts", h.auth(h.counts))
	mux.Handle("POST /api/admin/listings/{id}/approve", h.auth(h.setStatus("active")))
	mux.Handle("POST /api/admin/listings/{id}/reject", h.auth(h.setStatus("rejected")))
	mux.Handle("DELETE /api/admin/listings/{id}", h.auth(h.delete))
	mux.Handle("POST /api/admin/listings/bulk", h.auth(h.bulk))
	mux.Handle("GET /api/admin/users", h.auth(h.users))
	mux.Handle("POST /api/admin/listings/{id}/promo", h.auth(h.promo))
	mux.Handle("DELETE /api/admin/users/{id}", h.auth(h.deleteUser))
	mux.Handle("GET /api/admin/activity", h.auth(h.activity))
	mux.Handle("GET /api/admin/fraud", h.auth(h.fraud))
	mux.Handle("GET /api/admin/users/{id}/fraud", h.auth(h.fraudEvents))
	mux.Handle("POST /api/admin/users/{id}/restrict", h.auth(h.restrict))
	mux.Handle("POST /api/admin/users/{id}/points", h.auth(h.givePoints))
	mux.Handle("POST /api/admin/notify", h.auth(h.broadcast))
	lg := applog.NewAdmin(h.db)
	mux.Handle("GET /api/admin/logs/issues", h.auth(lg.Issues))
	mux.Handle("GET /api/admin/logs", h.auth(lg.Entries))
	mux.Handle("POST /api/admin/logs/issues/{fp}/resolve", h.auth(lg.Resolve))
	dz := design.New(h.db)
	mux.Handle("GET /api/admin/design", h.auth(dz.Get))
	mux.Handle("PUT /api/admin/design/draft", h.auth(dz.SaveDraft))
	mux.Handle("DELETE /api/admin/design/draft", h.auth(dz.DiscardDraft))
	mux.Handle("GET /api/admin/design/preview", h.auth(dz.Preview))
	mux.Handle("POST /api/admin/design/publish", h.auth(dz.Publish))
	mux.Handle("POST /api/admin/design/versions/{id}/load", h.auth(dz.LoadVersion))
	ly := layout.New(h.db)
	mux.Handle("GET /api/admin/layout", h.auth(ly.AdminGet))
	mux.Handle("PUT /api/admin/layout", h.auth(ly.AdminPut))
	bn := banners.New(h.db)
	bn.DeleteFiles = h.DeleteFiles
	mux.Handle("GET /api/admin/banners", h.auth(bn.AdminList))
	mux.Handle("POST /api/admin/banners", h.auth(bn.AdminCreate))
	mux.Handle("PUT /api/admin/banners/{id}", h.auth(bn.AdminUpdate))
	mux.Handle("DELETE /api/admin/banners/{id}", h.auth(bn.AdminDelete))
	mux.Handle("POST /api/admin/uploads", h.auth(func(w http.ResponseWriter, r *http.Request, _ string) {
		if h.Upload == nil {
			httpx.Error(w, http.StatusServiceUnavailable, "şəkil yükləmə konfiqurasiya edilməyib")
			return
		}
		h.Upload(w, r)
	}))
	cr := credit.New(h.db)
	mux.Handle("GET /api/admin/credit/requests", h.auth(cr.AdminList))
	mux.Handle("POST /api/admin/credit/requests/{id}/status", h.auth(cr.AdminStatus))
	mux.Handle("GET /api/admin/credit/config", h.auth(cr.AdminConfigGet))
	mux.Handle("PUT /api/admin/credit/config", h.auth(cr.AdminConfigPut))
	lim := limits.New(h.db)
	mux.Handle("GET /api/admin/limits", h.auth(lim.AdminGet))
	mux.Handle("PUT /api/admin/limits", h.auth(lim.AdminPut))
	mux.Handle("GET /api/admin/users/{id}/limits", h.auth(lim.AdminUserGet))
	mux.Handle("PUT /api/admin/users/{id}/limits", h.auth(lim.AdminUserPut))
	st := settings.New(h.db)
	mux.Handle("GET /api/admin/settings", h.auth(st.AdminGet))
	mux.Handle("PUT /api/admin/settings", h.auth(func(w http.ResponseWriter, r *http.Request, admin string) {
		if changed, ok := st.AdminPut(w, r, admin); ok {
			activity.Admin(r.Context(), admin, "settings.update", 0, map[string]any{"changed": changed})
		}
	}))
}

// ---------- auth ----------

func (h *Handler) sign(payload string) string {
	m := hmac.New(sha256.New, h.secret)
	m.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

func (h *Handler) issue(user string) string {
	payload := base64.RawURLEncoding.EncodeToString([]byte(fmt.Sprintf("%s|%d", user, time.Now().Add(tokenTTL).Unix())))
	return payload + "." + h.sign(payload)
}

func (h *Handler) verify(tok string) (string, bool) {
	payload, sig, ok := strings.Cut(tok, ".")
	if !ok || !hmac.Equal([]byte(sig), []byte(h.sign(payload))) {
		return "", false
	}
	raw, err := base64.RawURLEncoding.DecodeString(payload)
	if err != nil {
		return "", false
	}
	user, expS, _ := strings.Cut(string(raw), "|")
	exp, err := strconv.ParseInt(expS, 10, 64)
	if err != nil || time.Now().Unix() > exp {
		return "", false
	}
	return user, true
}

func (h *Handler) auth(next func(http.ResponseWriter, *http.Request, string)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tok, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		user, valid := h.verify(tok)
		if !ok || !valid {
			httpx.Error(w, http.StatusUnauthorized, "giriş tələb olunur")
			return
		}
		next(w, r, user)
	})
}

func clientIP(r *http.Request) string {
	// Behind Caddy: the LAST X-Forwarded-For entry is the one Caddy appended (earlier ones are client-supplied).
	if f := r.Header.Get("X-Forwarded-For"); f != "" {
		parts := strings.Split(f, ",")
		return strings.TrimSpace(parts[len(parts)-1])
	}
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	return host
}

// tooMany: max 5 failed logins per IP per 15 minutes.
func (h *Handler) tooMany(ip string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	cut := time.Now().Add(-15 * time.Minute)
	recent := h.failures[ip][:0]
	for _, t := range h.failures[ip] {
		if t.After(cut) {
			recent = append(recent, t)
		}
	}
	h.failures[ip] = recent
	return len(recent) >= 5
}

func (h *Handler) fail(ip string) {
	h.mu.Lock()
	h.failures[ip] = append(h.failures[ip], time.Now())
	h.mu.Unlock()
}

func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	ip := clientIP(r)
	if h.tooMany(ip) {
		httpx.Error(w, http.StatusTooManyRequests, "çox uğursuz cəhd — 15 dəqiqə sonra yenidən yoxlayın")
		return
	}
	var in struct{ Username, Password string }
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid JSON")
		return
	}
	userOK := subtle.ConstantTimeCompare([]byte(in.Username), []byte(h.user)) == 1
	passOK := subtle.ConstantTimeCompare([]byte(in.Password), []byte(h.pass)) == 1
	if !userOK || !passOK {
		h.fail(ip)
		slog.Warn("admin login failed", "ip", ip)
		httpx.Error(w, http.StatusUnauthorized, "istifadəçi adı və ya şifrə yanlışdır")
		return
	}
	slog.Info("admin login", "user", h.user, "ip", ip)
	activity.Admin(r.Context(), h.user, "admin.login", 0, map[string]any{"ip": ip})
	httpx.JSON(w, http.StatusOK, map[string]any{"token": h.issue(h.user), "user": h.user, "expires_in": int(tokenTTL.Seconds())})
}

// ---------- moderation ----------

func (h *Handler) list(w http.ResponseWriter, r *http.Request, _ string) {
	q := r.URL.Query()
	status := q.Get("status")
	if status == "" {
		status = "pending"
	}
	page, _ := strconv.Atoi(q.Get("page"))
	uid, _ := strconv.ParseInt(q.Get("user_id"), 10, 64)
	p, err := h.repo.AdminList(r.Context(), listings.AdminFilter{
		Status: status, Source: q.Get("source"), UserID: uid, Q: q.Get("q"), Page: max(page, 1), Limit: pageLimit(r)})
	if err != nil {
		h.serverError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, p)
}

func (h *Handler) counts(w http.ResponseWriter, r *http.Request, _ string) {
	q := r.URL.Query()
	uid, _ := strconv.ParseInt(q.Get("user_id"), 10, 64)
	rows, err := h.db.Query(r.Context(), `SELECT CASE WHEN status::text = 'expired' THEN 'sold' ELSE status::text END, COUNT(*)
		FROM listings l WHERE status IN ('pending','active','rejected','sold','expired') AND ($1 = 0 OR l.user_id = $1)`+
		listings.SourceCond("l", q.Get("source"))+` GROUP BY 1`, uid)
	if err != nil {
		h.serverError(w, err)
		return
	}
	defer rows.Close()
	out := map[string]int{"pending": 0, "active": 0, "rejected": 0, "sold": 0}
	for rows.Next() {
		var st string
		var n int
		if err := rows.Scan(&st, &n); err != nil {
			h.serverError(w, err)
			return
		}
		out[st] += n
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h *Handler) setStatus(to string) func(http.ResponseWriter, *http.Request, string) {
	return func(w http.ResponseWriter, r *http.Request, user string) {
		id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "invalid id")
			return
		}
		var in struct {
			Reason string `json:"reason"`
		}
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<10)).Decode(&in) // body optional for approve
		in.Reason = strings.TrimSpace(in.Reason)
		if to == "rejected" && in.Reason == "" {
			httpx.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "validation", "fields": map[string]string{"reason": "rədd səbəbini yazın"}})
			return
		}
		var reason any
		if to == "rejected" {
			reason = in.Reason
		}
		// Only pending (or previously rejected → re-approve) listings can be moderated.
		tag, err := h.db.Exec(r.Context(), `UPDATE listings
			SET status = $2::listing_status, moderated_at = now(), moderated_by = $3, reject_reason = $4,
			    expires_at = CASE WHEN $2 = 'active' THEN now() + INTERVAL '1 month' ELSE expires_at END,
			    updated_at = now()
			WHERE id = $1 AND status IN ('pending','rejected')`, id, to, user, reason)
		if err != nil {
			h.serverError(w, err)
			return
		}
		if tag.RowsAffected() == 0 {
			httpx.Error(w, http.StatusConflict, "elan tapılmadı və ya artıq moderasiya olunub")
			return
		}
		slog.Info("moderation", "id", id, "status", to, "by", user)
		det := map[string]any{}
		if to == "rejected" {
			det["reason"] = in.Reason
		}
		activity.Admin(r.Context(), user, map[string]string{"active": "listing.approve", "rejected": "listing.reject"}[to], id, det)
		if to == "active" {
			rewards.OnApproved(r.Context(), id)
			notify.ListingStatus(r.Context(), "approved", "", id)
		} else {
			rewards.OnRejected(r.Context(), id)
			notify.ListingStatus(r.Context(), "rejected", in.Reason, id)
		}
		httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "status": to})
	}
}

// delete removes a listing permanently (images, features, price history, favorites cascade).
func (h *Handler) delete(w http.ResponseWriter, r *http.Request, user string) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid id")
		return
	}
	var urls []string
	err = h.db.QueryRow(r.Context(), `WITH imgs AS (SELECT COALESCE(array_agg(url), '{}') AS u FROM listing_images WHERE listing_id = $1),
		del AS (DELETE FROM listings WHERE id = $1 RETURNING id)
		SELECT (SELECT u FROM imgs) FROM del`, id).Scan(&urls)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "elan tapılmadı")
		return
	}
	if err != nil {
		h.serverError(w, err)
		return
	}
	slog.Info("listing deleted", "id", id, "by", user, "images", len(urls))
	activity.Admin(r.Context(), user, "listing.delete", id, map[string]any{"images": len(urls)})
	filesDeleted := 0
	if h.DeleteFiles != nil && len(urls) > 0 {
		n, ferr := h.DeleteFiles(r.Context(), urls)
		filesDeleted = n
		if ferr != nil {
			slog.Warn("listing photos not removed from storage", "id", id, "err", ferr)
		}
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "deleted": true, "files_deleted": filesDeleted})
}

// bulk applies one action to many listings.
//
//	approve: pending|rejected → active
//	reject:  pending|active  → rejected ("ləğv et"; reason required; reversible via approve)
//	delete:  permanent, any status
func (h *Handler) bulk(w http.ResponseWriter, r *http.Request, user string) {
	var in struct {
		IDs    []int64 `json:"ids"`
		Action string  `json:"action"`
		Reason string  `json:"reason"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&in); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid JSON")
		return
	}
	in.Reason = strings.TrimSpace(in.Reason)
	switch {
	case len(in.IDs) == 0:
		httpx.Error(w, http.StatusUnprocessableEntity, "heç bir elan seçilməyib")
		return
	case len(in.IDs) > 200:
		httpx.Error(w, http.StatusUnprocessableEntity, "bir dəfədə ən çox 200 elan")
		return
	case in.Action == "reject" && in.Reason == "":
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "validation", "fields": map[string]string{"reason": "ləğv səbəbini yazın"}})
		return
	}

	ctx := r.Context()
	var affected int64
	var done []int64
	switch in.Action {
	case "approve", "reject":
		to, from := "active", []string{"pending", "rejected"}
		var reason any
		if in.Action == "reject" {
			to, from, reason = "rejected", []string{"pending", "active"}, in.Reason
		}
		rows, err := h.db.Query(ctx, `UPDATE listings
			SET status = $2::listing_status, moderated_at = now(), moderated_by = $3, reject_reason = $4,
			    expires_at = CASE WHEN $2 = 'active' THEN now() + INTERVAL '1 month' ELSE expires_at END,
			    updated_at = now()
			WHERE id = ANY($1) AND status::text = ANY($5) RETURNING id`, in.IDs, to, user, reason, from)
		if err == nil {
			done, err = pgx.CollectRows(rows, pgx.RowTo[int64])
		}
		if err != nil {
			h.serverError(w, err)
			return
		}
		affected = int64(len(done))
		if in.Action == "approve" {
			rewards.OnApproved(ctx, done...)
			notify.ListingStatus(ctx, "approved", "", done...)
		} else {
			rewards.OnRejected(ctx, done...)
			notify.ListingStatus(ctx, "rejected", in.Reason, done...)
		}
	case "delete":
		var urls []string
		err := h.db.QueryRow(ctx, `WITH imgs AS (SELECT COALESCE(array_agg(url), '{}') AS u FROM listing_images WHERE listing_id = ANY($1)),
			del AS (DELETE FROM listings WHERE id = ANY($1) RETURNING id)
			SELECT COALESCE((SELECT array_agg(id) FROM del), '{}'), (SELECT u FROM imgs)`, in.IDs).Scan(&done, &urls)
		affected = int64(len(done))
		if err != nil {
			h.serverError(w, err)
			return
		}
		if h.DeleteFiles != nil && len(urls) > 0 {
			if _, ferr := h.DeleteFiles(ctx, urls); ferr != nil {
				slog.Warn("bulk delete: some photos not removed from storage", "err", ferr)
			}
		}
	default:
		httpx.Error(w, http.StatusBadRequest, "action: approve | reject | delete")
		return
	}
	slog.Info("bulk moderation", "action", in.Action, "requested", len(in.IDs), "affected", affected, "by", user)
	act := map[string]string{"approve": "listing.approve", "reject": "listing.reject", "delete": "listing.delete"}[in.Action]
	for _, id := range done { // one entry per listing, so each listing's history is complete
		det := map[string]any{"bulk": true}
		if in.Action == "reject" {
			det["reason"] = in.Reason
		}
		activity.Admin(ctx, user, act, id, det)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"action": in.Action, "requested": len(in.IDs), "affected": affected})
}

func (h *Handler) serverError(w http.ResponseWriter, err error) {
	slog.Error("admin", "err", err)
	httpx.Error(w, http.StatusInternalServerError, "server error")
}

func pageLimit(r *http.Request) int { _, l, _ := httpx.Paging(r, 20, 100); return l }
