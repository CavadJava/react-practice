package alerts

import (
	"context"
	"errors"
	"fmt"
	"html"
	"log/slog"
	"strconv"
	"strings"
	"time"

	"github.com/cavadjava/muherrik/backend/internal/listings"
)

const SiteURL = "https://muherrik.myteslahubs.com/elan/"

type Notifier struct {
	Store    *Store
	Listings *listings.Repo
	Bot      *Bot
}

// FilterFromMap builds a listings.Filter from saved JSON filters (same keys as the /api/listings query).
func FilterFromMap(m map[string]any) listings.Filter {
	str := func(k string) string {
		switch v := m[k].(type) {
		case string:
			return strings.TrimSpace(v)
		case float64:
			return strconv.FormatFloat(v, 'f', -1, 64)
		case bool:
			if v {
				return "1"
			}
		}
		return ""
	}
	i := func(k string) int { n, _ := strconv.Atoi(str(k)); return n }
	fl := func(k string) float64 { n, _ := strconv.ParseFloat(str(k), 64); return n }
	f := listings.Filter{
		Q: str("q"), BrandID: i("brand_id"), ModelID: i("model_id"),
		Brand: str("brand"), Model: str("model"), City: str("city"),
		Body: str("body"), Fuel: str("fuel"), Gearbox: str("gearbox"),
		PriceMin: fl("price_min"), PriceMax: fl("price_max"),
		YearMin: i("year_min"), YearMax: i("year_max"), KmMax: i("km_max"),
		Credit: str("credit") == "1", Barter: str("barter") == "1",
		Sort: "date", Page: 1, Limit: 50,
	}
	if v := str("is_new"); v == "1" || v == "0" {
		b := v == "1"
		f.IsNew = &b
	}
	return f
}

// Describe renders a short human summary of saved filters.
func Describe(m map[string]any) string {
	var parts []string
	for _, k := range []string{"q", "brand", "model", "city", "body", "fuel", "gearbox"} {
		if v, ok := m[k].(string); ok && v != "" {
			parts = append(parts, v)
		}
	}
	f := FilterFromMap(m)
	if f.PriceMin > 0 || f.PriceMax > 0 {
		parts = append(parts, fmt.Sprintf("qiymət %g–%g", f.PriceMin, f.PriceMax))
	}
	if f.YearMin > 0 || f.YearMax > 0 {
		parts = append(parts, fmt.Sprintf("il %d–%d", f.YearMin, f.YearMax))
	}
	if len(parts) == 0 {
		return "bütün elanlar"
	}
	return strings.Join(parts, ", ")
}

func line(l listings.Listing) string {
	return fmt.Sprintf("<b>%s %s</b>, %d · %s ₼\n%s%d",
		html.EscapeString(l.Brand), html.EscapeString(l.Model), l.Year, fmtAZN(l.PriceAZN), SiteURL, l.ID)
}

func fmtAZN(v float64) string { return strconv.FormatFloat(v, 'f', 0, 64) }

// Run performs one notification pass over all active subscriptions.
func (n *Notifier) Run(ctx context.Context) error {
	subs, err := n.Store.Active(ctx)
	if err != nil {
		return err
	}
	sent := 0
	for _, s := range subs {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		var err error
		switch s.Kind {
		case "search":
			err = n.search(ctx, s, &sent)
		case "price":
			err = n.price(ctx, s, &sent)
		}
		if errors.Is(err, ErrBlocked) {
			slog.Info("alerts: chat blocked bot, deactivating", "chat", s.ChatID)
			_ = n.Store.DeactivateChat(ctx, s.ChatID)
		} else if err != nil {
			slog.Error("alerts: sub", "id", s.ID, "err", err)
		}
	}
	slog.Info("alerts: pass done", "subs", len(subs), "sent", sent)
	return nil
}

func (n *Notifier) search(ctx context.Context, s Sub, sent *int) error {
	now := time.Now()
	page, err := n.Listings.List(ctx, FilterFromMap(s.Filters))
	if err != nil {
		return err
	}
	var fresh []listings.Listing
	for _, l := range page.Items { // sorted newest first
		if l.CreatedAt.After(s.LastNotifiedAt) {
			fresh = append(fresh, l)
		}
	}
	if len(fresh) == 0 {
		return n.Store.MarkNotified(ctx, s.ID, now, nil)
	}
	if len(fresh) > 10 {
		fresh = fresh[:10]
	}
	var b strings.Builder
	fmt.Fprintf(&b, "🔔 Yeni elanlar (%s):\n\n", html.EscapeString(Describe(s.Filters)))
	for _, l := range fresh {
		b.WriteString(line(l) + "\n\n")
	}
	fmt.Fprintf(&b, "Dayandırmaq: /stop %d", s.ID)
	if err := n.Bot.Send(ctx, s.ChatID, b.String()); err != nil {
		return err
	}
	*sent++
	return n.Store.MarkNotified(ctx, s.ID, now, nil)
}

func (n *Notifier) price(ctx context.Context, s Sub, sent *int) error {
	if s.ListingID == nil {
		return nil
	}
	l, err := n.Listings.Get(ctx, *s.ListingID)
	if err != nil {
		return err
	}
	if s.LastPriceAZN == nil || l.PriceAZN <= 0 {
		p := l.PriceAZN
		return n.Store.MarkNotified(ctx, s.ID, s.LastNotifiedAt, &p)
	}
	if l.PriceAZN >= *s.LastPriceAZN {
		if l.PriceAZN > *s.LastPriceAZN { // track rises so the next drop compares against the current price
			p := l.PriceAZN
			return n.Store.MarkNotified(ctx, s.ID, s.LastNotifiedAt, &p)
		}
		return nil
	}
	msg := fmt.Sprintf("📉 Qiymət düşdü!\n<b>%s %s</b>, %d\n%s ₼ → <b>%s ₼</b>\n%s%d\n\nDayandırmaq: /stop %d",
		html.EscapeString(l.Brand), html.EscapeString(l.Model), l.Year,
		fmtAZN(*s.LastPriceAZN), fmtAZN(l.PriceAZN), SiteURL, l.ID, s.ID)
	if err := n.Bot.Send(ctx, s.ChatID, msg); err != nil {
		return err
	}
	*sent++
	p := l.PriceAZN
	return n.Store.MarkNotified(ctx, s.ID, time.Now(), &p)
}

// Loop runs Run every interval until ctx is cancelled.
func (n *Notifier) Loop(ctx context.Context, every time.Duration) {
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			if err := n.Run(ctx); err != nil && ctx.Err() == nil {
				slog.Error("alerts: run", "err", err)
			}
		}
	}
}
