package alerts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sync"
	"time"
)

// ErrBlocked is returned when Telegram answers 403 (user blocked the bot).
var ErrBlocked = errors.New("telegram: bot blocked by user")

// Bot is a minimal Telegram Bot API client with a global send rate limit (≤25 msg/s).
type Bot struct {
	token    string
	Username string
	http     *http.Client
	mu       sync.Mutex
	last     time.Time
}

func NewBot(token, username string) *Bot {
	return &Bot{token: token, Username: username, http: &http.Client{Timeout: 70 * time.Second}}
}

func (b *Bot) call(ctx context.Context, method string, in, out any) error {
	body, _ := json.Marshal(in)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.telegram.org/bot"+b.token+"/"+method, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := b.http.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	var env struct {
		OK          bool            `json:"ok"`
		Result      json.RawMessage `json:"result"`
		Description string          `json:"description"`
		Parameters  struct {
			RetryAfter int `json:"retry_after"`
		} `json:"parameters"`
	}
	_ = json.NewDecoder(res.Body).Decode(&env)
	if res.StatusCode == http.StatusForbidden {
		return ErrBlocked
	}
	if res.StatusCode == http.StatusTooManyRequests && env.Parameters.RetryAfter > 0 {
		select {
		case <-time.After(time.Duration(env.Parameters.RetryAfter) * time.Second):
		case <-ctx.Done():
			return ctx.Err()
		}
		return b.call(ctx, method, in, out)
	}
	if !env.OK {
		return fmt.Errorf("telegram %s: %d %s", method, res.StatusCode, env.Description)
	}
	if out != nil {
		return json.Unmarshal(env.Result, out)
	}
	return nil
}

func (b *Bot) wait(ctx context.Context) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	const gap = time.Second / 25
	if d := gap - time.Since(b.last); d > 0 {
		select {
		case <-time.After(d):
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	b.last = time.Now()
	return nil
}

// Send posts an HTML-formatted message, respecting the rate limit.
func (b *Bot) Send(ctx context.Context, chatID int64, text string) error {
	if err := b.wait(ctx); err != nil {
		return err
	}
	return b.call(ctx, "sendMessage", map[string]any{
		"chat_id": chatID, "text": text, "parse_mode": "HTML", "disable_web_page_preview": false,
	}, nil)
}

// Me fetches the bot username (used when TELEGRAM_BOT_USERNAME is unset).
func (b *Bot) Me(ctx context.Context) (string, error) {
	var me struct {
		Username string `json:"username"`
	}
	err := b.call(ctx, "getMe", map[string]any{}, &me)
	return me.Username, err
}

type update struct {
	UpdateID int64 `json:"update_id"`
	Message  *struct {
		Text string `json:"text"`
		Chat struct {
			ID int64 `json:"id"`
		} `json:"chat"`
	} `json:"message"`
}

func (b *Bot) updates(ctx context.Context, offset int64) ([]update, error) {
	var ups []update
	err := b.call(ctx, "getUpdates", map[string]any{"offset": offset, "timeout": 50, "allowed_updates": []string{"message"}}, &ups)
	return ups, err
}
