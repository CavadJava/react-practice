package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/admin"
	"github.com/cavadjava/muherrik/backend/internal/alerts"
	"github.com/cavadjava/muherrik/backend/internal/applog"
	"github.com/cavadjava/muherrik/backend/internal/auth"
	"github.com/cavadjava/muherrik/backend/internal/banners"
	"github.com/cavadjava/muherrik/backend/internal/chat"
	"github.com/cavadjava/muherrik/backend/internal/credit"
	"github.com/cavadjava/muherrik/backend/internal/db"
	"github.com/cavadjava/muherrik/backend/internal/design"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/layout"
	"github.com/cavadjava/muherrik/backend/internal/limits"
	"github.com/cavadjava/muherrik/backend/internal/listings"
	"github.com/cavadjava/muherrik/backend/internal/notify"
	"github.com/cavadjava/muherrik/backend/internal/rewards"
	"github.com/cavadjava/muherrik/backend/internal/settings"
	"github.com/cavadjava/muherrik/backend/internal/uploads"
	"github.com/cavadjava/muherrik/backend/internal/valuation"
	"github.com/cavadjava/muherrik/backend/internal/vin"
)

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.Connect(ctx, env("DATABASE_URL", "postgres://localhost:5432/muherrik_dev?sslmode=disable"))
	if err != nil {
		slog.Error("db connect", "err", err)
		os.Exit(1)
	}
	defer pool.Close()
	applog.Install(ctx, pool) // WARN/ERROR → app_logs (admin 🧯 Loglar)
	activity.Init(pool)       // audit trail for the admin "Jurnal"
	limits.Init(pool)         // per-user anti-fraud quotas
	notify.Init(pool)         // in-app notifications
	rewards.Init(pool)        // bonus points (VIP without payments)
	go rewards.ExpireLoop(ctx)
	if env("LISTING_EXPIRY", "1") != "0" { // 1 month after approval → status 'expired' + owner notified
		go listings.ExpireLoop(ctx, pool)
	}
	slog.Info("listing expiry", "enabled", env("LISTING_EXPIRY", "1") != "0")

	listings.HideImported = env("HIDE_IMPORTED", "1") != "0"
	slog.Info("turbo.az imports", "hidden", listings.HideImported)

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		if err := pool.Ping(r.Context()); err != nil {
			httpx.Error(w, http.StatusServiceUnavailable, "db down")
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	listings.NewHandler(listings.NewRepo(pool)).Register(mux)
	valuation.New(pool).Register(mux)
	upl := uploads.NewHandler(env("UPLOAD_DIR", "./uploads")) // local disk unless S3 configured
	upl.Register(mux)
	s3up, err := uploads.NewS3(ctx, uploads.S3Config{
		Bucket:     env("S3_BUCKET", ""), // autopulse.teslahubs
		Prefix:     env("S3_PREFIX", "masinbaz.az/"),
		Region:     env("AWS_REGION", "eu-north-1"),
		PublicBase: env("S3_PUBLIC_BASE", ""), // optional CDN domain
	})
	if err != nil {
		slog.Error("s3 init", "err", err)
		os.Exit(1)
	}
	if s3up != nil {
		s3up.Register(mux)
		upl.S3 = s3up // POST /api/uploads → server-side PutObject (works without bucket CORS)
		listings.ExtraImageOK = s3up.IsOwnURL
		slog.Info("photo uploads → S3", "base", s3up.PublicBase)
	}
	if adm := admin.New(pool, listings.NewRepo(pool), os.Getenv("ADMIN_USERNAME"), os.Getenv("ADMIN_PASSWORD")); adm != nil {
		if s3up != nil {
			adm.DeleteFiles = s3up.DeleteURLs
			listings.DeleteFiles = s3up.DeleteURLs
		}
		adm.Upload = upl.Upload // banner images (same storage as listing photos)
		adm.Register(mux)
		slog.Info("admin moderation enabled", "user", os.Getenv("ADMIN_USERNAME"))
	}
	alerts.Mount(ctx, mux, pool, listings.NewRepo(pool)) // Telegram; no-op unless TELEGRAM_BOT_TOKEN set

	auth.ServiceUser, auth.ServicePassword = os.Getenv("IDENTITY_SERVICE_USER"), os.Getenv("IDENTITY_SERVICE_PASSWORD") // auto-subscribe on first login
	// Accounts: platform-identity-service (identity.myteslahubs.com), product "masinbaz.az"
	authH := auth.New(pool, auth.NewIdentity(
		env("IDENTITY_URL", "https://identity.myteslahubs.com/api/v1"),
		env("IDENTITY_PRODUCT_ID", "9e4c6215-9ea7-4f7f-9147-f608769d43e2")))
	authH.Register(mux)
	listings.NewHandler(listings.NewRepo(pool)).RegisterMine(mux, authH.Require) // "Mənim elanlarım"
	rewards.New(pool).Register(mux, authH.Require)
	limits.New(pool).RegisterUser(mux, authH.Require)
	credit.New(pool).Register(mux, authH.Require) // kredit kalkulyatoru + sorğular
	notify.New(pool).Register(mux, authH.Require)
	mux.HandleFunc("GET /api/vin/{vin}", vin.New().Decode) // multi-source VIN decode (WMI + NHTSA [+ vindecoder.eu])
	mux.HandleFunc("GET /api/layout", layout.New(pool).Public)
	mux.HandleFunc("GET /api/blocks", design.New(pool).PublicBlocks) // topbar + /elanlar containers (design workflow)     // admin-tuned site dimensions → CSS variables
	banners.New(pool).Register(mux)                                  // public: active banners, view beacon, click redirect
	mux.HandleFunc("GET /api/settings", settings.New(pool).Public)   // admin switches (share buttons …)
	chat.New(pool).Register(mux, authH.Require)
	go chat.UnbanLoop(ctx, pool) // lifts timed chat bans when they expire                    // buyer ↔ seller messages
	var handler http.Handler = mux
	if env("REQUIRE_LOGIN", "1") != "0" {
		handler = authH.Gate(mux, "POST /api/listings", "POST /api/uploads", "POST /api/uploads/presign")
	}
	slog.Info("auth", "require_login", env("REQUIRE_LOGIN", "1") != "0")

	srv := &http.Server{
		Addr:              ":" + env("PORT", "8091"),
		Handler:           httpx.Logger(httpx.CORS(env("CORS_ORIGIN", "http://localhost:5173"), handler)),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       60 * time.Second, // photo uploads on slow mobile links
		WriteTimeout:      15 * time.Second,
	}
	go func() {
		slog.Info("listening", "addr", srv.Addr)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("server", "err", err)
			stop()
		}
	}()
	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
	slog.Info("stopped")
}
