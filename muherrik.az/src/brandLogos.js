// Brand logos served from /public/brands/<brand slug>.svg — monochrome SVGs from Simple Icons v16.37.0 (CC0-1.0),
// copied into the project (no third-party CDN at runtime). Trademarks belong to their owners; the logos are used
// only to identify the brand. Brands without a file (e.g. Mercedes-Benz, Lexus — not in Simple Icons) fall back to
// a letter. To add one: drop <slug>.svg into public/brands/ and add the slug below.
export const LOGO_SLUGS = new Set(["acura", "aston-martin", "audi", "bentley", "bmw", "cadillac", "chevrolet", "chrysler", "citroen", "dacia", "daf", "ducati", "ferrari", "fiat", "ford", "honda", "hyundai", "infiniti", "iveco", "jeep", "kia", "ktm", "lada", "lamborghini", "man", "maserati", "mazda", "mg", "mini", "mitsubishi", "nissan", "opel", "peugeot", "polestar", "porsche", "renault", "rolls-royce", "saturn", "scania", "seat", "skoda", "smart", "subaru", "suzuki", "tesla", "toyota", "volkswagen", "volvo", "xiaomi"]);

export const logoUrl = (slug) => (slug && LOGO_SLUGS.has(slug) ? `/brands/${slug}.svg` : null);
