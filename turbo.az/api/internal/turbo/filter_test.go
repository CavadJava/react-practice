package turbo

import (
	"net/url"
	"reflect"
	"strings"
	"testing"
)

const sample = "https://turbo.az/autos?q%5Bmake%5D%5B%5D=280&q%5Bmodel%5D%5B%5D=7339&q%5Bused%5D=1&q%5Bregion%5D%5B%5D=7&q%5Bprice_from%5D=12&q%5Bprice_to%5D=122&q%5Bcurrency%5D=usd&q%5Bloan%5D=1&q%5Bcategory%5D%5B%5D=127&q%5Byear_from%5D=2026&q%5Byear_to%5D=2025&q%5Bcolor%5D%5B%5D=5&q%5Bfuel_type%5D%5B%5D=1&q%5Bgear%5D%5B%5D=1&q%5Btransmission%5D%5B%5D=2&q%5Bengine_volume_from%5D=0&q%5Bengine_volume_to%5D=100&q%5Bpower_from%5D=12&q%5Bpower_to%5D=12&q%5Bmileage_from%5D=12&q%5Bmileage_to%5D=1212&q%5Bonly_shops%5D=0&q%5Bseats_count%5D%5B%5D=2&q%5Bmarket%5D%5B%5D=2&q%5Bcrashed%5D=0&q%5Bpainted%5D=0&q%5Bfor_spare_parts%5D=1&q%5Bextras%5D%5B%5D=4&q%5Bextras%5D%5B%5D=5&q%5Bextras%5D%5B%5D=7&q%5Bextras%5D%5B%5D=8&q%5Bextras%5D%5B%5D=9&q%5Bextras%5D%5B%5D=10&q%5Bextras%5D%5B%5D=11&q%5Bextras%5D%5B%5D=12&q%5Bextras%5D%5B%5D=13&q%5Bextras%5D%5B%5D=14&q%5Bextras%5D%5B%5D=15&q%5Bextras%5D%5B%5D=16&q%5Bextras%5D%5B%5D=17&q%5Bextras%5D%5B%5D=18&q%5Bextras%5D%5B%5D=51&q%5Bextras%5D%5B%5D=52&q%5Bextras%5D%5B%5D=53&q%5Bextras%5D%5B%5D=54&q%5Bavailability_status%5D=available"

func TestParseSample(t *testing.T) {
	f, err := Parse(sample)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(f.Make, []int{280}) || !reflect.DeepEqual(f.Model, []string{"7339"}) {
		t.Fatalf("make/model: %v %v", f.Make, f.Model)
	}
	if *f.YearFrom != 2025 || *f.YearTo != 2026 {
		t.Fatalf("year range should be swapped, got %d-%d", *f.YearFrom, *f.YearTo)
	}
	if f.Currency != "usd" || *f.Used != 1 || *f.Crashed != 0 || *f.OnlyShops != 0 || f.Availability != "available" {
		t.Fatalf("scalars: %+v", f)
	}
	if len(f.Extras) != 18 || *f.EngineFrom != 0 {
		t.Fatalf("extras=%d engine_from=%v", len(f.Extras), f.EngineFrom)
	}
}

func TestRoundTrip(t *testing.T) {
	f, _ := Parse(sample)
	g, err := Parse(f.URL())
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(f, g) {
		t.Fatalf("round trip mismatch\n%+v\n%+v", f, g)
	}
	u, _ := url.Parse(f.URL())
	if u.Host != "turbo.az" || u.Path != "/autos" {
		t.Fatalf("bad url %s", f.URL())
	}
}

func TestModelNeedsMake(t *testing.T) {
	f, _ := Parse("q[model][]=7339")
	if f.Model != nil {
		t.Fatal("model without make must be dropped")
	}
}

func TestModelGroup(t *testing.T) {
	f, _ := Parse("q[make][]=3&q[model][]=group1&q[model][]=evil'")
	if len(f.Model) != 1 || f.Model[0] != "group1" || !strings.Contains(f.URL(), "q%5Bmodel%5D%5B%5D=group1") {
		t.Fatalf("%v %s", f.Model, f.URL())
	}
}
