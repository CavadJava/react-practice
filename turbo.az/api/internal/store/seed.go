package store

import (
	"fmt"
	"math/rand"
	"strconv"
	"time"

	"turboaz/api/internal/turbo"
)

// Seed generates n deterministic demo listings drawn from the catalog.
func Seed(n int) []Car {
	r := rand.New(rand.NewSource(42))
	cat := turbo.Default
	pick := func(o []turbo.Option) int { return o[r.Intn(len(o))].ID }
	now := time.Now()
	curs := []string{"azn", "azn", "azn", "usd", "eur"}
	out := make([]Car, 0, n)
	for i := 1; i <= n; i++ {
		mk := cat.Makes[r.Intn(len(cat.Makes))]
		md := mk.Models[r.Intn(len(mk.Models))]
		year := 2008 + r.Intn(19)
		used := year < 2025 || r.Intn(3) > 0
		fuel := pick(cat.Fuel)
		engine := 1200 + r.Intn(30)*100
		if mk.Name == "Tesla" {
			fuel, engine = 4, 0
		}
		if fuel == 4 {
			engine = 0
		}
		mileage := 0
		if used {
			mileage = (2027 - year) * (8000 + r.Intn(15000))
		}
		cur := curs[r.Intn(len(curs))]
		price := int(float64((60_000 - (2027-year)*2500 + r.Intn(40_000))) / Rates[cur])
		if price < 3000 {
			price = 3000 + r.Intn(3000)
		}
		var extras []int
		for _, e := range cat.Extras {
			if r.Intn(2) == 0 {
				extras = append(extras, e.ID)
			}
		}
		out = append(out, Car{
			ID: i, Make: mk.ID, Model: atoiMust(md.ID), Title: mk.Name + " " + md.Name,
			Price: price, Currency: cur, Year: year, Mileage: mileage, EngineVolume: engine,
			Power: 90 + r.Intn(400), Region: pick(cat.Regions), Category: pick(cat.Categories),
			Color: pick(cat.Colors), FuelType: fuel, Gear: pick(cat.Gear), Transmission: pick(cat.Trans),
			Seats: pick(cat.Seats), Market: pick(cat.Market), Extras: extras,
			Used: used, Loan: r.Intn(3) == 0, Barter: r.Intn(5) == 0, Shop: r.Intn(4) == 0,
			Crashed: r.Intn(6) == 0, Painted: r.Intn(4) == 0, ForSpareParts: r.Intn(25) == 0,
			InTransit: r.Intn(10) == 0, Vip: r.Intn(8) == 0,
			Images:    []string{fmt.Sprintf("/api/img/%d/0.svg", i), fmt.Sprintf("/api/img/%d/1.svg", i), fmt.Sprintf("/api/img/%d/2.svg", i), fmt.Sprintf("/api/img/%d/3.svg", i)},
			CreatedAt: now.Add(-time.Duration(r.Intn(60*24)) * time.Minute * 30),
		})
	}
	return out
}

func atoiMust(s string) int { n, _ := strconv.Atoi(s); return n }
