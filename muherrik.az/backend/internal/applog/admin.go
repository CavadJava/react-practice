package applog

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/cavadjava/muherrik/backend/internal/httpx"
)

type Admin struct{ db *pgxpool.Pool }

func NewAdmin(db *pgxpool.Pool) *Admin { return &Admin{db: db} }

type Issue struct {
	Fingerprint string      `json:"fingerprint"`
	Level       string      `json:"level"`
	Msg         string      `json:"msg"`
	Err         *string     `json:"err"`
	Source      *string     `json:"source"`
	Path        *string     `json:"path"`
	Count       int         `json:"count"`
	Count24h    int         `json:"count_24h"`
	FirstAt     time.Time   `json:"first_at"`
	LastAt      time.Time   `json:"last_at"`
	ResolvedAt  *time.Time  `json:"resolved_at"`
	ResolvedBy  *string     `json:"resolved_by"`
	Note        *string     `json:"note"`
	Explain     Explanation `json:"explain"`
}

// GET /api/admin/logs/issues?status=open|resolved|all&level=ERROR|WARN&days=7&q=
func (a *Admin) Issues(w http.ResponseWriter, r *http.Request, _ string) {
	q := r.URL.Query()
	days, _ := strconv.Atoi(q.Get("days"))
	if days <= 0 || days > 30 {
		days = 7
	}
	page, limit, offset := httpx.Paging(r, 20, 100)
	total := 0
	status := q.Get("status")
	if status != "resolved" && status != "all" {
		status = "open"
	}
	level := strings.ToUpper(q.Get("level"))
	search := "%" + strings.TrimSpace(q.Get("q")) + "%"
	sqlText := `
		WITH g AS (
		  SELECT fingerprint, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE at > now() - INTERVAL '24 hours')::int AS n24,
		         MIN(at) AS first_at, MAX(at) AS last_at, MAX(id) AS last_id
		  FROM app_logs WHERE at > now() - make_interval(days => $1) GROUP BY fingerprint)
		SELECT g.fingerprint, l.level, l.msg, l.err, l.source, l.path, g.n, g.n24, g.first_at, g.last_at,
		       i.resolved_at, i.resolved_by, i.note, COUNT(*) OVER()
		FROM g JOIN app_logs l ON l.id = g.last_id
		LEFT JOIN app_log_issues i ON i.fingerprint = g.fingerprint
		WHERE ($2 = '' OR l.level = $2)
		  AND ($3 = 'all' OR ($3 = 'resolved') = (i.resolved_at IS NOT NULL))
		  AND ($4 = '%%' OR l.msg ILIKE $4 OR l.err ILIKE $4 OR l.path ILIKE $4 OR l.source ILIKE $4)
		ORDER BY (i.resolved_at IS NULL) DESC, (l.level = 'ERROR') DESC, g.last_at DESC, g.fingerprint
		LIMIT $5 OFFSET $6`
	args := []any{days, level, status, search, limit, offset}
	rows, err := a.db.Query(r.Context(), sqlText, args...)
	if err != nil {
		fail(w, err)
		return
	}
	items, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Issue, error) {
		var it Issue
		err := row.Scan(&it.Fingerprint, &it.Level, &it.Msg, &it.Err, &it.Source, &it.Path, &it.Count, &it.Count24h,
			&it.FirstAt, &it.LastAt, &it.ResolvedAt, &it.ResolvedBy, &it.Note, &total)
		it.Explain = Explain(it.Level, it.Msg, deref(it.Err), deref(it.Source))
		return it, err
	})
	if err != nil {
		fail(w, err)
		return
	}
	if len(items) == 0 && page > 1 {
		total = httpx.TotalFallback(r.Context(), a.db, sqlText, args...)
	}
	var open, errors24 int
	_ = a.db.QueryRow(r.Context(), `SELECT
		(SELECT COUNT(DISTINCT l.fingerprint)::int FROM app_logs l LEFT JOIN app_log_issues i ON i.fingerprint = l.fingerprint
		  WHERE l.at > now() - make_interval(days => $1) AND i.resolved_at IS NULL),
		(SELECT COUNT(*)::int FROM app_logs WHERE level = 'ERROR' AND at > now() - INTERVAL '24 hours')`, days).Scan(&open, &errors24)
	httpx.JSON(w, http.StatusOK, map[string]any{"items": items, "open": open, "errors_24h": errors24, "days": days,
		"total": total, "page": page, "limit": limit})
}

type Entry struct {
	ID     int64           `json:"id"`
	At     time.Time       `json:"at"`
	Level  string          `json:"level"`
	Msg    string          `json:"msg"`
	Err    *string         `json:"err"`
	Attrs  json.RawMessage `json:"attrs"`
	Source *string         `json:"source"`
	Method *string         `json:"method"`
	Path   *string         `json:"path"`
}

// GET /api/admin/logs?fingerprint=…  — occurrences of one problem (last 100)
func (a *Admin) Entries(w http.ResponseWriter, r *http.Request, _ string) {
	fp := r.URL.Query().Get("fingerprint")
	page, limit, offset := httpx.Paging(r, 20, 100)
	total := 0
	sqlText := `SELECT id, at, level, msg, err, COALESCE(attrs, '{}'::jsonb), source, method, path, COUNT(*) OVER()
		FROM app_logs WHERE ($1 = '' OR fingerprint = $1) ORDER BY id DESC LIMIT $2 OFFSET $3`
	args := []any{fp, limit, offset}
	rows, err := a.db.Query(r.Context(), sqlText, args...)
	if err != nil {
		fail(w, err)
		return
	}
	items, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Entry, error) {
		var e Entry
		return e, row.Scan(&e.ID, &e.At, &e.Level, &e.Msg, &e.Err, &e.Attrs, &e.Source, &e.Method, &e.Path, &total)
	})
	if err != nil {
		fail(w, err)
		return
	}
	if len(items) == 0 && page > 1 {
		total = httpx.TotalFallback(r.Context(), a.db, sqlText, args...)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": items, "total": total, "page": page, "limit": limit})
}

// POST /api/admin/logs/issues/{fp}/resolve {"resolved":true,"note":"…"}
func (a *Admin) Resolve(w http.ResponseWriter, r *http.Request, admin string) {
	fp := r.PathValue("fp")
	var in struct {
		Resolved bool   `json:"resolved"`
		Note     string `json:"note"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<10)).Decode(&in)
	var err error
	if in.Resolved {
		_, err = a.db.Exec(r.Context(), `INSERT INTO app_log_issues (fingerprint, resolved_at, resolved_by, note) VALUES ($1, now(), $2, NULLIF($3, ''))
			ON CONFLICT (fingerprint) DO UPDATE SET resolved_at = now(), resolved_by = EXCLUDED.resolved_by, note = COALESCE(EXCLUDED.note, app_log_issues.note)`,
			fp, admin, strings.TrimSpace(in.Note))
	} else {
		_, err = a.db.Exec(r.Context(), `UPDATE app_log_issues SET resolved_at = NULL WHERE fingerprint = $1`, fp)
	}
	if err != nil {
		fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func fail(w http.ResponseWriter, err error) {
	slog.Error("applog admin", "err", err)
	httpx.Error(w, http.StatusInternalServerError, "server error")
}
