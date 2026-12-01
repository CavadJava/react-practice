package alerts

import (
	"context"
	"net/url"
	"strings"
	"testing"

	"kubaz/api/internal/kub"
)

func TestCreateAndCheckFindsOnlyNewListings(t *testing.T) {
	page := []kub.Item{{ID: "a1", Price: 100}, {ID: "a2", Price: 200}}
	fake := func(context.Context, url.Values) (kub.Result, error) { return kub.Result{Items: page}, nil }
	s, err := New("TEST", t.TempDir(), "https://example.test", map[string]SearchFunc{"arenda": fake})
	if err != nil {
		t.Fatal(err)
	}
	s.Bot = "testbot"
	link, err := s.Create("yasamal 3 otaq", map[string]url.Values{"arenda": {"otaq": {"3"}}, "unknown": {"x": {"1"}}})
	if err != nil || !strings.HasPrefix(link, "https://t.me/testbot?start=") {
		t.Fatalf("link=%q err=%v", link, err)
	}
	tok := strings.TrimPrefix(link, "https://t.me/testbot?start=")
	sub := s.subs[tok]
	if _, ok := sub.Sources["unknown"]; ok {
		t.Fatal("unknown source must be dropped")
	}
	sub.ChatID, sub.Active = 42, true
	if n := s.prime(context.Background(), sub); n != 2 {
		t.Fatalf("prime n=%d", n)
	}
	page = append(page, kub.Item{ID: "a3", Price: 300})
	var got []kub.Item
	items := s.run(context.Background(), sub)
	seen := map[string]bool{}
	for _, id := range sub.Seen {
		seen[id] = true
	}
	for _, it := range items {
		if !seen[it.ID] {
			got = append(got, it)
		}
	}
	if len(got) != 1 || got[0].ID != "a3" {
		t.Fatalf("new=%v", got)
	}
}
