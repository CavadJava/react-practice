// Package vin decodes a VIN by consulting several sources and merging them:
//  1. local: WMI table (manufacturer + country, incl. Chinese makers), model-year char, ISO 3779 check digit
//  2. NHTSA vPIC (free, best for US/EU-built cars)
//  3. vindecoder.eu (optional, paid — enabled when VINDECODER_KEY and VINDECODER_SECRET are set; can return colour)
//
// GET /api/vin/{vin} → merged result + per-source status + "assembled for market" guess.
package vin

import (
	"context"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/cavadjava/muherrik/backend/internal/httpx"
)

var vinRe = regexp.MustCompile(`^[A-HJ-NPR-Z0-9]{11,17}$`)

type Source struct {
	Name   string `json:"name"`
	OK     bool   `json:"ok"`
	Note   string `json:"note,omitempty"`
	Fields int    `json:"fields"`
}

type Result struct {
	VIN          string   `json:"vin"`
	Make         string   `json:"make,omitempty"`
	Model        string   `json:"model,omitempty"`
	Year         int      `json:"year,omitempty"`
	Body         string   `json:"body,omitempty"`    // raw body class
	Fuel         string   `json:"fuel,omitempty"`    // petrol | diesel | hybrid | plugin_hybrid | electric
	Gearbox      string   `json:"gearbox,omitempty"` // raw transmission
	Drive        string   `json:"drive,omitempty"`   // raw drive type
	EngineL      float64  `json:"engine_l,omitempty"`
	PowerHP      int      `json:"power_hp,omitempty"`
	Color        string   `json:"color,omitempty"`   // only from sources that know it (VIN itself never encodes colour)
	Country      string   `json:"country,omitempty"` // country of manufacture (WMI / plant)
	Plant        string   `json:"plant,omitempty"`
	Market       string   `json:"market,omitempty"` // one of the site's ORIGINS: Amerika | Avropa | Çin | Koreya | Yaponiya | Rusiya
	MarketWhy    string   `json:"market_why,omitempty"`
	CheckDigitOK *bool    `json:"check_digit_ok,omitempty"`
	Sources      []Source `json:"sources"`
}

type Handler struct {
	client *http.Client
	mu     sync.Mutex
	cache  map[string]cached
}
type cached struct {
	r  Result
	at time.Time
}

func New() *Handler {
	return &Handler{client: &http.Client{Timeout: 8 * time.Second}, cache: map[string]cached{}}
}

func (h *Handler) Decode(w http.ResponseWriter, r *http.Request) {
	v := strings.ToUpper(strings.TrimSpace(r.PathValue("vin")))
	if !vinRe.MatchString(v) {
		httpx.Error(w, http.StatusUnprocessableEntity, "VIN 11–17 simvol olmalıdır (I, O, Q hərfləri olmur)")
		return
	}
	h.mu.Lock()
	if c, ok := h.cache[v]; ok && time.Since(c.at) < 24*time.Hour {
		h.mu.Unlock()
		httpx.JSON(w, http.StatusOK, c.r)
		return
	}
	h.mu.Unlock()
	res := h.decode(r.Context(), v)
	h.mu.Lock()
	if len(h.cache) > 5000 {
		h.cache = map[string]cached{}
	}
	h.cache[v] = cached{res, time.Now()}
	h.mu.Unlock()
	httpx.JSON(w, http.StatusOK, res)
}

