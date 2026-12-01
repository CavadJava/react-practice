package kub

import (
	"net/url"
	"os"
	"strings"
	"testing"
)

func TestParseArendaHTML(t *testing.T) {
	f, err := os.Open("testdata/arenda_search.html")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	res, err := ParseArendaHTML(f)
	if err != nil {
		t.Fatal(err)
	}
	if res.Total != 1130 || len(res.Items) < 10 {
		t.Fatalf("total=%d items=%d", res.Total, len(res.Items))
	}
	for _, it := range res.Items {
		if !strings.HasPrefix(it.URL, "https://arenda.az/") || it.Price == 0 || it.Deal != "Satılır" {
			t.Errorf("bad item %+v", it)
		}
		if !strings.HasPrefix(it.Rooms, "3") {
			t.Errorf("expected 3 rooms, got %q", it.Rooms)
		}
	}
}

func TestBuildArendaURLWhitelist(t *testing.T) {
	u := BuildArendaURL(url.Values{"elan_novu[1]": {"1"}, "metro[]": {"42"}, "otaq": {"3"}, "evil": {"x"}, "price_max": {"1e9"}})
	for _, want := range []string{"elan_novu%5B1%5D=1", "metro%5B%5D=42", "otaq=3", "axtar="} {
		if !strings.Contains(u, want) {
			t.Errorf("missing %s in %s", want, u)
		}
	}
	if strings.Contains(u, "evil") || strings.Contains(u, "price_max") {
		t.Errorf("not whitelisted: %s", u)
	}
}
