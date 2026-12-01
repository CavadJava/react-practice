// Package notify: in-app notifications (bell in the header + /bildirisler page).
// Other packages call Send / ListingStatus; failures are logged, never block the caller's action.
package notify

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/auth"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
)

var pool *pgxpool.Pool

func Init(p *pgxpool.Pool) { pool = p }

type N struct {
	Kind  string
	Title string
	Body  string
	Link  string
	// Dedupe: same key for a user is stored once. With Refresh the existing row is updated and marked
	// unread again (used for chat: one row per conversation instead of one per message).
	Dedupe  string
	Refresh bool
}

func Send(ctx context.Context, uid int64, n N) {
	if pool == nil || uid == 0 {
		return
	}
	var dedupe any
	if n.Dedupe != "" {
		dedupe = n.Dedupe
	}
	onConflict := "DO NOTHING"
	if n.Refresh {
		onConflict = "DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body, link = EXCLUDED.link, read_at = NULL, created_at = now()"
	}
	_, err := pool.Exec(ctx, `INSERT INTO notifications (user_id, kind, title, body, link, dedupe_key)
		SELECT $1::bigint, $2::varchar, $3::varchar, NULLIF($4::text, ''), NULLIF($5::varchar, ''), $6::varchar
		FROM users WHERE id = $1 AND phone IS DISTINCT FROM '+994000000000'
		ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL `+onConflict,
		uid, n.Kind, trunc(n.Title, 160), n.Body, n.Link, dedupe)
	if err != nil {
		slog.Error("notify", "kind", n.Kind, "err", err)
	}
}

func trunc(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n-1]) + "…"
}

// ListingStatus tells owners their listings were approved / rejected by moderation.
func ListingStatus(ctx context.Context, status, reason string, ids ...int64) {
	if pool == nil || len(ids) == 0 {
		return
	}
	rows, err := pool.Query(ctx, `SELECT l.id, l.user_id, b.name || ' ' || m.name || ', ' || l.year
		FROM listings l JOIN brands b ON b.id = l.brand_id JOIN models m ON m.id = l.model_id WHERE l.id = ANY($1)`, ids)
	if err != nil {
		slog.Error("notify listings", "err", err)
		return
	}
	type row struct {
		id, uid int64
		title   string
	}
	rs, _ := pgx.CollectRows(rows, func(r pgx.CollectableRow) (row, error) {
		var x row
		return x, r.Scan(&x.id, &x.uid, &x.title)
	})
	stamp := time.Now().Unix()
	for _, x := range rs {
		n := N{Kind: "listing." + status, Dedupe: fmt.Sprintf("listing:%d:%s:%d", x.id, status, stamp)}
		switch status {
		case "approved":
			n.Title = "✅ Elanınız dərc olundu: " + x.title
			n.Body = "Elan artıq saytda görünür. Xalla VIP edərək daha çox alıcıya çatdıra bilərsiniz."
			n.Link = fmt.Sprintf("/elan/%d", x.id)
		case "rejected":
			n.Title = "❌ Elanınız rədd edildi: " + x.title
			n.Body = "Səbəb: " + reason + ". Düzəldib yenidən göndərə bilərsiniz."
			n.Link = fmt.Sprintf("/elan/%d/redakte", x.id)
		default:
			continue
		}
		Send(ctx, x.uid, n)
	}
}

// ---- HTTP ----

type Handler struct{ db *pgxpool.Pool }

