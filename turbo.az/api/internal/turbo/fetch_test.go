package turbo

import (
	"os"
	"strings"
	"testing"
)

func TestParsePage(t *testing.T) {
	b, err := os.ReadFile("testdata/search_280.html")
	if err != nil {
		t.Fatal(err)
	}
	res := ParsePage(string(b))
	if res.Total != 4 || len(res.Items) != 4 {
		t.Fatalf("total=%d items=%d", res.Total, len(res.Items))
	}
	it := res.Items[0]
	if it.ID != "10876347" || it.Price != 17490 || it.Currency != "azn" || it.Title != "Abarth 500" || !it.Vip {
		t.Fatalf("%+v", it)
	}
	if !strings.HasPrefix(it.Image, "https://turbo.azstatic.com/uploads/") || !strings.HasPrefix(it.URL, "https://turbo.az/autos/10876347") {
		t.Fatalf("image/url: %s %s", it.Image, it.URL)
	}
}

func TestParseVIPPage(t *testing.T) {
	b, err := os.ReadFile("testdata/vip_23.html")
	if err != nil {
		t.Fatal(err)
	}
	res := ParsePage(string(b))
	if len(res.Items) < 20 {
		t.Fatalf("items=%d", len(res.Items))
	}
	for _, it := range res.Items {
		if !it.Vip {
			t.Fatalf("non-VIP card on VIP page: %+v", it)
		}
	}
	if (Filter{VIP: true}).URL() != "https://turbo.az/autos/vip" {
		t.Fatal("vip base url")
	}
}
