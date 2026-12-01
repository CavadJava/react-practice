// gencatalog builds internal/turbo/catalog.json (makes, models, colours…) from a
// saved turbo.az /autos page. Run offline:
//
//	go run ./cmd/gencatalog internal/turbo/testdata/search_280.html > internal/turbo/catalog.json
package main

import (
	"encoding/json"
	"fmt"
	"os"

	"turboaz/api/internal/turbo"
)

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "usage: gencatalog <saved-turbo-autos.html>")
		os.Exit(2)
	}
	b, err := os.ReadFile(os.Args[1])
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	c, ok := turbo.ParseCatalog(string(b))
	if !ok {
		fmt.Fprintln(os.Stderr, "no search form in page")
		os.Exit(1)
	}
	// listing counts are a point-in-time snapshot: drop them from the static file
	for i := range c.Makes {
		c.Makes[i].Count = 0
		for j := range c.Makes[i].Models {
			c.Makes[i].Models[j].Count = 0
		}
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", " ")
	_ = enc.Encode(c)
}
