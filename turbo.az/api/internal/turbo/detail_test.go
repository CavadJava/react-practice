package turbo

import (
	"os"
	"strings"
	"testing"
)

func TestParseDetail(t *testing.T) {
	b, err := os.ReadFile("testdata/listing_10876347.html")
	if err != nil {
		t.Fatal(err)
	}
	d := ParseDetail(string(b))
	if d.Price != 17490 || d.Currency != "azn" || !strings.HasPrefix(d.Title, "Abarth 500") {
		t.Fatalf("head: %q %d %s", d.Title, d.Price, d.Currency)
	}
	if d.Props["Marka"] != "Abarth" || d.Props["Model"] != "500" || d.Props["Buraxılış ili"] == "" || d.Props["Rəng"] == "" {
		t.Fatalf("props: %v", d.Props)
	}
	if len(d.Photos) < 2 || len(d.Extras) == 0 || d.Description == "" {
		t.Fatalf("photos=%d extras=%d desc=%q", len(d.Photos), len(d.Extras), d.Description)
	}
	t.Logf("%d props, %d photos, extras=%v", len(d.Props), len(d.Photos), d.Extras)
	t.Logf("props=%v", d.Props)
}

func TestParseCatalog(t *testing.T) {
	b, _ := os.ReadFile("testdata/search_280.html")
	c, ok := ParseCatalog(string(b))
	if !ok {
		t.Fatal("no catalog")
	}
	nModels := 0
	for _, m := range c.Makes {
		nModels += len(m.Models)
	}
	if len(c.Makes) < 100 || nModels < 1000 || c.Colors[0].Hex == "" || len(c.Extras) < 10 || len(c.Regions) < 30 {
		t.Fatalf("makes=%d models=%d colors=%v extras=%d regions=%d", len(c.Makes), nModels, c.Colors[:1], len(c.Extras), len(c.Regions))
	}
	t.Logf("makes=%d models=%d colors=%d fuel=%d trans=%d market=%d extras=%d regions=%d categories=%d",
		len(c.Makes), nModels, len(c.Colors), len(c.Fuel), len(c.Trans), len(c.Market), len(c.Extras), len(c.Regions), len(c.Categories))
}

func TestStaticCatalog(t *testing.T) {
	if len(Static.Makes) < 200 {
		t.Fatalf("static catalog not embedded: %d makes", len(Static.Makes))
	}
	c := (&Client{}).Catalog(t.Context()) // disabled client: must not fetch
	if len(c.Makes) != len(Static.Makes) {
		t.Fatal("disabled client should serve the static catalog")
	}
}
