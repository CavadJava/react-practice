package turbo

// Reference data for the filter UI. IDs follow turbo.az where known; adjust
// them here (single source of truth) if turbo.az changes its dictionaries.

type Option struct {
	ID    int    `json:"id"`
	Name  string `json:"name"`
	Hex   string `json:"hex,omitempty"`   // colours only
	Count int    `json:"count,omitempty"` // models: live listing count
}

type Make struct {
	ID     int           `json:"id"`
	Name   string        `json:"name"`
	Count  int           `json:"count,omitempty"`
	Models []ModelOption `json:"models"`
}

// ModelOption ids are strings: turbo.az has model groups like "group1" (BMW 1-series).
type ModelOption struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Count int    `json:"count,omitempty"`
}

type Catalog struct {
	Makes      []Make   `json:"makes"`
	Regions    []Option `json:"regions"`
	Categories []Option `json:"categories"`
	Colors     []Option `json:"colors"`
	Fuel       []Option `json:"fuel_type"`
	Gear       []Option `json:"gear"`
	Trans      []Option `json:"transmission"`
	Seats      []Option `json:"seats_count"`
	Market     []Option `json:"market"`
	Extras     []Option `json:"extras"`
	Engine     []int    `json:"engine_volumes,omitempty"` // sm³ choices of the engine selects
	Years      []int    `json:"years,omitempty"`          // newest first
}

