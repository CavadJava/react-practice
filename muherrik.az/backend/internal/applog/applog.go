// Package applog: persists WARN/ERROR log records to app_logs so the admin "🧯 Loglar" page can show
// what went wrong, grouped by problem (fingerprint), with a plain-language cause and fix (explain.go).
//
// It wraps the existing slog handler: console output is unchanged. Writes are async and batched;
// when the buffer is full records are dropped (logging must never slow down or break requests).
package applog

import (
	"context"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"regexp"
	"runtime"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type record struct {
	at                       time.Time
	level, msg, err, src, fp string
	method, path             string
	attrs                    map[string]any
}

type Handler struct {
	inner slog.Handler
	ch    chan record
	attrs []slog.Attr // from WithAttrs
	group string
}

var std *Handler

// Install wraps slog's default handler and starts the DB writer. Returns the handler (for tests).
func Install(ctx context.Context, db *pgxpool.Pool) *Handler {
	// NOTE: must NOT wrap slog.Default().Handler() — that handler writes through the log package, which
	// SetDefault redirects back into slog → deadlock on the first record. Use an independent stderr handler.
	inner := slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{AddSource: false})
	h := &Handler{inner: inner, ch: make(chan record, 2048)}
	std = h
	slog.SetDefault(slog.New(h))
	go h.writer(ctx, db)
	go retention(ctx, db)
	return h
}

func (h *Handler) Enabled(ctx context.Context, l slog.Level) bool { return h.inner.Enabled(ctx, l) }

func (h *Handler) WithAttrs(as []slog.Attr) slog.Handler {
	return &Handler{inner: h.inner.WithAttrs(as), ch: h.ch, attrs: append(append([]slog.Attr{}, h.attrs...), as...), group: h.group}
}

func (h *Handler) WithGroup(name string) slog.Handler {
	return &Handler{inner: h.inner.WithGroup(name), ch: h.ch, attrs: h.attrs, group: name}
}

func (h *Handler) Handle(ctx context.Context, r slog.Record) error {
	err := h.inner.Handle(ctx, r)
	if r.Level < slog.LevelWarn {
		return err
	}
	rec := record{at: r.Time, level: r.Level.String(), msg: r.Message, attrs: map[string]any{}}
	add := func(a slog.Attr) bool {
		v := a.Value.Resolve()
		switch a.Key {
		case "err", "error":
			rec.err = v.String()
		case "method":
			rec.method = v.String()
		case "path":
			rec.path = v.String()
		default:
			rec.attrs[a.Key] = v.Any()
			if e, ok := v.Any().(error); ok {
				rec.attrs[a.Key] = e.Error()
			}
		}
		return true
	}
	for _, a := range h.attrs {
		add(a)
	}
	r.Attrs(add)
	if r.PC != 0 {
		fs := runtime.CallersFrames([]uintptr{r.PC})
		f, _ := fs.Next()
		file := f.File
		if i := strings.Index(file, "/internal/"); i >= 0 {
			file = file[i+1:]
		} else if i := strings.Index(file, "/cmd/"); i >= 0 {
			file = file[i+1:]
		}
		rec.src = fmt.Sprintf("%s:%d", file, f.Line)
	}
	rec.fp = Fingerprint(rec.msg, rec.err, rec.src)
	select {
	case h.ch <- rec:
	default: // buffer full → drop; never block the request
	}
	return err
}

var (
	reNum   = regexp.MustCompile(`\b\d+\b`)
	reQuote = regexp.MustCompile(`"[^"]*"|'[^']*'`)
	reHex   = regexp.MustCompile(`\b[0-9a-f]{8,}\b`)
)

// Fingerprint groups "the same problem": numbers, ids and quoted values are ignored.
func Fingerprint(msg, err, src string) string {
	norm := func(s string) string {
		s = reQuote.ReplaceAllString(s, "?")
		s = reHex.ReplaceAllString(s, "#")
		return reNum.ReplaceAllString(s, "#")
	}
	// the source line is part of the identity, but not its exact number (code moves on edits)
	file := src
	if i := strings.LastIndex(src, ":"); i > 0 {
		file = src[:i]
	}
	sum := sha1.Sum([]byte(norm(msg) + "|" + norm(err) + "|" + file))
	return hex.EncodeToString(sum[:8])
}

func (h *Handler) writer(ctx context.Context, db *pgxpool.Pool) {
	batch := make([]record, 0, 64)
	tick := time.NewTicker(2 * time.Second)
	defer tick.Stop()
	flush := func() {
		if len(batch) == 0 {
			return
		}
		c, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		for _, r := range batch {
			attrs, _ := json.Marshal(r.attrs)
			_, err := db.Exec(c, `INSERT INTO app_logs (at, level, msg, err, attrs, source, method, path, fingerprint)
				VALUES ($1, $2, $3, NULLIF($4, ''), $5, NULLIF($6, ''), NULLIF($7, ''), NULLIF($8, ''), $9)`,
				r.at, r.level, r.msg, r.err, attrs, r.src, r.method, r.path, r.fp)
			if err != nil {
				// report via the INNER handler only — logging through slog would loop back here
				_ = h.inner.Handle(c, slog.NewRecord(time.Now(), slog.LevelWarn, "applog: write failed: "+err.Error(), 0))
				break
			}
			// a resolved problem that happens again is re-opened
			_, _ = db.Exec(c, `UPDATE app_log_issues SET resolved_at = NULL WHERE fingerprint = $1 AND resolved_at IS NOT NULL AND resolved_at < $2`, r.fp, r.at)
		}
		batch = batch[:0]
	}
	for {
		select {
		case r := <-h.ch:
			batch = append(batch, r)
			if len(batch) >= 64 {
				flush()
			}
		case <-tick.C:
			flush()
		case <-ctx.Done():
			flush()
			return
		}
	}
}

// retention: keep 30 days
func retention(ctx context.Context, db *pgxpool.Pool) {
	t := time.NewTicker(6 * time.Hour)
	defer t.Stop()
	for {
		_, _ = db.Exec(ctx, `DELETE FROM app_logs WHERE at < now() - INTERVAL '30 days'`)
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}
