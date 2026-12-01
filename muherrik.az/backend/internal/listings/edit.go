package listings

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"reflect"

	"github.com/jackc/pgx/v5"

	"github.com/cavadjava/muherrik/backend/internal/activity"
	"github.com/cavadjava/muherrik/backend/internal/auth"
	"github.com/cavadjava/muherrik/backend/internal/httpx"
	"github.com/cavadjava/muherrik/backend/internal/limits"
)

// Owner edits. VIP / Premium / status are never taken from the request — admin only.

var ErrNotEditable = errors.New("not editable")

// editable statuses: sold/expired listings must be re-posted, not edited
const editableStatuses = "('pending','active','rejected')"

// EditData returns the listing as form input (ids, not names) + its status, for the owner only.
func (r *Repo) EditData(ctx context.Context, id, userID int64) (CreateInput, string, error) {
	var in CreateInput
	var status string
	err := r.db.QueryRow(ctx, `SELECT brand_id, model_id, city_id, color_id, year, mileage_km, engine_l::float8, power_hp,
		body::text, fuel::text, gearbox::text, drive::text, is_new, credit, barter, price::float8, currency::text, COALESCE(description, ''),
		COALESCE((SELECT array_agg(feature_id::int ORDER BY feature_id) FROM listing_features WHERE listing_id = l.id), '{}'),
		COALESCE(contact_name, ''), COALESCE(contact_phone, ''), vin, battery_kwh::float8, market_origin, has_damage, is_painted, owners_count,
		COALESCE((SELECT array_agg(url ORDER BY position) FROM listing_images WHERE listing_id = l.id), '{}'), status::text
		FROM listings l WHERE id = $1 AND user_id = $2`, id, userID).Scan(
		&in.BrandID, &in.ModelID, &in.CityID, &in.ColorID, &in.Year, &in.MileageKm, &in.EngineL, &in.PowerHP,
		&in.Body, &in.Fuel, &in.Gearbox, &in.Drive, &in.IsNew, &in.Credit, &in.Barter, &in.Price, &in.Currency, &in.Description,
		&in.FeatureIDs, &in.SellerName, &in.SellerPhone, &in.VIN, &in.BatteryKWh, &in.MarketOrigin, &in.HasDamage, &in.IsPainted, &in.OwnersCount,
		&in.ImageURLs, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return in, "", ErrNotFound
	}
	return in, status, err
}

