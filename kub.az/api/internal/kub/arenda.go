package kub

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"golang.org/x/net/html"
)

// ArendaBase is the arenda.az origin used by the arenda source adapter.
const ArendaBase = "https://arenda.az"

// BotUA identifies our requests honestly as a bot (no site/domain details).
const BotUA = "EvAxtarBot/1.0"

// Only these arenda.az filter keys/values are forwarded (values must be digits).
var arendaKeyRe = regexp.MustCompile(`^((elan_novu|emlak_novu)\[\d{1,6}\]|(city|rayon|metro|menteqe|nisangah|emlak_senedi|satis_novu)\[\]|otaq|price_min|price_max|sahe_min|sahe_max|mertebe_min|mertebe_max|order)$`)
var digitsRe = regexp.MustCompile(`^\d{1,9}$`)

// BuildArendaURL whitelists params and returns the first results page URL.
func BuildArendaURL(in url.Values) string {
	out := url.Values{}
	for _, k := range []string{"home_search", "lang", "site", "home_s"} {
		out.Set(k, "1")
	}
	for k, vs := range in {
		if !arendaKeyRe.MatchString(k) {
			continue
		}
		for _, v := range vs {
			if digitsRe.MatchString(v) {
				out.Add(k, v)
			}
		}
	}
	out.Set("axtar", "")
	return ArendaBase + "/filtirli-axtaris/?" + out.Encode()
}

// SearchArenda fetches the first page of arenda.az results (cached + throttled
// through the shared Client) and returns cards in the common Result format.
func (c *Client) SearchArenda(ctx context.Context, params url.Values) (Result, error) {
	u := BuildArendaURL(params)

	c.mu.Lock()
	if e, ok := c.cache[u]; ok && time.Since(e.at) < c.TTL {
		c.mu.Unlock()
		return e.res, nil
	}
	if wait := c.Interval - time.Since(c.last); wait > 0 {
		time.Sleep(wait)
	}
	c.last = time.Now()
	c.mu.Unlock()

	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	req.Header.Set("User-Agent", BotUA)
	req.Header.Set("Accept-Language", "az")
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return Result{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return Result{}, fmt.Errorf("arenda.az status %d", resp.StatusCode)
	}
	res, err := ParseArendaHTML(io.LimitReader(resp.Body, 6<<20))
	if err != nil {
		return Result{}, err
	}
	res.CachedAt = time.Now().Format(time.RFC3339)

	c.mu.Lock()
	c.remember(&res, true)
	if len(c.cache) > 500 {
		c.cache = map[string]cached{}
	}
	c.cache[u] = cached{res, time.Now()}
	c.mu.Unlock()
	return res, nil
}

var (
	arendaCountRe = regexp.MustCompile(`(?s)class='results_count[^']*'>\s*<strong>\s*([\d\s]+)</strong>`)
	arendaIDRe    = regexp.MustCompile(`^elan_(\d+)$`)
)

// ParseArendaHTML extracts result cards (li.new_elan_box) from a results page.
func ParseArendaHTML(r io.Reader) (Result, error) {
	raw, err := io.ReadAll(r)
	if err != nil {
		return Result{}, err
	}
	res := Result{Items: []Item{}, Page: 1, Pages: 1}
	if m := arendaCountRe.FindSubmatch(raw); m != nil {
		res.Total, _ = strconv.Atoi(strings.ReplaceAll(strings.TrimSpace(string(m[1])), " ", ""))
	}
	doc, err := html.Parse(strings.NewReader(string(raw)))
	if err != nil {
		return Result{}, err
	}
	seen := map[string]bool{}
	var walk func(*html.Node)
	// Only cards inside the real results list; the page also carries
	// promoted blocks (e.g. daily rentals) that ignore the filters.
	inResults := func(n *html.Node) bool {
		for p := n.Parent; p != nil; p = p.Parent {
			if p.Type == html.ElementNode && p.Data == "ul" && hasClass(p, "htmx-infinite-list") {
				return true
			}
		}
		return false
	}
	walk = func(n *html.Node) {
		if n.Type == html.ElementNode && n.Data == "li" && hasClass(n, "new_elan_box") && inResults(n) {
			if it, ok := parseArendaItem(n); ok && !seen[it.ID] {
				seen[it.ID] = true
				res.Items = append(res.Items, it)
			}
			return
		}
		for ch := n.FirstChild; ch != nil; ch = ch.NextSibling {
			walk(ch)
		}
	}
	walk(doc)
	if res.Total == 0 && len(res.Items) == 0 && !strings.Contains(string(raw), "elan tapıldı") {
		return res, fmt.Errorf("arenda.az səhifəsinin quruluşu dəyişib")
	}
	return res, nil
}

func parseArendaItem(n *html.Node) (Item, bool) {
	it := Item{Location: []string{}}
	m := arendaIDRe.FindStringSubmatch(attr(n, "id"))
	a := findTag(n, "a")
	if m == nil || a == nil {
		return it, false
	}
	it.ID = "a" + m[1]
	it.URL = attr(a, "href")
	if img := findTag(a, "img"); img != nil {
		src := attr(img, "data-src")
		if src == "" {
			src = attr(img, "src")
		}
		if !strings.Contains(src, "load.gif") {
			it.Image = src
		}
	}
	if p := find(n, "elan_price_new"); p != nil {
		digits := regexp.MustCompile(`\d`).FindAllString(text(p), -1)
		it.Price, _ = strconv.Atoi(strings.Join(digits, ""))
	}
	it.Currency = "AZN"
	if t := find(n, "elan_elan_nov"); t != nil {
		title := clean(text(t)) // e.g. "Satılır Yeni Tikili"
		switch {
		case strings.HasPrefix(title, "Satılır"):
			it.Deal = "Satılır"
		case strings.HasPrefix(title, "Kirayə"):
			it.Deal = "Kirayə"
		}
		cat := strings.TrimSpace(strings.TrimPrefix(strings.TrimPrefix(title, "Satılır"), "Kirayə verilir"))
		cat = strings.TrimSpace(strings.TrimPrefix(cat, "Kirayə"))
		if cat == "Yeni Tikili" || cat == "Köhnə Tikili" {
			cat = "Mənzil · " + cat
		}
		it.Category = cat
	}
	if u := find(n, "elan_unvan"); u != nil {
		for _, part := range strings.Split(clean(text(u)), ",") {
			if p := strings.TrimSpace(part); p != "" {
				it.Location = append(it.Location, p)
			}
		}
	}
	if tb := find(n, "n_elan_box_botom_params"); tb != nil {
		forEach(tb, func(td *html.Node) {
			if td.Data != "td" {
				return
			}
			t := clean(text(td))
			switch {
			case strings.Contains(t, "otaq"):
				it.Rooms = strings.Replace(t, "otaqlı", "otaq", 1)
			case strings.Contains(t, "m²") || strings.Contains(t, "sot"):
				it.Area = t
			case strings.Contains(t, "mərtəbə"):
				it.Floor = strings.Replace(t, "mərtəbə", "Mərtəbə", 1)
			}
		})
	}
	if d := find(n, "elan_box_date"); d != nil {
		it.Date = clean(text(d))
	}
	forEach(n, func(b *html.Node) {
		if b.Data == "button" && strings.Contains(attr(b, "data-info"), "Kupça") {
			it.Documents = "Kupçalı"
		}
	})
	return it, it.Price > 0 || it.URL != ""
}
