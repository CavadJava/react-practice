// Package alerts implements saved-search notifications over Telegram.
//
// Flow: the site POSTs a search (query text + per-source params) → we store a
// pending subscription with a random token and return a t.me/<bot>?start=<token>
// link. When the user presses Start, the bot binds the subscription to the
// chat, records the current results as "seen", and from then on a checker runs
// every Interval and messages only listings that were not seen before.
package alerts

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"kubaz/api/internal/kub"
)

// SearchFunc runs one source search (same signature as kub.Client.Search*).
type SearchFunc func(context.Context, url.Values) (kub.Result, error)

type Subscription struct {
	Token   string                `json:"token"`
	ChatID  int64                 `json:"chatId"`
	Query   string                `json:"query"`
	Sources map[string]url.Values `json:"sources"`
	Seen    []string              `json:"seen"`
	Created time.Time             `json:"created"`
	Active  bool                  `json:"active"`
}

type Service struct {
	Token     string // Telegram bot token
	Bot       string // bot username (without @), filled by Start
	PublicURL string // e.g. https://kub.myteslahubs.com (for listing links)
	Interval  time.Duration
	Searchers map[string]SearchFunc

	path string
	http *http.Client
	mu   sync.Mutex
	subs map[string]*Subscription
}

func New(token, stateDir, publicURL string, searchers map[string]SearchFunc) (*Service, error) {
	if token == "" {
		return nil, errors.New("alerts: no TELEGRAM_BOT_TOKEN")
	}
	if err := os.MkdirAll(stateDir, 0o700); err != nil {
		return nil, err
	}
	s := &Service{
		Token: token, PublicURL: strings.TrimRight(publicURL, "/"), Interval: 30 * time.Minute,
		Searchers: searchers, path: filepath.Join(stateDir, "alerts.json"),
		http: &http.Client{Timeout: 40 * time.Second}, subs: map[string]*Subscription{},
	}
	if b, err := os.ReadFile(s.path); err == nil {
		_ = json.Unmarshal(b, &s.subs)
	}
	return s, nil
}

// Start resolves the bot name, then runs the Telegram poller and the checker.
func (s *Service) Start(ctx context.Context) error {
	var me struct {
		OK     bool `json:"ok"`
		Result struct {
			Username string `json:"username"`
		} `json:"result"`
	}
	if err := s.call(ctx, "getMe", nil, &me); err != nil || !me.OK {
		return fmt.Errorf("alerts: getMe failed: %v", err)
	}
	s.Bot = me.Result.Username
	go s.pollUpdates(ctx)
	go s.checkLoop(ctx)
	log.Printf("alerts: telegram bot @%s ready, %d subscriptions", s.Bot, s.count())
	return nil
}

func (s *Service) count() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	n := 0
	for _, x := range s.subs {
		if x.Active {
			n++
		}
	}
	return n
}

// Create stores a pending subscription and returns its t.me deep link.
func (s *Service) Create(query string, sources map[string]url.Values) (string, error) {
	clean := map[string]url.Values{}
	for src, v := range sources {
		if _, ok := s.Searchers[src]; ok && len(v) > 0 {
			clean[src] = v
		}
	}
	if len(clean) == 0 {
		return "", errors.New("heç bir uyğun mənbə yoxdur")
	}
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	tok := hex.EncodeToString(b)
	s.mu.Lock()
	s.gcPending()
	s.subs[tok] = &Subscription{Token: tok, Query: strings.TrimSpace(query), Sources: clean, Created: time.Now()}
	s.mu.Unlock()
	s.save()
	return "https://t.me/" + s.Bot + "?start=" + tok, nil
}

// gcPending drops pending subscriptions older than a day (caller holds mu).
func (s *Service) gcPending() {
	for k, x := range s.subs {
		if !x.Active && x.ChatID == 0 && time.Since(x.Created) > 24*time.Hour {
			delete(s.subs, k)
		}
	}
}

func (s *Service) save() {
	s.mu.Lock()
	b, _ := json.MarshalIndent(s.subs, "", " ")
	s.mu.Unlock()
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err == nil {
		_ = os.Rename(tmp, s.path)
	}
}

/* ---------------- Telegram ---------------- */