// Update applies an owner edit. Returns the new status and the image URLs that were removed.
// A price/currency-only change keeps an active listing active; any other change sends it back to moderation.
func (r *Repo) Update(ctx context.Context, id, userID int64, in CreateInput) (string, []string, error) {
	old, status, err := r.EditData(ctx, id, userID)
	if err != nil {
		return "", nil, err
	}
	if status != "pending" && status != "active" && status != "rejected" {
		return "", nil, ErrNotEditable
	}
	priceOnly := func() bool {
		a, b := old, in
		a.Price, a.Currency, b.Price, b.Currency = 0, "", 0, ""
		a.UserID, b.UserID = 0, 0
		norm := func(x *CreateInput) { // nil vs empty slices compare equal
			if len(x.FeatureIDs) == 0 {
				x.FeatureIDs = nil
			}
			if len(x.ImageURLs) == 0 {
				x.ImageURLs = nil
			}
		}
		norm(&a)
		norm(&b)
		ja, _ := json.Marshal(a)
		jb, _ := json.Marshal(b)
		return reflect.DeepEqual(ja, jb)
	}()
	newStatus := "pending"
	if status == "active" && priceOnly {
		newStatus = "active"
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return "", nil, err
	}
	defer tx.Rollback(ctx)
	// a price changed through the edit form is the owner's change too (price_history.source)
	if _, err := tx.Exec(ctx, `SELECT set_config('masinbaz.price_source', 'owner', true)`); err != nil {
		return "", nil, err
	}
	tag, err := tx.Exec(ctx, `UPDATE listings SET
		brand_id=$3, model_id=$4, city_id=$5, color_id=$6, year=$7, mileage_km=$8, engine_l=$9, power_hp=$10,
		body=$11::body_type, fuel=$12::fuel_type, gearbox=$13::gearbox_type, drive=$14::drive_type,
		is_new=$15, credit=$16, barter=$17, price=$18, currency=$19::currency, price_azn=$20, description=$21,
		contact_name=$22, contact_phone=$23, vin=$24, battery_kwh=$25, market_origin=$26, has_damage=$27, is_painted=$28, owners_count=$29,
		status=$30::listing_status, reject_reason = CASE WHEN $30 = 'pending' THEN NULL ELSE reject_reason END, updated_at=now()
		WHERE id=$1 AND user_id=$2 AND status IN `+editableStatuses,
		id, userID, in.BrandID, in.ModelID, in.CityID, in.ColorID, in.Year, in.MileageKm, in.EngineL, in.PowerHP,
		in.Body, in.Fuel, in.Gearbox, in.Drive, in.IsNew, in.Credit, in.Barter, in.Price, in.Currency, in.Price*toAZN[in.Currency], in.Description,
		in.SellerName, in.SellerPhone, in.VIN, in.BatteryKWh, in.MarketOrigin, in.HasDamage, in.IsPainted, in.OwnersCount, newStatus)
	if err != nil {
		return "", nil, err
	}
	if tag.RowsAffected() == 0 {
		return "", nil, ErrNotEditable
	}
	if _, err := tx.Exec(ctx, `DELETE FROM listing_features WHERE listing_id = $1`, id); err != nil {
		return "", nil, err
	}
	for _, fid := range in.FeatureIDs {
		if _, err := tx.Exec(ctx, `INSERT INTO listing_features VALUES ($1, $2) ON CONFLICT DO NOTHING`, id, fid); err != nil {
			return "", nil, err
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM listing_images WHERE listing_id = $1`, id); err != nil {
		return "", nil, err
	}
	for i, u := range in.ImageURLs {
		if _, err := tx.Exec(ctx, `INSERT INTO listing_images (listing_id, url, position) VALUES ($1, $2, $3)`, id, u, i); err != nil {
			return "", nil, err
		}
	}
	// photos dropped in this edit and no longer used by ANY listing → safe to delete from storage
	keep := map[string]bool{}
	for _, u := range in.ImageURLs {
		keep[u] = true
	}
	var removed []string
	for _, u := range old.ImageURLs {
		if keep[u] {
			continue
		}
		var used bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM listing_images WHERE url = $1)`, u).Scan(&used); err == nil && !used {
			removed = append(removed, u)
		}
	}
	return newStatus, removed, tx.Commit(ctx)
}

func (h *Handler) mineEditData(w http.ResponseWriter, r *http.Request) {
	id, u, ok := ownID(w, r)
	if !ok {
		return
	}
	in, status, err := h.repo.EditData(r.Context(), id, u.ID)
	if errors.Is(err, ErrNotFound) {
		httpx.Error(w, http.StatusNotFound, "elan tapılmadı")
		return
	}
	if err != nil {
		slog.Error("edit data", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "server error")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "status": status, "listing": in})
}

func (h *Handler) mineUpdate(w http.ResponseWriter, r *http.Request) {
	id, u, ok := ownID(w, r)
	if !ok {
		return
	}
	var in CreateInput
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&in); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid JSON")
		return
	}
	if errs := validate(&in); len(errs) > 0 {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "validation", "fields": errs})
		return
	}
	if key, m, msg := limits.CheckEdit(r.Context(), u.ID); key != "" {
		limits.Refuse(w, r, u.ID, key, m, msg)
		return
	}
	status, removed, err := h.repo.Update(r.Context(), id, u.ID, in)
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "elan tapılmadı")
		return
	case errors.Is(err, ErrNotEditable):
		httpx.Error(w, http.StatusConflict, "ləğv edilmiş elanı redaktə etmək olmaz")
		return
	case err != nil:
		slog.Error("owner update", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "server error")
		return
	}
	if DeleteFiles != nil && len(removed) > 0 {
		if _, ferr := DeleteFiles(r.Context(), removed); ferr != nil {
			slog.Warn("edit: removed photos not deleted", "id", id, "err", ferr)
		}
	}
	activity.User(r.Context(), u.ID, u.Name, "listing.edit", id, map[string]any{"status": status, "price": in.Price, "currency": in.Currency})
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "status": status})
}

var _ = auth.FromContext // ownID (mine.go) reads the session user
