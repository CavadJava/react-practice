package listings

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrNotFound = errors.New("not found")

// HideImported hides listings imported from turbo.az (owned by the placeholder user +994000000000)
// from every public read. Set from env HIDE_IMPORTED (default true). Data stays in the DB.
var HideImported = true

// ImportPhone is the placeholder owner of imported listings (scripts/turbo_to_sql.py).
const ImportPhone = "+994000000000"

// importedCond is the raw condition "listing a is a turbo.az import".
func importedCond(a string) string {
	return "EXISTS (SELECT 1 FROM users iu WHERE iu.id = " + a + ".user_id AND iu.phone = '" + ImportPhone + "')"
}

// SourceCond: "own" → only listings posted on our site, "imported" → only turbo.az imports, else "".
func SourceCond(a, source string) string {
	switch source {
	case "own":
		return " AND NOT " + importedCond(a)
	case "imported":
		return " AND " + importedCond(a)
	}
	return ""
}

// notImported returns an SQL condition (with leading AND) excluding imported listings for alias a, or "".
func notImported(a string) string {
	if !HideImported {
		return ""
	}
	return " AND NOT " + importedCond(a)
}

var validStatus = map[string]bool{"draft": true, "pending": true, "active": true, "rejected": true, "sold": true, "expired": true}

// Exchange rates to AZN — in production load these from a rates table / CBAR feed.
var toAZN = map[string]float64{"AZN": 1, "USD": 1.7, "EUR": 1.85}

type Repo struct{ db *pgxpool.Pool }

func NewRepo(db *pgxpool.Pool) *Repo { return &Repo{db: db} }

const selectCols = `
  l.id, b.name, m.name, c.name, col.hex, col.name, l.year, l.mileage_km, l.engine_l::float8, l.power_hp,
  l.body::text, l.fuel::text, l.gearbox::text, l.drive::text, l.is_new, l.has_damage, l.credit, l.barter,
  l.price::float8, l.currency::text, l.price_azn::float8, l.description, l.is_vip, l.is_premium, l.views,
  COALESCE((SELECT array_agg(f.name ORDER BY f.id) FROM listing_features lf JOIN features f ON f.id = lf.feature_id WHERE lf.listing_id = l.id), '{}'),
  COALESCE((SELECT array_agg(i.url ORDER BY i.position) FROM listing_images i WHERE i.listing_id = l.id), '{}'),
  COALESCE(l.contact_name, d.name, u.full_name, ''), COALESCE(l.contact_phone, u.phone, ''), l.created_at, mk.median, mk.n,
  l.battery_kwh::float8, l.market_origin,
  l.vin, l.dup_of, (SELECT o.price_azn::float8 FROM listings o WHERE o.id = l.dup_of),
  l.seats, l.availability, l.for_parts, l.is_painted, l.owners_count, l.expires_at`

const fromJoins = `
  FROM listings l
  JOIN brands b ON b.id = l.brand_id
  JOIN models m ON m.id = l.model_id
  JOIN cities c ON c.id = l.city_id
  JOIN users u  ON u.id = l.user_id
  LEFT JOIN dealers d ON d.id = l.dealer_id
  LEFT JOIN colors col ON col.id = l.color_id
  LEFT JOIN LATERAL (
    SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY o.price_azn)::float8 AS median, COUNT(*)::int AS n
    FROM listings o
    WHERE o.status = 'active' AND o.model_id = l.model_id AND o.id <> l.id
      AND o.year BETWEEN l.year - 1 AND l.year + 1
  ) mk ON true`

var sorts = map[string]string{
	"date":      "COALESCE(l.boosted_at, l.created_at) DESC",
	"priceAsc":  "l.price_azn ASC",
	"priceDesc": "l.price_azn DESC",
	"km":        "l.mileage_km ASC",
	"year":      "l.year DESC",
	"oldest":    "l.created_at ASC", // moderation queue: first come, first served
	// "Ən sərfəli": price relative to the market median of comparable cars (needs ≥3 comparables)
	"deal": "(CASE WHEN mk.n >= 3 THEN l.price_azn / NULLIF(mk.median, 0) END) ASC NULLS LAST, COALESCE(l.boosted_at, l.created_at) DESC",
}

