package turbo

import (
	"context"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Detail is a full turbo.az listing page: specs, extras, description, photos.
type Detail struct {
	ID          string            `json:"id"`
	URL         string            `json:"url"`
	Title       string            `json:"title"`
	Price       int               `json:"price"`
	Currency    string            `json:"currency"`
	Props       map[string]string `json:"props"` // "Rəng" -> "Qara", as shown on turbo.az
	Specs       [][2]string       `json:"specs"` // same pairs, in turbo.az page order
	Extras      []string          `json:"extras"`
	Description string            `json:"description"`
	Photos      []string          `json:"photos"`
	Seller      string            `json:"seller,omitempty"`
	Views       int               `json:"views"`
	Updated     string            `json:"updated,omitempty"`
}

var (
	idRe        = regexp.MustCompile(`^\d{4,12}$`)
	propRe      = regexp.MustCompile(`product-properties__i-name">([^<]+)</span><span class="product-properties__i-value">(.*?)</span></div>`)
	extraRe     = regexp.MustCompile(`product-extras__i">([^<]+)<`)
	photoRe     = regexp.MustCompile(`<img alt="[^"]*" oncontextmenu="return false;" src="(https://turbo\.azstatic\.com/uploads/f660x496/[^"]+)"`)
	titleRe     = regexp.MustCompile(`(?s)product-title">(.*?)</h1>`)
	dPriceRe    = regexp.MustCompile(`product-price__i product-price__i--bold">([^<]+)`)
	descRe      = regexp.MustCompile(`(?s)product-description__content js-description-content">(.*?)</div>`)
	sellerRe    = regexp.MustCompile(`product-owner__info-name">([^<]+)`)
	viewsRe     = regexp.MustCompile(`Baxışların sayı: (\d+)`)
	updatedRe   = regexp.MustCompile(`Yeniləndi: ([\d.]+)`)
	tagRe       = regexp.MustCompile(`<[^>]+>`)
	brRe        = regexp.MustCompile(`<br\s*/?>`)
	detailCache = struct {
		sync.Mutex
		m map[string]cachedDetail
	}{m: map[string]cachedDetail{}}
)

type cachedDetail struct {
	d  Detail
	at time.Time
}

const detailTTL = 10 * time.Minute

func text(s string) string {
	return strings.TrimSpace(html.UnescapeString(tagRe.ReplaceAllString(s, "")))
}

// ParseDetail extracts a listing from a turbo.az /autos/{id} page.
func ParseDetail(s string) Detail {
	d := Detail{Props: map[string]string{}, Extras: []string{}, Photos: []string{}}
	if m := titleRe.FindStringSubmatch(s); m != nil {
		d.Title = text(m[1])
	}
	if m := dPriceRe.FindStringSubmatch(s); m != nil {
		d.Price, d.Currency = parsePrice(m[1])
	}
	for _, m := range propRe.FindAllStringSubmatch(s, -1) {
		k, v := text(m[1]), text(m[2])
		d.Props[k] = v
		d.Specs = append(d.Specs, [2]string{k, v})
	}
	for _, m := range extraRe.FindAllStringSubmatch(s, -1) {
		d.Extras = append(d.Extras, text(m[1]))
	}
	seen := map[string]bool{}
	for _, m := range photoRe.FindAllStringSubmatch(s, -1) {
		if !seen[m[1]] {
			seen[m[1]] = true
			d.Photos = append(d.Photos, m[1])
		}
	}
	if m := descRe.FindStringSubmatch(s); m != nil {
		d.Description = text(brRe.ReplaceAllString(m[1], "\n"))
	}
	if m := sellerRe.FindStringSubmatch(s); m != nil {
		d.Seller = text(m[1])
	}
	if m := viewsRe.FindStringSubmatch(s); m != nil {
		d.Views, _ = strconv.Atoi(m[1])
	}
	if m := updatedRe.FindStringSubmatch(s); m != nil {
		d.Updated = m[1]
	}
	return d
}

// Listing fetches and parses one listing page (cached for 10 minutes).
func (c *Client) Listing(ctx context.Context, id string) (Detail, error) {
	if !idRe.MatchString(id) {
		return Detail{}, fmt.Errorf("bad id %q", id)
	}
	detailCache.Lock()
	if e, ok := detailCache.m[id]; ok && time.Since(e.at) < detailTTL {
		detailCache.Unlock()
		return e.d, nil
	}
	detailCache.Unlock()

	u := "https://turbo.az/autos/" + id
	body, err := c.get(ctx, u)
	if err != nil {
		return Detail{}, err
	}
	d := ParseDetail(body)
	if d.Title == "" {
		return Detail{}, fmt.Errorf("listing %s not found", id)
	}
	d.ID, d.URL = id, u

	detailCache.Lock()
	detailCache.m[id] = cachedDetail{d, time.Now()}
	detailCache.Unlock()
	return d, nil
}

// ErrDisabled is returned while fetching from turbo.az is switched off.
var ErrDisabled = errors.New("turbo.az-dan yükləmə söndürülüb")

// get performs a throttled GET against turbo.az (shared min interval).
func (c *Client) get(ctx context.Context, u string) (string, error) {
	if !c.Enabled {
		return "", ErrDisabled
	}
	c.mu.Lock()
	if wait := c.Interval - time.Since(c.last); wait > 0 {
		time.Sleep(wait)
	}
	c.last = time.Now()
	c.mu.Unlock()

	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36")
	req.Header.Set("Accept-Language", "az")
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("turbo.az status %d", resp.StatusCode)
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	return string(b), err
}
