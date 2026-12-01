package store

import (
	"testing"

	"turboaz/api/internal/turbo"
)

func TestMatch(t *testing.T) {
	c := Car{Make: 280, Model: 7339, Price: 50000, Currency: "usd", Year: 2025, Used: true, Extras: []int{4, 5, 7}}
	cases := []struct {
		q    string
		want bool
	}{
		{"q[make][]=280&q[model][]=7339", true},
		{"q[make][]=1", false},
		{"q[price_to]=60000&q[currency]=usd", true},
		{"q[price_to]=60000&q[currency]=azn", false}, // 50k USD = 85k AZN
		{"q[extras][]=4&q[extras][]=7", true},
		{"q[extras][]=4&q[extras][]=8", false},
		{"q[used]=0", false},
		{"q[year_from]=2026&q[year_to]=2025", true}, // swapped
		{"q[loan]=1", false},
		{"q[crashed]=0", true},
	}
	for _, tc := range cases {
		f, _ := turbo.Parse(tc.q)
		if got := Match(c, f); got != tc.want {
			t.Errorf("%s: got %v want %v", tc.q, got, tc.want)
		}
	}
}

func TestSearchPaging(t *testing.T) {
	s := New(Seed(100))
	p := s.Search(turbo.Filter{}, 2, 30)
	if p.Total != 100 || len(p.Items) != 30 || p.Pages != 4 {
		t.Fatalf("%+v", p)
	}
}

func TestTurboFlagSemantics(t *testing.T) {
	crashed := Car{Crashed: true, InTransit: true}
	for q, want := range map[string]bool{
		"q[crashed]=1":                     true,  // turbo.az default: any
		"q[crashed]=0":                     false, // "Vuruğu yoxdur"
		"q[availability_status]=order":     true,  // "Sifarişlə"
		"q[availability_status]=available": false,
	} {
		f, _ := turbo.Parse(q)
		if got := Match(crashed, f); got != want {
			t.Errorf("%s: got %v want %v", q, got, want)
		}
	}
}