func scan(row pgx.Row, l *Listing, total *int, extra ...any) error {
	var median *float64
	var n int
	dest := []any{&l.ID, &l.Brand, &l.Model, &l.City, &l.Color, &l.ColorName, &l.Year, &l.MileageKm, &l.EngineL, &l.PowerHP,
		&l.Body, &l.Fuel, &l.Gearbox, &l.Drive, &l.IsNew, &l.HasDamage, &l.Credit, &l.Barter,
		&l.Price, &l.Currency, &l.PriceAZN, &l.Description, &l.IsVIP, &l.IsPremium, &l.Views,
		&l.Features, &l.Images, &l.Seller.Name, &l.Seller.Phone, &l.CreatedAt, &median, &n, &l.BatteryKWh, &l.MarketOrigin,
		&l.VIN, &l.DupOf, &l.DupPriceAZN, &l.Seats, &l.Availability, &l.ForParts, &l.IsPainted, &l.OwnersCount, &l.ExpiresAt}
	if total != nil {
		dest = append(dest, total)
	}
	dest = append(dest, extra...)
	if err := row.Scan(dest...); err != nil {
		return err
	}
	if median != nil && n >= 3 && *median > 0 {
		l.Market = &Market{MedianAZN: *median, N: n, DiffPct: math.Round((l.PriceAZN/(*median)-1)*1000) / 10}
	}
	return nil
}

// PriceHistory returns the price changes of a listing in chronological order.
func (r *Repo) PriceHistory(ctx context.Context, id int64) ([]PricePoint, error) {
	rows, err := r.db.Query(ctx, "SELECT price_azn::float8, changed_at, price::float8, currency::text, source FROM price_history WHERE listing_id = $1 ORDER BY changed_at, id", id)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[PricePoint])
}

