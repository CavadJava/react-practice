// Package store keeps car listings in memory and applies turbo.Filter to them.
package store

import (
	"errors"
	"slices"
	"sort"
	"strconv"
	"sync"
	"time"

	"turboaz/api/internal/turbo"
)

type Car struct {
	ID            int       `json:"id"`
	Make          int       `json:"make"`
	Model         int       `json:"model"`
	Title         string    `json:"title"`
	Price         int       `json:"price"`    // in Currency
	Currency      string    `json:"currency"` // azn | usd | eur
	Year          int       `json:"year"`
	Mileage       int       `json:"mileage"`       // km
	EngineVolume  int       `json:"engine_volume"` // sm³, 0 for EV
	Power         int       `json:"power"`         // a.g.
	Region        int       `json:"region"`
	Category      int       `json:"category"`
	Color         int       `json:"color"`
	FuelType      int       `json:"fuel_type"`
	Gear          int       `json:"gear"`
	Transmission  int       `json:"transmission"`
	Seats         int       `json:"seats_count"`
	Market        int       `json:"market"`
	Extras        []int     `json:"extras"`
	Used          bool      `json:"used"`
	Loan          bool      `json:"loan"`
	Barter        bool      `json:"barter"`
	Shop          bool      `json:"shop"`
	Crashed       bool      `json:"crashed"`
	Painted       bool      `json:"painted"`
	ForSpareParts bool      `json:"for_spare_parts"`
	InTransit     bool      `json:"in_transit"`
	Vip           bool      `json:"vip"`
	Images        []string  `json:"images"`
	CreatedAt     time.Time `json:"created_at"`
}

type Page struct {
	Items    []Car  `json:"items"`
	Total    int    `json:"total"`
	Page     int    `json:"page"`
	Pages    int    `json:"pages"`
	TurboURL string `json:"turbo_url"`
}

var ErrNotFound = errors.New("not found")

// AZN per unit — used to compare prices across currencies.
var Rates = map[string]float64{"azn": 1, "usd": 1.7, "eur": 1.85}

func toAZN(price int, cur string) float64 {
	r, ok := Rates[cur]
	if !ok {
		r = 1
	}
	return float64(price) * r
}

type Store struct {
	mu   sync.RWMutex
	cars []Car
}

func New(cars []Car) *Store { return &Store{cars: cars} }

func in(xs []int, n int) bool {
	if len(xs) == 0 {
		return true
	}
	for _, x := range xs {
		if x == n {
			return true
		}
	}
	return false
}

func rng(v int, lo, hi *int) bool {
	return (lo == nil || v >= *lo) && (hi == nil || v <= *hi)
}

func flag(v bool, want *int) bool { return want == nil || v == (*want == 1) }

// Match reports whether c satisfies every constraint in f.
func Match(c Car, f turbo.Filter) bool {
	if !in(f.Make, c.Make) || !(len(f.Model) == 0 || slices.Contains(f.Model, strconv.Itoa(c.Model))) || !in(f.Region, c.Region) || !in(f.Category, c.Category) ||
		!in(f.Color, c.Color) || !in(f.FuelType, c.FuelType) || !in(f.Gear, c.Gear) || !in(f.Trans, c.Transmission) ||
		!in(f.Seats, c.Seats) || !in(f.Market, c.Market) {
		return false
	}
	for _, e := range f.Extras { // every requested extra must be present
		if !contains(c.Extras, e) {
			return false
		}
	}
	if f.PriceFrom != nil || f.PriceTo != nil {
		cur := f.Currency
		if cur == "" {
			cur = "azn"
		}
		p := toAZN(c.Price, c.Currency)
		if f.PriceFrom != nil && p < toAZN(*f.PriceFrom, cur) || f.PriceTo != nil && p > toAZN(*f.PriceTo, cur) {
			return false
		}
	}
	if !rng(c.Year, f.YearFrom, f.YearTo) || !rng(c.EngineVolume, f.EngineFrom, f.EngineTo) ||
		!rng(c.Power, f.PowerFrom, f.PowerTo) || !rng(c.Mileage, f.MileageFrom, f.MileageTo) {
		return false
	}
	if !flag(c.Used, f.Used) || !flag(c.Shop, f.OnlyShops) ||
		// turbo.az: crashed/painted=0 means "not crashed/painted"; 1 (the form default) means "any"
		f.Crashed != nil && *f.Crashed == 0 && c.Crashed || f.Painted != nil && *f.Painted == 0 && c.Painted {
		return false
	}
	// loan / barter / for_spare_parts are opt-in on turbo.az: only "1" constrains.
	if f.Loan != nil && *f.Loan == 1 && !c.Loan || f.Barter != nil && *f.Barter == 1 && !c.Barter ||
		f.ForSpareParts != nil && *f.ForSpareParts == 1 && !c.ForSpareParts {
		return false
	}
	switch f.Availability {
	case "available":
		return !c.InTransit
	case "order": // "Sifarişlə"
		return c.InTransit
	}
	return true
}

func contains(xs []int, n int) bool {
	for _, x := range xs {
		if x == n {
			return true
		}
	}
	return false
}

func (s *Store) Search(f turbo.Filter, page, limit int) Page {
	s.mu.RLock()
	out := make([]Car, 0, 64)
	for _, c := range s.cars {
		if Match(c, f) {
			out = append(out, c)
		}
	}
	s.mu.RUnlock()

	sortCars(out, f.Sort)
	if limit <= 0 || limit > 60 {
		limit = 24
	}
	if page < 1 {
		page = 1
	}
	start := min((page-1)*limit, len(out))
	end := min(start+limit, len(out))
	return Page{Items: out[start:end], Total: len(out), Page: page, Pages: (len(out) + limit - 1) / limit, TurboURL: f.URL()}
}

func sortCars(cs []Car, mode string) {
	less := map[string]func(a, b Car) bool{
		"price_asc":  func(a, b Car) bool { return toAZN(a.Price, a.Currency) < toAZN(b.Price, b.Currency) },
		"price_desc": func(a, b Car) bool { return toAZN(a.Price, a.Currency) > toAZN(b.Price, b.Currency) },
		"mileage":    func(a, b Car) bool { return a.Mileage < b.Mileage },
		"reg_year":   func(a, b Car) bool { return a.Year > b.Year },
	}[mode]
	if less == nil {
		less = func(a, b Car) bool {
			if a.Vip != b.Vip {
				return a.Vip
			}
			return a.CreatedAt.After(b.CreatedAt)
		}
	}
	sort.SliceStable(cs, func(i, j int) bool { return less(cs[i], cs[j]) })
}

func (s *Store) Get(id int) (Car, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, c := range s.cars {
		if c.ID == id {
			return c, nil
		}
	}
	return Car{}, ErrNotFound
}
