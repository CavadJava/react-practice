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

// fetchCached GETs u (throttled, cached under key) and parses it with parse.
// Results are masked via remember(direct=true): links point at the source page.
func (c *Client) fetchCached(ctx context.Context, key, u string, parse func(io.Reader) (Result, error)) (Result, error) {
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
		return Result{}, fmt.Errorf("%s status %d", req.URL.Host, resp.StatusCode)
	}
	res, err := parse(io.LimitReader(resp.Body, 6<<20))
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

// whitelist copies only keys matching keyRe whose values match valRe.
func whitelist(in url.Values, keyRe, valRe *regexp.Regexp) url.Values {
	out := url.Values{}
	for k, vs := range in {
		if !keyRe.MatchString(k) {
			continue
		}
		for _, v := range vs {
			if valRe.MatchString(v) {
				out.Add(k, v)
			}
		}
	}
	return out
}

var (
	safeTextRe = regexp.MustCompile(`^[\p{L}\p{N} .,'-]{1,80}$`)
	idNumRe    = regexp.MustCompile(`/(?:elan|items)/(\d+)`)
	numRe      = regexp.MustCompile(`\d+`)
)

func digitsOf(s string) int {
	n, _ := strconv.Atoi(strings.Join(numRe.FindAllString(s, -1), ""))
	return n
}

func dealFromSlug(u string) string {
	switch {
	case strings.Contains(u, "kiray"):
		return "Kirayə"
	case strings.Contains(u, "satil") || strings.Contains(u, "satis"):
		return "Satılır"
	}
	return ""
}

/* ---------------- ipoteka.az ---------------- */

const IpotekaBase = "https://ipoteka.az"

var (
	ipotekaKeyRe   = regexp.MustCompile(`^(ad_type|search_type|city_id|min_price|max_price|min_area|max_area|document_type|search_order_by|property_type\[\]|room_count\[\]|temir\[\]|adsTextSearch)$`)
	ipotekaValRe   = regexp.MustCompile(`^([0-9]{1,9}|created_at|area|min_to_max|max_to_min|[\p{L}\p{N} .,'-]{1,80})$`)
	ipotekaCountRe = regexp.MustCompile(`Elanlar \((\d+)\)`)
	ipotekaAreaRe  = regexp.MustCompile(`Sahəsi:\s*([\d.,]+)\s*(m²|sot)`)
	ipotekaRoomsRe = regexp.MustCompile(`Otaq sayı:\s*(\d+)`)
	ipotekaDateRe  = regexp.MustCompile(`(\d{2}\.\d{2}\.\d{4})`)
)

func BuildIpotekaURL(in url.Values) string {
	q := whitelist(in, ipotekaKeyRe, ipotekaValRe)
	q.Set("search_type", "0")
	return IpotekaBase + "/search?" + q.Encode()
}

func (c *Client) SearchIpoteka(ctx context.Context, p url.Values) (Result, error) {
	u := BuildIpotekaURL(p)
	return c.fetchCached(ctx, "ipoteka|"+u, u, ParseIpotekaHTML)
}