func (h *Handler) decode(ctx context.Context, v string) Result {
	res := Result{VIN: v}
	// 1) local
	local := Source{Name: "WMI (yerli baza)"}
	if w, ok := lookupWMI(v); ok {
		res.Make, res.Country = w.make, w.country
		local.OK, local.Fields = true, 2
	} else if c := regionCountry(v); c != "" {
		res.Country = c
		local.OK, local.Fields, local.Note = true, 1, "istehsalçı tanınmadı, yalnız ölkə"
	} else {
		local.Note = "WMI tanınmadı"
	}
	if len(v) == 17 {
		ok := checkDigit(v)
		res.CheckDigitOK = &ok
		if y := modelYear(v); y > 0 && ((v[0] >= '1' && v[0] <= '5') || v[0] == 'L') { // year char is mandatory in North America and China
			res.Year = y
			local.Fields++
		}
	}
	res.Sources = append(res.Sources, local)

	// 2) + 3) remote, in parallel
	var wg sync.WaitGroup
	var nh, vd map[string]string
	var nhErr, vdErr error
	wg.Add(1)
	go func() { defer wg.Done(); nh, nhErr = h.nhtsa(ctx, v) }()
	key, secret := os.Getenv("VINDECODER_KEY"), os.Getenv("VINDECODER_SECRET")
	if key != "" && secret != "" {
		wg.Add(1)
		go func() { defer wg.Done(); vd, vdErr = h.vindecoder(ctx, v, key, secret) }()
	}
	wg.Wait()

	src := Source{Name: "NHTSA vPIC"}
	if nhErr != nil {
		src.Note = "xidmət cavab vermədi"
	} else {
		src.Fields = res.mergeNHTSA(nh)
		src.OK = src.Fields > 0
		if !src.OK {
			src.Note = "bu VIN tanınmadı"
		}
	}
	res.Sources = append(res.Sources, src)
	if key != "" && secret != "" {
		s := Source{Name: "vindecoder.eu"}
		if vdErr != nil {
			s.Note = "xidmət cavab vermədi"
		} else {
			s.Fields = res.mergeVD(vd)
			s.OK = s.Fields > 0
		}
		res.Sources = append(res.Sources, s)
	}
	res.Market, res.MarketWhy = guessMarket(v, &res, src.OK)
	return res
}

func (h *Handler) getJSON(ctx context.Context, url string, out any) error {
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	resp, err := h.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return fmt.Errorf("status %d", resp.StatusCode)
	}
	return json.NewDecoder(resp.Body).Decode(out)
}

func (h *Handler) nhtsa(ctx context.Context, v string) (map[string]string, error) {
	var body struct{ Results []map[string]any }
	if err := h.getJSON(ctx, "https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/"+v+"?format=json", &body); err != nil {
		return nil, err
	}
	out := map[string]string{}
	if len(body.Results) > 0 {
		for k, x := range body.Results[0] {
			if s, ok := x.(string); ok && strings.TrimSpace(s) != "" && s != "Not Applicable" {
				out[k] = strings.TrimSpace(s)
			}
		}
	}
	return out, nil
}

func (h *Handler) vindecoder(ctx context.Context, v, key, secret string) (map[string]string, error) {
	sum := sha1.Sum([]byte(v + "|decode|" + key + "|" + secret))
	url := fmt.Sprintf("https://api.vindecoder.eu/3.2/%s/%s/decode/%s.json", key, hex.EncodeToString(sum[:])[:10], v)
	var body struct {
		Decode []struct {
			Label string `json:"label"`
			Value any    `json:"value"`
		} `json:"decode"`
	}
	if err := h.getJSON(ctx, url, &body); err != nil {
		return nil, err
	}
	out := map[string]string{}
	for _, d := range body.Decode {
		out[d.Label] = strings.TrimSpace(fmt.Sprint(d.Value))
	}
	return out, nil
}

func atof(s string) float64 { var f float64; fmt.Sscanf(s, "%g", &f); return f }
func atoi(s string) int     { var i int; fmt.Sscanf(s, "%d", &i); return i }

func fuelOf(primary, electrification string) string {
	el, p := strings.ToLower(electrification), strings.ToLower(primary)
	switch {
	case strings.Contains(el, "phev") || strings.Contains(el, "plug-in"):
		return "plugin_hybrid"
	case strings.Contains(el, "bev") || strings.HasPrefix(p, "electric"):
		return "electric"
	case strings.Contains(el, "hev") || strings.Contains(el, "hybrid") || strings.Contains(p, "hybrid"):
		return "hybrid"
	case strings.Contains(p, "diesel"):
		return "diesel"
	case strings.Contains(p, "gasoline") || strings.Contains(p, "petrol"):
		return "petrol"
	}
	return ""
}

