// Package turbo models turbo.az's /autos search filter. Filter round-trips the
// exact query-string scheme turbo.az uses (q[make][]=280&q[price_to]=122&...),
// so a pasted turbo.az URL can be parsed, applied locally and rebuilt.
package turbo

import (
	"net/url"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
)

const Base = "https://turbo.az/autos"

var modelIDRe = regexp.MustCompile(`^(group)?\d{1,9}$`)

// Filter mirrors every q[...] parameter. Empty slices / nil pointers / "" mean
// "no constraint". Tri-state flags (used, loan, crashed…) are *int so that 0 is
// distinguishable from "not set".
type Filter struct {
	Make     []int    `json:"make,omitempty"`
	Model    []string `json:"model,omitempty"` // "7339" or a group like "group1"
	Region   []int    `json:"region,omitempty"`
	Category []int    `json:"category,omitempty"` // ban növü
	Color    []int    `json:"color,omitempty"`
	FuelType []int    `json:"fuel_type,omitempty"`
	Gear     []int    `json:"gear,omitempty"`         // ötürücü (ön/arxa/tam)
	Trans    []int    `json:"transmission,omitempty"` // sürətlər qutusu
	Seats    []int    `json:"seats_count,omitempty"`
	Market   []int    `json:"market,omitempty"` // hansı bazar üçün yığılıb
	Extras   []int    `json:"extras,omitempty"` // avadanlıq (hamısı olmalıdır)

	PriceFrom   *int   `json:"price_from,omitempty"`
	PriceTo     *int   `json:"price_to,omitempty"`
	Currency    string `json:"currency,omitempty"` // azn | usd | eur
	YearFrom    *int   `json:"year_from,omitempty"`
	YearTo      *int   `json:"year_to,omitempty"`
	EngineFrom  *int   `json:"engine_volume_from,omitempty"` // sm³
	EngineTo    *int   `json:"engine_volume_to,omitempty"`
	PowerFrom   *int   `json:"power_from,omitempty"` // a.g.
	PowerTo     *int   `json:"power_to,omitempty"`
	MileageFrom *int   `json:"mileage_from,omitempty"` // km
	MileageTo   *int   `json:"mileage_to,omitempty"`

	Used          *int   `json:"used,omitempty"` // 0 yeni, 1 sürülmüş
	Loan          *int   `json:"loan,omitempty"`
	Barter        *int   `json:"barter,omitempty"`
	OnlyShops     *int   `json:"only_shops,omitempty"` // 1 salon, 0 fərdi
	Crashed       *int   `json:"crashed,omitempty"`    // 0 = vuruğu yoxdur
	Painted       *int   `json:"painted,omitempty"`    // 0 = rənglənməyib
	ForSpareParts *int   `json:"for_spare_parts,omitempty"`
	Availability  string `json:"availability_status,omitempty"` // available | order
	Sort          string `json:"sort,omitempty"`
	// VIP switches to turbo.az's /autos/vip listing (not a q[...] param).
	VIP bool `json:"vip,omitempty"` // date | price_asc | price_desc | mileage | reg_year
}

var listKeys = []string{"make", "region", "category", "color", "fuel_type", "gear", "transmission", "seats_count", "market", "extras"}

func (f *Filter) list(k string) *[]int {
	return map[string]*[]int{
		"make": &f.Make, "region": &f.Region, "category": &f.Category, "color": &f.Color,
		"fuel_type": &f.FuelType, "gear": &f.Gear, "transmission": &f.Trans, "seats_count": &f.Seats,
		"market": &f.Market, "extras": &f.Extras,
	}[k]
}

var intKeys = []string{"price_from", "price_to", "year_from", "year_to", "engine_volume_from", "engine_volume_to",
	"power_from", "power_to", "mileage_from", "mileage_to", "used", "loan", "barter", "only_shops", "crashed", "painted", "for_spare_parts"}

func (f *Filter) num(k string) **int {
	return map[string]**int{
		"price_from": &f.PriceFrom, "price_to": &f.PriceTo, "year_from": &f.YearFrom, "year_to": &f.YearTo,
		"engine_volume_from": &f.EngineFrom, "engine_volume_to": &f.EngineTo, "power_from": &f.PowerFrom,
		"power_to": &f.PowerTo, "mileage_from": &f.MileageFrom, "mileage_to": &f.MileageTo, "used": &f.Used,
		"loan": &f.Loan, "barter": &f.Barter, "only_shops": &f.OnlyShops, "crashed": &f.Crashed,
		"painted": &f.Painted, "for_spare_parts": &f.ForSpareParts,
	}[k]
}

