// Package httpapi exposes the car store and turbo.az filter helpers as JSON.
package httpapi

import (
	"encoding/json"
	"errors"
	"html"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"turboaz/api/internal/store"
	"turboaz/api/internal/turbo"
)

func New(s *store.Store, allowOrigin string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	tc := turbo.NewClient()
	mux.HandleFunc("GET /api/catalog", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "public, max-age=3600")
		writeJSON(w, http.StatusOK, tc.Catalog(r.Context()))
	})
	// Accepts turbo.az's own q[...] params, plus page & limit.
	mux.HandleFunc("GET /api/cars", func(w http.ResponseWriter, r *http.Request) {
		v := r.URL.Query()
		writeJSON(w, http.StatusOK, s.Search(turbo.FromValues(v), atoi(v.Get("page")), atoi(v.Get("limit"))))
	})
	mux.HandleFunc("GET /api/cars/{id}", func(w http.ResponseWriter, r *http.Request) {
		c, err := s.Get(atoi(r.PathValue("id")))
		if err != nil {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "elan tapılmadı"})
			return
		}
		writeJSON(w, http.StatusOK, c)
	})
	mux.HandleFunc("GET /api/img/{id}/{n}", func(w http.ResponseWriter, r *http.Request) {
		c, err := s.Get(atoi(r.PathValue("id")))
		n := atoi(strings.TrimSuffix(r.PathValue("n"), ".svg"))
		if err != nil || n < 0 || n > 3 {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "image/svg+xml")
		w.Header().Set("Cache-Control", "public, max-age=86400")
		writeCarSVG(w, c, n, html.EscapeString(c.Title))
	})
	// Live results from turbo.az itself (real listings with their photos).
	mux.HandleFunc("GET /api/turbo", func(w http.ResponseWriter, r *http.Request) {
		v := r.URL.Query()
		f := turbo.FromValues(v)
		f.VIP = v.Get("kind") == "vip"
		res, err := tc.Search(r.Context(), f, atoi(v.Get("page")))
		if err != nil {
			log.Printf("turbo fetch: %v", err)
			writeTurboErr(w, err, "turbo.az-dan məlumat alınmadı")
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=120")
		writeJSON(w, http.StatusOK, res)
	})
	// Market valuation: q[make][], q[model][] + year (required) and km.
	mux.HandleFunc("GET /api/turbo/valuation", func(w http.ResponseWriter, r *http.Request) {
		v := r.URL.Query()
		f := turbo.FromValues(v)
		year := atoi(v.Get("year"))
		if len(f.Make) == 0 || len(f.Model) == 0 || year < 1950 || year > 2100 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "marka, model və il seçin"})
			return
		}
		res, err := tc.Valuate(r.Context(), f, year, atoi(v.Get("km")))
		if err != nil {
			log.Printf("turbo valuation: %v", err)
			writeTurboErr(w, err, "turbo.az-dan məlumat alınmadı")
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=300")
		writeJSON(w, http.StatusOK, res)
	})
	mux.HandleFunc("GET /api/turbo/listing/{id}", func(w http.ResponseWriter, r *http.Request) {
		d, err := tc.Listing(r.Context(), r.PathValue("id"))
		if err != nil {
			log.Printf("turbo listing: %v", err)
			writeTurboErr(w, err, "elan turbo.az-dan alınmadı")
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=300")
		writeJSON(w, http.StatusOK, d)
	})
	// Parses a pasted turbo.az URL into a normalized filter + rebuilt URL.
	mux.HandleFunc("GET /api/parse", func(w http.ResponseWriter, r *http.Request) {
		f, err := turbo.Parse(r.URL.Query().Get("url"))
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL oxunmadı"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"filter": f, "query": f.Values().Encode(), "turbo_url": f.URL()})
	})

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		w.Header().Set("Access-Control-Allow-Origin", allowOrigin)
		w.Header().Set("Access-Control-Allow-Methods", "GET, OPTIONS")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		mux.ServeHTTP(w, r)
		log.Printf("%s %s %s", r.Method, r.URL.Path, time.Since(start))
	})
}

func atoi(s string) int { n, _ := strconv.Atoi(s); return n }

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeTurboErr(w http.ResponseWriter, err error, msg string) {
	if errors.Is(err, turbo.ErrDisabled) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "turbo.az-dan yükləmə dayandırılıb"})
		return
	}
	writeJSON(w, http.StatusBadGateway, map[string]string{"error": msg})
}
