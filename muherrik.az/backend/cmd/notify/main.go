// Command notify runs one Telegram notification pass (same logic as the API's 10-min ticker).
package main

import (
	"context"
	"log/slog"
	"os"

	"github.com/cavadjava/muherrik/backend/internal/alerts"
	"github.com/cavadjava/muherrik/backend/internal/db"
	"github.com/cavadjava/muherrik/backend/internal/listings"
)

func main() {
	ctx := context.Background()
	bot := alerts.NewFromEnv(ctx)
	if bot == nil {
		slog.Error("TELEGRAM_BOT_TOKEN not set")
		os.Exit(1)
	}
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "postgres://localhost:5432/muherrik_dev?sslmode=disable"
	}
	pool, err := db.Connect(ctx, dsn)
	if err != nil {
		slog.Error("db connect", "err", err)
		os.Exit(1)
	}
	defer pool.Close()
	n := &alerts.Notifier{Store: alerts.NewStore(pool), Listings: listings.NewRepo(pool), Bot: bot}
	if err := n.Run(ctx); err != nil {
		slog.Error("notify", "err", err)
		os.Exit(1)
	}
}
