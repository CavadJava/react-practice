package listings

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/auth"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/limits"
)

type Handler struct{ repo *Repo }

// ExtraImageOK, when set, accepts photo URLs issued by another store (S3 presigned uploads).
var ExtraImageOK func(string) bool

func NewHandler(r *Repo) *Handler { return &Handler{repo: r} }

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/listings", h.list)
	mux.HandleFunc("GET /api/listings/{id}", h.get)
	mux.HandleFunc("POST /api/listings", h.create)
	mux.HandleFunc("GET /api/brands", h.brands)
	mux.HandleFunc("GET /api/cities", h.refs("cities"))
	mux.HandleFunc("GET /api/features", h.refs("features"))
	mux.HandleFunc("GET /api/colors", h.colors)
	mux.HandleFunc("GET /api/stats/models", h.modelStats)
	mux.HandleFunc("GET /api/stats/counts", h.statCounts)
}

func atoi(s string) int     { n, _ := strconv.Atoi(s); return n }
func atof(s string) float64 { n, _ := strconv.ParseFloat(s, 64); return n }

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	f := Filter{
		Q: strings.TrimSpace(q.Get("q")), BrandID: atoi(q.Get("brand_id")), ModelID: atoi(q.Get("model_id")),
		Brand: q.Get("brand"), Model: q.Get("model"), City: q.Get("city"),
		Color: splitList(q.Get("color")),
		Body:  q.Get("body"), Fuel: q.Get("fuel"), Gearbox: q.Get("gearbox"),
		PriceMin: atof(q.Get("price_min")), PriceMax: atof(q.Get("price_max")),
		YearMin: atoi(q.Get("year_min")), YearMax: atoi(q.Get("year_max")), KmMin: atoi(q.Get("km_min")), KmMax: atoi(q.Get("km_max")), Market: q.Get("market"),
		Credit: q.Get("credit") == "1", Barter: q.Get("barter") == "1", VIPOnly: q.Get("vip") == "1", DealOnly: q.Get("deal") == "1", PostedHours: atoi(q.Get("posted")), VIN: q.Get("vin"),
		Sort: q.Get("sort"), Page: max(atoi(q.Get("page")), 1), Limit: atoi(q.Get("limit")),
	}
	f.Drive = q.Get("drive")
	f.EngMin, f.EngMax = atof(q.Get("eng_min")), atof(q.Get("eng_max"))
	f.PowerMin, f.PowerMax = atoi(q.Get("hp_min")), atoi(q.Get("hp_max"))
	if s := q.Get("seller"); s == "dealer" || s == "private" {
		f.Seller = s
	}
	f.NoDamage, f.NotPainted = q.Get("no_damage") == "1", q.Get("not_painted") == "1"
	f.Features = splitList(q.Get("features"))
	if len(f.Features) > 30 {
		f.Features = f.Features[:30]
	}
	f.PremiumOnly = q.Get("premium") == "1"
	for _, v := range splitList(q.Get("seats")) {
		if n := atoi(v); n > 0 && n < 100 {
			f.Seats = append(f.Seats, n)
		}
	}
	f.Availability = q.Get("availability")
	f.ForParts = q.Get("for_parts") == "1"
	f.PriceCurrency = strings.ToUpper(q.Get("currency"))
	if v := q.Get("is_new"); v == "1" || v == "0" {
		b := v == "1"
		f.IsNew = &b
	}
	if f.Limit <= 0 || f.Limit > 100 {
		f.Limit = 24
	}
	page, err := h.repo.List(r.Context(), f)
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, page)
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid id")
		return
	}
	l, err := h.repo.Get(r.Context(), id)
	if errors.Is(err, ErrNotFound) {
		httpx.Error(w, http.StatusNotFound, "elan tapılmadı")
		return
	}
	if err != nil {
		h.fail(w, err)
		return
	}
	if ph, err := h.repo.PriceHistory(r.Context(), id); err == nil {
		l.PriceHistory = ph
	} else {
		slog.Warn("price history", "id", id, "err", err)
	}
	h.repo.IncrementViews(r.Context(), id)
	httpx.JSON(w, http.StatusOK, l)
}

var (
	phoneRe  = regexp.MustCompile(`^\+994\d{9}$`)
	bodies   = set("sedan", "hatchback", "suv", "crossover", "coupe", "universal", "minivan", "pickup", "cabrio", "van")
	fuelSet  = set("petrol", "diesel", "hybrid", "plugin_hybrid", "electric", "gas")
	gearSet  = set("manual", "automatic", "robot", "variator")
	driveSet = set("front", "rear", "awd")
	vinRe    = regexp.MustCompile(`^[A-HJ-NPR-Z0-9]{11,17}$`)
	imgRe    = regexp.MustCompile(`^/api/uploads/[a-f0-9]{32}\.(jpg|png|webp)$`)
	// must match src/data/ev.js ORIGINS
	originSet = set("Amerika", "Avropa", "Çin", "Dubay", "Koreya", "Rəsmi diler", "Rusiya", "Yaponiya", "Digər")
)

