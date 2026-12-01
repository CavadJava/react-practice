package alerts

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/cavadjava/muherrik/backend/internal/listings"
	"github.com/jackc/pgx/v5/pgxpool"
)

// NewFromEnv builds the bot from TELEGRAM_BOT_TOKEN (+ optional TELEGRAM_BOT_USERNAME). Returns nil if unset.
func NewFromEnv(ctx context.Context) *Bot {
	tok := os.Getenv("TELEGRAM_BOT_TOKEN")
	if tok == "" {
		return nil
	}
	b := NewBot(tok, strings.TrimPrefix(os.Getenv("TELEGRAM_BOT_USERNAME"), "@"))
	if b.Username == "" {
		c, cancel := context.WithTimeout(ctx, 10*time.Second)
		defer cancel()
		u, err := b.Me(c)
		if err != nil {
			slog.Error("alerts: getMe failed, telegram disabled", "err", err)
			return nil
		}
		b.Username = u
	}
	return b
}

// Mount registers HTTP routes and, when the bot is configured, starts the poller and the 10-min notifier.
func Mount(ctx context.Context, mux *http.ServeMux, pool *pgxpool.Pool, repo *listings.Repo) {
	bot := NewFromEnv(ctx)
	store := NewStore(pool)
	(&Handler{Store: store, Listings: repo, Bot: bot}).Register(mux)
	if bot == nil {
		slog.Info("alerts: TELEGRAM_BOT_TOKEN not set, telegram disabled")
		return
	}
	slog.Info("alerts: telegram enabled", "bot", bot.Username)
	go Poll(ctx, bot, store, repo)
	go (&Notifier{Store: store, Listings: repo, Bot: bot}).Loop(ctx, 10*time.Minute)
}