// ParseIpotekaHTML reads cards (a.item inside #ads_container) from /search.
func ParseIpotekaHTML(r io.Reader) (Result, error) {
	raw, err := io.ReadAll(r)
	if err != nil {
		return Result{}, err
	}
	res := Result{Items: []Item{}, Page: 1, Pages: 1}
	if m := ipotekaCountRe.FindSubmatch(raw); m != nil {
		res.Total, _ = strconv.Atoi(string(m[1]))
	}
	doc, err := html.Parse(strings.NewReader(string(raw)))
	if err != nil {
		return Result{}, err
	}
	var container *html.Node
	var findC func(*html.Node)
	findC = func(n *html.Node) {
		if container != nil {
			return
		}
		if n.Type == html.ElementNode && attr(n, "id") == "ads_container" {
			container = n
			return
		}
		for ch := n.FirstChild; ch != nil; ch = ch.NextSibling {
			findC(ch)
		}
	}
	findC(doc)
	if container == nil {
		if strings.Contains(string(raw), "Axtarışın nəticəsi") {
			return res, nil // valid page, no results
		}
		return res, fmt.Errorf("ipoteka.az səhifəsinin quruluşu dəyişib")
	}
	forEach(container, func(a *html.Node) {
		if a.Data != "a" || !hasClass(a, "item") {
			return
		}
		href := attr(a, "href")
		m := idNumRe.FindStringSubmatch(href)
		if m == nil {
			return
		}
		it := Item{ID: "i" + m[1], URL: IpotekaBase + href, Currency: "AZN", Location: []string{}, Deal: dealFromSlug(href)}
		if img := findTag(a, "img"); img != nil {
			if src := attr(img, "src"); src != "" {
				if strings.HasPrefix(src, "/") {
					src = IpotekaBase + src
				}
				it.Image = src
			}
		}
		if p := find(a, "price"); p != nil {
			it.Price = digitsOf(text(p))
		}
		if hasDescendantClass(a, "reg") {
			it.Documents = "Sənədli"
		}
		if t := find(a, "title"); t != nil {
			if place := clean(text(t)); place != "" {
				it.Location = append(it.Location, place)
			}
		}
		all := clean(text(a))
		if am := ipotekaAreaRe.FindStringSubmatch(all); am != nil {
			it.Area = strings.TrimSuffix(strings.TrimSuffix(am[1], ".00"), ",00") + " " + am[2]
		}
		if rm := ipotekaRoomsRe.FindStringSubmatch(all); rm != nil {
			it.Rooms = rm[1] + " otaq"
		}
		if dm := ipotekaDateRe.FindStringSubmatch(all); dm != nil {
			it.Date = dm[1]
		}
		it.Category = "Daşınmaz əmlak"
		if it.Rooms != "" {
			it.Category = "Mənzil"
		}
		res.Items = append(res.Items, it)
	})
	if res.Total == 0 {
		res.Total = len(res.Items)
	}
	return res, nil
}

func hasDescendantClass(n *html.Node, class string) bool { return find(n, class) != nil }

/* ---------------- binam.az ---------------- */

const BinamBase = "https://binam.az"

var (
	binamKeyRe  = regexp.MustCompile(`^(item_type_id|estate_type_id|city_id|district_id|metro_id|price_min|price_max|area_min|area_max|rooms_min|rooms_max|page)$`)
	binamValRe  = regexp.MustCompile(`^\d{1,9}$`)
	binamTitle  = regexp.MustCompile(`^(\d+)\s*otaqlı\s*(.*)$`)
	binamPageRe = regexp.MustCompile(`[?&]page=(\d+)`)
)

func BuildBinamURL(in url.Values) string {
	return BinamBase + "/items?" + whitelist(in, binamKeyRe, binamValRe).Encode()
}

func (c *Client) SearchBinam(ctx context.Context, p url.Values) (Result, error) {
	u := BuildBinamURL(p)
	return c.fetchCached(ctx, "binam|"+u, u, ParseBinamHTML)
}

// ParseBinamHTML reads cards (div.item with a figure) from /items.
func ParseBinamHTML(r io.Reader) (Result, error) {
	raw, err := io.ReadAll(r)
	if err != nil {
		return Result{}, err
	}
	res := Result{Items: []Item{}, Page: 1, Pages: 1}
	for _, m := range binamPageRe.FindAllSubmatch(raw, -1) {
		if n, _ := strconv.Atoi(string(m[1])); n > res.Pages {
			res.Pages = n
		}
	}
	doc, err := html.Parse(strings.NewReader(string(raw)))
	if err != nil {
		return Result{}, err
	}
	seen := map[string]bool{}
	forEach(doc, func(n *html.Node) {
		if n.Data != "div" || !hasClass(n, "item") || findTag(n, "figure") == nil {
			return
		}
		a := findTag(findTag(n, "figure"), "a")
		if a == nil {
			return
		}
		href := attr(a, "href")
		m := idNumRe.FindStringSubmatch(href)
		if m == nil || seen[m[1]] {
			return
		}
		seen[m[1]] = true
		it := Item{ID: "b" + m[1], URL: BinamBase + href, Currency: "AZN", Location: []string{}, Deal: dealFromSlug(href)}
		if img := findTag(a, "img"); img != nil {
			it.Image = attr(img, "src")
		}
		if l := find(a, "label"); l != nil {
			it.Price = digitsOf(text(l))
		}
		if h := findTag(find(n, "item-header"), "h3"); h != nil {
			title := clean(text(h)) // "3 otaqlı Yeni tikili"
			if tm := binamTitle.FindStringSubmatch(title); tm != nil {
				it.Rooms = tm[1] + " otaq"
				title = tm[2]
			}
			if title == "Yeni tikili" || title == "Köhnə tikili" {
				title = "Mənzil · " + title
			}
			it.Category = title
		}
		if p := find(n, "place"); p != nil {
			for _, part := range strings.Split(clean(text(p)), "/") {
				if part = strings.TrimSpace(part); part != "" && part != "Bakı" {
					it.Location = append(it.Location, part)
				}
			}
		}
		res.Items = append(res.Items, it)
	})
	res.Total = len(res.Items)
	if len(res.Items) == 0 && !strings.Contains(string(raw), `action="/items"`) {
		return res, fmt.Errorf("binam.az səhifəsinin quruluşu dəyişib")
	}
	return res, nil
}