func (s *Service) call(ctx context.Context, method string, params url.Values, out any) error {
	u := "https://api.telegram.org/bot" + s.Token + "/" + method
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, u, strings.NewReader(params.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := s.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if out == nil {
		out = &struct{}{}
	}
	return json.NewDecoder(resp.Body).Decode(out)
}

func (s *Service) send(ctx context.Context, chat int64, text string) {
	_ = s.call(ctx, "sendMessage", url.Values{
		"chat_id": {strconv.FormatInt(chat, 10)}, "text": {text},
		"parse_mode": {"HTML"}, "disable_web_page_preview": {"true"},
	}, nil)
}

func (s *Service) pollUpdates(ctx context.Context) {
	offset := 0
	for ctx.Err() == nil {
		var res struct {
			OK     bool `json:"ok"`
			Result []struct {
				UpdateID int `json:"update_id"`
				Message  *struct {
					Text string `json:"text"`
					Chat struct {
						ID int64 `json:"id"`
					} `json:"chat"`
				} `json:"message"`
			} `json:"result"`
		}
		err := s.call(ctx, "getUpdates", url.Values{"offset": {strconv.Itoa(offset)}, "timeout": {"30"}}, &res)
		if err != nil || !res.OK {
			time.Sleep(5 * time.Second)
			continue
		}
		for _, u := range res.Result {
			offset = u.UpdateID + 1
			if u.Message != nil {
				s.handle(ctx, u.Message.Chat.ID, strings.TrimSpace(u.Message.Text))
			}
		}
	}
}

func (s *Service) handle(ctx context.Context, chat int64, text string) {
	switch {
	case strings.HasPrefix(text, "/start "):
		tok := strings.TrimSpace(strings.TrimPrefix(text, "/start "))
		s.mu.Lock()
		sub, ok := s.subs[tok]
		if ok {
			sub.ChatID, sub.Active = chat, true
		}
		s.mu.Unlock()
		if !ok {
			s.send(ctx, chat, "Bu link köhnəlib. Saytda axtarışı yenidən edib “🔔 Bildiriş al” düyməsini basın.")
			return
		}
		n := s.prime(ctx, sub)
		s.save()
		s.send(ctx, chat, fmt.Sprintf("✅ Abunə oldunuz: <b>%s</b>\nHazırda %d elan var. Yeni elan çıxanda (hər %d dəqiqədən bir yoxlanılır) sizə yazacağam.\n\n/list — abunələriniz\n/stop — hamısını dayandır",
			html.EscapeString(sub.Query), n, int(s.Interval.Minutes())))
	case text == "/start":
		s.send(ctx, chat, "Salam! Saytda axtarış edin və “🔔 Bildiriş al” düyməsini basın — yeni elanları buraya göndərəcəyəm.\n"+s.PublicURL)
	case text == "/list":
		var lines []string
		s.mu.Lock()
		for _, x := range s.subs {
			if x.Active && x.ChatID == chat {
				lines = append(lines, "• "+html.EscapeString(x.Query))
			}
		}
		s.mu.Unlock()
		sort.Strings(lines)
		if len(lines) == 0 {
			s.send(ctx, chat, "Aktiv abunəniz yoxdur.")
			return
		}
		s.send(ctx, chat, "Abunələriniz:\n"+strings.Join(lines, "\n"))
	case text == "/stop":
		n := 0
		s.mu.Lock()
		for _, x := range s.subs {
			if x.Active && x.ChatID == chat {
				x.Active = false
				n++
			}
		}
		s.mu.Unlock()
		s.save()
		s.send(ctx, chat, fmt.Sprintf("🔕 %d abunə dayandırıldı.", n))
	}
}

/* ---------------- checker ---------------- */

// prime records the current results as seen; returns how many listings exist now.
func (s *Service) prime(ctx context.Context, sub *Subscription) int {
	items := s.run(ctx, sub)
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, it := range items {
		sub.Seen = append(sub.Seen, it.ID)
	}
	return len(items)
}

func (s *Service) run(ctx context.Context, sub *Subscription) []kub.Item {
	var all []kub.Item
	for src, p := range sub.Sources {
		if fn := s.Searchers[src]; fn != nil {
			if res, err := fn(ctx, p); err == nil {
				all = append(all, res.Items...)
			}
		}
	}
	return all
}

func (s *Service) checkLoop(ctx context.Context) {
	t := time.NewTicker(s.Interval)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			s.checkAll(ctx)
		}
	}
}

func (s *Service) checkAll(ctx context.Context) {
	s.mu.Lock()
	var active []*Subscription
	for _, x := range s.subs {
		if x.Active && x.ChatID != 0 {
			active = append(active, x)
		}
	}
	s.mu.Unlock()
	for _, sub := range active {
		items := s.run(ctx, sub)
		s.mu.Lock()
		seen := map[string]bool{}
		for _, id := range sub.Seen {
			seen[id] = true
		}
		var fresh []kub.Item
		for _, it := range items {
			if !seen[it.ID] {
				fresh = append(fresh, it)
				sub.Seen = append(sub.Seen, it.ID)
			}
		}
		if len(sub.Seen) > 3000 {
			sub.Seen = sub.Seen[len(sub.Seen)-3000:]
		}
		chat, q := sub.ChatID, sub.Query
		s.mu.Unlock()
		if len(fresh) > 0 {
			s.notify(ctx, chat, q, fresh)
		}
	}
	s.save()
}

func (s *Service) notify(ctx context.Context, chat int64, q string, items []kub.Item) {
	var b strings.Builder
	fmt.Fprintf(&b, "🆕 <b>%d yeni elan</b> — %s\n", len(items), html.EscapeString(q))
	for i, it := range items {
		if i == 8 {
			fmt.Fprintf(&b, "\n…və daha %d elan. Hamısı: %s/?q=%s", len(items)-8, s.PublicURL, url.QueryEscape(q))
			break
		}
		facts := []string{}
		for _, f := range []string{it.Rooms, it.Area, it.Floor} {
			if f != "" {
				facts = append(facts, f)
			}
		}
		loc := strings.Join(it.Location, ", ")
		fmt.Fprintf(&b, "\n<b>%s ₼</b> · %s\n%s\n<a href=\"%s%s\">Elana bax →</a>\n",
			strconv.Itoa(it.Price), html.EscapeString(strings.Join(facts, " · ")), html.EscapeString(loc), s.PublicURL, it.URL)
	}
	s.send(ctx, chat, b.String())
}
