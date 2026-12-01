package kub

import (
	"net/url"
	"os"
	"strings"
	"testing"
)

func TestParseIpotekaHTML(t *testing.T) {
	f, _ := os.Open("testdata/ipoteka_search.html")
	defer f.Close()
	res, err := ParseIpotekaHTML(f)
	if err != nil {
		t.Fatal(err)
	}
	if res.Total != 21 || len(res.Items) < 15 {
		t.Fatalf("total=%d items=%d", res.Total, len(res.Items))
	}
	for _, it := range res.Items {
		if !strings.HasPrefix(it.URL, "https://ipoteka.az/elan/") || it.Price == 0 || it.Rooms != "3 otaq" || it.Deal != "Satılır" {
			t.Errorf("bad item %+v", it)
		}
	}
}

func TestParseBinamHTML(t *testing.T) {
	f, _ := os.Open("testdata/binam_search.html")
	defer f.Close()
	res, err := ParseBinamHTML(f)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Items) < 15 || res.Pages < 2 {
		t.Fatalf("items=%d pages=%d", len(res.Items), res.Pages)
	}
	for _, it := range res.Items {
		if !strings.HasPrefix(it.URL, "https://binam.az/items/") || it.Price == 0 || it.Rooms != "3 otaq" || len(it.Location) == 0 {
			t.Errorf("bad item %+v", it)
		}
	}
}

func TestSiteURLWhitelists(t *testing.T) {
	u := BuildIpotekaURL(url.Values{"ad_type": {"0"}, "room_count[]": {"3"}, "adsTextSearch": {"Yasamal"}, "evil": {"x"}, "city_id": {"3;drop"}})
	if strings.Contains(u, "evil") || strings.Contains(u, "drop") || !strings.Contains(u, "adsTextSearch=Yasamal") {
		t.Fatal(u)
	}
	b := BuildBinamURL(url.Values{"district_id": {"9"}, "rooms_min": {"3"}, "x": {"1"}})
	if b != "https://binam.az/items?district_id=9&rooms_min=3" {
		t.Fatal(b)
	}
}

func TestParseUnvanHTML(t *testing.T) {
	f, _ := os.Open("testdata/unvan_search.html")
	defer f.Close()
	res, err := ParseUnvanHTML(f)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Items) < 10 {
		t.Fatalf("items=%d", len(res.Items))
	}
	rooms := 0
	for _, it := range res.Items {
		if !strings.HasPrefix(it.URL, "https://unvan.az/") || it.ID == "" || it.Category == "" {
			t.Errorf("bad item %+v", it)
		}
		if it.Rooms != "" {
			rooms++
		}
	}
	if rooms == 0 {
		t.Error("no rooms parsed from titles")
	}
	if u := BuildUnvanURL(url.Values{"query": {"Yasamal 3 otaqlı"}, "catid": {"261"}, "hhh": {"token"}}); strings.Contains(u, "hhh") || !strings.Contains(u, "catid=261") {
		t.Fatal(u)
	}
}

func TestParseEvvHTML(t *testing.T) {
	f, _ := os.Open("testdata/evv_search.html")
	defer f.Close()
	res, err := ParseEvvHTML(f)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Items) != 24 || res.Total <= 24 {
		t.Fatalf("items=%d total=%d", len(res.Items), res.Total)
	}
	for _, it := range res.Items {
		if !strings.HasPrefix(it.URL, "https://www.evv.az/") || it.Price == 0 || it.Rooms != "2 otaq" || it.Deal != "Kirayə" {
			t.Errorf("bad item %+v", it)
		}
		if !strings.Contains(strings.Join(it.Location, " "), "Yasamal") {
			t.Errorf("location %v", it.Location)
		}
	}
	if u := BuildEvvURL(url.Values{"type": {"2"}, "room[]": {"2"}, "region": {"10"}, "x": {"1"}}); u != "https://www.evv.az/axtaris?region=10&room%5B%5D=2&type=2" {
		t.Fatal(u)
	}
}

func TestParseVipemlakVariant(t *testing.T) {
	f, _ := os.Open("testdata/vipemlak_list.html")
	defer f.Close()
	res, err := parseProdbig(f, VipemlakBase, "v")
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Items) < 15 {
		t.Fatalf("items=%d", len(res.Items))
	}
	for _, it := range res.Items {
		if !strings.HasPrefix(it.URL, "https://vipemlak.az/") || it.Price == 0 || it.Category == "" {
			t.Errorf("bad item %+v", it)
		}
	}
}

func TestParseTezbazar(t *testing.T) {
	f, _ := os.Open("testdata/tezbazar_search.html")
	defer f.Close()
	res, err := parseProdbig(f, TezbazarBase, "z")
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Items) < 15 {
		t.Fatalf("items=%d", len(res.Items))
	}
	for _, it := range res.Items {
		if !strings.HasPrefix(it.URL, "https://tezbazar.az/") || it.Category == "" {
			t.Errorf("bad item %+v", it)
		}
	}
}

func TestParseEvonlineHTML(t *testing.T) {
	f, _ := os.Open("testdata/evonline_search.html")
	defer f.Close()
	res, err := ParseEvonlineHTML(f)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Items) < 8 {
		t.Fatalf("items=%d", len(res.Items))
	}
	for _, it := range res.Items {
		if !strings.HasPrefix(it.URL, "https://evonline.az/view.php?id=") || it.Price == 0 || it.Rooms != "3 otaq" || it.Deal != "Satılır" {
			t.Errorf("bad item %+v", it)
		}
		if !strings.Contains(strings.Join(it.Location, " "), "Yasamal") {
			t.Errorf("location %v", it.Location)
		}
	}
	u := BuildEvonlineURL(url.Values{"rayon": {`["Yasamal r."]`}, "seher": {"Bakı"}, "x": {"1"}})
	if !strings.Contains(u, "rayon=%5B%22Yasamal+r.%22%5D") || strings.Contains(u, "x=1") {
		t.Fatal(u)
	}
}
