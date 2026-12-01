package listings

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/jackc/pgx/v5"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/auth"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/rewards"
)

// "Mənim elanlarım": the logged-in user's own listings in every status, plus owner actions.

// MyListings returns all listings owned by userID, newest first (any status, imports never match).
func (r *Repo) MyListings(ctx context.Context, userID int64) ([]Listing, error) {
	rows, err := r.db.Query(ctx, "SELECT "+selectCols+", l.status::text, l.reject_reason"+fromJoins+
		" WHERE l.user_id = $1 AND l.status <> 'draft' ORDER BY l.created_at DESC, l.id DESC LIMIT 500", userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Listing{}
	for rows.Next() {
		var l Listing
		if err := scan(rows, &l, nil, &l.Status, &l.RejectReason); err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

// RegisterMine mounts the owner routes; every one of them requires a session (require wraps them).
func (h *Handler) RegisterMine(mux *http.ServeMux, require func(http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("GET /api/me/listings", require(h.mine))
	mux.HandleFunc("POST /api/me/listings/{id}/sold", require(h.mineSold))
	mux.HandleFunc("DELETE /api/me/listings/{id}", require(h.mineDelete))
	mux.HandleFunc("GET /api/me/listings/{id}/edit", require(h.mineEditData))
	mux.HandleFunc("PUT /api/me/listings/{id}", require(h.mineUpdate))
	mux.HandleFunc("GET /api/me/listings/{id}/prices", require(h.minePrices))
	mux.HandleFunc("POST /api/me/listings/{id}/price", require(h.minePrice))
	mux.HandleFunc("POST /api/me/listings/{id}/renew", require(h.mineRenew))
}

// DeleteFiles, when set, removes stored photos of a deleted listing (best effort).
var DeleteFiles func(ctx context.Context, urls []string) (int, error)

func (h *Handler) mine(w http.ResponseWriter, r *http.Request) {
	u := auth.FromContext(r.Context())
	items, err := h.repo.MyListings(r.Context(), u.ID)
	if err != nil {
		slog.Error("my listings", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "server error")
		return
	}
	counts := map[string]int{}
	for _, l := range items {
		counts[l.Status]++
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": items, "counts": counts})
}

func ownID(w http.ResponseWriter, r *http.Request) (int64, *auth.User, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid id")
		return 0, nil, false
	}
	return id, auth.FromContext(r.Context()), true
}

// mineSold: active → sold (only the owner's own listing).
func (h *Handler) mineSold(w http.ResponseWriter, r *http.Request) {
	id, u, ok := ownID(w, r)
	if !ok {
		return
	}
	tag, err := h.repo.db.Exec(r.Context(), `UPDATE listings SET status = 'sold', updated_at = now()
		WHERE id = $1 AND user_id = $2 AND status = 'active'`, id, u.ID)
	if err != nil {
		slog.Error("mark sold", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "server error")
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Error(w, http.StatusNotFound, "elan tapılmadı və ya aktiv deyil")
		return
	}
	activity.User(r.Context(), u.ID, u.Name, "listing.cancel", id, nil)
	rewards.OnSold(r.Context(), u.ID, id)
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "status": "sold"})
}

// mineDelete: the owner removes their own listing permanently (photos too, best effort).
func (h *Handler) mineDelete(w http.ResponseWriter, r *http.Request) {
	id, u, ok := ownID(w, r)
	if !ok {
		return
	}
	var urls []string
	err := h.repo.db.QueryRow(r.Context(), `WITH imgs AS (SELECT COALESCE(array_agg(url), '{}') AS u FROM listing_images WHERE listing_id = $1),
		del AS (DELETE FROM listings WHERE id = $1 AND user_id = $2 RETURNING id)
		SELECT (SELECT u FROM imgs) FROM del`, id, u.ID).Scan(&urls)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "elan tapılmadı")
		return
	}
	if err != nil {
		slog.Error("owner delete", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "server error")
		return
	}
	if DeleteFiles != nil && len(urls) > 0 {
		if _, ferr := DeleteFiles(r.Context(), urls); ferr != nil {
			slog.Warn("owner delete: photos not removed", "id", id, "err", ferr)
		}
	}
	slog.Info("owner deleted listing", "id", id, "user", u.ID)
	activity.User(r.Context(), u.ID, u.Name, "listing.delete", id, map[string]any{"images": len(urls)})
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "deleted": true})
}