// key extracts "make" from "q[make][]" or "q[make]".
func key(raw string) (string, bool) {
	if !strings.HasPrefix(raw, "q[") {
		return "", false
	}
	k, _, ok := strings.Cut(raw[2:], "]")
	return k, ok
}

// FromValues parses turbo.az-style query values. Unknown keys are ignored.
func FromValues(v url.Values) Filter {
	var f Filter
	for raw, vals := range v {
		k, ok := key(raw)
		if !ok {
			continue
		}
		if k == "model" {
			for _, s := range vals {
				if s = strings.TrimSpace(s); modelIDRe.MatchString(s) && !slices.Contains(f.Model, s) {
					f.Model = append(f.Model, s)
				}
			}
			sort.Strings(f.Model)
			continue
		}
		if p := f.list(k); p != nil {
			for _, s := range vals {
				if n, err := strconv.Atoi(strings.TrimSpace(s)); err == nil && !contains(*p, n) {
					*p = append(*p, n)
				}
			}
			sort.Ints(*p)
			continue
		}
		val := strings.TrimSpace(vals[len(vals)-1])
		if p := f.num(k); p != nil {
			if n, err := strconv.Atoi(val); err == nil {
				*p = &n
			}
			continue
		}
		switch k {
		case "currency":
			if val == "azn" || val == "usd" || val == "eur" {
				f.Currency = val
			}
		case "availability_status":
			f.Availability = val
		case "sort":
			f.Sort = val
		}
	}
	f.normalize()
	return f
}

// Parse accepts a full turbo.az URL or a bare query string.
func Parse(raw string) (Filter, error) {
	raw = strings.TrimSpace(raw)
	if i := strings.IndexByte(raw, '?'); i >= 0 {
		raw = raw[i+1:]
	}
	v, err := url.ParseQuery(raw)
	if err != nil {
		return Filter{}, err
	}
	return FromValues(v), nil
}

// normalize swaps inverted ranges (e.g. year_from=2026&year_to=2025) and drops
// models when no make is chosen — the same corrections turbo.az applies.
func (f *Filter) normalize() {
	swap := func(a, b **int) {
		if *a != nil && *b != nil && **a > **b {
			*a, *b = *b, *a
		}
	}
	swap(&f.PriceFrom, &f.PriceTo)
	swap(&f.YearFrom, &f.YearTo)
	swap(&f.EngineFrom, &f.EngineTo)
	swap(&f.PowerFrom, &f.PowerTo)
	swap(&f.MileageFrom, &f.MileageTo)
	if len(f.Make) == 0 {
		f.Model = nil
	}
}

// Values encodes the filter in turbo.az's scheme.
func (f Filter) Values() url.Values {
	v := url.Values{}
	for _, k := range listKeys {
		for _, n := range *f.list(k) {
			v.Add("q["+k+"][]", strconv.Itoa(n))
		}
	}
	for _, m := range f.Model {
		v.Add("q[model][]", m)
	}
	for _, k := range intKeys {
		if p := *f.num(k); p != nil {
			v.Set("q["+k+"]", strconv.Itoa(*p))
		}
	}
	if f.Currency != "" {
		v.Set("q[currency]", f.Currency)
	}
	if f.Availability != "" {
		v.Set("q[availability_status]", f.Availability)
	}
	if f.Sort != "" {
		v.Set("q[sort]", f.Sort)
	}
	return v
}

// URL returns the turbo.az search URL for this filter.
func (f Filter) URL() string {
	q := f.Values().Encode()
	if q == "" {
		return f.BaseURL()
	}
	return f.BaseURL() + "?" + q
}

// BaseURL is /autos, or /autos/vip for VIP-only searches.
func (f Filter) BaseURL() string {
	if f.VIP {
		return Base + "/vip"
	}
	return Base
}

func contains(xs []int, n int) bool {
	for _, x := range xs {
		if x == n {
			return true
		}
	}
	return false
}
