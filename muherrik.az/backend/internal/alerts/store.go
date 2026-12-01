package alerts

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Sub struct {
	ID             int64
	ChatID         int64
	Kind           string
	Filters        map[string]any
	ListingID      *int64
	LastPriceAZN   *float64
	LastNotifiedAt time.Time
}

type Store struct{ db *pgxpool.Pool }

func NewStore(db *pgxpool.Pool) *Store { return &Store{db: db} }

func newToken() string {
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// CreatePending inserts an inactive subscription and returns its /start token.
func (s *Store) CreatePending(ctx context.Context, kind string, filters map[string]any, listingID *int64) (string, error) {
	var fj []byte
	if filters != nil {
		fj, _ = json.Marshal(filters)
	}
	tok := newToken()
	_, err := s.db.Exec(ctx, `INSERT INTO telegram_subscriptions (token, kind, filters, listing_id, last_price_azn)
		VALUES ($1, $2, $3, $4, (SELECT price_azn FROM listings WHERE id = $4))`, tok, kind, fj, listingID)
	return tok, err
}

// Bind attaches a chat to the pending subscription; returns the sub id.
func (s *Store) Bind(ctx context.Context, token string, chatID int64) (int64, error) {
	var id int64
	err := s.db.QueryRow(ctx, `UPDATE telegram_subscriptions SET chat_id = $2, active = true, last_notified_at = now()
		WHERE token = $1 AND chat_id IS NULL RETURNING id`, token, chatID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, errors.New("not found")
	}
	return id, err
}

func (s *Store) scanSubs(rows pgx.Rows) ([]Sub, error) {
	defer rows.Close()
	var out []Sub
	for rows.Next() {
		var x Sub
		var fj []byte
		if err := rows.Scan(&x.ID, &x.ChatID, &x.Kind, &fj, &x.ListingID, &x.LastPriceAZN, &x.LastNotifiedAt); err != nil {
			return nil, err
		}
		if len(fj) > 0 {
			_ = json.Unmarshal(fj, &x.Filters)
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

const subCols = `id, chat_id, kind, filters, listing_id, last_price_azn::float8, last_notified_at`

func (s *Store) Active(ctx context.Context) ([]Sub, error) {
	rows, err := s.db.Query(ctx, `SELECT `+subCols+` FROM telegram_subscriptions WHERE active ORDER BY id`)
	if err != nil {
		return nil, err
	}
	return s.scanSubs(rows)
}

func (s *Store) ByChat(ctx context.Context, chatID int64) ([]Sub, error) {
	rows, err := s.db.Query(ctx, `SELECT `+subCols+` FROM telegram_subscriptions WHERE active AND chat_id = $1 ORDER BY id`, chatID)
	if err != nil {
		return nil, err
	}
	return s.scanSubs(rows)
}

func (s *Store) Stop(ctx context.Context, chatID, id int64) (bool, error) {
	tag, err := s.db.Exec(ctx, `UPDATE telegram_subscriptions SET active = false WHERE id = $1 AND chat_id = $2 AND active`, id, chatID)
	return tag.RowsAffected() > 0, err
}

func (s *Store) DeactivateChat(ctx context.Context, chatID int64) error {
	_, err := s.db.Exec(ctx, `UPDATE telegram_subscriptions SET active = false WHERE chat_id = $1`, chatID)
	return err
}

func (s *Store) MarkNotified(ctx context.Context, id int64, at time.Time, price *float64) error {
	_, err := s.db.Exec(ctx, `UPDATE telegram_subscriptions SET last_notified_at = $2,
		last_price_azn = COALESCE($3, last_price_azn) WHERE id = $1`, id, at, price)
	return err
}
