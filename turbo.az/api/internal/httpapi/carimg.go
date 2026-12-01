package httpapi

import (
	"fmt"
	"io"

	"turboaz/api/internal/store"
)

// Demo listings have no real photos, so each one gets generated SVG pictures:
// the car silhouette matches its body type and colour, scenes vary per photo.

var colorHex = map[int]string{1: "#1c1d21", 2: "#f4f4f2", 3: "#c3c7cc", 4: "#6b7077", 5: "#2f5fb3",
	6: "#c8242b", 7: "#2f7d4a", 8: "#6b4428", 9: "#d9c7a3", 10: "#e8b923"}

// body paths (side view, 400×200 box), keyed by catalog category id
var bodies = map[int]string{
	1:   "M40 140 L60 110 L130 100 L170 70 L270 70 L310 100 L370 110 L380 140 Z", // sedan
	2:   "M40 140 L55 105 L140 95 L175 65 L285 65 L340 100 L365 110 L372 140 Z",  // hatchback
	3:   "M35 140 L50 105 L130 95 L165 62 L340 62 L360 100 L375 112 L380 140 Z",  // wagon
	4:   "M45 140 L70 112 L150 100 L200 72 L280 75 L330 105 L375 115 L378 140 Z", // coupe
	5:   "M45 140 L70 112 L150 100 L190 92 L300 92 L330 105 L375 115 L378 140 Z", // cabrio
	6:   "M30 140 L40 100 L120 92 L150 60 L230 60 L240 95 L370 95 L375 140 Z",    // pickup
	7:   "M35 140 L45 95 L110 85 L150 52 L340 52 L365 95 L378 110 L380 140 Z",    // minivan
	8:   "M30 140 L35 60 L80 45 L370 45 L375 140 Z",                              // van
	127: "M35 140 L45 98 L125 90 L160 55 L320 55 L355 92 L375 105 L380 140 Z",    // SUV
}

var scenes = [][2]string{{"#dfe7ef", "#b9c4cf"}, {"#f3e6d3", "#cdb89a"}, {"#d8eadf", "#9fbfa8"}, {"#e4e1ee", "#b5afc9"}}

func writeCarSVG(w io.Writer, c store.Car, n int, title string) {
	body, ok := bodies[c.Category]
	if !ok {
		body = bodies[1]
	}
	col := colorHex[c.Color]
	if col == "" {
		col = "#888"
	}
	sc := scenes[(c.ID+n)%len(scenes)]
	flip := ""
	if n%2 == 1 {
		flip = `transform="translate(400 0) scale(-1 1)"`
	}
	fmt.Fprintf(w, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient></defs>
<rect width="400" height="300" fill="%s"/><rect y="200" width="400" height="100" fill="%s"/>
<ellipse cx="205" cy="232" rx="175" ry="12" fill="#000" opacity=".18"/>
<g transform="translate(0 60)"><g %s>
<path d="%s" fill="%s" stroke="#000" stroke-opacity=".35" stroke-width="2" stroke-linejoin="round"/>
<path d="%s" fill="url(#g)"/>
<circle cx="110" cy="142" r="27" fill="#222"/><circle cx="110" cy="142" r="13" fill="#bbb"/>
<circle cx="300" cy="142" r="27" fill="#222"/><circle cx="300" cy="142" r="13" fill="#bbb"/>
<rect x="362" y="114" width="14" height="8" rx="3" fill="#ffe9a8"/><rect x="40" y="114" width="10" height="8" rx="3" fill="#d33"/>
</g></g>
<text x="16" y="34" font-family="Inter,Arial,sans-serif" font-size="20" font-weight="700" fill="#222" fill-opacity=".75">%s</text>
<text x="16" y="56" font-family="Inter,Arial,sans-serif" font-size="14" fill="#222" fill-opacity=".55">%d · şəkil %d/4</text>
</svg>`, sc[0], sc[1], flip, body, col, body, title, c.Year, n+1)
}
