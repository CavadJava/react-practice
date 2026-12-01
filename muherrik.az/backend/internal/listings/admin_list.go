package listings

import (
	"context"
	"fmt"
	"strings"
	"time"
)

// Admin-only view of a listing: moderation + owner + the newer fields.
type AdminInfo struct {
	ModeratedBy  *string    `json:"moderated_by"`
	ModeratedAt  *time.Time `json:"moderated_at"`
	OwnerID      int64      `json:"owner_id"`
	OwnerName    *string    `json:"owner_name"`
	OwnerEmail   *string    `json:"owner_email"`
	OwnerPhone   *string    `json:"owner_phone"`
	OwnerIdent   *string    `json:"owner_identity"`
	Imported     bool       `json:"imported"`
	Seats        *int       `json:"seats"`
	Availability string     `json:"availability"`
	ForParts     bool       `json:"for_parts"`
	IsPainted    bool       `json:"is_painted"`
}

type AdminFilter struct {
	Status string // pending | active | rejected | sold (sold also covers expired)
	Source string // own | imported | ""
	UserID int64
	Q      string // "№123", brand/model text, or owner name/email
	Page   int
	Limit  int
}

func (r *Repo) AdminList(ctx context.Context, f AdminFilter) (Page, error) {
	where := []string{}
	args := []any{}
	add := func(cond string, v any) {
		args = append(args, v)
		where = append(where, strings.ReplaceAll(cond, "?", fmt.Sprintf("$%d", len(args))))
	}
	switch f.Status {
	case "sold":
		where = append(where, "l.status IN ('sold','expired')")
	case "pending", "active", "rejected":
		add("l.status::text = ?", f.Status)
	default:
		where = append(where, "l.status <> 'draft'")
	}
	if f.UserID > 0 {
		add("l.user_id = ?", f.UserID)
	}
	if q := strings.TrimSpace(f.Q); q != "" {
		if id := strings.TrimPrefix(q, "№"); id != "" && strings.Trim(id, "0123456789") == "" {
			add("l.id = ?::bigint", id)
		} else {
			add("((b.name || ' ' || m.name) ILIKE ? OR u.full_name ILIKE ? OR u.email ILIKE ?)", "%"+q+"%")
		}
	}
	cond := strings.Join(where, " AND ") + SourceCond("l", f.Source)
	order := "l.created_at ASC" // moderation queue: oldest first
	if f.Status != "pending" {
		order = "COALESCE(l.moderated_at, l.created_at) DESC"
	}
	args = append(args, f.Limit, (f.Page-1)*f.Limit)
	q := fmt.Sprintf(`SELECT %s, COUNT(*) OVER(), l.status::text, l.reject_reason,
		l.moderated_by, l.moderated_at, u.id, u.full_name, u.email, u.phone, u.identity_user_id::text,
		u.phone IS NOT DISTINCT FROM '%s', l.seats, l.availability, l.for_parts, l.is_painted
		%s WHERE %s ORDER BY %s, l.id DESC LIMIT $%d OFFSET $%d`,
		selectCols, ImportPhone, fromJoins, cond, order, len(args)-1, len(args))
	rows, err := r.db.Query(ctx, q, args...)
	if err != nil {
		return Page{}, err
	}
	defer rows.Close()
	p := Page{Items: []Listing{}, Page: f.Page, Limit: f.Limit}
	for rows.Next() {
		var l Listing
		a := &AdminInfo{}
		if err := scan(rows, &l, &p.Total, &l.Status, &l.RejectReason,
			&a.ModeratedBy, &a.ModeratedAt, &a.OwnerID, &a.OwnerName, &a.OwnerEmail, &a.OwnerPhone, &a.OwnerIdent,
			&a.Imported, &a.Seats, &a.Availability, &a.ForParts, &a.IsPainted); err != nil {
			return Page{}, err
		}
		l.Admin = a
		p.Items = append(p.Items, l)
	}
	if err := rows.Err(); err != nil {
		return p, err
	}
	// a page past the end has no rows to carry COUNT(*) OVER() — ask for the total directly
	if len(p.Items) == 0 && f.Page > 1 {
		_ = r.db.QueryRow(ctx, "SELECT COUNT(*) "+fromJoins+" WHERE "+cond, args[:len(args)-2]...).Scan(&p.Total)
	}
	return p, nil
}
