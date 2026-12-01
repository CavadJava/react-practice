package httpx

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/jackc/pgx/v5"
	"log/slog"
	"net/http"
	"runtime/debug"
	"strconv"
	"strings"
	"time"
)

func JSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func Error(w http.ResponseWriter, status int, msg string) {
	JSON(w, status, map[string]string{"error": msg})
}

// CORS allows the Vite dev server (or any configured origin) to call the API.
func CORS(origin string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (s *statusRecorder) WriteHeader(c int) { s.status = c; s.ResponseWriter.WriteHeader(c) }

func Logger(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: 200}
		defer func() {
			// a panic in a handler: log it with the stack (→ admin 🧯 Loglar) and answer 500 instead of dropping the connection
			if p := recover(); p != nil {
				if p == http.ErrAbortHandler {
					panic(p)
				}
				stack := string(debug.Stack())
				slog.Error(fmt.Sprintf("panic: %v", p), "method", r.Method, "path", r.URL.Path, "stack", trimStack(stack))
				if rec.status == 200 {
					Error(rec, http.StatusInternalServerError, "server error")
				}
			}
		}()
		next.ServeHTTP(rec, r)
		if rec.status >= 500 {
			slog.Error("http 5xx", "method", r.Method, "path", r.URL.Path, "status", rec.status, "dur", time.Since(start).String())
			return
		}
		slog.Info("http", "method", r.Method, "path", r.URL.Path, "status", rec.status, "dur", time.Since(start).String())
	})
}

// trimStack keeps the frames from our own code (they show where the panic happened).
func trimStack(s string) string {
	lines := strings.Split(s, "\n")
	out := []string{}
	for i, l := range lines {
		if strings.Contains(l, "/internal/") || strings.Contains(l, "/cmd/") {
			if i > 0 && !strings.HasPrefix(lines[i-1], "\t") {
				out = append(out, strings.TrimSpace(lines[i-1]))
			}
			out = append(out, strings.TrimSpace(l))
		}
	}
	if len(out) == 0 {
		return s
	}
	return strings.Join(out, "\n")
}

// Paging reads ?page=&limit= (limit clamped to [1, max], default def) → page, limit, offset.
func Paging(r *http.Request, def, max int) (page, limit, offset int) {
	page, _ = strconv.Atoi(r.URL.Query().Get("page"))
	if page < 1 {
		page = 1
	}
	limit, _ = strconv.Atoi(r.URL.Query().Get("limit"))
	if limit < 1 {
		limit = def
	}
	if limit > max {
		limit = max
	}
	return page, limit, (page - 1) * limit
}

// TotalFallback recovers the total row count for an out-of-range page. `COUNT(*) OVER()` rides on the
// returned rows, so a page past the end carries no total (clients saw 0 and lost their pager). Re-run the
// same query for its first row only. The query must end with "... LIMIT $n OFFSET $m" (the last two args
// are limit and offset) and the window count must be its last column.
func TotalFallback(ctx context.Context, db interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}, query string, args ...any) int {
	if len(args) < 2 {
		return 0
	}
	a := append([]any{}, args...)
	a[len(a)-2], a[len(a)-1] = 1, 0
	rows, err := db.Query(ctx, query, a...)
	if err != nil {
		return 0
	}
	defer rows.Close()
	if rows.Next() {
		if vals, err := rows.Values(); err == nil && len(vals) > 0 {
			if n, ok := vals[len(vals)-1].(int64); ok {
				return int(n)
			}
		}
	}
	return 0
}
