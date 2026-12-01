package turbo

import (
	_ "embed"
	"encoding/json"
)

// catalog.json is generated offline by cmd/gencatalog from a saved turbo.az
// page: makes, models (incl. "groupN" ids), colours, regions, extras…
//
//go:embed catalog.json
var catalogJSON []byte

// Static is the bundled turbo.az dictionary; served without contacting turbo.az.
var Static = func() Catalog {
	var c Catalog
	if err := json.Unmarshal(catalogJSON, &c); err != nil || len(c.Makes) == 0 {
		return Default
	}
	return c
}()
