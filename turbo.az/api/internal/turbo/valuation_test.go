package turbo

import "testing"

func TestParseAttrs(t *testing.T) {
	y, km, ok := parseAttrs("2020, 75 kWh, 143 232 km")
	if !ok || y != 2020 || km != 143232 {
		t.Fatalf("%d %d %v", y, km, ok)
	}
	if _, _, ok := parseAttrs("1.4 L"); ok {
		t.Fatal("no year/km must fail")
	}
}

func TestCompute(t *testing.T) {
	// price falls 1000 AZN per 10 000 km around 30 000 AZN
	var comps []Comp
	for i := 0; i < 20; i++ {
		km := i * 10000
		comps = append(comps, Comp{Year: 2020, Km: km, PriceAZN: 30000 - i*1000})
	}
	v := compute(comps, 0)
	if v.N != 20 || v.Median != 20500 || v.Min != 11000 || v.Max != 30000 {
		t.Fatalf("stats: %+v", v)
	}
	low := compute(comps, 20000)
	if low.Estimate <= v.Median || low.PerKm10k != 1000 {
		t.Fatalf("low-mileage car should be worth more: est=%d median=%d per10k=%d", low.Estimate, v.Median, low.PerKm10k)
	}
	if len(low.Hist) != 8 || len(low.ByYear) != 1 || len(low.Comps) != 20 || low.Comps[0].Km != 20000 {
		t.Fatalf("hist=%d byYear=%d comps=%d first=%d", len(low.Hist), len(low.ByYear), len(low.Comps), low.Comps[0].Km)
	}
	if e := compute(nil, 0); e.N != 0 || e.Comps == nil {
		t.Fatal("empty sample")
	}
}

func TestComputeForYearAndOutliers(t *testing.T) {
	var cs []Comp
	for i := 0; i < 8; i++ { // 2017 cheap, 2018 mid, 2019 expensive
		cs = append(cs, Comp{Year: 2017, Km: 100000, PriceAZN: 25000 + i*100},
			Comp{Year: 2018, Km: 100000, PriceAZN: 35000 + i*100},
			Comp{Year: 2019, Km: 100000, PriceAZN: 39000 + i*100})
	}
	cs = append(cs, Comp{Year: 2018, Km: 100000, PriceAZN: 9000}) // broken/typo price
	v := computeFor(cs, 2018, 0)
	if v.Basis != "year" || v.Outliers != 1 || v.N != 8 || v.Median < 35000 || v.Median > 35800 {
		t.Fatalf("basis=%s outliers=%d n=%d median=%d", v.Basis, v.Outliers, v.N, v.Median)
	}
	if len(v.ByYear) != 3 {
		t.Fatalf("by_year should cover all years: %v", v.ByYear)
	}
	few := computeFor(cs[:6], 2018, 0) // only 2 listings of 2018 → falls back to ±1
	if few.Basis != "years" {
		t.Fatalf("basis=%s", few.Basis)
	}
}

func TestSmallSampleRange(t *testing.T) {
	cs := []Comp{{Year: 2024, PriceAZN: 49999}, {Year: 2024, PriceAZN: 50000}, {Year: 2024, PriceAZN: 50000}, {Year: 2024, PriceAZN: 51900}, {Year: 2024, PriceAZN: 38900}}
	v := compute(cs, 0)
	if v.Confidence != "low" || v.Estimate-v.Low < 2400 || v.High-v.Estimate < 2400 {
		t.Fatalf("conf=%s est=%d range=%d–%d", v.Confidence, v.Estimate, v.Low, v.High)
	}
}
