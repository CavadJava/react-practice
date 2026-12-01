package alerts

import (
	"context"
	"fmt"
	"html"
	"log/slog"
	"strconv"
	"strings"
	"time"

	"github.com/cavadjava/muherrik/backend/internal/listings"
)

// Poll long-polls getUpdates and handles /start <token>, /list, /stop <id>.
func Poll(ctx context.Context, bot *Bot, store *Store, repo *listings.Repo) {
	var offset int64
	for ctx.Err() == nil {
		ups, err := bot.updates(ctx, offset)
		if err != nil {
			if ctx.Err() == nil {
				slog.Error("alerts: getUpdates", "err", err)
				select {
				case <-time.After(5 * time.Second):
				case <-ctx.Done():
				}
			}
			continue
		}
		for _, u := range ups {
			offset = u.UpdateID + 1
			if u.Message == nil {
				continue
			}
			reply := handle(ctx, store, repo, u.Message.Chat.ID, strings.TrimSpace(u.Message.Text))
			if reply != "" {
				if err := bot.Send(ctx, u.Message.Chat.ID, reply); err == ErrBlocked {
					_ = store.DeactivateChat(ctx, u.Message.Chat.ID)
				}
			}
		}
	}
}

const help = "Komandalar:\n/list – aktiv izləmələr\n/stop &lt;id&gt; – izləməni dayandır\n\nYeni izləmə üçün saytda «🔔 Telegram-da izlə» düyməsini basın."

func handle(ctx context.Context, store *Store, repo *listings.Repo, chat int64, text string) string {
	cmd, arg, _ := strings.Cut(text, " ")
	cmd, _, _ = strings.Cut(cmd, "@")
	arg = strings.TrimSpace(arg)
	switch cmd {
	case "/start":
		if arg == "" {
			return "Salam! 👋\n" + help
		}
		id, err := store.Bind(ctx, arg, chat)
		if err != nil {
			return "Link etibarsızdır və ya artıq istifadə olunub. Saytdan yenidən cəhd edin."
		}
		return fmt.Sprintf("✅ İzləmə aktivdir (№%d). Yeniliklər olduqda xəbər verəcəyik.\n\n%s", id, help)
	case "/list":
		subs, err := store.ByChat(ctx, chat)
		if err != nil {
			return "Xəta baş verdi."
		}
		if len(subs) == 0 {
			return "Aktiv izləmə yoxdur."
		}
		var b strings.Builder
		b.WriteString("Aktiv izləmələr:\n")
		for _, s := range subs {
			if s.Kind == "price" && s.ListingID != nil {
				name := fmt.Sprintf("elan №%d", *s.ListingID)
				if l, err := repo.Get(ctx, *s.ListingID); err == nil {
					name = l.Brand + " " + l.Model
				}
				fmt.Fprintf(&b, "%d. 📉 Qiymət: %s — %s%d\n", s.ID, html.EscapeString(name), SiteURL, *s.ListingID)
			} else {
				fmt.Fprintf(&b, "%d. 🔎 Axtarış: %s\n", s.ID, html.EscapeString(Describe(s.Filters)))
			}
		}
		b.WriteString("\nDayandırmaq: /stop &lt;id&gt;")
		return b.String()
	case "/stop":
		id, err := strconv.ParseInt(arg, 10, 64)
		if err != nil {
			return "İstifadə: /stop &lt;id&gt; (id-ləri /list göstərir)"
		}
		if ok, _ := store.Stop(ctx, chat, id); ok {
			return fmt.Sprintf("⏹ İzləmə №%d dayandırıldı.", id)
		}
		return "Belə aktiv izləmə tapılmadı."
	case "/help":
		return help
	}
	return help
}
