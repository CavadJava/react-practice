package rewards

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/auth"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/limits"
	"github.com/cavadjava/muherrik/backend/internal/notify"
)

// Referral rules. The reward is paid only when the invited friend's FIRST listing passes admin
// moderation — fake accounts that never post a real car earn the inviter nothing.
const (
	PtsReferrer    = 100
	PtsInvitee     = 30
	claimWindowDay = 7 // a code can only be attached to an account younger than 7 days
)

const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0/O/1/I

func newCode() string {
	b := make([]byte, 7)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = codeAlphabet[int(b[i])%len(codeAlphabet)]
	}
	return string(b)
}

// myCode returns (creating on first use) the user's invite code.
func (h *Handler) myCode(ctx context.Context, uid int64) (string, error) {
	var code *string
	if err := h.db.QueryRow(ctx, `SELECT ref_code FROM users WHERE id = $1`, uid).Scan(&code); err != nil {
		return "", err
	}
	if code != nil {
		return *code, nil
	}
	for range 5 {
		c := newCode()
		tag, err := h.db.Exec(ctx, `UPDATE users SET ref_code = $2 WHERE id = $1 AND ref_code IS NULL`, uid, c)
		if err == nil && tag.RowsAffected() == 1 {
			return c, nil
		}
	}
	return "", errors.New("could not allocate ref code")
}

// GET /api/me/referral
func (h *Handler) referral(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	ctx := r.Context()
	code, err := h.myCode(ctx, u.ID)
	if err != nil {
		h.fail(w, err)
		return
	}
	var invited, paid, earned int
	var referredBy *string
	_ = h.db.QueryRow(ctx, `SELECT
		(SELECT COUNT(*)::int FROM users WHERE referred_by = $1),
		(SELECT COUNT(*)::int FROM points_ledger WHERE user_id = $1 AND reason = 'referral.inviter'),
		(SELECT COALESCE(SUM(delta), 0)::int FROM points_ledger WHERE user_id = $1 AND reason = 'referral.inviter'),
		(SELECT COALESCE(NULLIF(i.full_name, ''), 'dostunuz') FROM users me JOIN users i ON i.id = me.referred_by WHERE me.id = $1)`,
		u.ID).Scan(&invited, &paid, &earned, &referredBy)
	httpx.JSON(w, http.StatusOK, map[string]any{
		"code": code, "invited": invited, "paid": paid, "earned": earned, "referred_by": referredBy,
		"rules": map[string]int{"inviter": PtsReferrer, "invitee": PtsInvitee, "cap": limits.For(ctx, u.ID, limits.ReferralPerMonth), "window_days": claimWindowDay},
	})
}

// POST /api/me/referral {"code":"ABC2345"} — attach an inviter to my (new) account, once.
func (h *Handler) claim(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	var in struct {
		Code string `json:"code"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in)
	code := strings.ToUpper(strings.TrimSpace(in.Code))
	if len(code) < 5 || len(code) > 12 {
		httpx.Error(w, http.StatusBadRequest, "dəvət kodu yanlışdır")
		return
	}
	ctx := r.Context()
	var inviter int64
	err := h.db.QueryRow(ctx, `SELECT id FROM users WHERE ref_code = $1 AND blocked_at IS NULL`, code).Scan(&inviter)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "dəvət kodu tapılmadı")
		return
	} else if err != nil {
		h.fail(w, err)
		return
	}
	if inviter == u.ID {
		httpx.Error(w, http.StatusUnprocessableEntity, "öz kodunuzdan istifadə edə bilməzsiniz")
		return
	}
	// only fresh accounts, only once, and no A→B→A loops
	tag, err := h.db.Exec(ctx, `UPDATE users SET referred_by = $2, referred_at = now()
		WHERE id = $1 AND referred_by IS NULL AND created_at > now() - make_interval(days => $3)
		  AND NOT EXISTS (SELECT 1 FROM users x WHERE x.id = $2 AND x.referred_by = $1)`, u.ID, inviter, claimWindowDay)
	if err != nil {
		h.fail(w, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Error(w, http.StatusConflict, "dəvət kodu yalnız yeni hesaba bir dəfə tətbiq olunur")
		return
	}
	activity.User(ctx, u.ID, u.Name, "user.referral", 0, map[string]any{"inviter": inviter})
	notify.Send(ctx, u.ID, notify.N{Kind: "points", Title: "🎁 Dəvət kodu qəbul edildi",
		Body: fmt.Sprintf("İlk elanınız yoxlamadan keçəndə +%d bonus xal qazanacaqsınız.", PtsInvitee), Link: "/yeni-elan",
		Dedupe: "referral:joined"})
	name := firstName(u.Name)
	notify.Send(ctx, inviter, notify.N{Kind: "points", Title: "🎉 " + name + " sizin dəvətinizlə qoşuldu",
		Body: fmt.Sprintf("Onun ilk elanı təsdiqlənəndə +%d xal qazanacaqsınız.", PtsReferrer), Link: "/elanlarim",
		Dedupe: fmt.Sprintf("referral:joined:%d", u.ID)})
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true})
}

// payReferral: called from OnApproved for each listing owner. Pays once per invitee (unique ledger key).
func payReferral(ctx context.Context, invitee int64) {
	var inviter *int64
	var firstApproved bool
	err := pool.QueryRow(ctx, `SELECT u.referred_by,
		NOT EXISTS (SELECT 1 FROM points_ledger p WHERE p.user_id = u.id AND p.reason = 'referral.invitee')
		FROM users u WHERE u.id = $1 AND u.blocked_at IS NULL`, invitee).Scan(&inviter, &firstApproved)
	if err != nil || inviter == nil || !firstApproved {
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			slog.Error("referral", "err", err)
		}
		return
	}
	grant(ctx, *inviter, PtsReferrer, "referral.inviter", invitee, limits.For(ctx, *inviter, limits.ReferralPerMonth))
	grant(ctx, invitee, PtsInvitee, "referral.invitee", *inviter, 0)
}

func firstName(full string) string {
	if f := strings.Fields(full); len(f) > 0 {
		return f[0]
	}
	return "Yeni istifadəçi"
}

// GET /api/referral/{code} — public: is this invite code valid, and whose is it (first name only).
func (h *Handler) lookup(w http.ResponseWriter, r *http.Request) {
	code := strings.ToUpper(strings.TrimSpace(r.PathValue("code")))
	if len(code) < 5 || len(code) > 12 {
		httpx.JSON(w, http.StatusOK, map[string]any{"valid": false})
		return
	}
	var name string
	err := h.db.QueryRow(r.Context(), `SELECT COALESCE(full_name, '') FROM users WHERE ref_code = $1 AND blocked_at IS NULL`, code).Scan(&name)
	if err != nil {
		httpx.JSON(w, http.StatusOK, map[string]any{"valid": false})
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"valid": true, "code": code, "inviter": firstName(name),
		"bonus": PtsInvitee, "inviter_bonus": PtsReferrer})
}
