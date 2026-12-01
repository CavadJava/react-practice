package chat

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"

	"github.com/cavadjava/muherrik/backend/internal/auth"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/limits"
	"github.com/cavadjava/muherrik/backend/internal/notify"
)

// Anti-spam / anti-fraud for messages. Every rejected attempt is written to fraud_events so the admin
// "Fraud" panel sees who keeps trying; repeat offenders get chat_banned_at automatically.

var linkRe = regexp.MustCompile(`(?i)(https?://|www\.|t\.me/|wa\.me/|bit\.ly/|\b[a-z0-9-]+\.(com|ru|net|xyz|top|site|online|link|io)\b)`)

const (
	massSameText   = 3 // same text to ≥3 other conversations within 1 h → mass spam
	unansweredMax  = 5 // in a row without a reply
	autoBanEvents  = 5 // serious events in 24 h → chat ban
	autoBanReports = 3 // distinct reporters in 30 days → chat ban
)

// meaningful rejects ".", "???", "aaaaaaa", emoji-only junk: needs ≥2 letters/digits and ≥3 distinct ones when longer.
func meaningful(s string) bool {
	alnum := 0
	distinct := map[rune]bool{}
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			alnum++
			distinct[r] = true
		}
	}
	if alnum < 2 {
		return false
	}
	return alnum < 6 || len(distinct) >= 3
}

type verdict struct {
	status int
	msg    string
	kind   string // fraud_events kind; "" = not logged
}

func (h *Handler) flag(ctx context.Context, uid int64, kind string, ref int64, detail map[string]any) {
	b, _ := json.Marshal(detail)
	if _, err := h.db.Exec(ctx, `INSERT INTO fraud_events (user_id, kind, ref_id, detail) VALUES ($1, $2, $3, $4)`, uid, kind, ref, b); err != nil {
		slog.Error("fraud flag", "err", err)
		return
	}
	// auto chat-ban: too many serious events in 24 h
	var n int
	_ = h.db.QueryRow(ctx, `SELECT COUNT(*)::int FROM fraud_events WHERE user_id = $1 AND kind = ANY($2)
		AND created_at > now() - INTERVAL '24 hours'`, uid, seriousKinds).Scan(&n)
	if n >= autoBanEvents && h.autoBan(ctx, uid, "avtomatik: spam", "24 saat ərzində təkrarlanan spam pozuntuları") {
		return
	}
	if kind != "chat.report" { // reports are announced by report() after its own ban check
		h.warn(ctx, uid, kind)
	}
}

var reasonAz = map[string]string{"spam": "spam", "fraud": "fırıldaqçılıq şübhəsi", "abuse": "təhqir", "other": "digər"}

var seriousKinds = []string{"chat.mass", "chat.link", "chat.flood", "chat.duplicate"}

var warnText = map[string]string{
	"chat.empty":      "Məzmunsuz mesaj (nöqtə, təkrar hərf, yalnız emoji) göndərilmədi. Zəhmət olmasa sualınızı aydın yazın.",
	"chat.unanswered": "Qarşı tərəf cavab verməmiş ard-arda çox mesaj göndərmək olmaz. Cavabı gözləyin.",
	"chat.link":       "Mesajda link göndərmək qadağandır — bu, fırıldaqçılıqda (fişinq) istifadə olunan üsuldur.",
	"chat.mass":       "Eyni mesajı çox sayda istifadəçiyə göndərmək spam sayılır.",
	"chat.flood":      "Bir gündə həddən çox satıcıya yazmısınız. Bu, spam fəaliyyəti kimi qiymətləndirilir.",
	"chat.duplicate":  "Eyni mesajı təkrar göndərmək olmaz.",
}

