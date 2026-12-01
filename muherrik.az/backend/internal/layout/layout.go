// Package layout: site dimensions the admin can tune (container width, side ad rails, search bar, card grid).
// Values live in site_settings as "layout.<key>" → number; the frontend turns them into CSS variables.
//
//	GET /api/layout              public: current values
//	GET/PUT /api/admin/layout    admin (mounted by the admin package)
package layout

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
)

type Def struct {
	Key     string `json:"key"`
	Group   string `json:"group"`
	Label   string `json:"label"`
	Hint    string `json:"hint"`
	Default int    `json:"default"`
	Min     int    `json:"min"`
	Max     int    `json:"max"`
}

var Defs = []Def{
	{"container_w", "Ümumi", "Saytın maksimum eni", "reklamsız səhifələr və başlıq", 1280, 960, 1920},
	{"side_pad", "Ümumi", "Ekran kənarından boşluq", "sol və sağ", 16, 0, 64},
	{"ads_total_w", "Reklam sütunları", "Reklamlı səhifələrin ümumi eni", "reklam sütunları daxil", 1640, 1200, 2560},
	{"ad_w", "Reklam sütunları", "Banner eni", "standart: 160 (skyscraper), geniş: 300", 160, 120, 336},
	{"ad_h", "Reklam sütunları", "Banner hündürlüyü", "standart: 600", 600, 250, 1050},
	{"ad_gap", "Reklam sütunları", "Banner ilə məzmun arası", "", 24, 8, 64},
	{"ad_top", "Reklam sütunları", "Yuxarıdan məsafə", "sürüşdürəndə banner bu məsafədə qalır", 84, 64, 200},
	{"ad_min_screen", "Reklam sütunları", "Hansı ekran enindən görünsün", "daha dar ekranlarda sütunlar gizlənir", 1400, 1024, 2560},
	{"hero_pad_y", "Axtarış zolağı (hero)", "Şaquli daxili boşluq", "yuxarı və aşağı", 18, 8, 64},
	{"hero_pad_x", "Axtarış zolağı (hero)", "Üfüqi daxili boşluq", "sol və sağ", 20, 8, 64},
	{"hero_radius", "Axtarış zolağı (hero)", "Künc radiusu", "0 = düz künc", 18, 0, 40},
	{"card_min", "Elan kartları", "Kartın minimum eni", "kiçik dəyər = sətirdə daha çox kart", 230, 180, 360},
	{"card_gap", "Elan kartları", "Kartlar arası məsafə", "", 16, 8, 40},
	{"card_img_pct", "Elan kartları", "Şəklin hündürlüyü (%)", "kartın eninə nisbətən: 62 ≈ 16:10, 75 = 4:3, 100 = kvadrat", 62, 40, 100},
	{"card_radius", "Elan kartları", "Künc radiusu", "", 14, 0, 28},
	{"card_pad", "Elan kartları", "Daxili boşluq", "qiymət və mətn hissəsi", 14, 8, 28},
	{"card_price", "Elan kartları", "Qiymətin yazı ölçüsü", "", 19, 14, 32},
	{"rail_card_w", "VIP karuseli", "Kartın eni", "⭐ VIP və 🔥 Bazardan ucuz karusellərində", 215, 160, 360},
	{"rail_pad", "VIP karuseli", "Daxili boşluq", "", 16, 8, 48},
	{"rail_radius", "VIP karuseli", "Künc radiusu", "", 18, 0, 32},
	{"header_h", "Başlıq və menyu", "Başlığın hündürlüyü", "", 64, 48, 120},
	{"logo_size", "Başlıq və menyu", "Loqo nişanının ölçüsü", "qırmızı “M” kvadratı", 32, 20, 64},
	{"logo_font", "Başlıq və menyu", "Loqo yazısının ölçüsü", "", 20, 14, 32},
	{"nav_font", "Başlıq və menyu", "Menyu yazısının ölçüsü", "", 16, 12, 20},
	{"nav_gap", "Başlıq və menyu", "Menyu bəndləri arası", "", 2, 0, 32},
	{"footer_pad", "Footer", "Footer boşluğu", "yuxarı və aşağı", 32, 8, 96},
	{"footer_font", "Footer", "Footer yazı ölçüsü", "", 13, 11, 18},
}

// minContent: the listing area between the rails must stay usable.
const minContent = 720

func def(k string) (Def, bool) {
	for _, d := range Defs {
		if d.Key == k {
			return d, true
		}
	}
	return Def{}, false
}

type Handler struct{ db *pgxpool.Pool }

