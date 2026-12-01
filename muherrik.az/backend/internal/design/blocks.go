package design

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/cavadjava/muherrik/backend/internal/httpx"
)

// Page blocks managed by the design workflow:
//   - Topbar: a strip above the header with links and live counts ("🆕 Son 24 saat · 3")
//   - Listings: the ordered containers on /elanlar — "🔥 Bazardan ucuz" and "⭐ VIP" rails, horizontal ad blocks,
//     and the results themselves (exactly one, cannot be removed).
//
// Live value: site_settings['design.blocks']; the draft carries its own copy; versions snapshot it.

const blocksKey = "design.blocks"

type TopItem struct {
	ID    string `json:"id"`
	Icon  string `json:"icon"`
	Label string `json:"label"`
	Href  string `json:"href"`
	Count string `json:"count"` // "" | all | new24 | vip | credit | electric | barter | new_cars
}

type Topbar struct {
	Enabled bool      `json:"enabled"`
	Style   string    `json:"style"` // dark | brand | light
	Items   []TopItem `json:"items"`
}

type Block struct {
	ID       string            `json:"id"`
	Type     string            `json:"type"` // deals | vip | collection | ad | results
	Enabled  bool              `json:"enabled"`
	Icon     string            `json:"icon,omitempty"` // collection: emoji before the title
	Title    string            `json:"title,omitempty"`
	Subtitle string            `json:"subtitle,omitempty"`
	Limit    int               `json:"limit,omitempty"`  // rails: how many cards
	Height   int               `json:"height,omitempty"` // ad: banner height, px
	Filter   map[string]string `json:"filter,omitempty"` // collection: the same query params the catalogue uses
	Sort     string            `json:"sort,omitempty"`   // collection: date | priceAsc | priceDesc | km | year | deal
}

// filters a collection may use — exactly the catalogue's query parameters (GET /api/listings)
var collectionFilters = map[string]bool{
	"q": true, "brand": true, "model": true, "city": true, "body": true, "fuel": true, "gearbox": true, "drive": true, "color": true,
	"market": true, "price_min": true, "price_max": true, "currency": true, "year_min": true, "year_max": true, "km_min": true, "km_max": true,
	"eng_min": true, "eng_max": true, "hp_min": true, "hp_max": true, "is_new": true, "credit": true, "barter": true, "vip": true, "premium": true,
	"deal": true, "vin": true, "posted": true, "seller": true, "no_damage": true, "not_painted": true, "for_parts": true, "features": true,
	"seats": true, "availability": true,
}
var collectionSorts = map[string]bool{"": true, "date": true, "priceAsc": true, "priceDesc": true, "km": true, "year": true, "deal": true}

type Blocks struct {
	Topbar   Topbar  `json:"topbar"`
	Listings []Block `json:"listings"`
}

// DefaultBlocks reproduces the page as it was before blocks existed (topbar off), so nothing changes until approved.
func DefaultBlocks() Blocks {
	return Blocks{
		Topbar: Topbar{Enabled: false, Style: "dark", Items: []TopItem{
			{ID: "t-new", Icon: "🆕", Label: "Son 24 saat", Href: "/elanlar?posted=24", Count: "new24"},
			{ID: "t-vip", Icon: "⭐", Label: "VIP elanlar", Href: "/elanlar?vip=1", Count: "vip"},
			{ID: "t-credit", Icon: "💳", Label: "Kreditlə", Href: "/elanlar?credit=1", Count: "credit"},
			{ID: "t-ev", Icon: "⚡", Label: "Elektromobillər", Href: "/elanlar?fuel=electric", Count: "electric"},
			{ID: "t-sell", Icon: "➕", Label: "Elan yerləşdir", Href: "/yeni-elan"},
		}},
		Listings: []Block{
			{ID: "deals", Type: "deals", Enabled: true, Title: "Bazardan ucuz", Limit: 12},
			{ID: "vip", Type: "vip", Enabled: true, Title: "VIP", Subtitle: "Önə çıxarılmış elanlar", Limit: 12},
			{ID: "results", Type: "results", Enabled: true},
		},
	}
}

var countKeys = map[string]bool{"": true, "all": true, "new24": true, "vip": true, "credit": true, "electric": true, "barter": true, "new_cars": true}

func okHref(h string) bool {
	return (strings.HasPrefix(h, "/") && !strings.HasPrefix(h, "//")) || strings.HasPrefix(h, "https://")
}

