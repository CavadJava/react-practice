// Package httpapi exposes the store over a JSON REST API.
package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"kubaz/api/internal/alerts"
	"kubaz/api/internal/kub"
	"kubaz/api/internal/store"
)

type Server struct {
	store       *store.Store
	allowOrigin string
}

func New(s *store.Store, allowOrigin string) http.Handler {
	srv := &Server{store: s, allowOrigin: allowOrigin}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("GET /api/categories", srv.categories)
	mux.HandleFunc("GET /api/cities", srv.cities)
	mux.HandleFunc("GET /api/listings", srv.listListings)
	mux.HandleFunc("GET /api/listings/{id}", srv.getListing)
	mux.HandleFunc("POST /api/listings", srv.createListing)
	kc := kub.NewClient()
	// SOURCE: comma-separated enabled sources (arenda, tap, ipoteka, binam, unvan, evv, vipemlak, tezbazar, evonline). Default "arenda".
	sources := []string{}
	for _, s := range strings.Split(os.Getenv("SOURCE"), ",") {
		if s = strings.TrimSpace(s); s == "arenda" || s == "tap" || s == "ipoteka" || s == "binam" || s == "unvan" || s == "evv" || s == "vipemlak" || s == "tezbazar" || s == "evonline" {
			sources = append(sources, s)
		}
	}
	if len(sources) == 0 {
		sources = []string{"arenda"}
	}
	kc.Interval = 1500 * time.Millisecond
	kc.TTL = 10 * time.Minute
	enabled := func(s string) bool {
		for _, x := range sources {
			if x == s {
				return true
			}
		}
		return false
	}
	searchers := map[string]func(context.Context, url.Values) (kub.Result, error){
		"arenda": kc.SearchArenda, "tap": kc.SearchTap, "ipoteka": kc.SearchIpoteka, "binam": kc.SearchBinam, "unvan": kc.SearchUnvan, "evv": kc.SearchEvv, "vipemlak": kc.SearchVipemlak, "tezbazar": kc.SearchTezbazar, "evonline": kc.SearchEvonline,
	}

	// Saved-search alerts over Telegram: enabled only when TELEGRAM_BOT_TOKEN is set.
	// Only sources that filter by real ids (reliable without the browser-side filter).
	var al *alerts.Service
	if tok := os.Getenv("TELEGRAM_BOT_TOKEN"); tok != "" {
		alertSrc := map[string]alerts.SearchFunc{}
		for _, src := range []string{"arenda", "binam", "evv", "evonline", "ipoteka"} {
			if enabled(src) {
				alertSrc[src] = alerts.SearchFunc(searchers[src])
			}
		}
		dir := os.Getenv("STATE_DIRECTORY") // set by systemd StateDirectory=
		if dir == "" {
			dir = "./state"
		}
		pub := os.Getenv("PUBLIC_URL")
		if pub == "" {
			pub = allowOrigin
		}
		if svc, err := alerts.New(tok, dir, pub, alertSrc); err != nil {
			log.Printf("alerts disabled: %v", err)
		} else if err := svc.Start(context.Background()); err != nil {
			log.Printf("alerts disabled: %v", err)
		} else {
			al = svc
		}
	}
	mux.HandleFunc("GET /api/config", func(w http.ResponseWriter, _ *http.Request) {
		cfg := map[string]any{"source": sources[0], "sources": sources, "alerts": al != nil}
		if al != nil {
			cfg["bot"] = al.Bot
		}
		writeJSON(w, http.StatusOK, cfg)
	})
	mux.HandleFunc("POST /api/alerts", func(w http.ResponseWriter, r *http.Request) {
		if al == nil {
			writeError(w, http.StatusNotFound, "bildirişlər aktiv deyil")
			return
		}
		var req struct {
			Query   string            `json:"query"`
			Sources map[string]string `json:"sources"` // src -> query string
		}
		r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || utf8.RuneCountInString(req.Query) > 200 {
			writeError(w, http.StatusBadRequest, "yanlış sorğu")
			return
		}
		srcs := map[string]url.Values{}
		for src, raw := range req.Sources {
			if v, err := url.ParseQuery(raw); err == nil && len(raw) <= 2000 {
				srcs[src] = v
			}
		}
		link, err := al.Create(req.Query, srcs)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"link": link})
	})
	mux.HandleFunc("GET /api/search", func(w http.ResponseWriter, r *http.Request) {
		src := r.URL.Query().Get("src")
		if src == "" {
			src = sources[0]
		}
		if !enabled(src) {
			writeError(w, http.StatusBadRequest, "naməlum mənbə")
			return
		}
		search := searchers[src]
		res, err := search(r.Context(), r.URL.Query())
		if err != nil {
			log.Printf("kub fetch: %v", err)
			writeError(w, http.StatusBadGateway, "məlumat alınmadı")
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=120")
		writeJSON(w, http.StatusOK, res)
	})
	mux.HandleFunc("GET /api/img/{id}", func(w http.ResponseWriter, r *http.Request) {
		if err := kc.Image(r.Context(), r.PathValue("id"), w); err != nil {
			http.NotFound(w, r)
		}
	})
	mux.HandleFunc("GET /api/go/{id}", func(w http.ResponseWriter, r *http.Request) {
		u, ok := kc.Resolve(r.Context(), r.PathValue("id"))
		if !ok {
			writeError(w, http.StatusNotFound, "elan tapılmadı, axtarışı yeniləyin")
			return
		}
		http.Redirect(w, r, u, http.StatusFound)
	})
	return srv.withMiddleware(mux)
}

