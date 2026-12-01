// Package design: draft → preview → approve workflow for the site layout (dimensions) and banner placement.
//
// The draft lives in site_settings['design.draft'] (JSON) and never touches the live site. Approving it writes the
// layout values (layout.Store) and the banner placements, then snapshots the new live state into design_versions,
// so any earlier version can be loaded back into the draft (and approved again).
//
// All routes are admin-only (mounted by the admin package):
//
//	GET    /api/admin/design                      live state + draft + last versions
//	PUT    /api/admin/design/draft                save draft {layout, banners, note}
//	DELETE /api/admin/design/draft                discard draft
//	GET    /api/admin/design/preview              what the site would look like (used by the admin's preview mode)
//	POST   /api/admin/design/publish              approve: draft → live (+ version)
//	POST   /api/admin/design/versions/{id}/load   copy a version into the draft
package design

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/layout"
)

const draftKey = "design.draft"

type Place struct {
	Slot   string `json:"slot"` // left | right | both | top (horizontal page block)
	Active bool   `json:"active"`
	Weight int    `json:"weight"`
}

type Draft struct {
	Layout    map[string]int   `json:"layout"`
	Banners   map[string]Place `json:"banners"` // only banners whose placement the editor changed
	Blocks    *Blocks          `json:"blocks,omitempty"`
	Note      string           `json:"note"`
	UpdatedBy string           `json:"updated_by"`
	UpdatedAt time.Time        `json:"updated_at"`
}

type BannerRow struct {
	ID       int64      `json:"id"`
	Title    string     `json:"title"`
	ImageURL string     `json:"image_url"`
	HasLink  bool       `json:"has_link"`
	Place               // live placement
	InWindow bool       `json:"in_window"` // inside its start/end dates right now
	StartsAt *time.Time `json:"starts_at"`
	EndsAt   *time.Time `json:"ends_at"`
}

type Version struct {
	ID          int64     `json:"id"`
	Note        *string   `json:"note"`
	PublishedBy *string   `json:"published_by"`
	PublishedAt time.Time `json:"published_at"`
}

type Handler struct {
	db  *pgxpool.Pool
	lay *layout.Handler
}

func New(db *pgxpool.Pool) *Handler { return &Handler{db: db, lay: layout.New(db)} }

func (h *Handler) draft(ctx context.Context) (*Draft, error) {
	var raw []byte
	err := h.db.QueryRow(ctx, `SELECT value::text FROM site_settings WHERE key = $1`, draftKey).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	} else if err != nil {
		return nil, err
	}
	var d Draft
	if err := json.Unmarshal(raw, &d); err != nil {
		return nil, err
	}
	return &d, nil
}

func (h *Handler) banners(ctx context.Context) ([]BannerRow, error) {
	rows, err := h.db.Query(ctx, `SELECT id, title, image_url, COALESCE(link_url, '') <> '', slot, active, weight,
		(starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now()), starts_at, ends_at
		FROM ad_banners ORDER BY id`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (BannerRow, error) {
		var b BannerRow
		return b, r.Scan(&b.ID, &b.Title, &b.ImageURL, &b.HasLink, &b.Slot, &b.Active, &b.Weight, &b.InWindow, &b.StartsAt, &b.EndsAt)
	})
}

// GET /api/admin/design
func (h *Handler) Get(w http.ResponseWriter, r *http.Request, _ string) {
	ctx := r.Context()
	d, err := h.draft(ctx)
	if err != nil {
		h.fail(w, err)
		return
	}
	bs, err := h.banners(ctx)
	if err != nil {
		h.fail(w, err)
		return
	}
	rows, err := h.db.Query(ctx, `SELECT id, note, published_by, published_at FROM design_versions ORDER BY id DESC LIMIT 15`)
	if err != nil {
		h.fail(w, err)
		return
	}
	vs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Version, error) {
		var v Version
		return v, r.Scan(&v.ID, &v.Note, &v.PublishedBy, &v.PublishedAt)
	})
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"live": map[string]any{"layout": h.lay.Values(ctx), "blocks": h.liveBlocks(ctx)}, "banners": bs, "draft": d,
		"versions": vs, "defs": layout.Defs})
}

