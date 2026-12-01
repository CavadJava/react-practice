// Package banners: ad banners uploaded by the admin, shown in the side ad rails.
//
//	GET  /api/banners              public: banners live right now (no link URLs — clicks go through the redirect)
//	POST /api/banners/{id}/view    public: impression beacon (throttled per visitor)
//	GET  /api/banners/{id}/click   public: counts the click, 302 → the banner's link
//	admin (mounted by the admin package): list / create / update / delete
package banners

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
)

type Handler struct {
	db *pgxpool.Pool
	// DeleteFiles removes a deleted banner's image from storage (best effort; set by main for S3).
	DeleteFiles func(ctx context.Context, urls []string) (int, error)

	mu   sync.Mutex
	seen map[string]time.Time // visitor+banner+kind → last counted (throttle)
}

func New(db *pgxpool.Pool) *Handler { return &Handler{db: db, seen: map[string]time.Time{}} }

type Banner struct {
	ID          int64      `json:"id"`
	Title       string     `json:"title"`
	ImageURL    string     `json:"image_url"`
	LinkURL     *string    `json:"link_url,omitempty"`
	Slot        string     `json:"slot"`
	Weight      int        `json:"weight"`
	Active      bool       `json:"active"`
	StartsAt    *time.Time `json:"starts_at"`
	EndsAt      *time.Time `json:"ends_at"`
	Impressions int64      `json:"impressions"`
	Clicks      int64      `json:"clicks"`
	CreatedBy   *string    `json:"created_by"`
	CreatedAt   time.Time  `json:"created_at"`
	Live        bool       `json:"live"` // active and inside its date window right now
}

const liveCond = `active AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())`

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/banners", h.public)
	mux.HandleFunc("POST /api/banners/{id}/view", h.view)
	mux.HandleFunc("GET /api/banners/{id}/click", h.click)
}

func (h *Handler) public(w http.ResponseWriter, r *http.Request) {
	rows, err := h.db.Query(r.Context(), `SELECT id, title, image_url, slot, weight FROM ad_banners WHERE `+liveCond+` ORDER BY id`)
	if err != nil {
		h.fail(w, err)
		return
	}
	type pub struct {
		ID       int64  `json:"id"`
		Title    string `json:"title"`
		ImageURL string `json:"image_url"`
		Slot     string `json:"slot"`
		Weight   int    `json:"weight"`
		HasLink  bool   `json:"has_link"`
	}
	items, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (pub, error) {
		var b pub
		return b, row.Scan(&b.ID, &b.Title, &b.ImageURL, &b.Slot, &b.Weight)
	})
	if err != nil {
		h.fail(w, err)
		return
	}
	// which ones have a link (kept server-side; the page only learns whether to make the image clickable)
	if len(items) > 0 {
		lr, err := h.db.Query(r.Context(), `SELECT id FROM ad_banners WHERE `+liveCond+` AND link_url IS NOT NULL AND link_url <> ''`)
		if err == nil {
			ids, _ := pgx.CollectRows(lr, pgx.RowTo[int64])
			has := map[int64]bool{}
			for _, id := range ids {
				has[id] = true
			}
			for i := range items {
				items[i].HasLink = has[items[i].ID]
			}
		}
	}
	w.Header().Set("Cache-Control", "public, max-age=60")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": items})
}

// once counts at most one view/click per visitor per banner per 10 minutes (keeps the stats honest).
func (h *Handler) once(r *http.Request, id int64, kind string) bool {
	ip := r.Header.Get("X-Forwarded-For")
	if i := strings.IndexByte(ip, ','); i > 0 {
		ip = ip[:i]
	}
	if ip == "" {
		ip, _, _ = net.SplitHostPort(r.RemoteAddr)
	}
	sum := sha256.Sum256([]byte(ip + "|" + r.UserAgent()))
	key := string(sum[:8]) + kind + strconv.FormatInt(id, 10)
	h.mu.Lock()
	defer h.mu.Unlock()
	now := time.Now()
	if t, ok := h.seen[key]; ok && now.Sub(t) < 10*time.Minute {
		return false
	}
	h.seen[key] = now
	if len(h.seen) > 50000 { // keep memory bounded
		for k, t := range h.seen {
			if now.Sub(t) > 10*time.Minute {
				delete(h.seen, k)
			}
		}
	}
	return true
}