func (s *Server) withMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		w.Header().Set("Access-Control-Allow-Origin", s.allowOrigin)
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		defer func() {
			if rec := recover(); rec != nil {
				log.Printf("panic: %v", rec)
				writeError(w, http.StatusInternalServerError, "daxili xəta")
			}
		}()
		next.ServeHTTP(w, r)
		log.Printf("%s %s %s", r.Method, r.URL.RequestURI(), time.Since(start))
	})
}

func (s *Server) categories(w http.ResponseWriter, _ *http.Request) {
	counts := s.store.CategoryCounts()
	type item struct {
		store.Category
		Count int `json:"count"`
	}
	out := []item{}
	for _, c := range s.store.Categories() {
		out = append(out, item{c, counts[c.Slug]})
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) cities(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.store.Cities())
}

func (s *Server) listListings(w http.ResponseWriter, r *http.Request) {
	v := r.URL.Query()
	q := store.Query{
		Text:      v.Get("q"),
		Category:  v.Get("category"),
		City:      v.Get("city"),
		Condition: v.Get("condition"),
		MinPrice:  atoi(v.Get("minPrice")),
		MaxPrice:  atoi(v.Get("maxPrice")),
		Sort:      v.Get("sort"),
		Page:      atoi(v.Get("page")),
		Limit:     atoi(v.Get("limit")),
	}
	writeJSON(w, http.StatusOK, s.store.Search(q))
}

func (s *Server) getListing(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "yanlış id")
		return
	}
	l, err := s.store.Get(id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "elan tapılmadı")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"listing": l, "similar": s.store.Similar(l, 4)})
}

type createReq struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	Price       int    `json:"price"`
	Category    string `json:"category"`
	City        string `json:"city"`
	Condition   string `json:"condition"`
	SellerName  string `json:"sellerName"`
	SellerPhone string `json:"sellerPhone"`
}

func (s *Server) createListing(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<16)
	var req createReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "yanlış JSON")
		return
	}
	errs := map[string]string{}
	req.Title = strings.TrimSpace(req.Title)
	if n := utf8.RuneCountInString(req.Title); n < 5 || n > 100 {
		errs["title"] = "Başlıq 5–100 simvol olmalıdır"
	}
	if utf8.RuneCountInString(req.Description) > 3000 {
		errs["description"] = "Təsvir çox uzundur"
	}
	if req.Price < 0 || req.Price > 100_000_000 {
		errs["price"] = "Qiymət düzgün deyil"
	}
	if !s.store.ValidCategory(req.Category) {
		errs["category"] = "Kateqoriya seçin"
	}
	if !s.store.ValidCity(req.City) {
		errs["city"] = "Şəhər seçin"
	}
	if req.Condition != "new" && req.Condition != "used" {
		errs["condition"] = "Vəziyyət seçin"
	}
	if strings.TrimSpace(req.SellerName) == "" {
		errs["sellerName"] = "Adınızı daxil edin"
	}
	if len(strings.TrimSpace(req.SellerPhone)) < 7 {
		errs["sellerPhone"] = "Telefon nömrəsi düzgün deyil"
	}
	if len(errs) > 0 {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "validasiya xətası", "fields": errs})
		return
	}
	l := s.store.Create(store.Listing{
		Title: req.Title, Description: strings.TrimSpace(req.Description), Price: req.Price,
		Category: req.Category, City: req.City, Condition: req.Condition,
		SellerName: strings.TrimSpace(req.SellerName), SellerPhone: strings.TrimSpace(req.SellerPhone),
		Images: []string{},
	})
	writeJSON(w, http.StatusCreated, l)
}

func atoi(s string) int {
	n, _ := strconv.Atoi(s)
	return n
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}
