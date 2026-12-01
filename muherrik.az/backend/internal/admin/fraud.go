package admin

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/chat"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/notify"
	"github.com/cavadjava/muherrik/backend/internal/rewards"
)

// ---------- Fraud / spam ----------

type fraudUser struct {
	ID          int64          `json:"id"`
	Name        *string        `json:"name"`
	Email       *string        `json:"email"`
	CreatedAt   time.Time      `json:"created_at"`
	BlockedAt   *time.Time     `json:"blocked_at"`
	ChatBanned  *time.Time     `json:"chat_banned_at"`
	BanUntil    *time.Time     `json:"chat_ban_until"`
	BlockReason *string        `json:"block_reason"`
	Score       int            `json:"score"`
	Kinds       map[string]int `json:"kinds"`
	Reports     int            `json:"reports"`
	Points      int            `json:"points"`
	LastAt      time.Time      `json:"last_at"`
}

type fraudEvent struct {
	ID     int64           `json:"id"`
	Kind   string          `json:"kind"`
	RefID  int64           `json:"ref_id"`
	Detail json.RawMessage `json:"detail"`
	At     time.Time       `json:"at"`
}

// weights: how suspicious each event is (report from a real user weighs most)
const scoreSQL = `SUM(n * CASE kind WHEN 'chat.report' THEN 10 WHEN 'chat.mass' THEN 8 WHEN 'chat.link' THEN 6
	WHEN 'chat.flood' THEN 4 WHEN 'chat.duplicate' THEN 2 WHEN 'chat.unanswered' THEN 2 ELSE 1 END)::int`

