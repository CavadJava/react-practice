// Package uploads stores listing photos on local disk and serves them back.
package uploads

import (
	"crypto/rand"
	"encoding/hex"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"time"

	"github.com/cavadjava/muherrik/backend/internal/auth"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/limits"
)

const maxSize = 8 << 20 // 8 MB

var (
	exts    = map[string]string{"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
	nameRe  = regexp.MustCompile(`^[a-f0-9]{32}\.(jpg|png|webp)$`)
	s3KeyRe = regexp.MustCompile(`^\d{4}/\d{2}/[a-f0-9]{32}\.(jpg|png|webp)$`)
)

type Handler struct {
	dir string
	S3  *S3 // when set, uploads go to S3 (server-side) instead of local disk
}

func NewHandler(dir string) *Handler {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		slog.Error("uploads dir", "dir", dir, "err", err)
	}
	return &Handler{dir: dir}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/uploads", h.upload)
	mux.HandleFunc("GET /api/uploads/{name}", h.serve)
}

// uploadAllowed: per-user photos-per-hour quota (users only; guests are stopped by the login gate).
func uploadAllowed(w http.ResponseWriter, r *http.Request) bool {
	u := auth.FromContext(r.Context())
	if u == nil {
		return true
	}
	m := limits.For(r.Context(), u.ID, limits.UploadPerHour)
	if limits.Allow(u.ID, limits.UploadPerHour, m, time.Hour) {
		return true
	}
	limits.Refuse(w, r, u.ID, limits.UploadPerHour, m, "Saatda ən çox "+strconv.Itoa(m)+" şəkil yükləmək olar. Bir az sonra yenidən cəhd edin.")
	return false
}

// Upload is the same upload, exported so the admin panel can mount it behind its own auth (banner images).
func (h *Handler) Upload(w http.ResponseWriter, r *http.Request) { h.upload(w, r) }

func (h *Handler) upload(w http.ResponseWriter, r *http.Request) {
	if !uploadAllowed(w, r) {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxSize+1<<20)
	f, _, err := r.FormFile("file")
	if err != nil {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "validation", "fields": map[string]string{"file": "fayl tapılmadı və ya 8 MB-dan böyükdür"}})
		return
	}
	defer f.Close()

	head := make([]byte, 512)
	n, _ := io.ReadFull(f, head)
	ext, ok := exts[http.DetectContentType(head[:n])]
	if !ok {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "validation", "fields": map[string]string{"file": "yalnız JPEG, PNG və ya WebP şəkil yükləmək olar"}})
		return
	}
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		h.fail(w, err)
		return
	}

	if h.S3 != nil {
		size, err := f.Seek(0, io.SeekEnd)
		if err == nil {
			_, err = f.Seek(0, io.SeekStart)
		}
		if err != nil {
			h.fail(w, err)
			return
		}
		if size > maxSize {
			httpx.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "validation", "fields": map[string]string{"file": "şəkil 8 MB-dan böyük olmamalıdır"}})
			return
		}
		url, err := h.S3.Put(r.Context(), f, size, mimeOf(ext), ext)
		if err != nil {
			h.fail(w, err)
			return
		}
		httpx.JSON(w, http.StatusCreated, map[string]string{"url": url})
		return
	}

	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		h.fail(w, err)
		return
	}
	name := hex.EncodeToString(b) + "." + ext
	path := filepath.Join(h.dir, name)
	out, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		h.fail(w, err)
		return
	}
	written, err := io.Copy(out, io.LimitReader(f, maxSize+1))
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err != nil || written > maxSize {
		_ = os.Remove(path)
		if err != nil {
			h.fail(w, err)
			return
		}
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "validation", "fields": map[string]string{"file": "şəkil 8 MB-dan böyük olmamalıdır"}})
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]string{"url": "/api/uploads/" + name})
}

func (h *Handler) serve(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	if !nameRe.MatchString(name) { // also rules out "..", "/" and other traversal tricks
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeFile(w, r, filepath.Join(h.dir, name))
}

func mimeOf(ext string) string {
	for m, e := range exts {
		if e == ext {
			return m
		}
	}
	return "application/octet-stream"
}

func (h *Handler) fail(w http.ResponseWriter, err error) {
	slog.Error("uploads", "err", err)
	httpx.Error(w, http.StatusInternalServerError, "server error")
}
