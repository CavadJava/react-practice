// Package valuation: market price estimate for a make/model/year/mileage from comparable
// listings in OUR database. The statistics (outliers, mileage regression, histogram,
// confidence) are ported unchanged from turbo.az/api/internal/turbo/valuation.go.
package valuation

import (
	"math"
	"sort"
)

type Comp struct {
	ID       int64  `json:"id"`
	Title    string `json:"title"`
	City     string `json:"city"`
	Image    string `json:"image,omitempty"`
	Visible  bool   `json:"visible"` // false = turbo.az import (counted, but no public page)
	Year     int    `json:"year"`
	Km       int    `json:"km"`
	PriceAZN int    `json:"price_azn"`
}
type Bucket struct {
	From  int `json:"from"`
	To    int `json:"to"`
	Count int `json:"count"`
}
type YearStat struct {
	Year   int `json:"year"`
	Count  int `json:"count"`
	Median int `json:"median"`
}
type Valuation struct {
	N        int `json:"n"`
	Median   int `json:"median"`
	P25      int `json:"p25"`
	P75      int `json:"p75"`
	Min      int `json:"min"`
	Max      int `json:"max"`
	Estimate int `json:"estimate"` // median adjusted to the requested mileage
	Low      int `json:"low"`      // fair range around the estimate
	High     int `json:"high"`
	// AZN lost per 10 000 km in this sample (0 when the sample is too small/flat)
	PerKm10k int        `json:"per_10k_km"`
	Hist     []Bucket   `json:"histogram"`
	ByYear   []YearStat `json:"by_year"`
	Comps    []Comp     `json:"comps"` // all comparable listings, nearest in mileage first
	// Confidence by sample size: "low" (<8), "medium" (8–19), "high" (≥20)
	Confidence string `json:"confidence"`
	// Basis: "year" = only the requested year (enough listings), "years" = year ±1
	Basis    string `json:"basis"`
	Outliers int    `json:"outliers"` // listings dropped as price outliers (1.5×IQR)
}

func pct(sorted []int, p float64) int {
	if len(sorted) == 0 {
		return 0
	}
	pos := p * float64(len(sorted)-1)
	lo := int(math.Floor(pos))
	hi := int(math.Ceil(pos))
	return int(math.Round(float64(sorted[lo]) + (pos-float64(lo))*float64(sorted[hi]-sorted[lo])))
}

const minSameYear = 5

// computeFor picks the sample (exact year when it has ≥5 listings, else year ±1),
// drops price outliers, then computes. by_year always covers all three years.
func ComputeFor(all []Comp, year, km int) Valuation {
	same := []Comp{}
	for _, c := range all {
		if c.Year == year {
			same = append(same, c)
		}
	}
	sample, basis := all, "years"
	if len(same) >= minSameYear {
		sample, basis = same, "year"
	}
	kept, dropped := dropOutliers(sample)
	v := compute(kept, km)
	v.Basis, v.Outliers = basis, dropped
	v.ByYear = yearStats(all)
	return v
}

// dropOutliers removes prices outside [P25-1.5·IQR, P75+1.5·IQR] (needs ≥6 listings).
func dropOutliers(cs []Comp) ([]Comp, int) {
	if len(cs) < 6 {
		return cs, 0
	}
	ps := make([]int, len(cs))
	for i, c := range cs {
		ps[i] = c.PriceAZN
	}
	sort.Ints(ps)
	q1, q3 := pct(ps, .25), pct(ps, .75)
	iqr := float64(q3 - q1)
	lo, hi := float64(q1)-1.5*iqr, float64(q3)+1.5*iqr
	out := make([]Comp, 0, len(cs))
	for _, c := range cs {
		if p := float64(c.PriceAZN); p >= lo && p <= hi {
			out = append(out, c)
		}
	}
	return out, len(cs) - len(out)
}

func yearStats(cs []Comp) []YearStat {
	byYear := map[int][]int{}
	for _, c := range cs {
		byYear[c.Year] = append(byYear[c.Year], c.PriceAZN)
	}
	out := []YearStat{}
	for y, ps := range byYear {
		sort.Ints(ps)
		out = append(out, YearStat{Year: y, Count: len(ps), Median: pct(ps, .5)})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Year < out[j].Year })
	return out
}

// compute derives the statistics; split out so it can be tested offline.
func compute(comps []Comp, km int) Valuation {
	v := Valuation{N: len(comps), Comps: comps, Hist: []Bucket{}, ByYear: []YearStat{}}
	if len(comps) == 0 {
		v.Comps = []Comp{}
		return v
	}
	prices := make([]int, len(comps))
	for i, c := range comps {
		prices[i] = c.PriceAZN
	}
	sort.Ints(prices)
	v.Min, v.Max = prices[0], prices[len(prices)-1]
	v.P25, v.Median, v.P75 = pct(prices, .25), pct(prices, .5), pct(prices, .75)
	v.Estimate, v.Low, v.High = v.Median, v.P25, v.P75

	// Mileage adjustment: least-squares slope of price over km (needs a real spread).
	if len(comps) >= 8 && km > 0 {
		var sx, sy, sxx, sxy float64
		for _, c := range comps {
			x, y := float64(c.Km), float64(c.PriceAZN)
			sx, sy, sxx, sxy = sx+x, sy+y, sxx+x*x, sxy+x*y
		}
		n := float64(len(comps))
		den := n*sxx - sx*sx
		if den > 0 {
			slope := (n*sxy - sx*sy) / den // AZN per km (normally negative)
			if slope < 0 {
				mean := sx / n
				shift := slope * (float64(km) - mean)
				// never move further than the observed spread
				shift = math.Max(math.Min(shift, float64(v.P75-v.Median)), -float64(v.Median-v.P25))
				v.Estimate = int(math.Round(float64(v.Median) + shift))
				v.Low = int(math.Round(float64(v.P25) + shift))
				v.High = int(math.Round(float64(v.P75) + shift))
				v.PerKm10k = int(math.Round(-slope * 10000))
			}
		}
	}

	// Histogram: 8 equal buckets between P5 and P95 (outliers fold into the edges).
	lo, hi := pct(prices, .05), pct(prices, .95)
	if hi > lo {
		step := (hi - lo + 7) / 8
		for i := 0; i < 8; i++ {
			v.Hist = append(v.Hist, Bucket{From: lo + i*step, To: lo + (i+1)*step})
		}
		for _, p := range prices {
			i := (p - lo) / step
			v.Hist[max(0, min(7, i))].Count++
		}
	}

	v.ByYear = yearStats(comps)

	// Small samples give an unrealistically narrow P25–P75: keep the range at least ±5%.
	if minHalf := int(math.Round(float64(v.Estimate) * 0.05)); v.Estimate-v.Low < minHalf || v.High-v.Estimate < minHalf {
		v.Low, v.High = min(v.Low, v.Estimate-minHalf), max(v.High, v.Estimate+minHalf)
	}
	switch {
	case v.N >= 20:
		v.Confidence = "high"
	case v.N >= 8:
		v.Confidence = "medium"
	default:
		v.Confidence = "low"
	}

	// Comparable listings: closest mileage first (all of them; the page filters/limits).
	sort.SliceStable(v.Comps, func(i, j int) bool {
		return abs(v.Comps[i].Km-km) < abs(v.Comps[j].Km-km)
	})
	return v
}

func abs(n int) int {
	if n < 0 {
		return -n
	}
	return n
}
