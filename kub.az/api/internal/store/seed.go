package store

import (
	"fmt"
	"math/rand"
	"time"
)

var DefaultCategories = []Category{
	{"neqliyyat", "Nəqliyyat", "🚗"},
	{"dasinmaz-emlak", "Daşınmaz əmlak", "🏠"},
	{"elektronika", "Elektronika", "📱"},
	{"ev-ve-bag", "Ev və bağ", "🛋️"},
	{"geyim", "Geyim və aksesuar", "👕"},
	{"is-elanlari", "İş elanları", "💼"},
	{"xidmetler", "Xidmətlər", "🛠️"},
	{"usaq-alemi", "Uşaq aləmi", "🧸"},
	{"hobbi", "Hobbi və asudə", "🎸"},
	{"heyvanlar", "Heyvanlar", "🐾"},
}

var DefaultCities = []string{"Bakı", "Sumqayıt", "Gəncə", "Mingəçevir", "Şirvan", "Lənkəran", "Şəki", "Quba", "Naxçıvan", "Xırdalan"}

type tmpl struct {
	title, desc string
	min, max    int
}

var templates = map[string][]tmpl{
	"neqliyyat": {
		{"Toyota Prius 2016, hibrid", "Yaxşı vəziyyətdə, yanacağa qənaətcil. Servis tarixçəsi var.", 18000, 26000},
		{"Mercedes-Benz E 220, 2014", "Rəsmi dilerdən, tam komplektasiya.", 28000, 38000},
		{"Hyundai Elantra 2019", "Bir sahibdən, qəzasız, orijinal rəng.", 21000, 27000},
		{"Kia Sportage 2020", "Avtomat, panorama, kamera.", 32000, 41000},
		{"Velosiped Trek Marlin 7", "Dağ velosipedi, 29 təkər, az istifadə olunub.", 900, 1500},
	},
	"dasinmaz-emlak": {
		{"3 otaqlı mənzil, yeni tikili, 110 m²", "Təmirli, sənədli, metroya 5 dəqiqə.", 140000, 220000},
		{"2 otaqlı mənzil, köhnə tikili", "Kupçalı, orta mərtəbə, isti mənzil.", 75000, 110000},
		{"Həyət evi, 6 sot", "Bağlı, meyvə ağacları, qaz-su-işıq var.", 90000, 180000},
		{"Ofis sahəsi icarəyə, 80 m²", "Mərkəzdə, aylıq icarə.", 900, 2500},
		{"Kirayə 1 otaqlı mənzil", "Əşyalı, uzunmüddətli kirayə.", 400, 800},
	},
	"elektronika": {
		{"iPhone 15 Pro 256GB", "Zəmanətli, qutusu və adapteri ilə.", 1900, 2400},
		{"Samsung Galaxy S24 Ultra", "Yeni kimi, cızıqsız ekran.", 1700, 2200},
		{"MacBook Air M2 13\"", "Batareya 96%, 8/256GB.", 1600, 2100},
		{"Sony PlayStation 5", "2 joystik ilə, disk versiyası.", 850, 1150},
		{"LG OLED 55\" televizor", "4K, Smart TV, divar kronşteyni hədiyyə.", 1500, 2300},
	},
	"ev-ve-bag": {
		{"Künc divan, açılan", "Boz rəng, yeni kimi.", 450, 1200},
		{"Yemək masası və 6 stul", "Təbii ağac, Türkiyə istehsalı.", 600, 1400},
		{"Soyuducu Bosch No Frost", "2 kameralı, A+ enerji sinfi.", 500, 950},
		{"Paltaryuyan Samsung 8kq", "İnverter mühərrik, işlək vəziyyətdə.", 350, 700},
	},
	"geyim": {
		{"Kişi qış gödəkçəsi, XL", "The North Face, orijinal.", 120, 280},
		{"Qadın ayaqqabısı, 38 ölçü", "Dəri, bir dəfə geyinilib.", 60, 150},
		{"Qol saatı Casio G-Shock", "Orijinal, zəmanət kartı ilə.", 150, 350},
	},
	"is-elanlari": {
		{"Satış meneceri tələb olunur", "Təcrübə 1 ildən, maaş + bonus.", 700, 1200},
		{"Frontend developer (React)", "Hibrid iş rejimi, 2+ il təcrübə.", 1800, 3500},
		{"Kuryer (öz maşını ilə)", "Çevik iş qrafiki, gündəlik ödəniş.", 600, 1000},
	},
	"xidmetler": {
		{"Mənzil təmiri, açar təhvil", "Keyfiyyətli və vaxtında. Pulsuz ölçü.", 30, 80},
		{"Kondisioner quraşdırılması", "Zəmanətli quraşdırma və təmir.", 40, 120},
		{"İngilis dili fərdi dərslər", "IELTS hazırlığı, onlayn və əyani.", 20, 50},
	},
	"usaq-alemi": {
		{"Uşaq arabası Chicco 3-ü 1-də", "Avtokreslo ilə birlikdə.", 250, 550},
		{"Uşaq çarpayısı, ağ rəng", "Döşəyi ilə, təmiz vəziyyətdə.", 120, 300},
		{"LEGO Technic dəsti", "Tam komplekt, qutusu ilə.", 80, 250},
	},
	"hobbi": {
		{"Akustik gitara Yamaha F310", "Çanta və kapo hədiyyə.", 180, 320},
		{"Canon EOS 250D + 18-55mm", "Az çəkiliş, ideal vəziyyət.", 850, 1200},
		{"Çadır 4 nəfərlik", "Su keçirməyən, yüngül.", 90, 220},
	},
	"heyvanlar": {
		{"Britaniya pişik balaları", "Peyvəndli, 2 aylıq.", 150, 400},
		{"Labrador küçükləri", "Sənədli, valideynləri göstərilir.", 400, 900},
		{"Akvarium 120 L, avadanlıqla", "Filtr və işıqlandırma daxil.", 120, 260},
	},
}

var sellers = []string{"Elvin", "Aysel", "Rəşad", "Nigar", "Orxan", "Leyla", "Tural", "Günel", "Kamran", "Səbinə"}

// Seed generates n deterministic demo listings.
func Seed(n int) []Listing {
	r := rand.New(rand.NewSource(42))
	now := time.Now()
	out := make([]Listing, 0, n)
	cats := DefaultCategories
	for i := 1; i <= n; i++ {
		c := cats[r.Intn(len(cats))]
		ts := templates[c.Slug]
		t := ts[r.Intn(len(ts))]
		price := t.min + r.Intn(t.max-t.min+1)
		price = price / 10 * 10
		cond := "used"
		if r.Intn(3) == 0 {
			cond = "new"
		}
		imgs := make([]string, 3)
		for k := range imgs {
			imgs[k] = fmt.Sprintf("https://picsum.photos/seed/kub%d-%d/800/600", i, k)
		}
		out = append(out, Listing{
			ID:          i,
			Title:       t.title,
			Description: t.desc + " Ətraflı məlumat üçün zəng edin.",
			Price:       price,
			Category:    c.Slug,
			City:        DefaultCities[r.Intn(len(DefaultCities))],
			Condition:   cond,
			Images:      imgs,
			SellerName:  sellers[r.Intn(len(sellers))],
			SellerPhone: fmt.Sprintf("+994 5%d %03d %02d %02d", r.Intn(5), r.Intn(1000), r.Intn(100), r.Intn(100)),
			Views:       r.Intn(5000),
			Vip:         r.Intn(8) == 0,
			CreatedAt:   now.Add(-time.Duration(r.Intn(60*24)) * time.Minute * 30),
		})
	}
	return out
}