/* ---------------- unvan.az ---------------- */

const UnvanBase = "https://unvan.az"

var (
	unvanKeyRe   = regexp.MustCompile(`^(query|catid|city|price|price2)$`)
	unvanValRe   = regexp.MustCompile(`^([0-9]{1,9}|[\p{L}\p{N} .,'-]{1,80})$`)
	unvanIDRe    = regexp.MustCompile(`-(\d{6,})\.html$`)
	unvanRoomsRe = regexp.MustCompile(`(?i)(\d)\s*-?\s*otaql`)
	unvanAreaRe  = regexp.MustCompile(`(?i)(\d{2,4})\s*(?:m²|m2|kv\.?\s*m|kv|m\b)`)
)

func BuildUnvanURL(in url.Values) string {
	return UnvanBase + "/search/?" + whitelist(in, unvanKeyRe, unvanValRe).Encode()
}

func (c *Client) SearchUnvan(ctx context.Context, p url.Values) (Result, error) {
	u := BuildUnvanURL(p)
	return c.fetchCached(ctx, "unvan|"+u, u, ParseUnvanHTML)
}

// tezbazar.az runs on the same platform as unvan.az (same /search/ params, own category ids).
const TezbazarBase = "https://tezbazar.az"

func BuildTezbazarURL(in url.Values) string {
	return TezbazarBase + "/search/?" + whitelist(in, unvanKeyRe, unvanValRe).Encode()
}

func (c *Client) SearchTezbazar(ctx context.Context, p url.Values) (Result, error) {
	u := BuildTezbazarURL(p)
	return c.fetchCached(ctx, "tezbazar|"+u, u, func(r io.Reader) (Result, error) {
		return parseProdbig(r, TezbazarBase, "z")
	})
}

// vipemlak.az runs on the same platform as unvan.az (same /search/ params).
const VipemlakBase = "https://vipemlak.az"

func BuildVipemlakURL(in url.Values) string {
	return VipemlakBase + "/search/?" + whitelist(in, unvanKeyRe, unvanValRe).Encode()
}

func (c *Client) SearchVipemlak(ctx context.Context, p url.Values) (Result, error) {
	u := BuildVipemlakURL(p)
	return c.fetchCached(ctx, "vipemlak|"+u, u, func(r io.Reader) (Result, error) {
		return parseProdbig(r, VipemlakBase, "v")
	})
}

// ParseUnvanHTML reads cards (div.prodbig) from /search/. unvan.az has no
// structured fields, so rooms/area/deal are read from the title and text.
func ParseUnvanHTML(r io.Reader) (Result, error) { return parseProdbig(r, UnvanBase, "u") }

