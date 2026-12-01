package main

import (
	"log"
	"net/http"
	"os"
	"time"
)

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func cors(origin string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(204)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func logging(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		log.Printf("%s %s %s", r.Method, r.URL.Path, time.Since(start))
	})
}

func main() {
	addr := env("ADDR", ":8090") // 8080 is taken by a local Oracle container
	dbPath := env("DB_PATH", "jira.db")
	origin := env("CORS_ORIGIN", "http://localhost:5180")

	db, err := openDB(dbPath)
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()

	api := &API{db: db}
	mux := api.routes()

	// Serve built frontend (../dist) if present, for single-binary deploys.
	if dist := env("STATIC_DIR", "../dist"); dist != "" {
		if _, err := os.Stat(dist); err == nil {
			mux.Handle("/", http.FileServer(http.Dir(dist)))
		}
	}

	log.Printf("jira backend listening on %s (db=%s)", addr, dbPath)
	log.Fatal(http.ListenAndServe(addr, logging(cors(origin, mux))))
}