func validPlace(p Place) error {
	if p.Slot != "left" && p.Slot != "right" && p.Slot != "both" && p.Slot != "top" {
		return errors.New("bannerin yeri: left | right | both | top")
	}
	if p.Weight < 1 || p.Weight > 100 {
		return errors.New("bannerin çəkisi 1–100 arasında olmalıdır")
	}
	return nil
}

// PUT /api/admin/design/draft {"layout":{...},"banners":{"12":{"slot":"left","active":true,"weight":2}},"note":"..."}
func (h *Handler) SaveDraft(w http.ResponseWriter, r *http.Request, admin string) {
	var in Draft
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&in); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid JSON")
		return
	}
	// keys the client did not send keep their LIVE value (not the default)
	base := h.lay.Values(r.Context())
	for k, v := range in.Layout {
		base[k] = v
	}
	in.Layout = base
	if err := layout.Validate(in.Layout); err != nil {
		httpx.Error(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	for id, p := range in.Banners {
		if _, err := strconv.ParseInt(id, 10, 64); err != nil {
			httpx.Error(w, http.StatusBadRequest, "banner id: "+id)
			return
		}
		if err := validPlace(p); err != nil {
			httpx.Error(w, http.StatusUnprocessableEntity, err.Error())
			return
		}
	}
	if in.Banners == nil {
		in.Banners = map[string]Place{}
	}
	if in.Blocks == nil {
		lb := h.liveBlocks(r.Context())
		in.Blocks = &lb
	}
	if err := ValidateBlocks(in.Blocks); err != nil {
		httpx.Error(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	if len([]rune(in.Note)) > 300 {
		httpx.Error(w, http.StatusUnprocessableEntity, "qeyd 300 simvoldan uzun ola bilməz")
		return
	}
	in.UpdatedBy, in.UpdatedAt = admin, time.Now()
	b, _ := json.Marshal(in)
	if _, err := h.db.Exec(r.Context(), `INSERT INTO site_settings (key, value, updated_by, updated_at) VALUES ($1, $2::jsonb, $3, now())
		ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, draftKey, string(b), admin); err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"draft": in})
}

// DELETE /api/admin/design/draft
func (h *Handler) DiscardDraft(w http.ResponseWriter, r *http.Request, admin string) {
	if _, err := h.db.Exec(r.Context(), `DELETE FROM site_settings WHERE key = $1`, draftKey); err != nil {
		h.fail(w, err)
		return
	}
	activity.Admin(r.Context(), admin, "design.discard", 0, nil)
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// GET /api/admin/design/preview — layout + banners as the site would show them with the draft applied.
func (h *Handler) Preview(w http.ResponseWriter, r *http.Request, _ string) {
	ctx := r.Context()
	d, err := h.draft(ctx)
	if err != nil {
		h.fail(w, err)
		return
	}
	bs, err := h.banners(ctx)
	if err != nil {
		h.fail(w, err)
		return
	}
	lay := h.lay.Values(ctx)
	if d != nil {
		lay = d.Layout
	}
	type pub struct {
		ID       int64  `json:"id"`
		Title    string `json:"title"`
		ImageURL string `json:"image_url"`
		Slot     string `json:"slot"`
		Weight   int    `json:"weight"`
		HasLink  bool   `json:"has_link"`
	}
	items := []pub{}
	for _, b := range bs {
		p := b.Place
		if d != nil {
			if o, ok := d.Banners[strconv.FormatInt(b.ID, 10)]; ok {
				p = o
			}
		}
		if p.Active && b.InWindow {
			items = append(items, pub{b.ID, b.Title, b.ImageURL, p.Slot, p.Weight, b.HasLink})
		}
	}
	blocks := h.liveBlocks(ctx)
	if d != nil && d.Blocks != nil {
		blocks = *d.Blocks
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"layout": lay, "banners": items, "blocks": blocks, "has_draft": d != nil})
}

// POST /api/admin/design/publish {"note":"..."}
func (h *Handler) Publish(w http.ResponseWriter, r *http.Request, admin string) {
	ctx := r.Context()
	var in struct {
		Note string `json:"note"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<10)).Decode(&in)
	d, err := h.draft(ctx)
	if err != nil {
		h.fail(w, err)
		return
	}
	if d == nil {
		httpx.Error(w, http.StatusConflict, "dərc ediləcək qaralama yoxdur")
		return
	}
	if err := layout.Validate(d.Layout); err != nil { // the rules may have changed since the draft was saved
		httpx.Error(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	tx, err := h.db.Begin(ctx)
	if err != nil {
		h.fail(w, err)
		return
	}
	defer tx.Rollback(ctx)
	moved := 0
	for id, p := range d.Banners {
		tag, err := tx.Exec(ctx, `UPDATE ad_banners SET slot = $2, active = $3, weight = $4, updated_at = now() WHERE id = $1`, id, p.Slot, p.Active, p.Weight)
		if err != nil {
			h.fail(w, err)
			return
		}
		moved += int(tag.RowsAffected()) // a banner deleted meanwhile is simply skipped
	}
	if d.Blocks != nil {
		if err := ValidateBlocks(d.Blocks); err != nil {
			httpx.Error(w, http.StatusUnprocessableEntity, err.Error())
			return
		}
		bb, _ := json.Marshal(d.Blocks)
		if _, err := tx.Exec(ctx, `INSERT INTO site_settings (key, value, updated_by, updated_at) VALUES ($1, $2::jsonb, $3, now())
			ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, blocksKey, string(bb), admin); err != nil {
			h.fail(w, err)
			return
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM site_settings WHERE key = $1`, draftKey); err != nil {
		h.fail(w, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		h.fail(w, err)
		return
	}
	if err := h.lay.Store(ctx, d.Layout, admin); err != nil {
		h.fail(w, err)
		return
	}
	// snapshot of the NEW live state (all banner placements) for rollback
	bs, _ := h.banners(ctx)
	snap := map[string]Place{}
	for _, b := range bs {
		snap[strconv.FormatInt(b.ID, 10)] = b.Place
	}
	lj, _ := json.Marshal(h.lay.Values(ctx))
	bj, _ := json.Marshal(snap)
	note := in.Note
	if note == "" {
		note = d.Note
	}
	var vid int64
	blj, _ := json.Marshal(h.liveBlocks(ctx))
	if err := h.db.QueryRow(ctx, `INSERT INTO design_versions (layout, banners, blocks, note, published_by) VALUES ($1, $2, $3, NULLIF($4, ''), $5) RETURNING id`,
		lj, bj, blj, note, admin).Scan(&vid); err != nil {
		h.fail(w, err)
		return
	}
	activity.Admin(ctx, admin, "design.publish", 0, map[string]any{"version": vid, "banners_moved": moved, "note": note})
	httpx.JSON(w, http.StatusOK, map[string]any{"version": vid, "banners_moved": moved})
}

// POST /api/admin/design/versions/{id}/load — version → draft (preview it, then approve again)
func (h *Handler) LoadVersion(w http.ResponseWriter, r *http.Request, admin string) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	var lj, bj, blj []byte
	err := h.db.QueryRow(r.Context(), `SELECT layout, banners, blocks FROM design_versions WHERE id = $1`, id).Scan(&lj, &bj, &blj)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "versiya tapılmadı")
		return
	} else if err != nil {
		h.fail(w, err)
		return
	}
	d := Draft{Banners: map[string]Place{}, Note: fmt.Sprintf("v%d versiyasına qayıdış", id), UpdatedBy: admin, UpdatedAt: time.Now()}
	_ = json.Unmarshal(lj, &d.Layout)
	_ = json.Unmarshal(bj, &d.Banners)
	if len(blj) > 0 {
		var bl Blocks
		if json.Unmarshal(blj, &bl) == nil && ValidateBlocks(&bl) == nil {
			d.Blocks = &bl
		}
	}
	b, _ := json.Marshal(d)
	if _, err := h.db.Exec(r.Context(), `INSERT INTO site_settings (key, value, updated_by, updated_at) VALUES ($1, $2::jsonb, $3, now())
		ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, draftKey, string(b), admin); err != nil {
		h.fail(w, err)
		return
	}
	activity.Admin(r.Context(), admin, "design.load_version", 0, map[string]any{"version": id})
	httpx.JSON(w, http.StatusOK, map[string]any{"draft": d})
}

func (h *Handler) fail(w http.ResponseWriter, err error) {
	slog.Error("design", "err", err)
	httpx.Error(w, http.StatusInternalServerError, "server error")
}
