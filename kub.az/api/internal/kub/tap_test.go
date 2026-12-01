package kub

import (
	"net/url"
	"os"
	"strings"
	"testing"
)

func TestParseTapHTML(t *testing.T) {
	f, err := os.Open("testdata/tap_menziller.html")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	res, err := ParseTapHTML(f)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Items) != 24 {
		t.Fatalf("items=%d", len(res.Items))
	}
	withRooms := 0
	for _, it := range res.Items {
		if !strings.HasPrefix(it.URL, "https://tap.az/elanlar/") || it.Price == 0 || it.ID == "" {
			t.Errorf("bad item %+v", it)
		}
		if it.Rooms != "" {
			withRooms++
		}
	}
	if withRooms < 20 {
		t.Errorf("rooms parsed for only %d/24", withRooms)
	}
}

func TestBuildTapURL(t *testing.T) {
	u := BuildTapURL(url.Values{"cat": {"menziller"}, "keywords": {"3-otaqlı Yasamal"}, "price_max": {"200000"}, "evil": {"1"}})
	want := "https://tap.az/elanlar/dasinmaz-emlak/menziller?q%5Bkeywords%5D=3-otaql%C4%B1+Yasamal&q%5Bprice%5D%5B%5D=&q%5Bprice%5D%5B%5D=200000"
	if u != want {
		t.Fatalf("\n got %s\nwant %s", u, want)
	}
}
