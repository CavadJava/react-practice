package alerts

import (
	"encoding/json"
	"net/http"

	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/listings"
)

// Handler serves /api/alerts/*. Bot may be nil (feature disabled).
type Handler struct {
	Store    *Store
	Listings *listings.Repo
	Bot      *Bot
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/alerts/config", h.config)
	mux.HandleFunc("POST /api/alerts/subscriptions", h.create)
}

func (h *Handler) config(w http.ResponseWriter, r *http.Request) {
	if h.Bot == nil || h.Bot.Username == "" {
		httpx.JSON(w, http.StatusOK, map[string]any{"enabled": false, "bot_username": ""})
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"enabled": true, "bot_username": h.Bot.Username})
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	if h.Bot == nil || h.Bot.Username == "" {
		httpx.Error(w, http.StatusServiceUnavailable, "telegram bildirişləri aktiv deyil")
		return
	}
	var in struct {
		Kind      string         `json:"kind"`
		Filters   map[string]any `json:"filters"`
		ListingID int64          `json:"listing_id"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.Error(w, http.StatusBadRequest, "yanlış sorğu")
		return
	}
	var lid *int64
	switch in.Kind {
	case "search":
		clean := map[string]any{}
		for k, v := range in.Filters {
			if v == nil || v == "" || v == false {
				continue
			}
			clean[k] = v
		}
		in.Filters = clean
	case "price":
		if in.ListingID <= 0 {
			httpx.Error(w, http.StatusBadRequest, "listing_id tələb olunur")
			return
		}
		if _, err := h.Listings.Get(r.Context(), in.ListingID); err != nil {
			httpx.Error(w, http.StatusNotFound, "elan tapılmadı")
			return
		}
		lid, in.Filters = &in.ListingID, nil
	default:
		httpx.Error(w, http.StatusBadRequest, "kind: search və ya price")
		return
	}
	tok, err := h.Store.CreatePending(r.Context(), in.Kind, in.Filters, lid)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "server xətası")
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]string{"link": "https://t.me/" + h.Bot.Username + "?start=" + tok})
}