// warn tells the user what they did wrong. Mild kinds: once a day. Serious kinds: every time, with
// the remaining count before the automatic ban, so the user can stop in time.
func (h *Handler) warn(ctx context.Context, uid int64, kind string) {
	text, ok := warnText[kind]
	if !ok {
		return
	}
	day := time.Now().Format("2006-01-02")
	if !slices.Contains(seriousKinds, kind) {
		notify.Send(ctx, uid, notify.N{Kind: "account", Title: "ℹ️ Mesajınız göndərilmədi", Body: text,
			Link: "/mesajlar", Dedupe: "fraud:" + kind + ":" + day})
		return
	}
	var n int
	_ = h.db.QueryRow(ctx, `SELECT COUNT(*)::int FROM fraud_events WHERE user_id = $1 AND kind = ANY($2)
		AND created_at > now() - INTERVAL '24 hours'`, uid, seriousKinds).Scan(&n)
	left := autoBanEvents - n
	title := "⚠️ Xəbərdarlıq: qayda pozuntusu"
	if left <= 2 {
		title = "🚨 Son xəbərdarlıq: yazışma imkanınız bağlana bilər"
	}
	notify.Send(ctx, uid, notify.N{Kind: "account", Title: title,
		Body: fmt.Sprintf("%s Son 24 saatda %d pozuntu qeydə alınıb — daha %d pozuntudan sonra yazışma avtomatik bağlanacaq.", text, n, left),
		Link: "/mesajlar", Dedupe: fmt.Sprintf("fraud:serious:%s:%d", day, n)})
}

// Escalating automatic bans: the Nth automatic ban within 30 days lasts banSteps[N-1];
// beyond the list it is permanent (nil = until an admin lifts it).
var banSteps = []time.Duration{24 * time.Hour, 7 * 24 * time.Hour}

// autoBan bans uid unless already (still) banned. Returns true if a new ban was placed.
func (h *Handler) autoBan(ctx context.Context, uid int64, reason, why string) bool {
	var prior int
	_ = h.db.QueryRow(ctx, `SELECT COUNT(*)::int FROM fraud_events WHERE user_id = $1 AND kind = 'chat.ban'
		AND created_at > now() - INTERVAL '30 days'`, uid).Scan(&prior)
	var until *time.Time
	if prior < len(banSteps) {
		t := time.Now().Add(banSteps[prior])
		until = &t
	}
	// an expired-but-not-yet-cleared ban counts as "not banned"
	tag, err := h.db.Exec(ctx, `UPDATE users SET chat_banned_at = now(), chat_ban_until = $2, block_reason = $3
		WHERE id = $1 AND (chat_banned_at IS NULL OR chat_ban_until < now())`, uid, until, reason)
	if err != nil || tag.RowsAffected() == 0 {
		return false
	}
	b, _ := json.Marshal(map[string]any{"level": prior + 1, "until": until, "reason": reason})
	_, _ = h.db.Exec(ctx, `INSERT INTO fraud_events (user_id, kind, detail) VALUES ($1, 'chat.ban', $2)`, uid, b)
	h.notifyBan(ctx, uid, why, prior+1, until)
	return true
}

func (h *Handler) notifyBan(ctx context.Context, uid int64, why string, level int, until *time.Time) {
	var when, next string
	if until != nil {
		when = "Məhdudiyyət " + FmtUntil(*until) + "-də avtomatik götürüləcək."
		if level < len(banSteps) {
			next = fmt.Sprintf(" Növbəti pozuntuda müddət %s olacaq.", durAz(banSteps[level]))
		} else {
			next = " Növbəti pozuntuda məhdudiyyət müddətsiz olacaq."
		}
	} else {
		when = "Təkrar pozuntulara görə məhdudiyyət müddətsizdir — yalnız moderator götürə bilər."
	}
	notify.Send(ctx, uid, notify.N{Kind: "account", Title: "🔇 Yazışma imkanınız məhdudlaşdırıldı",
		Body:   "Səbəb: " + why + ". " + when + next + " Səhv olduğunu düşünürsünüzsə, dəstəyə müraciət edin.",
		Dedupe: fmt.Sprintf("fraud:ban:%d", time.Now().Unix())})
}

var baku = func() *time.Location {
	if l, err := time.LoadLocation("Asia/Baku"); err == nil {
		return l
	}
	return time.FixedZone("AZT", 4*3600)
}()

// FmtUntil: "30.11.2026 saat 22:15" (callers add the suffix: "-də" / "-dək")
func FmtUntil(t time.Time) string { return t.In(baku).Format("02.01.2006 saat 15:04") }