func New(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

func (h *Handler) Register(mux *http.ServeMux, require func(http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("GET /api/notifications", require(h.list))
	mux.HandleFunc("GET /api/notifications/unread", require(h.unread))
	mux.HandleFunc("POST /api/notifications/read", require(h.read))
	mux.HandleFunc("DELETE /api/notifications/{id}", require(h.remove))
}

type Item struct {
	ID     int64      `json:"id"`
	Kind   string     `json:"kind"`
	Title  string     `json:"title"`
	Body   *string    `json:"body"`
	Link   *string    `json:"link"`
	ReadAt *time.Time `json:"read_at"`
	At     time.Time  `json:"at"`
}

func (h *Handler) count(ctx context.Context, uid int64) int {
	var n int
	_ = h.db.QueryRow(ctx, `SELECT COUNT(*)::int FROM notifications WHERE user_id = $1 AND read_at IS NULL`, uid).Scan(&n)
	return n
}

// GET /api/notifications?limit=20&before=<id>&unread=1
func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	before, _ := strconv.ParseInt(q.Get("before"), 10, 64)
	rows, err := h.db.Query(r.Context(), `SELECT id, kind, title, body, link, read_at, created_at FROM notifications
		WHERE user_id = $1 AND ($2 = 0 OR id < $2) AND ($3 = false OR read_at IS NULL)
		ORDER BY created_at DESC, id DESC LIMIT $4`, u.ID, before, q.Get("unread") == "1", limit)
	if err != nil {
		h.fail(w, err)
		return
	}
	items, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Item, error) {
		var it Item
		return it, r.Scan(&it.ID, &it.Kind, &it.Title, &it.Body, &it.Link, &it.ReadAt, &it.At)
	})
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": items, "unread": h.count(r.Context(), u.ID)})
}

func (h *Handler) unread(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	// newest unread id lets the client decide whether to show a browser notification
	// chat rows are refreshed in place (same id), so the client also needs the timestamp to spot a new message
	var latest *int64
	var title, kind, body, link *string
	var at *time.Time
	_ = h.db.QueryRow(r.Context(), `SELECT id, title, kind, body, link, created_at FROM notifications WHERE user_id = $1 AND read_at IS NULL
		ORDER BY created_at DESC, id DESC LIMIT 1`, u.ID).Scan(&latest, &title, &kind, &body, &link, &at)
	httpx.JSON(w, http.StatusOK, map[string]any{"unread": h.count(r.Context(), u.ID), "latest_id": latest, "latest_title": title,
		"latest_kind": kind, "latest_body": body, "latest_link": link, "latest_at": at})
}

// POST /api/notifications/read {"ids":[1,2]} or {"all":true}
func (h *Handler) read(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	var in struct {
		IDs []int64 `json:"ids"`
		All bool    `json:"all"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&in); err != nil || (!in.All && len(in.IDs) == 0) {
		httpx.Error(w, http.StatusBadRequest, "ids və ya all göndərin")
		return
	}
	_, err := h.db.Exec(r.Context(), `UPDATE notifications SET read_at = now()
		WHERE user_id = $1 AND read_at IS NULL AND ($2 OR id = ANY($3))`, u.ID, in.All, in.IDs)
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]int{"unread": h.count(r.Context(), u.ID)})
}

func (h *Handler) remove(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if _, err := h.db.Exec(r.Context(), `DELETE FROM notifications WHERE id = $1 AND user_id = $2`, id, u.ID); err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]int{"unread": h.count(r.Context(), u.ID)})
}

// Broadcast: admin announcement to every real user (or one user). Returns recipients.
func Broadcast(ctx context.Context, userID int64, title, body, link string) (int64, error) {
	tag, err := pool.Exec(ctx, `INSERT INTO notifications (user_id, kind, title, body, link)
		SELECT id, 'system', $1, NULLIF($2, ''), NULLIF($3, '') FROM users
		WHERE phone IS DISTINCT FROM '+994000000000' AND blocked_at IS NULL AND ($4 = 0 OR id = $4)`,
		trunc(strings.TrimSpace(title), 160), strings.TrimSpace(body), strings.TrimSpace(link), userID)
	return tag.RowsAffected(), err
}

func (h *Handler) fail(w http.ResponseWriter, err error) {
	slog.Error("notifications", "err", err)
	httpx.Error(w, http.StatusInternalServerError, "server error")
}