var Default = Catalog{
	Makes: []Make{
		{ID: 1, Name: "Toyota", Models: []ModelOption{{ID: "101", Name: "Camry"}, {ID: "102", Name: "Corolla"}, {ID: "103", Name: "Prius"}, {ID: "104", Name: "Land Cruiser"}, {ID: "105", Name: "RAV4"}}},
		{ID: 2, Name: "Mercedes-Benz", Models: []ModelOption{{ID: "201", Name: "E 220"}, {ID: "202", Name: "C 200"}, {ID: "203", Name: "S 500"}, {ID: "204", Name: "GLE 350"}}},
		{ID: 3, Name: "BMW", Models: []ModelOption{{ID: "301", Name: "320"}, {ID: "302", Name: "530"}, {ID: "303", Name: "X5"}, {ID: "304", Name: "X6"}}},
		{ID: 4, Name: "Hyundai", Models: []ModelOption{{ID: "401", Name: "Elantra"}, {ID: "402", Name: "Sonata"}, {ID: "403", Name: "Tucson"}, {ID: "404", Name: "Santa Fe"}}},
		{ID: 5, Name: "Kia", Models: []ModelOption{{ID: "501", Name: "Sportage"}, {ID: "502", Name: "Optima"}, {ID: "503", Name: "Rio"}, {ID: "504", Name: "Sorento"}}},
		{ID: 6, Name: "LADA (VAZ)", Models: []ModelOption{{ID: "601", Name: "2107"}, {ID: "602", Name: "Niva"}, {ID: "603", Name: "Priora"}, {ID: "604", Name: "Granta"}}},
		{ID: 7, Name: "Chevrolet", Models: []ModelOption{{ID: "701", Name: "Cruze"}, {ID: "702", Name: "Malibu"}, {ID: "703", Name: "Captiva"}}},
		{ID: 8, Name: "Ford", Models: []ModelOption{{ID: "801", Name: "Fusion"}, {ID: "802", Name: "Focus"}, {ID: "803", Name: "Escape"}}},
		{ID: 280, Name: "Abarth", Models: []ModelOption{{ID: "7339", Name: "500"}}},
		{ID: 10, Name: "Tesla", Models: []ModelOption{{ID: "1001", Name: "Model Y"}, {ID: "1002", Name: "Model 3"}, {ID: "1003", Name: "Model S"}, {ID: "1004", Name: "Model X"}}},
		{ID: 9, Name: "BYD", Models: []ModelOption{{ID: "901", Name: "Song Plus"}, {ID: "902", Name: "Han"}, {ID: "903", Name: "Seal"}}},
	},
	Regions: []Option{{ID: 1, Name: "Bakı"}, {ID: 2, Name: "Sumqayıt"}, {ID: 3, Name: "Gəncə"}, {ID: 4, Name: "Mingəçevir"}, {ID: 5, Name: "Şirvan"},
		{ID: 6, Name: "Lənkəran"}, {ID: 7, Name: "Xırdalan"}, {ID: 8, Name: "Şəki"}, {ID: 9, Name: "Quba"}, {ID: 10, Name: "Naxçıvan"}},
	Categories: []Option{{ID: 1, Name: "Sedan"}, {ID: 2, Name: "Hetçbek"}, {ID: 3, Name: "Universal"}, {ID: 4, Name: "Kupe"}, {ID: 5, Name: "Kabriolet"},
		{ID: 6, Name: "Pikap"}, {ID: 7, Name: "Miniven"}, {ID: 8, Name: "Furqon"}, {ID: 127, Name: "SUV / Krossover"}},
	Colors: []Option{{ID: 1, Name: "Qara"}, {ID: 2, Name: "Ağ"}, {ID: 3, Name: "Gümüşü"}, {ID: 4, Name: "Boz"}, {ID: 5, Name: "Göy"}, {ID: 6, Name: "Qırmızı"},
		{ID: 7, Name: "Yaşıl"}, {ID: 8, Name: "Qəhvəyi"}, {ID: 9, Name: "Bej"}, {ID: 10, Name: "Sarı"}},
	Fuel:  []Option{{ID: 1, Name: "Benzin"}, {ID: 2, Name: "Dizel"}, {ID: 3, Name: "Qaz"}, {ID: 4, Name: "Elektro"}, {ID: 5, Name: "Hibrid"}, {ID: 6, Name: "Plug-in hibrid"}},
	Gear:  []Option{{ID: 1, Name: "Arxa"}, {ID: 2, Name: "Ön"}, {ID: 3, Name: "Tam"}},
	Trans: []Option{{ID: 1, Name: "Mexaniki"}, {ID: 2, Name: "Avtomat"}, {ID: 3, Name: "Robotlaşdırılmış"}, {ID: 4, Name: "Variator"}},
	Seats: []Option{{ID: 1, Name: "1"}, {ID: 2, Name: "2"}, {ID: 3, Name: "4"}, {ID: 4, Name: "5"}, {ID: 5, Name: "6"}, {ID: 6, Name: "7"}, {ID: 7, Name: "8+"}},
	Market: []Option{{ID: 1, Name: "Avropa"}, {ID: 2, Name: "Amerika"}, {ID: 3, Name: "Koreya"}, {ID: 4, Name: "Yaponiya"}, {ID: 5, Name: "Çin"},
		{ID: 6, Name: "Rəsmi diler"}, {ID: 7, Name: "Digər"}},
	Extras: []Option{{ID: 4, Name: "Yüngül lehimli disklər"}, {ID: 5, Name: "ABS"}, {ID: 7, Name: "Lyuk"}, {ID: 8, Name: "Yağış sensoru"},
		{ID: 9, Name: "Mərkəzi qapanma"}, {ID: 10, Name: "Park radarı"}, {ID: 11, Name: "Kondisioner"}, {ID: 12, Name: "Oturacaqların isidilməsi"},
		{ID: 13, Name: "Dəri salon"}, {ID: 14, Name: "Ksenon lampalar"}, {ID: 15, Name: "Arxa görüntü kamerası"}, {ID: 16, Name: "Yan pərdələr"},
		{ID: 17, Name: "Oturacaqların ventilyasiyası"}, {ID: 18, Name: "360° kamera"}, {ID: 51, Name: "Adaptiv kruiz"},
		{ID: 52, Name: "Zolaq köməkçisi"}, {ID: 53, Name: "Panorama dam"}, {ID: 54, Name: "Simsiz şarj"}},
}

func (c Catalog) Name(opts []Option, id int) string {
	for _, o := range opts {
		if o.ID == id {
			return o.Name
		}
	}
	return ""
}