// parseProdbig handles both card variants of this platform:
// unvan.az (div.prodname > a) and vipemlak.az (a > div.holderimg + h3).
func parseProdbig(r io.Reader, base, prefix string) (Result, error) {
	raw, err := io.ReadAll(r)
	if err != nil {
		return Result{}, err
	}
	res := Result{Items: []Item{}, Page: 1, Pages: 1}
	doc, err := html.Parse(strings.NewReader(string(raw)))
	if err != nil {
		return Result{}, err
	}
	seen := map[string]bool{}
	forEach(doc, func(n *html.Node) {
		if n.Data != "div" || !hasClass(n, "prodbig") {
			return
		}
		nameA := findTag(find(n, "prodname"), "a")
		if nameA == nil {
			nameA = findTag(n, "a")
		}
		if nameA == nil {
			return
		}
		href := attr(nameA, "href")
		m := unvanIDRe.FindStringSubmatch(href)
		if m == nil || seen[m[1]] {
			return
		}
		seen[m[1]] = true
		title := attr(nameA, "title")
		if h := findTag(nameA, "h3"); h != nil {
			title = clean(text(h))
		} else if title == "" {
			title = clean(text(nameA))
		}
		desc := ""
		if d := find(n, "prodful"); d != nil {
			desc = clean(text(d))
		}
		it := Item{ID: prefix + m[1], URL: base + href, Currency: "AZN", Location: []string{}, Category: title, Excerpt: excerpt(desc, 160)}
		if img := findTag(find(n, "holderimg"), "img"); img != nil {
			if src := attr(img, "src"); src != "" {
				if strings.HasPrefix(src, "/") {
					src = base + src
				}
				it.Image = src
			}
		}
		if p := find(n, "sprice"); p != nil {
			it.Price = digitsOf(text(p))
		}
		blob := strings.ToLower(href + " " + title + " " + desc)
		if rm := unvanRoomsRe.FindStringSubmatch(title + " " + href + " " + desc); rm != nil {
			it.Rooms = rm[1] + " otaq"
		}
		if am := unvanAreaRe.FindStringSubmatch(title + " " + href); am != nil {
			it.Area = am[1] + " m²"
		}
		switch {
		case strings.Contains(blob, "kiray") || strings.Contains(blob, "icar") || strings.Contains(blob, "icarə"):
			it.Deal = "Kirayə"
		case strings.Contains(blob, "satil") || strings.Contains(blob, "satıl") || strings.Contains(blob, "satış"):
			it.Deal = "Satılır"
		}
		res.Items = append(res.Items, it)
	})
	res.Total = len(res.Items)
	if len(res.Items) == 0 && !strings.Contains(string(raw), "searchform") {
		return res, fmt.Errorf("%s səhifəsinin quruluşu dəyişib", strings.TrimPrefix(base, "https://"))
	}
	return res, nil
}

/* ---------------- evv.az ---------------- */

const EvvBase = "https://www.evv.az"

var (
	evvKeyRe   = regexp.MustCompile(`^(type|category|city|region|metro|price_min|price_max|area_min|area_max|area2_min|area2_max|floor_min|floor_max|document|broker|repair_1|credit_1|order_by|page|room\[\])$`)
	evvIDRe    = regexp.MustCompile(`-(\d{3,})$`)
	evvRoomsRe = regexp.MustCompile(`(\d+)\s*otaqlı`)
	evvAreaRe  = regexp.MustCompile(`([\d.,]+)\s*(m²|sot)`)
	evvFloorRe = regexp.MustCompile(`(\d+\s*/\s*\d+)\s*mərtəbə`)
	evvPageRe  = regexp.MustCompile(`[?&]page=(\d+)`)
	evvDateRe  = regexp.MustCompile(`(?i)\b\d{1,2}\s+(?:yan|fev|mar|apr|may|iyn|iyl|avq|sen|okt|noy|dek)[a-zəüöğışç]*\.?(?:\s+\d{4})?|bu gün|dünən`)
)

func BuildEvvURL(in url.Values) string {
	return EvvBase + "/axtaris?" + whitelist(in, evvKeyRe, binamValRe).Encode()
}

func (c *Client) SearchEvv(ctx context.Context, p url.Values) (Result, error) {
	u := BuildEvvURL(p)
	return c.fetchCached(ctx, "evv|"+u, u, ParseEvvHTML)
}