// mergeNHTSA fills empty fields; NHTSA's make/model win over the WMI make (more specific).
func (r *Result) mergeNHTSA(m map[string]string) int {
	n := 0
	set := func(dst *string, val string, override bool) {
		if val != "" && (*dst == "" || override) {
			*dst = val
			n++
		}
	}
	if m["Make"] != "" {
		set(&r.Make, titleCase(m["Make"]), true)
	}
	set(&r.Model, m["Model"], false)
	if y := atoi(m["ModelYear"]); y > 1950 {
		if loc := modelYear(r.VIN); loc-y == 30 { // NHTSA picks the older 30-year cycle for non-US VINs (K → 1989 instead of 2019)
			y = loc
		}
		r.Year = y
		n++
	}
	set(&r.Body, m["BodyClass"], false)
	set(&r.Fuel, fuelOf(m["FuelTypePrimary"], m["ElectrificationLevel"]), false)
	set(&r.Gearbox, m["TransmissionStyle"], false)
	set(&r.Drive, m["DriveType"], false)
	if f := atof(m["DisplacementL"]); f > 0 && r.EngineL == 0 {
		r.EngineL, n = float64(int(f*10+0.5))/10, n+1
	}
	if hp := atof(m["EngineHP"]); hp > 0 && r.PowerHP == 0 {
		r.PowerHP, n = int(hp+0.5), n+1
	}
	pc := countryAz(m["PlantCountry"])
	if pc != "" {
		r.Country = pc // the actual plant beats the WMI guess (e.g. BMW 3-series built in South Africa)
	}
	r.Plant = strings.Trim(strings.Join([]string{titleCase(m["PlantCity"]), pc}, ", "), ", ")
	return n
}

func (r *Result) mergeVD(m map[string]string) int {
	n := 0
	pick := func(dst *string, keys ...string) {
		for _, k := range keys {
			if v := m[k]; v != "" && *dst == "" {
				*dst, n = v, n+1
				return
			}
		}
	}
	pick(&r.Make, "Make")
	pick(&r.Model, "Model")
	pick(&r.Body, "Body")
	pick(&r.Gearbox, "Transmission")
	pick(&r.Drive, "Drive")
	pick(&r.Color, "Color", "Colour", "Exterior Color")
	if r.Year == 0 {
		if y := atoi(m["Model Year"]); y > 1950 {
			r.Year, n = y, n+1
		}
	}
	if r.Fuel == "" {
		if f := fuelOf(m["Fuel Type - Primary"], ""); f != "" {
			r.Fuel, n = f, n+1
		}
	}
	if r.EngineL == 0 {
		if cc := atof(m["Engine Displacement (ccm)"]); cc > 0 {
			r.EngineL, n = float64(int(cc/100+0.5))/10, n+1
		}
	}
	if r.PowerHP == 0 {
		if hp := atof(m["Engine Power (HP)"]); hp > 0 {
			r.PowerHP, n = int(hp+0.5), n+1
		}
	}
	return n
}

func titleCase(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	parts := strings.Fields(s)
	for i, p := range parts {
		if len(p) <= 3 && (p == "bmw" || p == "byd" || p == "gmc" || p == "mg" || p == "kia" || p == "usa" || p == "uk") {
			parts[i] = strings.ToUpper(p)
			if p == "kia" {
				parts[i] = "Kia"
			}
			continue
		}
		parts[i] = strings.ToUpper(p[:1]) + p[1:]
	}
	return strings.Join(parts, " ")
}

// ---------- ISO 3779 helpers ----------

func translit(c byte) int {
	if c >= '0' && c <= '9' {
		return int(c - '0')
	}
	return map[byte]int{'A': 1, 'B': 2, 'C': 3, 'D': 4, 'E': 5, 'F': 6, 'G': 7, 'H': 8, 'J': 1, 'K': 2, 'L': 3, 'M': 4, 'N': 5, 'P': 7, 'R': 9,
		'S': 2, 'T': 3, 'U': 4, 'V': 5, 'W': 6, 'X': 7, 'Y': 8, 'Z': 9}[c]
}

