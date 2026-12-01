package store

import (
	"testing"
	"time"
)

func fixture() *Store {
	now := time.Now()
	return New(DefaultCategories, DefaultCities, []Listing{
		{ID: 1, Title: "iPhone 15 Pro", Price: 2000, Category: "elektronika", City: "Bakı", Condition: "new", CreatedAt: now.Add(-3 * time.Hour), Views: 10},
		{ID: 2, Title: "Samsung S24", Price: 1500, Category: "elektronika", City: "Gəncə", Condition: "used", CreatedAt: now.Add(-1 * time.Hour), Views: 50},
		{ID: 3, Title: "Toyota Prius", Price: 20000, Category: "neqliyyat", City: "Bakı", Condition: "used", CreatedAt: now.Add(-2 * time.Hour), Views: 5, Vip: true},
	})
}

func TestSearchFilters(t *testing.T) {
	s := fixture()
	cases := []struct {
		name string
		q    Query
		want []int
	}{
		{"all newest vip-first", Query{}, []int{3, 2, 1}},
		{"text case-insensitive", Query{Text: "IPHONE"}, []int{1}},
		{"category", Query{Category: "elektronika"}, []int{2, 1}},
		{"city", Query{City: "Bakı"}, []int{3, 1}},
		{"condition", Query{Condition: "used"}, []int{3, 2}},
		{"price range", Query{MinPrice: 1600, MaxPrice: 5000}, []int{1}},
		{"price asc", Query{Sort: "price_asc"}, []int{2, 1, 3}},
		{"popular", Query{Sort: "popular"}, []int{2, 1, 3}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			p := s.Search(c.q)
			if len(p.Items) != len(c.want) {
				t.Fatalf("got %d items, want %d", len(p.Items), len(c.want))
			}
			for i, id := range c.want {
				if p.Items[i].ID != id {
					t.Errorf("pos %d: got id %d, want %d", i, p.Items[i].ID, id)
				}
			}
		})
	}
}

func TestPagination(t *testing.T) {
	s := New(DefaultCategories, DefaultCities, Seed(50))
	p := s.Search(Query{Page: 3, Limit: 20})
	if p.Total != 50 || p.Pages != 3 || len(p.Items) != 10 {
		t.Fatalf("unexpected page: total=%d pages=%d items=%d", p.Total, p.Pages, len(p.Items))
	}
	if out := s.Search(Query{Page: 99, Limit: 20}); len(out.Items) != 0 {
		t.Fatalf("expected empty page beyond range")
	}
}

func TestGetIncrementsViewsAndCreate(t *testing.T) {
	s := fixture()
	l, err := s.Get(1)
	if err != nil || l.Views != 11 {
		t.Fatalf("views not incremented: %v %d", err, l.Views)
	}
	if _, err := s.Get(999); err != ErrNotFound {
		t.Fatalf("expected ErrNotFound")
	}
	n := s.Create(Listing{Title: "Yeni elan"})
	if n.ID != 4 {
		t.Fatalf("expected id 4, got %d", n.ID)
	}
}