func (h *Handler) view(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if id > 0 && h.once(r, id, "v") {
		_, _ = h.db.Exec(r.Context(), `UPDATE ad_banners SET impressions = impressions + 1 WHERE id = $1 AND `+liveCond, id)
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) click(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	var link *string
	err := h.db.QueryRow(r.Context(), `SELECT link_url FROM ad_banners WHERE id = $1 AND `+liveCond, id).Scan(&link)
	if err != nil || link == nil || *link == "" {
		http.Redirect(w, r, "/", http.StatusFound)
		return
	}
	if h.once(r, id, "c") {
		_, _ = h.db.Exec(r.Context(), `UPDATE ad_banners SET clicks = clicks + 1 WHERE id = $1`, id)
	}
	http.Redirect(w, r, *link, http.StatusFound)
}

// ---- admin ----

const adminCols = `id, title, image_url, link_url, slot, weight, active, starts_at, ends_at, impressions, clicks, created_by, created_at, ` + liveCond

func scanAdmin(row pgx.CollectableRow) (Banner, error) {
	var b Banner
	return b, row.Scan(&b.ID, &b.Title, &b.ImageURL, &b.LinkURL, &b.Slot, &b.Weight, &b.Active, &b.StartsAt, &b.EndsAt,
		&b.Impressions, &b.Clicks, &b.CreatedBy, &b.CreatedAt, &b.Live)
}

// GET /api/admin/banners
func (h *Handler) AdminList(w http.ResponseWriter, r *http.Request, _ string) {
	rows, err := h.db.Query(r.Context(), `SELECT `+adminCols+` FROM ad_banners ORDER BY active DESC, id DESC`)
	if err != nil {
		h.fail(w, err)
		return
	}
	items, err := pgx.CollectRows(rows, scanAdmin)
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": items})
}

type input struct {
	Title    string `json:"title"`
	ImageURL string `json:"image_url"`
	LinkURL  string `json:"link_url"`
	Slot     string `json:"slot"`
	Weight   int    `json:"weight"`
	Active   *bool  `json:"active"`
	StartsAt string `json:"starts_at"` // "2026-12-01" or RFC3339, "" = no limit
	EndsAt   string `json:"ends_at"`
}

func parseWhen(s string, endOfDay bool) (*time.Time, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil, nil
	}
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		return &t, nil
	}
	loc, err := time.LoadLocation("Asia/Baku")
	if err != nil {
		loc = time.FixedZone("AZT", 4*3600)
	}
	t, err := time.ParseInLocation("2006-01-02", s, loc)
	if err != nil {
		return nil, errors.New("tarix formatı yanlışdır")
	}
	if endOfDay {
		t = t.Add(24 * time.Hour) // "until 2026-12-31" means through the end of that day
	}
	return &t, nil
}

// validate returns a field→message map (empty = ok) and the parsed dates.
func validate(in *input) (map[string]string, *time.Time, *time.Time) {
	e := map[string]string{}
	in.Title = strings.TrimSpace(in.Title)
	in.ImageURL = strings.TrimSpace(in.ImageURL)
	in.LinkURL = strings.TrimSpace(in.LinkURL)
	if l := len([]rune(in.Title)); l < 2 || l > 120 {
		e["title"] = "ad 2–120 simvol olmalıdır"
	}
	if !(strings.HasPrefix(in.ImageURL, "https://") || strings.HasPrefix(in.ImageURL, "http://") || strings.HasPrefix(in.ImageURL, "/api/uploads/")) {
		e["image_url"] = "şəkil yükləyin"
	}
	if in.LinkURL != "" {
		u, err := url.Parse(in.LinkURL)
		internal := strings.HasPrefix(in.LinkURL, "/") && !strings.HasPrefix(in.LinkURL, "//")
		if err != nil || !(internal || ((u.Scheme == "https" || u.Scheme == "http") && u.Host != "")) {
			e["link_url"] = "link https://… və ya sayt daxili /… ilə başlamalıdır"
		}
	}
	if in.Slot == "" {
		in.Slot = "both"
	}
	if in.Slot != "left" && in.Slot != "right" && in.Slot != "both" && in.Slot != "top" {
		e["slot"] = "yer: left | right | both | top"
	}
	if in.Weight == 0 {
		in.Weight = 1
	}
	if in.Weight < 1 || in.Weight > 100 {
		e["weight"] = "çəki 1–100 arasında olmalıdır"
	}
	st, err1 := parseWhen(in.StartsAt, false)
	en, err2 := parseWhen(in.EndsAt, true)
	if err1 != nil {
		e["starts_at"] = err1.Error()
	}
	if err2 != nil {
		e["ends_at"] = err2.Error()
	}
	if st != nil && en != nil && !en.After(*st) {
		e["ends_at"] = "bitmə tarixi başlamadan sonra olmalıdır"
	}
	return e, st, en
}