func checkDigit(v string) bool {
	w := []int{8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2}
	sum := 0
	for i := 0; i < 17; i++ {
		sum += translit(v[i]) * w[i]
	}
	want := byte('0' + sum%11)
	if sum%11 == 10 {
		want = 'X'
	}
	return v[8] == want
}

// modelYear: 10th char; the 30-year cycle is resolved toward the most recent plausible year.
func modelYear(v string) int {
	const codes = "ABCDEFGHJKLMNPRSTVWXY123456789"
	i := strings.IndexByte(codes, v[9])
	if i < 0 {
		return 0
	}
	y := 1980 + i
	for y+30 <= time.Now().Year()+1 {
		y += 30
	}
	return y
}

// guessMarket maps to the site's ORIGINS list. It is a guess: the VIN tells where a car was built, not where it was sold.
func guessMarket(v string, r *Result, nhtsaOK bool) (string, string) {
	c := v[0]
	switch {
	case c >= '1' && c <= '5':
		return "Amerika", "Şimali Amerikada istehsal olunub (VIN 1–5 ilə başlayır)"
	case nhtsaOK && r.Model != "" && r.CheckDigitOK != nil && *r.CheckDigitOK && len(v) == 17:
		return "Amerika", "VIN ABŞ bazası (NHTSA) tərəfindən tam tanındı və yoxlama rəqəmi düzgündür — ABŞ üçün yığılmış maşınlara xasdır"
	case c == 'L':
		return "Çin", "Çində istehsal olunub (VIN L ilə başlayır)"
	case c == 'J':
		return "Yaponiya", "Yaponiyada istehsal olunub (VIN J ilə başlayır)"
	case c == 'K':
		return "Koreya", "Cənubi Koreyada istehsal olunub (VIN K ilə başlayır)"
	case c == 'X' || strings.HasPrefix(v, "Z8") || strings.HasPrefix(v, "Z9") || strings.HasPrefix(v, "Z7"):
		return "Rusiya", "Rusiya/MDB-də yığılıb"
	case c >= 'S' && c <= 'Z':
		return "Avropa", "Avropada istehsal olunub"
	}
	return "", ""
}

func regionCountry(v string) string {
	c := v[0]
	switch {
	case c >= '1' && c <= '5':
		return map[byte]string{'1': "ABŞ", '4': "ABŞ", '5': "ABŞ", '2': "Kanada", '3': "Meksika"}[c]
	case c == 'J':
		return "Yaponiya"
	case c == 'K':
		return "Cənubi Koreya"
	case c == 'L':
		return "Çin"
	case c == 'W':
		return "Almaniya"
	case c == 'V':
		return "Fransa / İspaniya"
	case c == 'S':
		return "Böyük Britaniya"
	case c == 'Z':
		return "İtaliya"
	case c == 'Y':
		return "İsveç / Finlandiya"
	case c == 'T':
		return "Çexiya / İsveçrə / Macarıstan"
	case c == 'X':
		return "Rusiya"
	case c == 'M':
		return "Hindistan / Tailand / İndoneziya"
	case c == '6':
		return "Avstraliya"
	case c == '9':
		return "Braziliya"
	}
	return ""
}

type wmi struct{ make, country string }

func lookupWMI(v string) (wmi, bool) {
	if w, ok := wmis[v[:3]]; ok {
		return w, true
	}
	return wmi{}, false
}

