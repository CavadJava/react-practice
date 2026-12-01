// Package store holds the listing domain model and an in-memory, concurrency-safe
// repository with search, filtering, sorting and pagination.
package store

import (
	"errors"
	"sort"
	"strings"
	"sync"
	"time"
)

type Category struct {
	Slug string `json:"slug"`
	Name string `json:"name"`
	Icon string `json:"icon"`
}

type Listing struct {
	ID          int       `json:"id"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	Price       int       `json:"price"` // AZN
	Category    string    `json:"category"`
	City        string    `json:"city"`
	Condition   string    `json:"condition"` // "new" | "used"
	Images      []string  `json:"images"`
	SellerName  string    `json:"sellerName"`
	SellerPhone string    `json:"sellerPhone"`
	Views       int       `json:"views"`
	Vip         bool      `json:"vip"`
	CreatedAt   time.Time `json:"createdAt"`
}

// Query describes a search request. Zero values mean "no constraint".
type Query struct {
	Text      string
	Category  string
	City      string
	Condition string
	MinPrice  int
	MaxPrice  int
	Sort      string // newest | price_asc | price_desc | popular
	Page      int
	Limit     int
}

type Page struct {
	Items []Listing `json:"items"`
	Total int       `json:"total"`
	Page  int       `json:"page"`
	Pages int       `json:"pages"`
}

var ErrNotFound = errors.New("not found")

type Store struct {
	mu         sync.RWMutex
	listings   []Listing
	categories []Category
	cities     []string
	nextID     int
}

func New(categories []Category, cities []string, listings []Listing) *Store {
	s := &Store{categories: categories, cities: cities, listings: listings}
	for _, l := range listings {
		if l.ID >= s.nextID {
			s.nextID = l.ID + 1
		}
	}
	return s
}

func (s *Store) Categories() []Category { return s.categories }
func (s *Store) Cities() []string       { return s.cities }

func (s *Store) ValidCategory(slug string) bool {
	for _, c := range s.categories {
		if c.Slug == slug {
			return true
		}
	}
	return false
}

func (s *Store) ValidCity(city string) bool {
	for _, c := range s.cities {
		if c == city {
			return true
		}
	}
	return false
}

// CategoryCounts returns the number of listings per category slug.
func (s *Store) CategoryCounts() map[string]int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	m := make(map[string]int, len(s.categories))
	for _, l := range s.listings {
		m[l.Category]++
	}
	return m
}

func (s *Store) Search(q Query) Page {
	s.mu.RLock()
	text := strings.ToLower(strings.TrimSpace(q.Text))
	terms := strings.Fields(text)
	out := make([]Listing, 0, len(s.listings))
	for _, l := range s.listings {
		if q.Category != "" && l.Category != q.Category {
			continue
		}
		if q.City != "" && l.City != q.City {
			continue
		}
		if q.Condition != "" && l.Condition != q.Condition {
			continue
		}
		if q.MinPrice > 0 && l.Price < q.MinPrice {
			continue
		}
		if q.MaxPrice > 0 && l.Price > q.MaxPrice {
			continue
		}
		if len(terms) > 0 && !matchesAll(strings.ToLower(l.Title+" "+l.Description), terms) {
			continue
		}
		out = append(out, l)
	}
	s.mu.RUnlock()

	sortListings(out, q.Sort)

	limit := q.Limit
	if limit <= 0 || limit > 60 {
		limit = 24
	}
	pages := (len(out) + limit - 1) / limit
	page := q.Page
	if page < 1 {
		page = 1
	}
	start := (page - 1) * limit
	end := start + limit
	if start > len(out) {
		start = len(out)
	}
	if end > len(out) {
		end = len(out)
	}
	return Page{Items: out[start:end], Total: len(out), Page: page, Pages: pages}
}

func matchesAll(haystack string, terms []string) bool {
	for _, t := range terms {
		if !strings.Contains(haystack, t) {
			return false
		}
	}
	return true
}

func sortListings(ls []Listing, mode string) {
	var less func(a, b Listing) bool
	switch mode {
	case "price_asc":
		less = func(a, b Listing) bool { return a.Price < b.Price }
	case "price_desc":
		less = func(a, b Listing) bool { return a.Price > b.Price }
	case "popular":
		less = func(a, b Listing) bool { return a.Views > b.Views }
	default: // newest, VIP first
		less = func(a, b Listing) bool {
			if a.Vip != b.Vip {
				return a.Vip
			}
			return a.CreatedAt.After(b.CreatedAt)
		}
	}
	sort.SliceStable(ls, func(i, j int) bool { return less(ls[i], ls[j]) })
}

// Get returns a listing and increments its view counter.
func (s *Store) Get(id int) (Listing, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.listings {
		if s.listings[i].ID == id {
			s.listings[i].Views++
			return s.listings[i], nil
		}
	}
	return Listing{}, ErrNotFound
}

// Similar returns up to n listings from the same category, excluding id.
func (s *Store) Similar(l Listing, n int) []Listing {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := []Listing{}
	for _, o := range s.listings {
		if o.ID != l.ID && o.Category == l.Category {
			out = append(out, o)
			if len(out) == n {
				break
			}
		}
	}
	return out
}

func (s *Store) Create(l Listing) Listing {
	s.mu.Lock()
	defer s.mu.Unlock()
	l.ID = s.nextID
	s.nextID++
	l.CreatedAt = time.Now()
	l.Views = 0
	l.Vip = false
	s.listings = append(s.listings, l)
	return l
}