func (r *Repo) List(ctx context.Context, f Filter) (Page, error) {
	status := "active"
	if validStatus[f.Status] {
		status = f.Status // whitelisted enum value — safe to inline
	}
	vis := notImported("l")
	if f.IncludeImported { // admin: explicit source choice instead of the public hide rule
		vis = SourceCond("l", f.Source)
	}
	where := []string{"l.status = '" + status + "'" + vis}
	args := []any{}
	add := func(cond string, v any) {
		args = append(args, v)
		where = append(where, strings.ReplaceAll(cond, "?", fmt.Sprintf("$%d", len(args))))
	}
	if f.Q != "" {
		add("(b.name || ' ' || m.name) ILIKE ?", "%"+f.Q+"%")
	}
	if f.BrandID > 0 {
		add("l.brand_id = ?", f.BrandID)
	}
	if f.ModelID > 0 {
		add("l.model_id = ?", f.ModelID)
	}
	if f.Brand != "" {
		add("b.name = ?", f.Brand)
	}
	if f.Model != "" {
		add("m.name = ?", f.Model)
	}
	if f.City != "" {
		add("c.name = ?", f.City)
	}
	if f.Body != "" {
		add("l.body::text = ?", f.Body)
	}
	if len(f.Color) > 0 {
		add("col.name = ANY(?)", f.Color)
	}
	if f.Fuel != "" {
		add("l.fuel::text = ?", f.Fuel)
	}
	if f.Gearbox != "" {
		add("l.gearbox::text = ?", f.Gearbox)
	}
	if r, ok := toAZN[f.PriceCurrency]; ok && r != 1 {
		f.PriceMin, f.PriceMax = f.PriceMin*r, f.PriceMax*r
	}
	if f.PriceMin > 0 {
		add("l.price_azn >= ?", f.PriceMin)
	}
	if f.PriceMax > 0 {
		add("l.price_azn <= ?", f.PriceMax)
	}
	if f.YearMin > 0 {
		add("l.year >= ?", f.YearMin)
	}
	if f.YearMax > 0 {
		add("l.year <= ?", f.YearMax)
	}
	if f.Market != "" {
		add("l.market_origin = ?", f.Market)
	}
	if f.KmMin > 0 {
		add("l.mileage_km >= ?", f.KmMin)
	}
	if f.KmMax > 0 {
		add("l.mileage_km <= ?", f.KmMax)
	}
	if f.IsNew != nil {
		add("l.is_new = ?", *f.IsNew)
	}
	if f.Credit {
		where = append(where, "l.credit")
	}
	if f.Barter {
		where = append(where, "l.barter")
	}
	if f.VIPOnly {
		where = append(where, "(l.is_vip OR l.is_premium)")
	}
	if f.VIN == "1" {
		where = append(where, "l.vin IS NOT NULL")
	} else if v := strings.ToUpper(strings.TrimSpace(f.VIN)); len(v) >= 4 { // partial VIN search (e.g. last 6 chars)
		add("l.vin LIKE '%' || ? || '%'", v)
	}
	if f.PostedHours > 0 { // "Yeni əlavə olunan": listed on our site within the last N hours
		add("l.created_at >= now() - make_interval(hours => ?)", f.PostedHours)
	}
	if f.Drive != "" {
		add("l.drive::text = ?", f.Drive)
	}
	if f.EngMin > 0 {
		add("l.engine_l >= ?", f.EngMin)
	}
	if f.EngMax > 0 {
		add("l.engine_l <= ?", f.EngMax)
	}
	if f.PowerMin > 0 {
		add("l.power_hp >= ?", f.PowerMin)
	}
	if f.PowerMax > 0 {
		add("l.power_hp <= ?", f.PowerMax)
	}
	switch f.Seller {
	case "dealer":
		where = append(where, "l.dealer_id IS NOT NULL")
	case "private":
		where = append(where, "l.dealer_id IS NULL")
	}
	if f.NoDamage {
		where = append(where, "NOT l.has_damage")
	}
	if f.NotPainted {
		where = append(where, "NOT l.is_painted")
	}
	if len(f.Features) > 0 { // every selected feature must be present
		add("(SELECT COUNT(DISTINCT fe.name) FROM listing_features lf JOIN features fe ON fe.id = lf.feature_id WHERE lf.listing_id = l.id AND fe.name = ANY(?)) = "+strconv.Itoa(len(f.Features)), f.Features)
	}
	if len(f.Seats) > 0 {
		var exact []int
		plus := false
		for _, n := range f.Seats {
			if n >= 8 {
				plus = true
			} else if n > 0 {
				exact = append(exact, n)
			}
		}
		switch {
		case plus && len(exact) > 0:
			add("(l.seats = ANY(?) OR l.seats >= 8)", exact)
		case plus:
			where = append(where, "l.seats >= 8")
		case len(exact) > 0:
			add("l.seats = ANY(?)", exact)
		}
	}
	if f.Availability == "available" || f.Availability == "order" {
		add("l.availability = ?", f.Availability)
	}
	if f.ForParts {
		where = append(where, "l.for_parts")
	}
	if f.PremiumOnly {
		where = append(where, "l.is_premium")
	}
	if f.DealOnly { // at least 7% below the market median (same threshold as the "Yaxşı qiymət" badge)
		where = append(where, "(mk.n >= 3 AND l.price_azn <= mk.median * 0.93)")
	}

	order, ok := sorts[f.Sort]
	if !ok {
		order = sorts["date"]
	}
	if f.VIPOnly {
		order = "l.is_premium DESC, " + order
	}
	args = append(args, f.Limit, (f.Page-1)*f.Limit)
	q := fmt.Sprintf("SELECT %s, COUNT(*) OVER() %s WHERE %s ORDER BY %s, l.id DESC LIMIT $%d OFFSET $%d",
		selectCols, fromJoins, strings.Join(where, " AND "), order, len(args)-1, len(args))

	rows, err := r.db.Query(ctx, q, args...)
	if err != nil {
		return Page{}, err
	}
	defer rows.Close()
	p := Page{Items: []Listing{}, Page: f.Page, Limit: f.Limit}
	for rows.Next() {
		var l Listing
		if err := scan(rows, &l, &p.Total); err != nil {
			return Page{}, err
		}
		p.Items = append(p.Items, l)
	}
	return p, rows.Err()
}

func (r *Repo) Get(ctx context.Context, id int64) (Listing, error) {
	var l Listing
	err := scan(r.db.QueryRow(ctx, "SELECT "+selectCols+fromJoins+" WHERE l.id = $1 AND l.status = 'active'"+notImported("l"), id), &l, nil)
	if errors.Is(err, pgx.ErrNoRows) {
		return l, ErrNotFound
	}
	return l, err
}

func (r *Repo) IncrementViews(ctx context.Context, id int64) {
	_, _ = r.db.Exec(ctx, "UPDATE listings SET views = views + 1 WHERE id = $1", id)
}