// ValidateBlocks normalises and checks a blocks document.
func ValidateBlocks(b *Blocks) error {
	if b.Topbar.Style == "" {
		b.Topbar.Style = "dark"
	}
	if b.Topbar.Style != "dark" && b.Topbar.Style != "brand" && b.Topbar.Style != "light" {
		return errors.New("zolağın stili: dark | brand | light")
	}
	if len(b.Topbar.Items) > 8 {
		return errors.New("yuxarı zolaqda ən çox 8 link ola bilər")
	}
	seen := map[string]bool{}
	for i := range b.Topbar.Items {
		it := &b.Topbar.Items[i]
		it.Label, it.Href, it.Icon = strings.TrimSpace(it.Label), strings.TrimSpace(it.Href), strings.TrimSpace(it.Icon)
		if it.ID == "" || seen[it.ID] {
			return errors.New("link id-si boş və ya təkrardır")
		}
		seen[it.ID] = true
		if l := len([]rune(it.Label)); l < 1 || l > 40 {
			return fmt.Errorf("link mətni 1–40 simvol olmalıdır (%d-ci link)", i+1)
		}
		if !okHref(it.Href) {
			return fmt.Errorf("“%s”: link sayt daxili /… və ya https://… olmalıdır", it.Label)
		}
		if len([]rune(it.Icon)) > 4 {
			return fmt.Errorf("“%s”: ikon ən çox 1 emoji olmalıdır", it.Label)
		}
		if !countKeys[it.Count] {
			return fmt.Errorf("“%s”: naməlum say növü", it.Label)
		}
	}
	if len(b.Listings) > 12 {
		return errors.New("elanlar səhifəsində ən çox 12 blok ola bilər")
	}
	results, ids := 0, map[string]bool{}
	for i := range b.Listings {
		x := &b.Listings[i]
		if x.ID == "" || ids[x.ID] {
			return errors.New("blok id-si boş və ya təkrardır")
		}
		ids[x.ID] = true
		x.Title, x.Subtitle = strings.TrimSpace(x.Title), strings.TrimSpace(x.Subtitle)
		switch x.Type {
		case "results":
			results++
			x.Enabled = true // the listings themselves can be moved, never hidden
		case "deals", "vip":
			if l := len([]rune(x.Title)); l < 1 || l > 60 {
				return fmt.Errorf("blok başlığı 1–60 simvol olmalıdır")
			}
			if len([]rune(x.Subtitle)) > 120 {
				return fmt.Errorf("alt başlıq 120 simvoldan uzun ola bilməz")
			}
			if x.Limit < 4 || x.Limit > 24 {
				return fmt.Errorf("“%s”: elan sayı 4–24 arasında olmalıdır", x.Title)
			}
		case "collection":
			x.Icon = strings.TrimSpace(x.Icon)
			if l := len([]rune(x.Title)); l < 1 || l > 60 {
				return fmt.Errorf("kolleksiyanın başlığı 1–60 simvol olmalıdır")
			}
			if len([]rune(x.Subtitle)) > 120 || len([]rune(x.Icon)) > 4 {
				return fmt.Errorf("“%s”: alt başlıq ≤120 simvol, ikon 1 emoji olmalıdır", x.Title)
			}
			if x.Limit < 4 || x.Limit > 24 {
				return fmt.Errorf("“%s”: elan sayı 4–24 arasında olmalıdır", x.Title)
			}
			if !collectionSorts[x.Sort] {
				return fmt.Errorf("“%s”: naməlum sıralama", x.Title)
			}
			clean := map[string]string{}
			for k, v := range x.Filter {
				v = strings.TrimSpace(v)
				if v == "" {
					continue
				}
				if !collectionFilters[k] {
					return fmt.Errorf("“%s”: naməlum filtr “%s”", x.Title, k)
				}
				if len([]rune(v)) > 80 {
					return fmt.Errorf("“%s”: “%s” filtrinin dəyəri çox uzundur", x.Title, k)
				}
				clean[k] = v
			}
			if len(clean) == 0 {
				return fmt.Errorf("“%s”: ən azı bir filtr seçin (məs. yanacaq: elektro)", x.Title)
			}
			if len(clean) > 12 {
				return fmt.Errorf("“%s”: ən çox 12 filtr", x.Title)
			}
			x.Filter = clean
		case "ad":
			if x.Height < 60 || x.Height > 300 {
				return fmt.Errorf("reklam blokunun hündürlüyü 60–300 px olmalıdır")
			}
		default:
			return fmt.Errorf("naməlum blok növü: %s", x.Type)
		}
	}
	if results != 1 {
		return errors.New("“Elanlar” bloku tam bir dəfə olmalıdır")
	}
	return nil
}

func (h *Handler) liveBlocks(ctx context.Context) Blocks {
	var raw []byte
	err := h.db.QueryRow(ctx, `SELECT value::text FROM site_settings WHERE key = $1`, blocksKey).Scan(&raw)
	if err != nil {
		return DefaultBlocks()
	}
	var b Blocks
	if json.Unmarshal(raw, &b) != nil || ValidateBlocks(&b) != nil {
		return DefaultBlocks()
	}
	return b
}

// PublicBlocks: GET /api/blocks — live blocks for every visitor.
func (h *Handler) PublicBlocks(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, h.liveBlocks(r.Context()))
}