// GET /api/admin/fraud?days=7 — users with suspicious activity, riskiest first
func (h *Handler) fraud(w http.ResponseWriter, r *http.Request, _ string) {
	days, _ := strconv.Atoi(r.URL.Query().Get("days"))
	if days <= 0 || days > 90 {
		days = 7
	}
	page, limit, offset := httpx.Paging(r, 25, 100)
	sqlText := `SELECT t.*, COUNT(*) OVER() FROM (
		SELECT u.id, u.full_name, u.email, u.created_at, u.blocked_at, u.chat_banned_at, u.chat_ban_until, u.block_reason,
		       e.score, e.kinds, (SELECT COUNT(*)::int FROM chat_reports cr WHERE cr.reported_id = u.id),
		       (SELECT COALESCE(SUM(delta), 0)::int FROM points_ledger p WHERE p.user_id = u.id), e.last_at
		FROM (SELECT user_id, ` + scoreSQL + ` AS score, jsonb_object_agg(kind, n) AS kinds, MAX(last_at) AS last_at FROM (
		        SELECT user_id, kind, COUNT(*)::int AS n, MAX(created_at) AS last_at FROM fraud_events
		        WHERE created_at > now() - make_interval(days => $1) GROUP BY 1, 2) k
		      GROUP BY user_id) e
		JOIN users u ON u.id = e.user_id
		UNION ALL
		SELECT u.id, u.full_name, u.email, u.created_at, u.blocked_at, u.chat_banned_at, u.chat_ban_until, u.block_reason, 0, '{}'::jsonb,
		       (SELECT COUNT(*)::int FROM chat_reports cr WHERE cr.reported_id = u.id),
		       (SELECT COALESCE(SUM(delta), 0)::int FROM points_ledger p WHERE p.user_id = u.id), COALESCE(u.chat_banned_at, u.blocked_at)
		FROM users u WHERE (u.blocked_at IS NOT NULL OR u.chat_banned_at IS NOT NULL)
		  AND NOT EXISTS (SELECT 1 FROM fraud_events f WHERE f.user_id = u.id AND f.created_at > now() - make_interval(days => $1))
		) t ORDER BY 9 DESC, 13 DESC, 1 LIMIT $2 OFFSET $3`
	args := []any{days, limit, offset}
	rows, err := h.db.Query(r.Context(), sqlText, args...)
	if err != nil {
		h.serverError(w, err)
		return
	}
	defer rows.Close()
	out := []fraudUser{}
	total := 0
	for rows.Next() {
		var u fraudUser
		var kinds []byte
		if err := rows.Scan(&u.ID, &u.Name, &u.Email, &u.CreatedAt, &u.BlockedAt, &u.ChatBanned, &u.BanUntil, &u.BlockReason,
			&u.Score, &kinds, &u.Reports, &u.Points, &u.LastAt, &total); err != nil {
			h.serverError(w, err)
			return
		}
		_ = json.Unmarshal(kinds, &u.Kinds)
		out = append(out, u)
	}
	if len(out) == 0 && page > 1 {
		total = httpx.TotalFallback(r.Context(), h.db, sqlText, args...)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": out, "days": days, "total": total, "page": page, "limit": limit})
}

// GET /api/admin/users/{id}/fraud — that user's last events
func (h *Handler) fraudEvents(w http.ResponseWriter, r *http.Request, _ string) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	page, limit, offset := httpx.Paging(r, 20, 100)
	sqlText := `SELECT id, kind, ref_id, COALESCE(detail, 'null'::jsonb), created_at, COUNT(*) OVER()
		FROM fraud_events WHERE user_id = $1 ORDER BY id DESC LIMIT $2 OFFSET $3`
	args := []any{id, limit, offset}
	rows, err := h.db.Query(r.Context(), sqlText, args...)
	if err != nil {
		h.serverError(w, err)
		return
	}
	defer rows.Close()
	out := []fraudEvent{}
	total := 0
	for rows.Next() {
		var e fraudEvent
		if err := rows.Scan(&e.ID, &e.Kind, &e.RefID, &e.Detail, &e.At, &total); err != nil {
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

// POST /api/admin/users/{id}/restrict {"what":"block|chat","on":true,"reason":"..."}
// block = full account block (sessions die, listings hidden); chat = messaging ban only.
func (h *Handler) restrict(w http.ResponseWriter, r *http.Request, admin string) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	var in struct {
		What   string `json:"what"`
		On     bool   `json:"on"`
		Reason string `json:"reason"`
		Days   int    `json:"days"` // chat only: 0 = permanent
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<10)).Decode(&in); err != nil || (in.What != "block" && in.What != "chat") || in.Days < 0 || in.Days > 365 {
		httpx.Error(w, http.StatusBadRequest, "what: block | chat")
		return
	}
	col := map[string]string{"block": "blocked_at", "chat": "chat_banned_at"}[in.What]
	q := `UPDATE users SET ` + col + ` = CASE WHEN $2 THEN COALESCE(` + col + `, now()) ELSE NULL END,
		block_reason = CASE WHEN $2 THEN NULLIF($3, '') ELSE block_reason END WHERE id = $1`
	tag, err := h.db.Exec(r.Context(), q, id, in.On, strings.TrimSpace(in.Reason))
	var until *time.Time
	if err == nil && in.What == "chat" {
		if in.On && in.Days > 0 {
			t := time.Now().Add(time.Duration(in.Days) * 24 * time.Hour)
			until = &t
		}
		// admin decision replaces any automatic timer (re-ban resets the start time too)
		_, err = h.db.Exec(r.Context(), `UPDATE users SET chat_ban_until = $2,
			chat_banned_at = CASE WHEN $3 THEN now() ELSE chat_banned_at END WHERE id = $1`, id, until, in.On)
	}
	if err != nil {
		h.serverError(w, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Error(w, http.StatusNotFound, "istifadəçi tapılmadı")
		return
	}
	if in.What == "block" && in.On {
		// hide their live listings and end sessions
		_, _ = h.db.Exec(r.Context(), `UPDATE listings SET status = 'rejected', reject_reason = 'Hesab bloklanıb', moderated_by = $2, moderated_at = now()
			WHERE user_id = $1 AND status IN ('active','pending')`, id, admin)
		_, _ = h.db.Exec(r.Context(), `DELETE FROM sessions WHERE user_id = $1`, id)
	}
	activity.Admin(r.Context(), admin, "user."+in.What, 0, map[string]any{"user_id": id, "on": in.On, "reason": in.Reason, "days": in.Days})
	if in.What == "chat" {
		n := notify.N{Kind: "account", Title: "🔊 Yazışma imkanınız bərpa olundu", Body: "Satıcılara yenidən yaza bilərsiniz."}
		if in.On {
			n = notify.N{Kind: "account", Title: "🔇 Yazışma imkanınız məhdudlaşdırıldı",
				Body: "Səbəb: " + strings.TrimSpace(in.Reason) + ". " + untilText(until) + " Səhv olduğunu düşünürsünüzsə, dəstəyə yazın."}
		}
		notify.Send(r.Context(), id, n)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true})
}

// POST /api/admin/users/{id}/points {"delta":100,"note":"kampaniya"} — gift (or take back) points
func (h *Handler) givePoints(w http.ResponseWriter, r *http.Request, admin string) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	var in struct {
		Delta int    `json:"delta"`
		Note  string `json:"note"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<10)).Decode(&in); err != nil || in.Delta == 0 || in.Delta > 5000 || in.Delta < -5000 {
		httpx.Error(w, http.StatusBadRequest, "delta: -5000…5000, 0 olmaz")
		return
	}
	note := strings.TrimSpace(in.Note)
	if note == "" {
		note = "admin"
	}
	if _, err := h.db.Exec(r.Context(), `INSERT INTO points_ledger (user_id, delta, reason, note) VALUES ($1, $2, 'admin.gift', $3)`,
		id, in.Delta, note+" ("+admin+")"); err != nil {
		h.serverError(w, err)
		return
	}
	rewards.GiftNotify(r.Context(), id, in.Delta, note)
	activity.Admin(r.Context(), admin, "user.points", 0, map[string]any{"user_id": id, "delta": in.Delta, "note": note})
	var bal int
	_ = h.db.QueryRow(r.Context(), `SELECT COALESCE(SUM(delta), 0)::int FROM points_ledger WHERE user_id = $1`, id).Scan(&bal)
	httpx.JSON(w, http.StatusOK, map[string]any{"balance": bal})
}

// POST /api/admin/notify {"title","body","link","user_id"?} — announcement to all users (or one)
func (h *Handler) broadcast(w http.ResponseWriter, r *http.Request, admin string) {
	var in struct {
		Title  string `json:"title"`
		Body   string `json:"body"`
		Link   string `json:"link"`
		UserID int64  `json:"user_id"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<10)).Decode(&in); err != nil || strings.TrimSpace(in.Title) == "" {
		httpx.Error(w, http.StatusBadRequest, "başlıq tələb olunur")
		return
	}
	if l := strings.TrimSpace(in.Link); l != "" && !strings.HasPrefix(l, "/") {
		httpx.Error(w, http.StatusBadRequest, "link sayt daxili olmalıdır (/ ilə başlasın)")
		return
	}
	n, err := notify.Broadcast(r.Context(), in.UserID, "📢 "+in.Title, in.Body, in.Link)
	if err != nil {
		h.serverError(w, err)
		return
	}
	activity.Admin(r.Context(), admin, "notify.broadcast", 0, map[string]any{"title": in.Title, "user_id": in.UserID, "sent": n})
	httpx.JSON(w, http.StatusOK, map[string]any{"sent": n})
}

func untilText(until *time.Time) string {
	if until == nil {
		return "Məhdudiyyət müddətsizdir."
	}
	return "Məhdudiyyət " + chat.FmtUntil(*until) + "-də avtomatik götürüləcək."
}
