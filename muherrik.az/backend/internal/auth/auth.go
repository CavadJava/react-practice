// Package auth: user login via platform-identity-service.
//
// Flow (same as auto-parts): the browser logs in / registers directly at the identity service
// (/api/v1/*, proxied same-origin), gets a JWT, then POSTs it to /api/auth/identity-session.
// We verify it with the identity service, check the masinbaz.az product subscription,
// find-or-create the local users row, and set our own HttpOnly session cookie.
package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
)

const (
	cookieName = "mb_session"
	sessionTTL = 30 * 24 * time.Hour
)

type User struct {
	ID       int64   `json:"id"`
	Name     string  `json:"name"`
	Email    *string `json:"email"`
	Phone    *string `json:"phone"`
	Identity string  `json:"identity_user_id"`
}

type Handler struct {
	db       *pgxpool.Pool
	identity *Identity
}

func New(db *pgxpool.Pool, id *Identity) *Handler { return &Handler{db: db, identity: id} }

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/auth/identity-session", h.identitySession)
	mux.HandleFunc("GET /api/auth/me", h.me)
	mux.HandleFunc("POST /api/auth/logout", h.logout)
}

func hashToken(t string) []byte { s := sha256.Sum256([]byte(t)); return s[:] }

func secureReq(r *http.Request) bool {
	return r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https"
}

func (h *Handler) identitySession(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Token string `json:"token"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&in); err != nil || in.Token == "" {
		httpx.Error(w, http.StatusBadRequest, "token tələb olunur")
		return
	}
	ctx := r.Context()
	iu, err := h.identity.Verify(ctx, in.Token)
	if errors.Is(err, ErrTokenRejected) {
		httpx.Error(w, http.StatusUnauthorized, "giriş etibarsızdır və ya vaxtı bitib")
		return
	}
	if err != nil {
		slog.Error("identity verify", "err", err)
		httpx.Error(w, http.StatusBadGateway, "giriş servisi cavab vermir, bir az sonra yenidən cəhd edin")
		return
	}
	if !h.identity.HasAccess(ctx, in.Token) {
		// Existing Teslahubs account without a masinbaz.az subscription → register it to the product now.
		if err := h.identity.Subscribe(ctx, iu.ID); err != nil {
			slog.Warn("identity auto-subscribe failed", "user", iu.Username, "err", err)
			httpx.Error(w, http.StatusForbidden, "hesabınız masinbaz.az-a abunə deyil")
			return
		}
		if !h.identity.HasAccess(ctx, in.Token) {
			slog.Warn("identity auto-subscribe: still no access", "user", iu.Username)
			httpx.Error(w, http.StatusForbidden, "hesabınız masinbaz.az-a abunə deyil")
			return
		}
		slog.Info("identity auto-subscribed to masinbaz.az", "user", iu.Username)
	}

	name := iu.Name
	if name == "" {
		name = iu.Username
	}
	var email, phone any
	if iu.Email != "" {
		email = iu.Email
	}
	if iu.Phone != "" {
		phone = iu.Phone
	}
	var u User
	// email/phone are UNIQUE locally: only fill them when no other local row already owns the value.
	err = h.db.QueryRow(ctx, `
		INSERT INTO users (identity_user_id, full_name, email, phone)
		VALUES ($1::uuid, $2,
		        CASE WHEN EXISTS (SELECT 1 FROM users WHERE email = $3) THEN NULL ELSE $3 END,
		        CASE WHEN EXISTS (SELECT 1 FROM users WHERE phone = $4) THEN NULL ELSE $4 END)
		ON CONFLICT (identity_user_id) WHERE identity_user_id IS NOT NULL
		DO UPDATE SET full_name = EXCLUDED.full_name
		RETURNING id, COALESCE(full_name, ''), email, phone, identity_user_id::text`,
		iu.ID, name, email, phone).Scan(&u.ID, &u.Name, &u.Email, &u.Phone, &u.Identity)
	if err != nil {
		slog.Error("identity session: upsert user", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "server error")
		return
	}

	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "server error")
		return
	}
	tok := hex.EncodeToString(b)
	exp := time.Now().Add(sessionTTL)
	if _, err := h.db.Exec(ctx, `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`, hashToken(tok), u.ID, exp); err != nil {
		slog.Error("identity session: create", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "server error")
		return
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: tok, Path: "/", Expires: exp, HttpOnly: true, Secure: secureReq(r), SameSite: http.SameSiteLaxMode})
	slog.Info("login", "user", u.ID, "identity", u.Identity)
	_, _ = h.db.Exec(ctx, `UPDATE users SET last_login_at = now() WHERE id = $1`, u.ID)
	activity.User(ctx, u.ID, u.Name, "user.login", 0, nil)
	httpx.JSON(w, http.StatusOK, map[string]any{"user": u})
}

// UserFrom returns the logged-in user or nil.
func (h *Handler) UserFrom(r *http.Request) *User {
	c, err := r.Cookie(cookieName)
	if err != nil || c.Value == "" {
		return nil
	}
	var u User
	err = h.db.QueryRow(r.Context(), `SELECT u.id, COALESCE(u.full_name, ''), u.email, u.phone, COALESCE(u.identity_user_id::text, '')
		FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now() AND u.blocked_at IS NULL`,
		hashToken(c.Value)).Scan(&u.ID, &u.Name, &u.Email, &u.Phone, &u.Identity)
	if err != nil {
		if !errors.Is(err, pgx.ErrNoRows) {
			slog.Error("session lookup", "err", err)
		}
		return nil
	}
	return &u
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	u := h.UserFrom(r)
	if u == nil {
		httpx.Error(w, http.StatusUnauthorized, "daxil olmamısınız")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"user": u})
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(cookieName); err == nil {
		_, _ = h.db.Exec(r.Context(), `DELETE FROM sessions WHERE token_hash = $1`, hashToken(c.Value))
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: "", Path: "/", MaxAge: -1, HttpOnly: true, Secure: secureReq(r), SameSite: http.SameSiteLaxMode})
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

type ctxKey struct{}

// Require wraps a handler so it only runs for logged-in users; the user is in the request context.
func (h *Handler) Require(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u := h.UserFrom(r)
		if u == nil {
			httpx.Error(w, http.StatusUnauthorized, "davam etmək üçün daxil olun")
			return
		}
		next(w, r.WithContext(context.WithValue(r.Context(), ctxKey{}, u)))
	}
}

// FromContext returns the user set by Require, or nil.
func FromContext(ctx context.Context) *User {
	u, _ := ctx.Value(ctxKey{}).(*User)
	return u
}

// Gate requires a logged-in user for the given "METHOD /path" routes (exact match) and puts the
// user into the request context; every other request passes through untouched.
func (h *Handler) Gate(next http.Handler, routes ...string) http.Handler {
	protected := map[string]bool{}
	for _, r := range routes {
		protected[r] = true
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !protected[r.Method+" "+r.URL.Path] {
			next.ServeHTTP(w, r)
			return
		}
		h.Require(next.ServeHTTP)(w, r)
	})
}