func decode(w http.ResponseWriter, r *http.Request) (*input, bool) {
	var in input
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<10)).Decode(&in); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid JSON")
		return nil, false
	}
	return &in, true
}

func nilIfEmpty(s string) any {
	if s == "" {
		return nil
	}
	return s
}

// POST /api/admin/banners
func (h *Handler) AdminCreate(w http.ResponseWriter, r *http.Request, admin string) {
	in, ok := decode(w, r)
	if !ok {
		return
	}
	errs, st, en := validate(in)
	if len(errs) > 0 {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "validation", "fields": errs})
		return
	}
	active := in.Active == nil || *in.Active
	var id int64
	if err := h.db.QueryRow(r.Context(), `INSERT INTO ad_banners (title, image_url, link_url, slot, weight, active, starts_at, ends_at, created_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
		in.Title, in.ImageURL, nilIfEmpty(in.LinkURL), in.Slot, in.Weight, active, st, en, admin).Scan(&id); err != nil {
		h.fail(w, err)
		return
	}
	activity.Admin(r.Context(), admin, "banner.create", 0, map[string]any{"banner": id, "title": in.Title, "slot": in.Slot})
	h.one(w, r, id, http.StatusCreated)
}

// PUT /api/admin/banners/{id}
func (h *Handler) AdminUpdate(w http.ResponseWriter, r *http.Request, admin string) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	in, ok := decode(w, r)
	if !ok {
		return
	}
	errs, st, en := validate(in)
	if len(errs) > 0 {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "validation", "fields": errs})
		return
	}
	active := in.Active == nil || *in.Active
	var oldImg string
	err := h.db.QueryRow(r.Context(), `UPDATE ad_banners b SET title = $2, image_url = $3, link_url = $4, slot = $5, weight = $6, active = $7,
		starts_at = $8, ends_at = $9, updated_at = now()
		FROM (SELECT id, image_url FROM ad_banners WHERE id = $1) o WHERE b.id = o.id RETURNING o.image_url`,
		id, in.Title, in.ImageURL, nilIfEmpty(in.LinkURL), in.Slot, in.Weight, active, st, en).Scan(&oldImg)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "banner tapılmadı")
		return
	} else if err != nil {
		h.fail(w, err)
		return
	}
	if oldImg != in.ImageURL && h.DeleteFiles != nil { // replaced image → remove the old file
		_, _ = h.DeleteFiles(r.Context(), []string{oldImg})
	}
	activity.Admin(r.Context(), admin, "banner.update", 0, map[string]any{"banner": id, "title": in.Title, "active": active})
	h.one(w, r, id, http.StatusOK)
}

// DELETE /api/admin/banners/{id}
func (h *Handler) AdminDelete(w http.ResponseWriter, r *http.Request, admin string) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	var img, title string
	err := h.db.QueryRow(r.Context(), `DELETE FROM ad_banners WHERE id = $1 RETURNING image_url, title`, id).Scan(&img, &title)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "banner tapılmadı")
		return
	} else if err != nil {
		h.fail(w, err)
		return
	}
	if h.DeleteFiles != nil {
		if _, ferr := h.DeleteFiles(r.Context(), []string{img}); ferr != nil {
			slog.Warn("banner image not deleted", "id", id, "err", ferr)
		}
	}
	activity.Admin(r.Context(), admin, "banner.delete", 0, map[string]any{"banner": id, "title": title})
	httpx.JSON(w, http.StatusOK, map[string]any{"deleted": id})
}

func (h *Handler) one(w http.ResponseWriter, r *http.Request, id int64, status int) {
	rows, err := h.db.Query(r.Context(), `SELECT `+adminCols+` FROM ad_banners WHERE id = $1`, id)
	if err != nil {
		h.fail(w, err)
		return
	}
	b, err := pgx.CollectExactlyOneRow(rows, scanAdmin)
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, status, b)
}

func (h *Handler) fail(w http.ResponseWriter, err error) {
	slog.Error("banners", "err", err)
	httpx.Error(w, http.StatusInternalServerError, "server error")
}
