package turbo

import (
	"context"
	"regexp"
	"sort"
	"strconv"
	"sync"
	"time"
)

// turbo.az's search form holds every dictionary we need: all makes, all models
// (tagged with their make id and listing count), colours with hex, regions…
// ParseCatalog reads it so the filter UI always matches turbo.az exactly.

var (
	selectRe  = regexp.MustCompile(`(?s)<select[^>]*name="q\[([a-z_]+)\]\[\]"[^>]*>(.*?)</select>`)
	optRe     = regexp.MustCompile(`<option(?: data-tz-dropdown-option="(#[0-9a-fA-F]{3,6})")? value="(\d+)">([^<]+)</option>`)
	modelRe   = regexp.MustCompile(`<option class="(\d+)" data-count="(\d+)" value="((?:group)?\d+)">([^<]+)</option>`)
	singleSel = regexp.MustCompile(`(?s)name="q\[(engine_volume_from|year_from)\]"[^>]*>(.*?)</select>`)
	intValRe  = regexp.MustCompile(`value="(\d+)"`)
	extraInRe = regexp.MustCompile(`value="(\d+)" name="q\[extras\]\[\]" id="q_extras_\d+" /><label[^>]*>([^<]+)</label>`)
)

// ParseCatalog extracts all filter dictionaries from a turbo.az /autos page.
// ok is false when the page didn't contain the search form.
func ParseCatalog(s string) (Catalog, bool) {
	var c Catalog
	lists := map[string]*[]Option{
		"region": &c.Regions, "category": &c.Categories, "color": &c.Colors, "fuel_type": &c.Fuel,
		"gear": &c.Gear, "transmission": &c.Trans, "seats_count": &c.Seats, "market": &c.Market,
	}
	var makes []Option
	for _, m := range selectRe.FindAllStringSubmatch(s, -1) {
		name, body := m[1], m[2]
		if name == "model" {
			continue
		}
		var opts []Option
		for _, o := range optRe.FindAllStringSubmatch(body, -1) {
			id, _ := strconv.Atoi(o[2])
			opts = append(opts, Option{ID: id, Name: text(o[3]), Hex: o[1]})
		}
		if name == "make" {
			makes = opts
		} else if p := lists[name]; p != nil && len(*p) == 0 {
			*p = opts
		}
	}
	if len(makes) == 0 {
		return c, false
	}

	models := map[int][]ModelOption{}
	counts := map[int]int{}
	for _, m := range modelRe.FindAllStringSubmatch(s, -1) {
		mk, _ := strconv.Atoi(m[1])
		n, _ := strconv.Atoi(m[2])
		models[mk] = append(models[mk], ModelOption{ID: m[3], Name: text(m[4]), Count: n})
		counts[mk] += n
	}
	for _, mk := range makes {
		ms := models[mk.ID]
		sort.SliceStable(ms, func(i, j int) bool { return ms[i].Name < ms[j].Name })
		if ms == nil {
			ms = []ModelOption{}
		}
		c.Makes = append(c.Makes, Make{ID: mk.ID, Name: mk.Name, Count: counts[mk.ID], Models: ms})
	}
	for _, m := range extraInRe.FindAllStringSubmatch(s, -1) {
		id, _ := strconv.Atoi(m[1])
		c.Extras = append(c.Extras, Option{ID: id, Name: text(m[2])})
	}
	for _, m := range singleSel.FindAllStringSubmatch(s, -1) {
		var xs []int
		for _, v := range intValRe.FindAllStringSubmatch(m[2], -1) {
			n, _ := strconv.Atoi(v[1])
			xs = append(xs, n)
		}
		if m[1] == "engine_volume_from" {
			c.Engine = xs
		} else {
			c.Years = xs
		}
	}
	return c, true
}

var catalogCache struct {
	sync.Mutex
	c  Catalog
	at time.Time
}

// Catalog returns turbo.az's live dictionaries (cached 6h); falls back to the
// built-in Default if turbo.az can't be reached.
func (cl *Client) Catalog(ctx context.Context) Catalog {
	catalogCache.Lock()
	defer catalogCache.Unlock()
	if catalogCache.c.Makes != nil && time.Since(catalogCache.at) < 6*time.Hour {
		return catalogCache.c
	}
	if !cl.Enabled {
		return Static
	}
	body, err := cl.get(ctx, Base)
	if err == nil {
		if c, ok := ParseCatalog(body); ok {
			catalogCache.c, catalogCache.at = c, time.Now()
			return c
		}
	}
	if catalogCache.c.Makes != nil {
		return catalogCache.c // stale live data is still newer than the bundled file
	}
	return Static
}