func durAz(d time.Duration) string {
	if d >= 48*time.Hour {
		return fmt.Sprintf("%d gün", int(d.Hours()/24))
	}
	return fmt.Sprintf("%d saat", int(d.Hours()))
}

// UnbanLoop lifts expired timed bans and tells the user.
func UnbanLoop(ctx context.Context, db interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}) {
	t := time.NewTicker(time.Minute)
	defer t.Stop()
	for {
		rows, err := db.Query(ctx, `UPDATE users SET chat_banned_at = NULL, chat_ban_until = NULL, block_reason = NULL
			WHERE chat_ban_until < now() RETURNING id`)
		if err == nil {
			ids, _ := pgx.CollectRows(rows, pgx.RowTo[int64])
			for _, id := range ids {
				notify.Send(ctx, id, notify.N{Kind: "account", Title: "🔊 Yazışma imkanınız bərpa olundu",
					Body:   "Məhdudiyyət müddəti bitdi. Qaydalara əməl edin — təkrar pozuntuda müddət uzanacaq.",
					Link:   "/mesajlar",
					Dedupe: fmt.Sprintf("fraud:unban:%d", time.Now().Unix())})
			}
		} else if ctx.Err() == nil {
			slog.Error("unban loop", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// check runs every rule; convID = 0 for a new conversation, otherID = the other participant.
func (h *Handler) check(ctx context.Context, uid, convID, otherID int64, text string) *verdict {
	if !meaningful(text) {
		return &verdict{422, "mesaj məzmunsuzdur — sualınızı yazın", "chat.empty"}
	}
	if linkRe.MatchString(text) {
		return &verdict{422, "təhlükəsizlik üçün mesajda link göndərmək olmaz", "chat.link"}
	}
	var banned, pairBlocked, fresh bool
	var banUntil *time.Time
	var newToday, sameElsewhere, sameHere, unanswered int
	err := h.db.QueryRow(ctx, `SELECT
		(SELECT chat_banned_at IS NOT NULL AND (chat_ban_until IS NULL OR chat_ban_until > now()) FROM users WHERE id = $1),
		(SELECT chat_ban_until FROM users WHERE id = $1),
		EXISTS (SELECT 1 FROM user_blocks WHERE (blocker_id = $1 AND blocked_id = $3) OR (blocker_id = $3 AND blocked_id = $1)),
		(SELECT created_at > now() - INTERVAL '24 hours' FROM users WHERE id = $1),
		(SELECT COUNT(*) FROM conversations WHERE buyer_id = $1 AND created_at > now() - INTERVAL '24 hours'),
		(SELECT COUNT(DISTINCT conversation_id) FROM messages WHERE sender_id = $1 AND conversation_id <> $2
		   AND lower(body) = lower($4) AND created_at > now() - INTERVAL '1 hour'),
		(SELECT COUNT(*) FROM messages WHERE sender_id = $1 AND conversation_id = $2
		   AND lower(body) = lower($4) AND created_at > now() - INTERVAL '10 minutes'),
		(SELECT COUNT(*) FROM (SELECT sender_id FROM messages WHERE conversation_id = $2 ORDER BY id DESC LIMIT $5) t
		   WHERE t.sender_id = $1)`,
		uid, convID, otherID, text, unansweredMax).Scan(&banned, &banUntil, &pairBlocked, &fresh, &newToday, &sameElsewhere, &sameHere, &unanswered)
	if err != nil {
		slog.Error("chat guard", "err", err)
		return &verdict{500, "server error", ""}
	}
	limit := limits.For(ctx, uid, limits.ChatNewPerDay)
	if fresh {
		limit = limits.For(ctx, uid, limits.ChatNewPerDayNew)
	}
	switch {
	case banned && banUntil != nil:
		return &verdict{403, "yazışma imkanınız " + FmtUntil(*banUntil) + "-dək məhdudlaşdırılıb", ""}
	case banned:
		return &verdict{403, "yazışma imkanınız məhdudlaşdırılıb — dəstəyə müraciət edin", ""}
	case pairBlocked:
		return &verdict{403, "bu istifadəçi ilə yazışmaq mümkün deyil", ""}
	case convID == 0 && newToday >= limit:
		return &verdict{429, "bu gün çox sayda satıcıya yazmısınız — sabah yenidən cəhd edin", "chat.flood"}
	case sameElsewhere >= massSameText:
		return &verdict{429, "eyni mesajı çox sayda istifadəçiyə göndərmək olmaz", "chat.mass"}
	case sameHere > 0:
		return &verdict{422, "bu mesajı artıq göndərmisiniz", "chat.duplicate"}
	case convID != 0 && unanswered >= unansweredMax:
		return &verdict{429, "qarşı tərəfin cavabını gözləyin", "chat.unanswered"}
	}
	return nil
}

// guard writes the error + logs the event; returns false when the message must not be sent.
func (h *Handler) guard(w http.ResponseWriter, r *http.Request, uid, convID, otherID int64, text string) bool {
	v := h.check(r.Context(), uid, convID, otherID, text)
	if v == nil {
		return true
	}
	if v.kind != "" {
		runes := []rune(text)
		if len(runes) > 200 {
			runes = runes[:200]
		}
		h.flag(r.Context(), uid, v.kind, convID, map[string]any{"text": string(runes), "to": otherID})
	}
	httpx.Error(w, v.status, v.msg)
	return false
}

// POST /api/chats/{id}/report {"reason":"spam|fraud|abuse|other"}
func (h *Handler) report(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	c, ok := h.member(w, r, u.ID)
	if !ok {
		return
	}
	var in struct {
		Reason string `json:"reason"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in)
	if in.Reason != "spam" && in.Reason != "fraud" && in.Reason != "abuse" {
		in.Reason = "other"
	}
	ctx := r.Context()
	// only someone who actually wrote to me can be reported (no "report a rival seller" abuse)
	var wrote bool
	_ = h.db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM messages WHERE conversation_id = $1 AND sender_id = $2)`, c.ID, c.OtherID).Scan(&wrote)
	if !wrote {
		httpx.Error(w, http.StatusUnprocessableEntity, "qarşı tərəf sizə hələ yazmayıb — şikayət etmək üçün səbəb yoxdur")
		return
	}
	tag, err := h.db.Exec(ctx, `INSERT INTO chat_reports (conversation_id, reporter_id, reported_id, reason)
		VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, c.ID, u.ID, c.OtherID, in.Reason)
	if err != nil {
		h.fail(w, err)
		return
	}
	if tag.RowsAffected() > 0 {
		h.flag(ctx, c.OtherID, "chat.report", c.ID, map[string]any{"reason": in.Reason, "by": u.ID})
		var reporters int
		_ = h.db.QueryRow(ctx, `SELECT COUNT(DISTINCT reporter_id)::int FROM chat_reports
			WHERE reported_id = $1 AND created_at > now() - INTERVAL '30 days'`, c.OtherID).Scan(&reporters)
		if reporters >= autoBanReports && h.autoBan(ctx, c.OtherID, "avtomatik: şikayətlər", "digər istifadəçilərdən daxil olan şikayətlər") {
			// banned + notified
		} else {
			// the reporter's identity is never revealed
			notify.Send(ctx, c.OtherID, notify.N{Kind: "account", Title: "⚠️ Barənizdə şikayət daxil olub",
				Body:   "İstifadəçilərdən biri yazışmanızdan şikayət etdi (" + reasonAz[in.Reason] + "). Təkrar şikayətlər yazışma imkanınızın bağlanmasına səbəb olacaq.",
				Dedupe: fmt.Sprintf("fraud:report:%d", c.ID)})
		}
	}
	// reporting also blocks — the reporter should not keep receiving messages
	_, _ = h.db.Exec(ctx, `INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, u.ID, c.OtherID)
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// POST /api/chats/{id}/block {"blocked":true|false}
func (h *Handler) block(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	c, ok := h.member(w, r, u.ID)
	if !ok {
		return
	}
	var in struct {
		Blocked bool `json:"blocked"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in)
	q := `DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2`
	if in.Blocked {
		q = `INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`
	}
	if _, err := h.db.Exec(r.Context(), q, u.ID, c.OtherID); err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"blocked": in.Blocked})
}

func (h *Handler) blockedByMe(ctx context.Context, uid, other int64) bool {
	var b bool
	_ = h.db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2)`, uid, other).Scan(&b)
	return b
}