// ParseEvvHTML reads cards (div.prop_col) from /axtaris.
func ParseEvvHTML(r io.Reader) (Result, error) {
	raw, err := io.ReadAll(r)
	if err != nil {
		return Result{}, err
	}
	res := Result{Items: []Item{}, Page: 1, Pages: 1}
	maxOffset := 0
	for _, m := range evvPageRe.FindAllSubmatch(raw, -1) {
		if n, _ := strconv.Atoi(string(m[1])); n > maxOffset {
			maxOffset = n
		}
	}
	doc, err := html.Parse(strings.NewReader(string(raw)))
	if err != nil {
		return Result{}, err
	}
	seen := map[string]bool{}
	forEach(doc, func(n *html.Node) {
		if n.Data != "div" || !hasClass(n, "prop_col") {
			return
		}
		a := find(n, "img_link")
		if a == nil {
			return
		}
		href := attr(a, "href")
		m := evvIDRe.FindStringSubmatch(href)
		if m == nil || seen[m[1]] {
			return
		}
		seen[m[1]] = true
		it := Item{ID: "e" + m[1], URL: EvvBase + href, Currency: "AZN", Location: []string{}}
		if img := findTag(a, "img"); img != nil {
			src := attr(img, "data-src")
			if src == "" {
				src = attr(img, "src")
			}
			if strings.HasPrefix(src, "/") {
				src = EvvBase + src
			}
			it.Image = src
		}
		if t := find(n, "title"); t != nil {
			// "Kirayə / Yeni tikili / Bakı, Yasamal, Yasamal qəs."
			parts := strings.Split(clean(text(t)), "/")
			if len(parts) > 0 {
				d := strings.TrimSpace(parts[0])
				if strings.HasPrefix(d, "Kiray") || strings.HasPrefix(d, "Günlük") {
					it.Deal = "Kirayə"
				} else {
					it.Deal = "Satılır"
				}
			}
			if len(parts) > 1 {
				cat := strings.TrimSpace(parts[1])
				if cat == "Yeni tikili" || cat == "Köhnə tikili" {
					cat = "Mənzil · " + cat
				}
				it.Category = cat
			}
			if len(parts) > 2 {
				for _, p := range strings.Split(parts[len(parts)-1], ",") {
					if p = strings.TrimSpace(p); p != "" && p != "Bakı" {
						it.Location = append(it.Location, p)
					}
				}
			}
		}
		if sp := find(n, "small_props_list"); sp != nil {
			facts := clean(text(sp))
			if fm := evvRoomsRe.FindStringSubmatch(facts); fm != nil {
				it.Rooms = fm[1] + " otaq"
			}
			if fm := evvAreaRe.FindStringSubmatch(facts); fm != nil {
				it.Area = fm[1] + " " + fm[2]
			}
			if fm := evvFloorRe.FindStringSubmatch(facts); fm != nil {
				it.Floor = strings.ReplaceAll(fm[1], " ", "") + " Mərtəbə"
			}
		}
		if pv := find(n, "price_val"); pv != nil {
			it.Price = digitsOf(text(pv))
		}
		if dm := evvDateRe.FindString(clean(text(n))); dm != "" {
			it.Date = strings.TrimSpace(dm)
		}
		forEach(n, func(img *html.Node) {
			if img.Data == "img" && strings.Contains(attr(img, "src"), "owner") {
				it.Owner = "mülkiyyətçi"
			}
			if img.Data == "img" && strings.Contains(attr(img, "src"), "broker") {
				it.Owner = "vasitəçi"
			}
		})
		res.Items = append(res.Items, it)
	})
	res.Total = len(res.Items)
	if maxOffset > 0 && len(res.Items) > 0 {
		res.Total = maxOffset + len(res.Items) // last page offset + one page ≈ total
	}
	if len(res.Items) == 0 && !strings.Contains(string(raw), `action="/axtaris"`) {
		return res, fmt.Errorf("evv.az səhifəsinin quruluşu dəyişib")
	}
	return res, nil
}

/* ---------------- evonline.az ---------------- */

const EvonlineBase = "https://evonline.az"

