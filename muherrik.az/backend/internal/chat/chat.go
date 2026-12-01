// Package chat: buyer ↔ seller messaging about a listing (tables conversations / messages).
// All routes require a session; a user only ever sees conversations they take part in.
package chat

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/auth"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/limits"
	"github.com/cavadjava/muherrik/backend/internal/notify"
)

const (
	maxLen      = 2000
	importPhone = "+994000000000" // turbo.az placeholder owner — no real person to talk to
)

type Handler struct {
	db *pgxpool.Pool
}

func New(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

func (h *Handler) Register(mux *http.ServeMux, require func(http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("GET /api/chats", require(h.list))
	mux.HandleFunc("GET /api/chats/unread", require(h.unread))
	mux.HandleFunc("POST /api/chats", require(h.start))
	mux.HandleFunc("GET /api/chats/{id}/messages", require(h.messages))
	mux.HandleFunc("POST /api/chats/{id}/messages", require(h.send))
	mux.HandleFunc("POST /api/chats/{id}/report", require(h.report))
	mux.HandleFunc("POST /api/chats/{id}/block", require(h.block))
}

func cleanText(s string) (string, string) {
	s = strings.TrimSpace(s)
	switch {
	case s == "":
		return "", "mesaj boşdur"
	case utf8.RuneCountInString(s) > maxLen:
		return "", "mesaj 2000 simvoldan uzun ola bilməz"
	}
	return s, ""
}

type Conversation struct {
	ID           int64     `json:"id"`
	ListingID    int64     `json:"listing_id"`
	ListingTitle string    `json:"listing_title"`
	ListingPrice float64   `json:"listing_price"`
	Currency     string    `json:"currency"`
	ListingImage *string   `json:"listing_image"`
	ListingLive  bool      `json:"listing_active"`
	Role         string    `json:"role"` // buyer | seller (my side)
	OtherID      int64     `json:"other_id"`
	OtherName    string    `json:"other_name"`
	LastText     *string   `json:"last_text"`
	LastMine     bool      `json:"last_mine"`
	LastAt       time.Time `json:"last_at"`
	Unread       int       `json:"unread"`
}

const convSelect = `
SELECT c.id, c.listing_id, b.name || ' ' || m.name || ', ' || l.year, l.price::float8, l.currency::text,
       (SELECT url FROM listing_images i WHERE i.listing_id = l.id ORDER BY position LIMIT 1), l.status = 'active',
       CASE WHEN c.buyer_id = $1 THEN 'buyer' ELSE 'seller' END,
       o.id, COALESCE(NULLIF(o.full_name, ''), 'İstifadəçi'),
       lm.body, lm.sender_id = $1, c.last_message_at,
       (SELECT COUNT(*)::int FROM messages x WHERE x.conversation_id = c.id AND x.sender_id <> $1 AND x.read_at IS NULL)
FROM conversations c
JOIN listings l ON l.id = c.listing_id
JOIN brands b ON b.id = l.brand_id
JOIN models m ON m.id = l.model_id
JOIN users o ON o.id = CASE WHEN c.buyer_id = $1 THEN c.seller_id ELSE c.buyer_id END
LEFT JOIN LATERAL (SELECT body, sender_id FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) lm ON true
WHERE (c.buyer_id = $1 OR c.seller_id = $1)`

func scanConv(row pgx.Row, c *Conversation) error {
	return row.Scan(&c.ID, &c.ListingID, &c.ListingTitle, &c.ListingPrice, &c.Currency, &c.ListingImage, &c.ListingLive,
		&c.Role, &c.OtherID, &c.OtherName, &c.LastText, &c.LastMine, &c.LastAt, &c.Unread)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	rows, err := h.db.Query(r.Context(), convSelect+` ORDER BY c.last_message_at DESC LIMIT 200`, u.ID)
	if err != nil {
		h.fail(w, err)
		return
	}
	defer rows.Close()
	out := []Conversation{}
	for rows.Next() {
		var c Conversation
		if err := scanConv(rows, &c); err != nil {
			h.fail(w, err)
			return
		}
		out = append(out, c)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": out})
}

func (h *Handler) unread(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	var n int
	if err := h.db.QueryRow(r.Context(), `SELECT COUNT(*)::int FROM messages x JOIN conversations c ON c.id = x.conversation_id
		WHERE (c.buyer_id = $1 OR c.seller_id = $1) AND x.sender_id <> $1 AND x.read_at IS NULL`, u.ID).Scan(&n); err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]int{"unread": n})
}

// POST /api/chats {listing_id, text} — open (or reuse) my conversation about a listing and send the first message.
func (h *Handler) start(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	var in struct {
		ListingID int64  `json:"listing_id"`
		Text      string `json:"text"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&in); err != nil || in.ListingID <= 0 {
		httpx.Error(w, http.StatusBadRequest, "listing_id tələb olunur")
		return
	}
	text, bad := cleanText(in.Text)
	if bad != "" {
		httpx.Error(w, http.StatusUnprocessableEntity, bad)
		return
	}
	ctx := r.Context()
	var sellerID int64
	var sellerPhone *string
	err := h.db.QueryRow(ctx, `SELECT l.user_id, u.phone FROM listings l JOIN users u ON u.id = l.user_id
		WHERE l.id = $1 AND l.status = 'active'`, in.ListingID).Scan(&sellerID, &sellerPhone)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.Error(w, http.StatusNotFound, "elan tapılmadı və ya aktiv deyil")
		return
	case err != nil:
		h.fail(w, err)
		return
	case sellerPhone != nil && *sellerPhone == importPhone:
		httpx.Error(w, http.StatusUnprocessableEntity, "bu elanın satıcısı ilə saytdan yazışmaq mümkün deyil")
		return
	case sellerID == u.ID:
		httpx.Error(w, http.StatusUnprocessableEntity, "öz elanınıza yaza bilməzsiniz")
		return
	}
	if !limits.Allow(u.ID, limits.ChatMsgsPerMin, limits.For(r.Context(), u.ID, limits.ChatMsgsPerMin), time.Minute) {
		httpx.Error(w, http.StatusTooManyRequests, "çox tez-tez yazırsınız — bir dəqiqə gözləyin")
		return
	}
	var existing int64
	_ = h.db.QueryRow(ctx, `SELECT id FROM conversations WHERE listing_id = $1 AND buyer_id = $2`, in.ListingID, u.ID).Scan(&existing)
	if !h.guard(w, r, u.ID, existing, sellerID, text) {
		return
	}
	var convID int64
	err = h.db.QueryRow(ctx, `INSERT INTO conversations (listing_id, buyer_id, seller_id) VALUES ($1, $2, $3)
		ON CONFLICT (listing_id, buyer_id) DO UPDATE SET last_message_at = now() RETURNING id`, in.ListingID, u.ID, sellerID).Scan(&convID)
	if err != nil {
		h.fail(w, err)
		return
	}
	msg, err := h.insert(r, convID, u.ID, text)
	if err != nil {
		h.fail(w, err)
		return
	}
	h.notifyMsg(r, sellerID, u.Name, convID, text)
	httpx.JSON(w, http.StatusCreated, map[string]any{"conversation_id": convID, "message": msg})
}

type Message struct {
	ID     int64      `json:"id"`
	Mine   bool       `json:"mine"`
	Body   string     `json:"body"`
	At     time.Time  `json:"at"`
	ReadAt *time.Time `json:"read_at"`
}

func (h *Handler) insert(r *http.Request, convID, uid int64, text string) (Message, error) {
	m := Message{Mine: true, Body: text}
	tx, err := h.db.Begin(r.Context())
	if err != nil {
		return m, err
	}
	defer tx.Rollback(r.Context())
	if err := tx.QueryRow(r.Context(), `INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, $3) RETURNING id, created_at`,
		convID, uid, text).Scan(&m.ID, &m.At); err != nil {
		return m, err
	}
	if _, err := tx.Exec(r.Context(), `UPDATE conversations SET last_message_at = now() WHERE id = $1`, convID); err != nil {
		return m, err
	}
	return m, tx.Commit(r.Context())
}

// member returns the conversation (as seen by uid) or ok=false (404 written).
func (h *Handler) member(w http.ResponseWriter, r *http.Request, uid int64) (Conversation, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid id")
		return Conversation{}, false
	}
	var c Conversation
	err = scanConv(h.db.QueryRow(r.Context(), convSelect+` AND c.id = $2`, uid, id), &c)
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "söhbət tapılmadı")
		return c, false
	}
	return c, true
}

// GET /api/chats/{id}/messages?after=<id> — new messages since `after` (0 = last 200); marks incoming as read.
func (h *Handler) messages(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	c, ok := h.member(w, r, u.ID)
	if !ok {
		return
	}
	after, _ := strconv.ParseInt(r.URL.Query().Get("after"), 10, 64)
	_, _ = h.db.Exec(r.Context(), `UPDATE messages SET read_at = now() WHERE conversation_id = $1 AND sender_id <> $2 AND read_at IS NULL`, c.ID, u.ID)
	// opening the conversation also clears its 🔔 notification
	_, _ = h.db.Exec(r.Context(), `UPDATE notifications SET read_at = now() WHERE user_id = $1 AND dedupe_key = $2 AND read_at IS NULL`,
		u.ID, "chat:"+strconv.FormatInt(c.ID, 10))
	rows, err := h.db.Query(r.Context(), `SELECT * FROM (
		SELECT id, sender_id = $2, body, created_at, read_at FROM messages WHERE conversation_id = $1 AND id > $3 ORDER BY id DESC LIMIT 200
		) t ORDER BY id`, c.ID, u.ID, after)
	if err != nil {
		h.fail(w, err)
		return
	}
	defer rows.Close()
	out := []Message{}
	for rows.Next() {
		var m Message
		if err := rows.Scan(&m.ID, &m.Mine, &m.Body, &m.At, &m.ReadAt); err != nil {
			h.fail(w, err)
			return
		}
		out = append(out, m)
	}
	// read receipts for my already-shown messages
	var lastReadMine *int64
	_ = h.db.QueryRow(r.Context(), `SELECT MAX(id) FROM messages WHERE conversation_id = $1 AND sender_id = $2 AND read_at IS NOT NULL`, c.ID, u.ID).Scan(&lastReadMine)
	c.Unread = 0
	httpx.JSON(w, http.StatusOK, map[string]any{"conversation": c, "items": out, "last_read_mine": lastReadMine,
		"blocked_by_me": h.blockedByMe(r.Context(), u.ID, c.OtherID)})
}

func (h *Handler) send(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	c, ok := h.member(w, r, u.ID)
	if !ok {
		return
	}
	var in struct {
		Text string `json:"text"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&in); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid JSON")
		return
	}
	text, bad := cleanText(in.Text)
	if bad != "" {
		httpx.Error(w, http.StatusUnprocessableEntity, bad)
		return
	}
	if !limits.Allow(u.ID, limits.ChatMsgsPerMin, limits.For(r.Context(), u.ID, limits.ChatMsgsPerMin), time.Minute) {
		httpx.Error(w, http.StatusTooManyRequests, "çox tez-tez yazırsınız — bir dəqiqə gözləyin")
		return
	}
	if !h.guard(w, r, u.ID, c.ID, c.OtherID, text) {
		return
	}
	m, err := h.insert(r, c.ID, u.ID, text)
	if err != nil {
		h.fail(w, err)
		return
	}
	h.notifyMsg(r, c.OtherID, u.Name, c.ID, text)
	httpx.JSON(w, http.StatusCreated, m)
}

func (h *Handler) fail(w http.ResponseWriter, err error) {
	slog.Error("chat", "err", err)
	httpx.Error(w, http.StatusInternalServerError, "server error")
}

// notifyMsg keeps ONE notification per conversation (refreshed on each new message).
func (h *Handler) notifyMsg(r *http.Request, to int64, fromName string, convID int64, text string) {
	if fromName == "" {
		fromName = "İstifadəçi"
	}
	notify.Send(r.Context(), to, notify.N{Kind: "chat.message", Title: "💬 " + fromName + " sizə yazdı", Body: text,
		Link: "/mesajlar?c=" + strconv.FormatInt(convID, 10), Dedupe: "chat:" + strconv.FormatInt(convID, 10), Refresh: true})
}
