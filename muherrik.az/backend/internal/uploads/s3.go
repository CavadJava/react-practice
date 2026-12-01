package uploads

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/s3"

	"github.com/cavadjava/muherrik/backend/internal/httpx"
)

// S3 issues short-lived presigned POST policies so the browser uploads photos
// straight to S3 — the bytes never pass through this server.
//
// The policy pins: exact object key, exact Content-Type, size 1 B..8 MB, 5 min expiry.
// Bucket names containing dots (autopulse.teslahubs) break virtual-host TLS, so path-style URLs are used.
type S3 struct {
	client     *s3.Client
	presign    *s3.PresignClient
	bucket     string
	prefix     string // e.g. "masinbaz.az/"
	region     string
	PublicBase string // e.g. https://s3.eu-north-1.amazonaws.com/autopulse.teslahubs  (or a CDN domain)
}

type S3Config struct {
	Bucket, Prefix, Region, PublicBase string
}

// NewS3 returns nil (feature off) when Bucket is empty.
// Credentials come from the standard AWS chain: env vars, ~/.aws, or the instance/task role.
func NewS3(ctx context.Context, c S3Config) (*S3, error) {
	if c.Bucket == "" {
		return nil, nil
	}
	cfg, err := config.LoadDefaultConfig(ctx, config.WithRegion(c.Region))
	if err != nil {
		return nil, err
	}
	if _, err := cfg.Credentials.Retrieve(ctx); err != nil {
		return nil, fmt.Errorf("aws credentials: %w", err)
	}
	client := s3.NewFromConfig(cfg, func(o *s3.Options) { o.UsePathStyle = true })
	if c.PublicBase == "" {
		c.PublicBase = fmt.Sprintf("https://s3.%s.amazonaws.com/%s", c.Region, c.Bucket)
	}
	prefix := strings.Trim(c.Prefix, "/")
	if prefix != "" {
		prefix += "/"
	}
	return &S3{client: client, presign: s3.NewPresignClient(client), bucket: c.Bucket, prefix: prefix, region: c.Region,
		PublicBase: strings.TrimRight(c.PublicBase, "/")}, nil
}

func (s *S3) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/uploads/presign", s.presignHandler)
}

// IsOwnURL reports whether u is a photo URL this service issued.
func (s *S3) IsOwnURL(u string) bool {
	rest, ok := strings.CutPrefix(u, s.PublicBase+"/"+s.prefix+"listings/")
	return ok && s3KeyRe.MatchString(rest)
}

func (s *S3) presignHandler(w http.ResponseWriter, r *http.Request) {
	if !uploadAllowed(w, r) {
		return
	}
	var in struct {
		ContentType string `json:"content_type"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid JSON")
		return
	}
	ext, ok := exts[in.ContentType]
	if !ok {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "validation", "fields": map[string]string{"file": "yalnız JPEG, PNG və ya WebP şəkil yükləmək olar"}})
		return
	}
	key, err := s.newKey(ext)
	if err != nil {
		s.fail(w, err)
		return
	}

	req, err := s.presign.PresignPostObject(r.Context(), &s3.PutObjectInput{
		Bucket:       aws.String(s.bucket),
		Key:          aws.String(key),
		ContentType:  aws.String(in.ContentType),
		CacheControl: aws.String("public, max-age=31536000, immutable"),
	}, func(o *s3.PresignPostOptions) {
		o.Expires = 5 * time.Minute
		o.Conditions = []any{
			[]any{"content-length-range", 1, maxSize},
			map[string]string{"Content-Type": in.ContentType},
			map[string]string{"Cache-Control": "public, max-age=31536000, immutable"},
		}
	})
	if err != nil {
		s.fail(w, err)
		return
	}
	fields := req.Values
	fields["Content-Type"] = in.ContentType
	fields["Cache-Control"] = "public, max-age=31536000, immutable"
	httpx.JSON(w, http.StatusOK, map[string]any{
		"url":        req.URL,
		"fields":     fields,
		"public_url": s.PublicBase + "/" + key,
		"max_size":   maxSize,
	})
}

// newKey returns a fresh object key under <prefix>listings/YYYY/MM/.
func (s *S3) newKey(ext string) (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return fmt.Sprintf("%slistings/%s/%s.%s", s.prefix, time.Now().UTC().Format("2006/01"), hex.EncodeToString(b), ext), nil
}

// Put uploads server-side (no browser CORS needed) and returns the public URL.
func (s *S3) Put(ctx context.Context, body io.ReadSeeker, size int64, contentType, ext string) (string, error) {
	key, err := s.newKey(ext)
	if err != nil {
		return "", err
	}
	_, err = s.client.PutObject(ctx, &s3.PutObjectInput{
		Bucket:        aws.String(s.bucket),
		Key:           aws.String(key),
		Body:          body,
		ContentLength: aws.Int64(size),
		ContentType:   aws.String(contentType),
		CacheControl:  aws.String("public, max-age=31536000, immutable"),
	})
	if err != nil {
		return "", err
	}
	return s.PublicBase + "/" + key, nil
}

// DeleteURLs removes objects for photo URLs this service issued; other URLs are ignored.
// Best effort: returns how many were deleted and the first error.
func (s *S3) DeleteURLs(ctx context.Context, urls []string) (int, error) {
	n := 0
	var first error
	for _, u := range urls {
		if !s.IsOwnURL(u) {
			continue
		}
		key := strings.TrimPrefix(u, s.PublicBase+"/")
		if _, err := s.client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: aws.String(s.bucket), Key: aws.String(key)}); err != nil {
			if first == nil {
				first = err
			}
			continue
		}
		n++
	}
	return n, first
}

func (s *S3) fail(w http.ResponseWriter, err error) {
	slog.Error("s3 presign", "err", err)
	httpx.Error(w, http.StatusInternalServerError, "server error")
}
