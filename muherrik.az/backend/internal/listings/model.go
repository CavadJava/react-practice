package listings

import "time"

type Seller struct {
	Name  string `json:"name"`
	Phone string `json:"phone"`
}

// Listing is the API shape — matches what the React frontend consumes.
type Listing struct {
	ID           int64     `json:"id"`
	Brand        string    `json:"brand"`
	Model        string    `json:"model"`
	City         string    `json:"city"`
	Color        *string   `json:"color"`
	ColorName    *string   `json:"color_name"`
	Year         int       `json:"year"`
	MileageKm    int       `json:"mileage_km"`
	EngineL      *float64  `json:"engine_l"`
	PowerHP      *int      `json:"power_hp"`
	Body         string    `json:"body"`
	Fuel         string    `json:"fuel"`
	Gearbox      string    `json:"gearbox"`
	Drive        *string   `json:"drive"`
	IsNew        bool      `json:"is_new"`
	HasDamage    bool      `json:"has_damage"`
	Credit       bool      `json:"credit"`
	Barter       bool      `json:"barter"`
	Price        float64   `json:"price"`
	Currency     string    `json:"currency"`
	PriceAZN     float64   `json:"price_azn"`
	Description  *string   `json:"description,omitempty"`
	IsVIP        bool      `json:"is_vip"`
	IsPremium    bool      `json:"is_premium"`
	Views        int       `json:"views"`
	Features     []string  `json:"features"`
	Images       []string  `json:"images"`
	Seller       Seller    `json:"seller"`
	CreatedAt    time.Time `json:"created_at"`
	VIN          *string   `json:"vin"`
	DupOf        *int64    `json:"dup_of"`        // eyni maşının daha köhnə elanı (006_duplicates.sql)
	DupPriceAZN  *float64  `json:"dup_price_azn"` // həmin köhnə elanın son qiyməti
	BatteryKWh   *float64  `json:"battery_kwh"`
	MarketOrigin *string   `json:"market_origin"`
	Seats        *int      `json:"seats"`        // oturacaq sayı
	Availability string    `json:"availability"` // available (stokda) | order (sifarişlə)
	ForParts     bool      `json:"for_parts"`    // ehtiyat hissələri üçün
	IsPainted    bool      `json:"is_painted"`   // rənglənib
	OwnersCount  *int      `json:"owners_count"` // sahiblərin sayı
	ExpiresAt    time.Time `json:"expires_at"`   // aktivlik müddətinin sonu (təsdiqdən 1 ay sonra)
	// Market: median of comparable active listings (same model, year ±1); nil if <3 comparables.
	Market *Market `json:"market"`
	// PriceHistory is only filled on GET /api/listings/{id}.
	PriceHistory []PricePoint `json:"price_history,omitempty"`
	// Owner view only (GET /api/me/listings)
	Status       string     `json:"status,omitempty"`
	RejectReason *string    `json:"reject_reason,omitempty"`
	Admin        *AdminInfo `json:"admin,omitempty"` // admin panel only
}

type Market struct {
	MedianAZN float64 `json:"median_azn"`
	N         int     `json:"n"`
	DiffPct   float64 `json:"diff_pct"`
}

type PricePoint struct {
	PriceAZN  float64   `json:"price_azn"`
	ChangedAt time.Time `json:"changed_at"`
	Price     *float64  `json:"price"`    // original amount (nil for rows older than migration 022 in USD/EUR)
	Currency  *string   `json:"currency"` // AZN | USD | EUR
	Source    *string   `json:"source"`   // create | owner | system
}

type Page struct {
	Items []Listing `json:"items"`
	Total int       `json:"total"`
	Page  int       `json:"page"`
	Limit int       `json:"limit"`
}

type Filter struct {
	Q                   string
	BrandID, ModelID    int
	Brand, Model, City  string
	Body, Fuel, Gearbox string
	Color               []string // colour names (colors.name), OR-matched
	PriceMin, PriceMax  float64
	YearMin, YearMax    int
	KmMin               int
	KmMax               int
	Market              string
	IsNew               *bool
	Credit, Barter      bool
	VIPOnly             bool
	DealOnly            bool
	PostedHours         int
	VIN                 string // "1" = has VIN, otherwise (part of) a VIN to search for
	// ported from turbo.az/web filters
	Drive              string   // front|rear|awd
	EngMin, EngMax     float64  // engine volume, L
	PowerMin, PowerMax int      // hp
	Seller             string   // "dealer" | "private"
	NoDamage           bool     // vuruğu yoxdur
	NotPainted         bool     // rənglənməyib
	Features           []string // feature names, ALL must be present
	PremiumOnly        bool
	Seats              []int  // 8 means "8 or more"
	Availability       string // available | order
	ForParts           bool   // yalnız qəzalı (ehtiyat hissələri üçün)
	PriceCurrency      string // price_min/max are in this currency (AZN|USD|EUR); converted to AZN
	Sort               string
	Page, Limit        int
	Status             string // admin only: pending|active|rejected|sold; "" = active
	IncludeImported    bool   // admin only: show turbo.az imports even when HideImported
	Source             string // admin only (with IncludeImported): "own" | "imported" | "" (all)
}

type CreateInput struct {
	BrandID     int      `json:"brand_id"`
	ModelID     int      `json:"model_id"`
	CityID      int      `json:"city_id"`
	ColorID     *int     `json:"color_id"`
	Year        int      `json:"year"`
	MileageKm   int      `json:"mileage_km"`
	EngineL     *float64 `json:"engine_l"`
	PowerHP     *int     `json:"power_hp"`
	Body        string   `json:"body"`
	Fuel        string   `json:"fuel"`
	Gearbox     string   `json:"gearbox"`
	Drive       *string  `json:"drive"`
	IsNew       bool     `json:"is_new"`
	Credit      bool     `json:"credit"`
	Barter      bool     `json:"barter"`
	Price       float64  `json:"price"`
	Currency    string   `json:"currency"`
	Description string   `json:"description"`
	FeatureIDs  []int    `json:"feature_ids"`
	SellerName  string   `json:"seller_name"`
	SellerPhone string   `json:"seller_phone"`
	// Optional extras (all columns already exist: schema.sql + 004_ev.sql)
	VIN          *string  `json:"vin"`
	BatteryKWh   *float64 `json:"battery_kwh"`
	MarketOrigin *string  `json:"market_origin"`
	HasDamage    bool     `json:"has_damage"`
	IsPainted    bool     `json:"is_painted"`
	OwnersCount  *int     `json:"owners_count"`
	ImageURLs    []string `json:"image_urls"`
	UserID       int64    `json:"-"` // set from the session, never from the request body
}
