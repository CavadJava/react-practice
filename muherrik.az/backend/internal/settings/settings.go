// Package settings: admin-controlled site switches (site_settings table). Only keys listed in
// Known exist; the public endpoint exposes them so the frontend can show/hide features.
package settings

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/httpx"
)

type Def struct {
	Key     string `json:"key"`
	Label   string `json:"label"`
	Hint    string `json:"hint"`
	Default bool   `json:"default"`
}

// Known settings (boolean switches). Add new ones here.
var Known = []Def{
	{"share.whatsapp", "WhatsApp ilə paylaşma", "“Dostunu dəvət et” kartında WhatsApp düyməsi", false},
	{"share.telegram", "Telegram ilə paylaşma", "“Dostunu dəvət et” kartında Telegram düyməsi", false},
	{"ads.rails", "Kənar reklam sütunları", "Elan səhifələrində solda və sağda reklam yerləri (yalnız geniş ekranlarda, 1400px+)", true},
}

func known(k string) bool {
	for _, d := range Known {
		if d.Key == k {
			return true
		}
	}
	return false
}

type Handler struct{ db *pgxpool.Pool }

func New(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

// All returns every known setting with its current value (default when unset).
func (h *Handler) All(ctx context.Context) map[string]bool {
	out := map[string]bool{}
	for _, d := range Known {
		out[d.Key] = d.Default
	}
	rows, err := h.db.Query(ctx, `SELECT key, value FROM site_settings`)
	if err != nil {
		slog.Error("settings", "err", err)
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var k string
		var v bool
		if rows.Scan(&k, &v) == nil && known(k) {
			out[k] = v
		}
	}
	return out
}

// GET /api/settings — public
func (h *Handler) Public(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, h.All(r.Context()))
}

// GET /api/admin/settings
func (h *Handler) AdminGet(w http.ResponseWriter, r *http.Request, _ string) {
	httpx.JSON(w, http.StatusOK, map[string]any{"defs": Known, "values": h.All(r.Context())})
}

// PUT /api/admin/settings {"share.whatsapp": true, ...}; returns the changed keys.
func (h *Handler) AdminPut(w http.ResponseWriter, r *http.Request, admin string) (map[string]bool, bool) {
	var in map[string]bool
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<10)).Decode(&in); err != nil || len(in) == 0 {
		httpx.Error(w, http.StatusBadRequest, "ayarlar göndərilməyib")
		return nil, false
	}
	for k := range in {
		if !known(k) {
			httpx.Error(w, http.StatusBadRequest, "naməlum ayar: "+k)
			return nil, false
		}
	}
	for k, v := range in {
		b, _ := json.Marshal(v)
		if _, err := h.db.Exec(r.Context(), `INSERT INTO site_settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
			ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, k, b, admin); err != nil {
			slog.Error("settings put", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "server error")
			return nil, false
		}
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"values": h.All(r.Context())})
	return in, true
}
