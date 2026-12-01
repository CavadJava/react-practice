package kub

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// TapBase is the tap.az origin used by the tap source adapter.
const TapBase = "https://tap.az"

// BuildTapURL whitelists params: cat (menziller|""), keywords, price_min, price_max.
func BuildTapURL(in url.Values) string {
	path := "/elanlar/dasinmaz-emlak"
	if in.Get("cat") == "menziller" {
		path += "/menziller"
	}
	q := []string{}
	if kw := strings.TrimSpace(in.Get("keywords")); kw != "" && utf8.RuneCountInString(kw) <= 120 {
		q = append(q, "q%5Bkeywords%5D="+url.QueryEscape(kw))
	}
	lo, hi := in.Get("price_min"), in.Get("price_max")
	if (lo == "" || digitsRe.MatchString(lo)) && (hi == "" || digitsRe.MatchString(hi)) && (lo != "" || hi != "") {
		q = append(q, "q%5Bprice%5D%5B%5D="+lo, "q%5Bprice%5D%5B%5D="+hi)
	}
	u := TapBase + path
	if len(q) > 0 {
		u += "?" + strings.Join(q, "&")
	}
	return u
}

// SearchTap fetches the first results page from tap.az (cached + throttled).
func (c *Client) SearchTap(ctx context.Context, params url.Values) (Result, error) {
	u := BuildTapURL(params)
	key := "tap|" + u

	c.mu.Lock()
	if e, ok := c.cache[key]; ok && time.Since(e.at) < c.TTL {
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
		return Result{}, fmt.Errorf("tap.az status %d", resp.StatusCode)
	}
	res, err := ParseTapHTML(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return Result{}, err
	}
	res.CachedAt = time.Now().Format(time.RFC3339)

	c.mu.Lock()
	c.remember(&res, true)
	if len(c.cache) > 500 {
		c.cache = map[string]cached{}
	}
	c.cache[key] = cached{res, time.Now()}
	c.mu.Unlock()
	return res, nil
}

var (
	nextDataRe = regexp.MustCompile(`(?s)<script id="__NEXT_DATA__" type="application/json">(.*?)</script>`)
	tapRoomsRe = regexp.MustCompile(`(\d+)-otaqlı`)
	tapAreaRe  = regexp.MustCompile(`([\d.,]+)\s*(m²|sot)`)
)

type tapAd struct {
	Title            string `json:"title"`
	Price            int    `json:"price"`
	UpdatedAt        string `json:"updatedAt"`
	Region           string `json:"region"`
	Path             string `json:"path"`
	Kinds            []string
	LegacyResourceID int `json:"legacyResourceId"`
	Photo            *struct {
		URL string `json:"url"`
	} `json:"photo"`
}

// ParseTapHTML reads listings from the page's embedded Next.js/Apollo state.
func ParseTapHTML(r io.Reader) (Result, error) {
	raw, err := io.ReadAll(r)
	if err != nil {
		return Result{}, err
	}
	m := nextDataRe.FindSubmatch(raw)
	if m == nil {
		return Result{}, errors.New("tap.az: __NEXT_DATA__ tapılmadı")
	}
	var doc struct {
		Props struct {
			PageProps struct {
				ApolloState map[string]json.RawMessage `json:"apolloState"`
			} `json:"pageProps"`
		} `json:"props"`
	}
	if err := json.Unmarshal(m[1], &doc); err != nil {
		return Result{}, err
	}
	state := doc.Props.PageProps.ApolloState
	var root map[string]json.RawMessage
	_ = json.Unmarshal(state["ROOT_QUERY"], &root)

	// The main result list is ROOT_QUERY["adSearch:{…}"]["ads({…})"].nodes (refs).
	var refs []struct {
		Ref string `json:"__ref"`
	}
	for k, v := range root {
		if !strings.HasPrefix(k, "adSearch") {
			continue
		}
		var search map[string]json.RawMessage
		_ = json.Unmarshal(v, &search)
		for sk, sv := range search {
			if strings.HasPrefix(sk, "ads(") {
				var conn struct {
					Nodes []struct {
						Ref string `json:"__ref"`
					} `json:"nodes"`
				}
				_ = json.Unmarshal(sv, &conn)
				refs = conn.Nodes
			}
		}
	}
	res := Result{Items: []Item{}, Page: 1, Pages: 1}
	for _, ref := range refs {
		var ad tapAd
		if err := json.Unmarshal(state[ref.Ref], &ad); err != nil || ad.LegacyResourceID == 0 {
			continue
		}
		res.Items = append(res.Items, tapItem(ad))
	}
	res.Total = len(res.Items)
	return res, nil
}

// tapItem turns a tap.az ad into a card. Titles look like
// "2-otaqlı yeni tikili, Həzi Aslanov m., 45 m²".
func tapItem(ad tapAd) Item {
	it := Item{
		ID:       "t" + strconv.Itoa(ad.LegacyResourceID),
		URL:      TapBase + ad.Path,
		Price:    ad.Price,
		Currency: "AZN",
		Location: []string{},
	}
	if ad.Photo != nil {
		it.Image = ad.Photo.URL
	}
	for _, k := range ad.Kinds {
		if k == "VIPPED" {
			it.Vip = true
		}
	}
	parts := strings.Split(ad.Title, ",")
	head := strings.TrimSpace(parts[0])
	if m := tapRoomsRe.FindStringSubmatch(head); m != nil {
		it.Rooms = m[1] + " otaq"
	}
	switch {
	case strings.Contains(head, "yeni tikili"):
		it.Category = "Mənzil · Yeni tikili"
	case strings.Contains(head, "köhnə tikili"):
		it.Category = "Mənzil · Köhnə tikili"
	default:
		it.Category = strings.TrimSpace(tapRoomsRe.ReplaceAllString(head, ""))
		if it.Category == "" {
			it.Category = head
		}
	}
	for _, p := range parts[1:] {
		p = strings.TrimSpace(p)
		if am := tapAreaRe.FindStringSubmatch(p); am != nil && strings.HasSuffix(p, am[2]) {
			it.Area = am[1] + " " + am[2]
			continue
		}
		if p != "" {
			it.Location = append(it.Location, p)
		}
	}
	if ad.Region != "" && ad.Region != "Bakı" {
		it.Location = append(it.Location, ad.Region)
	}
	if t, err := time.Parse(time.RFC3339, ad.UpdatedAt); err == nil {
		it.Date = t.Format("02.01.2006")
	}
	// tap.az mixes sale and rent in one category; rent prices are monthly and small.
	if it.Price > 0 && it.Price <= 10000 {
		it.Deal = "Kirayə"
	} else {
		it.Deal = "Satılır"
	}
	return it
}