// Most common manufacturers on the Azerbaijani market, with emphasis on Chinese makers (NHTSA does not know them).
var wmis = map[string]wmi{
	// China
	"LGX": {"BYD", "Çin"}, "LC0": {"BYD", "Çin"}, "LGW": {"Haval / Great Wall", "Çin"}, "LGL": {"Great Wall", "Çin"},
	"L6T": {"Geely", "Çin"}, "LB3": {"Geely", "Çin"}, "LB2": {"Geely", "Çin"}, "L1N": {"Xpeng", "Çin"}, "LJ1": {"NIO", "Çin"},
	"LVV": {"Chery", "Çin"}, "LVT": {"Chery", "Çin"}, "LNN": {"Chery (Exeed / Omoda)", "Çin"}, "LRW": {"Tesla", "Çin"},
	"LW4": {"Li Auto", "Çin"}, "LM8": {"Seres / AITO", "Çin"}, "LDP": {"Voyah", "Çin"}, "LS5": {"Changan", "Çin"}, "LS4": {"Changan", "Çin"},
	"LSJ": {"MG / SAIC", "Çin"}, "LSG": {"Buick / Chevrolet (SAIC-GM)", "Çin"}, "LFV": {"Volkswagen (FAW-VW)", "Çin"},
	"LSV": {"Volkswagen (SAIC-VW)", "Çin"}, "LBV": {"BMW (BMW Brilliance)", "Çin"}, "LE4": {"Mercedes-Benz (Beijing Benz)", "Çin"},
	"LVS": {"Ford (Changan Ford)", "Çin"}, "LVG": {"Toyota (GAC Toyota)", "Çin"}, "LFM": {"Toyota (FAW Toyota)", "Çin"},
	"LHG": {"Honda (GAC Honda)", "Çin"}, "LVH": {"Honda (Dongfeng Honda)", "Çin"}, "LGB": {"Nissan (Dongfeng)", "Çin"},
	"LBE": {"Hyundai (Beijing Hyundai)", "Çin"}, "LJD": {"Kia (Dongfeng Yueda)", "Çin"}, "LFP": {"FAW", "Çin"}, "LFB": {"FAW / Hongqi", "Çin"},
	"LGA": {"Dongfeng", "Çin"}, "LDC": {"Dongfeng (DPCA)", "Çin"}, "LZW": {"Wuling (SAIC-GM-Wuling)", "Çin"}, "LMG": {"GAC Trumpchi / Aion", "Çin"},
	"LNB": {"BAIC", "Çin"}, "LJN": {"JAC", "Çin"}, "LUZ": {"Hozon / Neta", "Çin"}, "LYV": {"Volvo (Daqing)", "Çin"}, "L2C": {"Zeekr / Lynk & Co", "Çin"},
	"LPS": {"Polestar", "Çin"}, "LZG": {"Zotye", "Çin"}, "LKL": {"Leapmotor", "Çin"},
	// Japan
	"JTD": {"Toyota", "Yaponiya"}, "JTE": {"Toyota", "Yaponiya"}, "JTN": {"Toyota", "Yaponiya"}, "JTM": {"Toyota", "Yaponiya"}, "JTH": {"Lexus", "Yaponiya"}, "JTJ": {"Lexus", "Yaponiya"},
	"JHM": {"Honda", "Yaponiya"}, "JHL": {"Honda", "Yaponiya"}, "JN1": {"Nissan", "Yaponiya"}, "JN8": {"Nissan", "Yaponiya"}, "JM1": {"Mazda", "Yaponiya"}, "JMZ": {"Mazda", "Yaponiya"},
	"JF1": {"Subaru", "Yaponiya"}, "JF2": {"Subaru", "Yaponiya"}, "JA3": {"Mitsubishi", "Yaponiya"}, "JA4": {"Mitsubishi", "Yaponiya"}, "JMB": {"Mitsubishi", "Yaponiya"}, "JS3": {"Suzuki", "Yaponiya"},
	// Korea
	"KMH": {"Hyundai", "Cənubi Koreya"}, "KM8": {"Hyundai", "Cənubi Koreya"}, "KNA": {"Kia", "Cənubi Koreya"}, "KND": {"Kia", "Cənubi Koreya"}, "KNM": {"Renault Samsung", "Cənubi Koreya"},
	"KPT": {"SsangYong", "Cənubi Koreya"}, "KL1": {"Chevrolet (GM Korea)", "Cənubi Koreya"}, "KMT": {"Genesis", "Cənubi Koreya"},
	// Europe
	"WBA": {"BMW", "Almaniya"}, "WBS": {"BMW M", "Almaniya"}, "WBY": {"BMW i", "Almaniya"}, "WDB": {"Mercedes-Benz", "Almaniya"}, "WDD": {"Mercedes-Benz", "Almaniya"},
	"W1K": {"Mercedes-Benz", "Almaniya"}, "W1N": {"Mercedes-Benz", "Almaniya"}, "WDC": {"Mercedes-Benz", "Almaniya"}, "WAU": {"Audi", "Almaniya"}, "WUA": {"Audi Sport", "Almaniya"},
	"WVW": {"Volkswagen", "Almaniya"}, "WVG": {"Volkswagen", "Almaniya"}, "WP0": {"Porsche", "Almaniya"}, "WP1": {"Porsche", "Almaniya"}, "W0L": {"Opel", "Almaniya"},
	"WF0": {"Ford", "Almaniya"}, "VF1": {"Renault", "Fransa"}, "VF3": {"Peugeot", "Fransa"}, "VF7": {"Citroën", "Fransa"}, "VSS": {"SEAT", "İspaniya"},
	"TMB": {"Škoda", "Çexiya"}, "YV1": {"Volvo", "İsveç"}, "SAL": {"Land Rover", "Böyük Britaniya"}, "SAJ": {"Jaguar", "Böyük Britaniya"}, "ZFA": {"Fiat", "İtaliya"}, "ZHW": {"Lamborghini", "İtaliya"}, "ZFF": {"Ferrari", "İtaliya"}, "ZAM": {"Maserati", "İtaliya"}, "ZAR": {"Alfa Romeo", "İtaliya"}, "SCF": {"Aston Martin", "Böyük Britaniya"}, "SBM": {"McLaren", "Böyük Britaniya"}, "SCB": {"Bentley", "Böyük Britaniya"}, "SCA": {"Rolls-Royce", "Böyük Britaniya"},
	"XW8": {"Volkswagen", "Rusiya"}, "XTA": {"Lada", "Rusiya"}, "Z94": {"Hyundai / Kia", "Rusiya"}, "XWE": {"Kia", "Rusiya"},
	// North America
	"5YJ": {"Tesla", "ABŞ"}, "7SA": {"Tesla", "ABŞ"}, "1FA": {"Ford", "ABŞ"}, "1FM": {"Ford", "ABŞ"}, "1G1": {"Chevrolet", "ABŞ"}, "1GN": {"Chevrolet", "ABŞ"},
	"4T1": {"Toyota", "ABŞ"}, "5YF": {"Toyota", "ABŞ"}, "1HG": {"Honda", "ABŞ"}, "5J6": {"Honda", "ABŞ"}, "1N4": {"Nissan", "ABŞ"}, "5UX": {"BMW", "ABŞ"},
	"4JG": {"Mercedes-Benz", "ABŞ"}, "5NP": {"Hyundai", "ABŞ"}, "5XY": {"Kia", "ABŞ"}, "1C4": {"Jeep / Chrysler", "ABŞ"}, "2T1": {"Toyota", "Kanada"}, "3VW": {"Volkswagen", "Meksika"},
}