var (
	evonlineKeyRe = regexp.MustCompile(`^(emeliyyat|emlak_novu|otaq_sayi|seher|rayon|metro|qesebe|min_qiymet|max_qiymet|tikili_novu|cixarish|ipoteka)$`)
	// text values, plus JSON-array values like ["Yasamal r."] for rayon/metro/qesebe
	evonlineValRe = regexp.MustCompile(`^[\p{L}\p{N} .,'"\[\]-]{1,120}$`)
	evonlineIDRe  = regexp.MustCompile(`[?&]id=(\d+)`)
	evonlineRmRe  = regexp.MustCompile(`(\d+)\s*otaqlı`)
)

func BuildEvonlineURL(in url.Values) string {
	return EvonlineBase + "/?" + whitelist(in, evonlineKeyRe, evonlineValRe).Encode()
}

func (c *Client) SearchEvonline(ctx context.Context, p url.Values) (Result, error) {
	u := BuildEvonlineURL(p)
	return c.fetchCached(ctx, "evonline|"+u, u, ParseEvonlineHTML)
}

// ParseEvonlineHTML reads schema.org cards (article.ev-kart) from the search page.
func ParseEvonlineHTML(r io.Reader) (Result, error) {
	raw, err := io.ReadAll(r)
	if err != nil {
		return Result{}, err
	}
	res := Result{Items: []Item{}, Page: 1, Pages: 1}
	doc, err := html.Parse(strings.NewReader(string(raw)))
	if err != nil {
		return Result{}, err
	}
	forEach(doc, func(n *html.Node) {
		if n.Data != "article" || !hasClass(n, "ev-kart") {
			return
		}
		a := find(n, "kart-link")
		if a == nil {
			return
		}
		href := attr(a, "href")
		m := evonlineIDRe.FindStringSubmatch(href)
		if m == nil {
			return
		}
		it := Item{ID: "o" + m[1], URL: EvonlineBase + "/" + strings.TrimPrefix(href, "/"), Currency: "AZN", Location: []string{}}
		if img := findTag(find(n, "ev-media"), "img"); img != nil {
			if src := attr(img, "src"); src != "" && !strings.HasPrefix(src, "http") {
				it.Image = EvonlineBase + "/" + strings.TrimPrefix(src, "/")
			} else {
				it.Image = src
			}
		}
		forEach(n, func(meta *html.Node) {
			if meta.Data == "meta" && attr(meta, "itemprop") == "price" {
				it.Price, _ = strconv.Atoi(attr(meta, "content"))
			}
		})
		title := clean(text(a)) // "3 otaqlı mənzil satılır"
		if rm := evonlineRmRe.FindStringSubmatch(title); rm != nil {
			it.Rooms = rm[1] + " otaq"
		}
		if b := find(n, "ev-badge"); b != nil {
			if strings.HasPrefix(clean(text(b)), "Kiray") {
				it.Deal = "Kirayə"
			} else {
				it.Deal = "Satılır"
			}
		}
		it.Category = strings.TrimSpace(evonlineRmRe.ReplaceAllString(title, ""))
		if mt := find(n, "ev-meta"); mt != nil {
			forEach(mt, func(sp *html.Node) {
				if sp.Data != "span" {
					return
				}
				t := clean(text(sp))
				switch {
				case strings.Contains(t, "m²") || strings.Contains(t, "sot"):
					it.Area = t
				case strings.Contains(t, "mərtəbə"):
					it.Floor = strings.Replace(t, "mərtəbə", "Mərtəbə", 1)
				case t == "Yeni tikili" || t == "Köhnə tikili":
					it.Category = "Mənzil · " + t
				}
			})
		}
		if ad := find(n, "ev-addr"); ad != nil {
			for _, p := range strings.Split(clean(text(ad)), ",") {
				if p = strings.TrimSpace(p); p != "" {
					it.Location = append(it.Location, p)
				}
			}
		}
		if t := findTag(n, "time"); t != nil {
			if ts, err := time.Parse(time.RFC3339, attr(t, "datetime")); err == nil {
				it.Date = ts.Format("02.01.2006")
			}
		}
		res.Items = append(res.Items, it)
	})
	res.Total = len(res.Items)
	if len(res.Items) == 0 && !strings.Contains(string(raw), "filterForm") {
		return res, fmt.Errorf("evonline.az səhifəsinin quruluşu dəyişib")
	}
	return res, nil
}
