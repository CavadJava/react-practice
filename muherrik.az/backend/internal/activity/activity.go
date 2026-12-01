// Package activity writes the audit trail shown in the admin "Jurnal" (table activity_log).
package activity

import (
	"context"
	"encoding/json"
	"log/slog"
	"strconv"

	"github.com/jackc/pgx/v5/pgxpool"
)

var db *pgxpool.Pool

// Init must be called once at startup; until then Log is a no-op.
func Init(pool *pgxpool.Pool) { db = pool }

type Entry struct {
	Kind      string // admin | user | system
	ActorID   string
	ActorName string
	Action    string
	ListingID int64
	Details   map[string]any
}

// Log records an entry. Best effort: a failure is logged, never returned — auditing must not
// break the action it describes.
func Log(ctx context.Context, e Entry) {
	if db == nil {
		return
	}
	var det any
	if len(e.Details) > 0 {
		b, _ := json.Marshal(e.Details)
		det = b
	}
	var lid any
	if e.ListingID > 0 {
		lid = e.ListingID
	}
	if _, err := db.Exec(context.WithoutCancel(ctx), `INSERT INTO activity_log (actor_kind, actor_id, actor_name, action, listing_id, details)
		VALUES ($1, NULLIF($2, ''), NULLIF($3, ''), $4, $5, $6)`, e.Kind, e.ActorID, e.ActorName, e.Action, lid, det); err != nil {
		slog.Warn("activity log", "action", e.Action, "err", err)
	}
}

// User is a shorthand for an entry made by a logged-in site user.
func User(ctx context.Context, id int64, name, action string, listingID int64, details map[string]any) {
	Log(ctx, Entry{Kind: "user", ActorID: strconv.FormatInt(id, 10), ActorName: name, Action: action, ListingID: listingID, Details: details})
}

// Admin is a shorthand for an entry made by the moderator.
func Admin(ctx context.Context, user, action string, listingID int64, details map[string]any) {
	Log(ctx, Entry{Kind: "admin", ActorID: user, ActorName: user, Action: action, ListingID: listingID, Details: details})
}