func countryAz(c string) string {
	c = strings.ToLower(strings.TrimSpace(c))
	if i := strings.Index(c, " ("); i > 0 {
		c = c[:i]
	}
	if c == "" {
		return ""
	}
	if az, ok := map[string]string{"united states": "ABŞ", "canada": "Kanada", "mexico": "Meksika", "japan": "Yaponiya", "south korea": "Cənubi Koreya",
		"republic of korea": "Cənubi Koreya", "china": "Çin", "germany": "Almaniya", "france": "Fransa", "spain": "İspaniya", "italy": "İtaliya",
		"united kingdom": "Böyük Britaniya", "united kingdom (uk)": "Böyük Britaniya", "sweden": "İsveç", "belgium": "Belçika", "austria": "Avstriya",
		"czech republic": "Çexiya", "slovakia": "Slovakiya", "hungary": "Macarıstan", "poland": "Polşa", "netherlands": "Niderland", "finland": "Finlandiya",
		"south africa": "Cənubi Afrika", "brazil": "Braziliya", "india": "Hindistan", "thailand": "Tailand", "turkey": "Türkiyə", "russia": "Rusiya",
		"portugal": "Portuqaliya", "slovenia": "Sloveniya", "romania": "Rumıniya", "australia": "Avstraliya", "argentina": "Argentina"}[c]; ok {
		return az
	}
	return titleCase(c)
}