func New(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

func (h *Handler) Values(ctx context.Context) map[string]int {
	out := map[string]int{}
	for _, d := range Defs {
		out[d.Key] = d.Default
	}
	rows, err := h.db.Query(ctx, `SELECT key, value::text FROM site_settings WHERE key LIKE 'layout.%'`)
	if err != nil {
		slog.Error("layout", "err", err)
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var k, v string
		if rows.Scan(&k, &v) != nil {
			continue
		}
		k = strings.TrimPrefix(k, "layout.")
		if n, err := strconv.Atoi(strings.Trim(v, `"`)); err == nil {
			if _, ok := def(k); ok {
				out[k] = n
			}
		}
	}
	return out
}

func (h *Handler) Public(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, h.Values(r.Context()))
}

func (h *Handler) AdminGet(w http.ResponseWriter, r *http.Request, _ string) {
	httpx.JSON(w, http.StatusOK, map[string]any{"defs": Defs, "values": h.Values(r.Context()), "min_content": minContent})
}

// Defaults returns every dimension at its default value.
func Defaults() map[string]int {
	out := map[string]int{}
	for _, d := range Defs {
		out[d.Key] = d.Default
	}
	return out
}

// Validate checks a complete set of values: every key known and in range, and the rails leave room for content.
func Validate(next map[string]int) error {
	for k, v := range next {
		d, ok := def(k)
		if !ok {
			return fmt.Errorf("naməlum ölçü: %s", k)
		}
		if v < d.Min || v > d.Max {
			return fmt.Errorf("%s: %d–%d px arasında olmalıdır", d.Label, d.Min, d.Max)
		}
	}
	for _, d := range Defs {
		if _, ok := next[d.Key]; !ok {
			next[d.Key] = d.Default
		}
	}
	if c := next["ads_total_w"] - 2*next["side_pad"] - 2*(next["ad_w"]+next["ad_gap"]); c < minContent {
		return fmt.Errorf("reklam sütunları arasında elanlar üçün cəmi %d px qalır (ən azı %d px lazımdır) — ümumi eni artırın və ya banneri daraldın", c, minContent)
	}
	if next["ad_min_screen"] < next["ads_total_w"]-400 {
		return fmt.Errorf("“Hansı ekran enindən görünsün” ən azı %d px olmalıdır (ümumi en %d px)", next["ads_total_w"]-400, next["ads_total_w"])
	}
	return nil
}

// Store makes `v` the live values (defaults are stored as "no row").
func (h *Handler) Store(ctx context.Context, v map[string]int, admin string) error {
	for _, d := range Defs {
		n, ok := v[d.Key]
		var err error
		if !ok || n == d.Default {
			_, err = h.db.Exec(ctx, `DELETE FROM site_settings WHERE key = $1`, "layout."+d.Key)
		} else {
			_, err = h.db.Exec(ctx, `INSERT INTO site_settings (key, value, updated_by, updated_at) VALUES ($1, to_jsonb($2::int), $3, now())
				ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, "layout."+d.Key, n, admin)
		}
		if err != nil {
			return err
		}
	}
	return nil
}

// PUT {"ad_w": 300, "ad_h": null (= back to default)}
func (h *Handler) AdminPut(w http.ResponseWriter, r *http.Request, admin string) {
	var in map[string]*int
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<10)).Decode(&in); err != nil || len(in) == 0 {
		httpx.Error(w, http.StatusBadRequest, "dəyişiklik göndərilməyib")
		return
	}
	next := h.Values(r.Context())
	for k, v := range in {
		d, ok := def(k)
		if !ok {
			httpx.Error(w, http.StatusBadRequest, "naməlum ölçü: "+k)
			return
		}
		if v == nil {
			next[k] = d.Default
		} else {
			next[k] = *v
		}
	}
	if err := Validate(next); err != nil {
		httpx.Error(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	for k, v := range in {
		var err error
		if v == nil {
			_, err = h.db.Exec(r.Context(), `DELETE FROM site_settings WHERE key = $1`, "layout."+k)
		} else {
			_, err = h.db.Exec(r.Context(), `INSERT INTO site_settings (key, value, updated_by, updated_at) VALUES ($1, to_jsonb($2::int), $3, now())
				ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, "layout."+k, *v, admin)
		}
		if err != nil {
			slog.Error("layout put", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "server error")
			return
		}
	}
	activity.Admin(r.Context(), admin, "layout.update", 0, map[string]any{"changed": in})
	h.AdminGet(w, r, admin)
}
