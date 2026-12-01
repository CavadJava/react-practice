package turbo

import (
	"context"
	"html"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Listing is one turbo.az search result card, with its cover photo.
type Listing struct {
	ID       string `json:"id"`
	URL      string `json:"url"`
	Title    string `json:"title"`
	Price    int    `json:"price"`
	Currency string `json:"currency"`
	Attrs    string `json:"attrs"`    // "2014, 1.4 L, 193 400 km"
	Location string `json:"location"` // "Bakı, dünən 19:34"
	Image    string `json:"image"`
	Vip      bool   `json:"vip"`
	Featured bool   `json:"featured"`
	Salon    bool   `json:"salon"`
	Loan     bool   `json:"loan"`
	Barter   bool   `json:"barter"`
}

type Result struct {
	Items    []Listing `json:"items"`
	Total    int       `json:"total"`
	Page     int       `json:"page"`
	Pages    int       `json:"pages"`
	TurboURL string    `json:"turbo_url"`
	Approx   bool      `json:"approx,omitempty"` // Total is estimated from pagination
}

const perPage = 24

// Client fetches turbo.az search pages with a cache and a minimum interval
// between upstream requests, so the site is never hammered.
type Client struct {
	// Enabled must be true for any request to reach turbo.az. Off by default:
	// fetching is only allowed with turbo.az's permission (env TURBO_FETCH=1).
	Enabled bool

	HTTP     *http.Client
	TTL      time.Duration
	Interval time.Duration

	mu    sync.Mutex
	cache map[string]cachedResult
	last  time.Time
}

type cachedResult struct {
	res Result
	at  time.Time
}

func NewClient() *Client {
	return &Client{Enabled: os.Getenv("TURBO_FETCH") == "1", HTTP: &http.Client{Timeout: 15 * time.Second}, TTL: 3 * time.Minute, Interval: time.Second, cache: map[string]cachedResult{}}
}

// Search runs the filter on turbo.az and returns the parsed result cards.
func (c *Client) Search(ctx context.Context, f Filter, page int) (Result, error) {
	if page < 1 {
		page = 1
	}
	v := f.Values()
	if page > 1 {
		v.Set("page", strconv.Itoa(page))
	}
	u := f.BaseURL()
	if q := v.Encode(); q != "" {
		u += "?" + q
	}

	c.mu.Lock()
	if e, ok := c.cache[u]; ok && time.Since(e.at) < c.TTL {
		c.mu.Unlock()
		return e.res, nil
	}
	c.mu.Unlock()

	// all upstream traffic goes through get(): throttled, and blocked unless Enabled
	body, err := c.get(ctx, u)
	if err != nil {
		return Result{}, err
	}
	res := ParsePage(body)
	res.Page = page
	if res.Total == 0 && len(res.Items) > 0 {
		// pages like /autos/vip show no count: estimate it from the last page number
		last := page
		for _, m := range pageRe.FindAllStringSubmatch(body, -1) {
			if n, _ := strconv.Atoi(m[1]); n > last {
				last = n
			}
		}
		res.Total, res.Approx = last*perPage, true
		if last == page {
			res.Total = (page-1)*perPage + len(res.Items)
			res.Approx = false
		}
	}
	res.Pages = (res.Total + perPage - 1) / perPage
	res.TurboURL = f.URL()

	c.mu.Lock()
	c.cache[u] = cachedResult{res, time.Now()}
	c.mu.Unlock()
	return res, nil
}

var (
	cardStart = regexp.MustCompile(`<div class="products-i( [^"]*)?" data-ad-id="(\d+)"`)
	hrefRe    = regexp.MustCompile(`class="products-i__link"[^>]*href="(/autos/[^"]+)"`)
	imgRe     = regexp.MustCompile(`<div class="products-i__top"><img[^>]*src="([^"]+)"`)
	priceRe   = regexp.MustCompile(`products-i__price[^"]*">([^<]+)`)
	nameRe    = regexp.MustCompile(`products-i__name[^"]*">([^<]+)`)
	attrRe    = regexp.MustCompile(`products-i__attributes[^"]*">([^<]+)`)
	dateRe    = regexp.MustCompile(`products-i__datetime">([^<]+)`)
	pageRe    = regexp.MustCompile(`[?&;]page=(\d+)`)
	amountRe  = regexp.MustCompile(`products-title-amount">([\d\s ]+)elan`)
)

// ParsePage extracts listing cards from a turbo.az search page. Cards in the
// VIP block repeat in the main list, so results are de-duplicated by ID.
func ParsePage(s string) Result {
	var res Result
	if m := amountRe.FindStringSubmatch(s); m != nil {
		res.Total = digits(m[1])
	}
	seen := map[string]bool{}
	locs := cardStart.FindAllStringSubmatchIndex(s, -1)
	for i, loc := range locs {
		end := len(s)
		if i+1 < len(locs) {
			end = locs[i+1][0]
		}
		block := s[loc[0]:end]
		classes, id := "", s[loc[4]:loc[5]]
		if loc[2] >= 0 {
			classes = s[loc[2]:loc[3]]
		}
		href := first(hrefRe, block)
		if href == "" || seen[id] {
			continue // not a car card (parts, promos) or already listed
		}
		seen[id] = true
		price, cur := parsePrice(first(priceRe, block))
		res.Items = append(res.Items, Listing{
			ID: id, URL: "https://turbo.az" + href, Title: first(nameRe, block),
			Price: price, Currency: cur, Attrs: first(attrRe, block), Location: first(dateRe, block),
			Image:    first(imgRe, block),
			Vip:      strings.Contains(classes, "vipped"),
			Featured: strings.Contains(classes, "featured"),
			Salon:    strings.Contains(classes, "salon"),
			Loan:     strings.Contains(block, "products-i__icon--loan"),
			Barter:   strings.Contains(block, "products-i__icon--barter"),
		})
	}
	if res.Items == nil {
		res.Items = []Listing{}
	}
	return res
}

func first(re *regexp.Regexp, s string) string {
	if m := re.FindStringSubmatch(s); m != nil {
		return strings.TrimSpace(html.UnescapeString(m[1]))
	}
	return ""
}

func digits(s string) int {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	n, _ := strconv.Atoi(b.String())
	return n
}

func parsePrice(s string) (int, string) {
	cur := "azn"
	switch {
	case strings.Contains(s, "$") || strings.Contains(strings.ToUpper(s), "USD"):
		cur = "usd"
	case strings.Contains(s, "€") || strings.Contains(strings.ToUpper(s), "EUR"):
		cur = "eur"
	}
	return digits(s), cur
}