func set(v ...string) map[string]bool {
	m := map[string]bool{}
	for _, s := range v {
		m[s] = true
	}
	return m
}

func validate(in *CreateInput) map[string]string {
	e := map[string]string{}
	in.SellerPhone = strings.NewReplacer(" ", "", "-", "", "(", "", ")", "").Replace(in.SellerPhone)
	if in.BrandID <= 0 {
		e["brand_id"] = "marka seçilməyib"
	}
	if in.ModelID <= 0 {
		e["model_id"] = "model seçilməyib"
	}
	if in.CityID <= 0 {
		e["city_id"] = "şəhər seçilməyib"
	}
	if in.Year < 1950 || in.Year > time.Now().Year()+1 {
		e["year"] = "il düzgün deyil"
	}
	if in.MileageKm < 0 {
		e["mileage_km"] = "yürüş mənfi ola bilməz"
	}
	if !bodies[in.Body] {
		e["body"] = "ban növü düzgün deyil"
	}
	if !fuelSet[in.Fuel] {
		e["fuel"] = "yanacaq növü düzgün deyil"
	}
	if !gearSet[in.Gearbox] {
		e["gearbox"] = "sürətlər qutusu düzgün deyil"
	}
	if in.Drive != nil && !driveSet[*in.Drive] {
		e["drive"] = "ötürücü düzgün deyil"
	}
	if in.Price <= 0 {
		e["price"] = "qiymət müsbət olmalıdır"
	}
	if in.Currency == "" {
		in.Currency = "AZN"
	}
	if _, ok := toAZN[in.Currency]; !ok {
		e["currency"] = "valyuta düzgün deyil"
	}
	if in.VIN != nil {
		v := strings.ToUpper(strings.TrimSpace(*in.VIN))
		if v == "" {
			in.VIN = nil
		} else if !vinRe.MatchString(v) {
			e["vin"] = "VIN 11–17 simvol olmalıdır (I, O, Q hərfləri olmur)"
		} else {
			in.VIN = &v
		}
	}
	if in.BatteryKWh != nil {
		if in.Fuel != "electric" && in.Fuel != "plugin_hybrid" {
			in.BatteryKWh = nil
		} else if *in.BatteryKWh <= 0 || *in.BatteryKWh > 300 {
			e["battery_kwh"] = "batareya tutumu 0–300 kVt·s arasında olmalıdır"
		}
	}
	if in.MarketOrigin != nil {
		if *in.MarketOrigin == "" {
			in.MarketOrigin = nil
		} else if !originSet[*in.MarketOrigin] {
			e["market_origin"] = "yığıldığı bazar düzgün deyil"
		}
	}
	if in.OwnersCount != nil && (*in.OwnersCount < 0 || *in.OwnersCount > 20) {
		e["owners_count"] = "sahib sayı 0–20 arasında olmalıdır"
	}
	if in.IsNew {
		in.MileageKm = 0
	}
	if len(in.ImageURLs) > 20 {
		e["image_urls"] = "ən çox 20 şəkil əlavə etmək olar"
	}
	for _, u := range in.ImageURLs {
		if !imgRe.MatchString(u) && (ExtraImageOK == nil || !ExtraImageOK(u)) {
			e["image_urls"] = "şəkil ünvanı düzgün deyil"
			break
		}
	}
	if strings.TrimSpace(in.SellerName) == "" {
		e["seller_name"] = "ad boşdur"
	}
	if !phoneRe.MatchString(in.SellerPhone) {
		e["seller_phone"] = "telefon +994XXXXXXXXX formatında olmalıdır"
	}
	return e
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	var in CreateInput
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&in); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid JSON")
		return
	}
	if errs := validate(&in); len(errs) > 0 {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "validation", "fields": errs})
		return
	}
	if u := auth.FromContext(r.Context()); u != nil {
		in.UserID = u.ID
		if key, m, msg := limits.CheckCreate(r.Context(), u.ID); key != "" {
			limits.Refuse(w, r, u.ID, key, m, msg)
			return
		}
	}
	id, err := h.repo.Create(r.Context(), in)
	if err != nil {
		h.fail(w, err)
		return
	}
	if u := auth.FromContext(r.Context()); u != nil {
		activity.User(r.Context(), u.ID, u.Name, "listing.create", id, map[string]any{"price": in.Price, "currency": in.Currency})
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": id, "status": "pending"})
}

func (h *Handler) brands(w http.ResponseWriter, r *http.Request) {
	b, err := h.repo.Brands(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, b)
}

func (h *Handler) refs(table string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		v, err := h.repo.Refs(r.Context(), table)
		if err != nil {
			h.fail(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, v)
	}
}

func (h *Handler) fail(w http.ResponseWriter, err error) {
	slog.Error("handler", "err", err)
	httpx.Error(w, http.StatusInternalServerError, "server error")
}

func splitList(s string) []string {
	var out []string
	for _, p := range strings.Split(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func (h *Handler) colors(w http.ResponseWriter, r *http.Request) {
	v, err := h.repo.ColorCounts(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, v)
}