// Create inserts a listing in 'pending' status (awaits moderation).
// TODO: replace phone-based upsert with real auth (OTP + JWT).
func (r *Repo) Create(ctx context.Context, in CreateInput) (int64, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)

	userID := in.UserID // logged-in identity user
	if userID == 0 {    // legacy (REQUIRE_LOGIN=0): owner found/created by phone
		err = tx.QueryRow(ctx, `INSERT INTO users (phone, full_name) VALUES ($1, $2)
			ON CONFLICT (phone) DO UPDATE SET full_name = COALESCE(users.full_name, EXCLUDED.full_name)
			RETURNING id`, in.SellerPhone, in.SellerName).Scan(&userID)
		if err != nil {
			return 0, err
		}
	}

	var id int64
	err = tx.QueryRow(ctx, `INSERT INTO listings
		(user_id, brand_id, model_id, city_id, color_id, year, mileage_km, engine_l, power_hp, body, fuel, gearbox, drive,
		 is_new, credit, barter, price, currency, price_azn, description, status,
		 vin, battery_kwh, market_origin, has_damage, is_painted, owners_count, contact_name, contact_phone)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::body_type,$11::fuel_type,$12::gearbox_type,$13::drive_type,
		 $14,$15,$16,$17,$18::currency,$19,$20,'pending',$21,$22,$23,$24,$25,$26,$27,$28) RETURNING id`,
		userID, in.BrandID, in.ModelID, in.CityID, in.ColorID, in.Year, in.MileageKm, in.EngineL, in.PowerHP,
		in.Body, in.Fuel, in.Gearbox, in.Drive, in.IsNew, in.Credit, in.Barter,
		in.Price, in.Currency, in.Price*toAZN[in.Currency], in.Description,
		in.VIN, in.BatteryKWh, in.MarketOrigin, in.HasDamage, in.IsPainted, in.OwnersCount, in.SellerName, in.SellerPhone).Scan(&id)
	if err != nil {
		return 0, err
	}
	for _, fid := range in.FeatureIDs {
		if _, err := tx.Exec(ctx, "INSERT INTO listing_features VALUES ($1, $2) ON CONFLICT DO NOTHING", id, fid); err != nil {
			return 0, err
		}
	}
	for i, u := range in.ImageURLs {
		if _, err := tx.Exec(ctx, "INSERT INTO listing_images (listing_id, url, position) VALUES ($1, $2, $3)", id, u, i); err != nil {
			return 0, err
		}
	}
	// first price_history row is written by the trg_listings_price_history trigger (db/migrations/002) — not here
	return id, tx.Commit(ctx)
}

// ===== reference data =====

type Ref struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

type Brand struct {
	ID        int    `json:"id"`
	Name      string `json:"name"`
	Slug      string `json:"slug"`
	IsPopular bool   `json:"is_popular"`
	Count     int    `json:"count"` // active listings
	Models    []Ref  `json:"models"`
}

func (r *Repo) Brands(ctx context.Context) ([]Brand, error) {
	rows, err := r.db.Query(ctx, `SELECT b.id, b.name, b.slug, b.is_popular,
		(SELECT COUNT(*) FROM listings l WHERE l.brand_id = b.id AND l.status = 'active'`+notImported("l")+`)::int AS cnt,
		COALESCE(json_agg(json_build_object('id', m.id, 'name', m.name) ORDER BY m.name) FILTER (WHERE m.id IS NOT NULL), '[]')
		FROM brands b LEFT JOIN models m ON m.brand_id = b.id GROUP BY b.id ORDER BY cnt DESC, b.name`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Brand, error) {
		var b Brand
		err := row.Scan(&b.ID, &b.Name, &b.Slug, &b.IsPopular, &b.Count, &b.Models)
		return b, err
	})
}

func (r *Repo) Refs(ctx context.Context, table string) ([]Ref, error) {
	allowed := map[string]bool{"cities": true, "features": true, "colors": true}
	if !allowed[table] {
		return nil, fmt.Errorf("bad table %q", table)
	}
	rows, err := r.db.Query(ctx, "SELECT id, name FROM "+table+" ORDER BY id")
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Ref])
}

type ColorCount struct {
	ID    int     `json:"id"`
	Name  string  `json:"name"`
	Hex   *string `json:"hex"`
	Count int     `json:"count"` // active listings
}

// ColorCounts returns colours used by active listings, most common first.
func (r *Repo) ColorCounts(ctx context.Context) ([]ColorCount, error) {
	// every colour (also ones with 0 listings), so the filter is always complete
	rows, err := r.db.Query(ctx, `SELECT col.id, col.name, col.hex, COUNT(l.id)::int AS cnt
		FROM colors col LEFT JOIN listings l ON l.color_id = col.id AND l.status = 'active'`+notImported("l")+`
		GROUP BY col.id ORDER BY cnt DESC, col.name`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[ColorCount])
}
