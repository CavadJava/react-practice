#!/usr/bin/env python3
"""Convert import_turbo.py JSON into idempotent SQL for our schema.

Usage:  python3 scripts/turbo_to_sql.py raw.json [--mark-missing] > import.sql && psql -d muherrik_dev -f import.sql

Every imported row gets last_seen_at = now(); rows previously marked sold by this script
(removed_at set) are reactivated when they reappear.

--mark-missing  imported listings (source_id NOT NULL, status 'active') of the brand+model pairs
                present in this file but whose source_id is NOT in this file are set to
                status='sold', removed_at=now(). Use only when the file is a COMPLETE crawl of
                the search (turbo_daily.sh passes it only when all pages/ads were fetched).
                Scoped to brand+model (not whole brand) because the default search is per model.
"""
import json, os, re, sys

BODY = {"sedan": "sedan", "hetçbek": "hatchback", "liftbek": "hatchback", "offroader": "suv", "suv": "suv",
        "krossover": "crossover", "kupe": "coupe", "universal": "universal", "minivan": "minivan",
        "pikap": "pickup", "kabriolet": "cabrio", "rodster": "cabrio", "furqon": "van", "karvan": "van", "mikroavtobus": "van"}
FUEL = [("plug-in", "plugin_hybrid"), ("hibrid", "hybrid"), ("elektro", "electric"), ("dizel", "diesel"),
        ("qaz", "gas"), ("benzin", "petrol")]
GEAR = [("mexaniki", "manual"), ("robot", "robot"), ("variator", "variator"), ("avtomat", "automatic")]
DRIVE = {"tam": "awd", "ön": "front", "arxa": "rear"}
COLORS = {"Ağ": "#ffffff", "Qara": "#000000", "Gümüşü": "#c0c0c0", "Boz": "#808080", "Göy": "#1e40af",
          "Qırmızı": "#dc2626", "Mavi": "#3b82f6", "Yaş Asfalt": "#4b5563", "Bej": "#d6c6a5", "Qəhvəyi": "#7c4a24",
          "Yaşıl": "#15803d", "Sarı": "#facc15", "Narıncı": "#f97316", "Bənövşəyi": "#7e22ce", "Tünd qırmızı": "#7f1d1d"}


def q(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def first(table, s):
    s = s.lower()
    for k, v in table:
        if k in s:
            return v
    return None


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-") or "x"


def digits(s):
    d = re.sub(r"[^\d]", "", s or "")
    return int(d) if d else None


def convert(x):
    p = x["props"]
    eng = p.get("Mühərrik", "")
    vol = re.search(r"([\d.]+)\s*L", eng)
    hp = re.search(r"(\d+)\s*a\.g\.", eng)
    kwh = re.search(r"([\d.]+)\s*kWh", eng)
    body_word = p.get("Ban növü", "").split(",")[0].split("/")[0].strip().lower()
    return {
        "source_url": x["source_url"],
        "source_id": int(x.get("id") or re.search(r"/autos/(\d+)", x["source_url"]).group(1)),
        "brand": p["Marka"], "model": p["Model"], "city": p.get("Şəhər", "Bakı"),
        "color": p.get("Rəng"), "year": int(p["Buraxılış ili"]),
        "mileage_km": digits(p.get("Yürüş")) or 0,
        "engine_l": float(vol.group(1)) if vol else None,
        "power_hp": int(hp.group(1)) if hp else None,
        "body": BODY.get(body_word, "sedan"),
        "fuel": first(FUEL, eng) or "petrol",
        "gearbox": first(GEAR, p.get("Sürətlər qutusu", "")) or "automatic",
        "drive": DRIVE.get(p.get("Ötürücü", "").lower()),
        "is_new": p.get("Yeni") == "Bəli",
        "has_damage": "vuruğu var" in p.get("Vəziyyəti", "").lower(),
        "is_painted": "rənglənib" in p.get("Vəziyyəti", "").lower(),
        "owners_count": digits(p.get("Sahiblər")),
        "price_azn": digits(x["price_raw"]),
        "features": x["features"],
        "images": x.get("images", []),
        "is_vip": x.get("is_vip"), "is_premium": x.get("is_premium"),
        "vin": (x.get("vin") or None) and str(x["vin"]).upper()[:17],
        "battery_kwh": float(kwh.group(1)) if kwh else None,
        "market_origin": (p.get("Hansı bazar üçün yığılıb") or "").strip()[:32] or None,
        "seats": (lambda n: n if n and 1 <= n <= 60 else None)(digits(p.get("Yerlərin sayı"))),
        "for_parts": "qəzalı" in p.get("Vəziyyəti", "").lower() or "ehtiyat hissə" in p.get("Vəziyyəti", "").lower(),
    }


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    mark_missing = "--mark-missing" in sys.argv[1:]
    data = json.load(open(args[0], encoding="utf-8"))
    flags_only = []
    if isinstance(data, dict):  # data/turbo/YYYY-MM-DD.json (turbo_daily.sh)
        flags_only = data.get("flags_only", [])
        data = data["listings"]
    rows = [convert(x) for x in data]
    mig4 = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "db", "migrations", "004_ev.sql"), encoding="utf-8").read()
    mdir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "db", "migrations")
    mig = "\n".join(open(os.path.join(mdir, f), encoding="utf-8").read()
                    for f in ("002_price_history.sql", "003_last_seen.sql"))
    out = ["BEGIN;",
           "ALTER TABLE listings ADD COLUMN IF NOT EXISTS source_url TEXT;",
           "CREATE UNIQUE INDEX IF NOT EXISTS idx_listings_source_url ON listings (source_url) WHERE source_url IS NOT NULL;",
           # turbo.az elan ID-si (məs. 10872025) — təkrar yoxlaması bununla aparılır, link (slug) dəyişsə belə
           "ALTER TABLE listings ADD COLUMN IF NOT EXISTS source_id BIGINT;",
           # köhnə sətirlər: ID-ni linkdən çıxar (eyni ID-li bir neçə sətir varsa, yalnız ən köhnəsinə)
           r"UPDATE listings l SET source_id = substring(l.source_url from '/autos/(\d+)')::bigint WHERE l.source_id IS NULL AND l.source_url ~ '/autos/\d+' AND l.id = (SELECT min(x.id) FROM listings x WHERE substring(x.source_url from '/autos/(\d+)') = substring(l.source_url from '/autos/(\d+)'));",
           "CREATE UNIQUE INDEX IF NOT EXISTS idx_listings_source_id ON listings (source_id);",
           mig,
           mig4,
           open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "db", "migrations", "006_duplicates.sql"), encoding="utf-8").read(),
           # anonymous owner for imported dev data — no real seller data stored
           "INSERT INTO users (phone, full_name, role) VALUES ('+994000000000', 'turbo.az idxal (demo)', 'user') ON CONFLICT (phone) DO NOTHING;"]
    for r in rows:
        # NB: insert only when missing — ON CONFLICT alone burns a sequence value every run (features_id_seq hit 32767)
        out.append(f"INSERT INTO brands (name, slug) SELECT {q(r['brand'])}, {q(slug(r['brand']))} WHERE NOT EXISTS (SELECT 1 FROM brands WHERE name = {q(r['brand'])} OR slug = {q(slug(r['brand']))}) ON CONFLICT DO NOTHING;")
        out.append(f"INSERT INTO models (brand_id, name, slug) SELECT b.id, {q(r['model'])}, {q(slug(r['model']))} FROM brands b WHERE b.name = {q(r['brand'])} AND NOT EXISTS (SELECT 1 FROM models m WHERE m.brand_id = b.id AND m.slug = {q(slug(r['model']))}) ON CONFLICT DO NOTHING;")
        out.append(f"INSERT INTO cities (name) SELECT {q(r['city'])} WHERE NOT EXISTS (SELECT 1 FROM cities WHERE name = {q(r['city'])}) ON CONFLICT DO NOTHING;")
        if r["color"]:
            out.append(f"INSERT INTO colors (name, hex) SELECT {q(r['color'])}, {q(COLORS.get(r['color']))} WHERE NOT EXISTS (SELECT 1 FROM colors WHERE name = {q(r['color'])}) ON CONFLICT DO NOTHING;")
        for f in r["features"]:
            out.append(f"INSERT INTO features (name) SELECT {q(f)} WHERE NOT EXISTS (SELECT 1 FROM features WHERE name = {q(f)}) ON CONFLICT DO NOTHING;")
        if not r["price_azn"]:
            print("skip (no price)", r["source_url"], file=sys.stderr)
            continue
        out.append(f"""INSERT INTO listings (user_id, brand_id, model_id, city_id, color_id, year, mileage_km, engine_l, power_hp,
  body, fuel, gearbox, drive, owners_count, is_new, has_damage, is_painted, price, currency, price_azn,
  description, status, source_url, source_id, battery_kwh, market_origin, seats, for_parts)
SELECT u.id, b.id, m.id, c.id, col.id, {r['year']}, {r['mileage_km']}, {q(r['engine_l'])}, {q(r['power_hp'])},
  {q(r['body'])}::body_type, {q(r['fuel'])}::fuel_type, {q(r['gearbox'])}::gearbox_type, {q(r['drive'])}::drive_type,
  {q(r['owners_count'])}, {q(r['is_new'])}, {q(r['has_damage'])}, {q(r['is_painted'])}, {r['price_azn']}, 'AZN', {r['price_azn']},
  'Demo elan: texniki məlumatlar turbo.az-dan anonim şəkildə idxal edilib.', 'active', {q(r['source_url'])}, {r['source_id']}, {q(r['battery_kwh'])}, {q(r['market_origin'])}, {q(r['seats'])}, {q(r['for_parts'])}
FROM users u, brands b JOIN models m ON m.brand_id = b.id AND m.name = {q(r['model'])}, cities c
LEFT JOIN colors col ON col.name = {q(r['color'])}
WHERE u.phone = '+994000000000' AND b.name = {q(r['brand'])} AND c.name = {q(r['city'])}
ON CONFLICT (source_id) DO UPDATE SET source_url = EXCLUDED.source_url, price = EXCLUDED.price,
  price_azn = EXCLUDED.price_azn, mileage_km = EXCLUDED.mileage_km, battery_kwh = EXCLUDED.battery_kwh,
  market_origin = EXCLUDED.market_origin, seats = EXCLUDED.seats, for_parts = EXCLUDED.for_parts, updated_at = now()
  WHERE listings.battery_kwh IS DISTINCT FROM EXCLUDED.battery_kwh OR listings.market_origin IS DISTINCT FROM EXCLUDED.market_origin OR listings.seats IS DISTINCT FROM EXCLUDED.seats OR listings.for_parts IS DISTINCT FROM EXCLUDED.for_parts OR listings.source_url IS DISTINCT FROM EXCLUDED.source_url OR listings.price_azn <> EXCLUDED.price_azn OR listings.mileage_km <> EXCLUDED.mileage_km;""")
        if r["vin"]:
            out.append(f"UPDATE listings SET vin = {q(r['vin'])} WHERE source_id = {r['source_id']} AND vin IS DISTINCT FROM {q(r['vin'])};")
        for pos, url in enumerate(r["images"]):
            out.append(f"INSERT INTO listing_images (listing_id, url, position) SELECT id, {q(url)}, {pos} FROM listings WHERE source_id = {r['source_id']} ON CONFLICT DO NOTHING;")
        if r["features"]:
            names = ", ".join(q(f) for f in r["features"])
            out.append(f"INSERT INTO listing_features SELECT l.id, f.id FROM listings l, features f WHERE l.source_id = {r['source_id']} AND f.name IN ({names}) ON CONFLICT DO NOTHING;")
    # VIP / Premium nişanları (siyahı kartlarından): tam idxal olunanlar + yalnız nişanı yenilənənlər
    flag_rows = [(r["source_id"], r["is_vip"], r["is_premium"]) for r in rows if r.get("is_vip") is not None]
    flag_rows += [(x["id"], x["is_vip"], x["is_premium"]) for x in flags_only]
    for vip, prem in ((True, True), (True, False), (False, True), (False, False)):
        ids_ = [str(i) for i, v, p in flag_rows if v == vip and p == prem]
        if ids_:
            out.append(f"UPDATE listings SET is_vip = {q(vip)}, is_premium = {q(prem)} WHERE source_id IN ({', '.join(ids_)}) AND (is_vip, is_premium) IS DISTINCT FROM ({q(vip)}, {q(prem)});")
    seen = [r["source_id"] for r in rows if r["price_azn"]]
    if seen:
        ids = ", ".join(str(i) for i in seen)
        out.append(f"UPDATE listings SET last_seen_at = now() WHERE source_id IN ({ids});")
        out.append(f"UPDATE listings SET status = 'active', removed_at = NULL WHERE source_id IN ({ids}) AND status = 'sold' AND removed_at IS NOT NULL;")
        if mark_missing:
            pairs = ", ".join(f"({q(b)}, {q(m)})" for b, m in sorted({(r["brand"], r["model"]) for r in rows}))
            out.append(f"""UPDATE listings l SET status = 'sold', removed_at = now()
FROM brands b, models m
WHERE b.id = l.brand_id AND m.id = l.model_id AND (b.name, m.name) IN ({pairs})
  AND l.source_id IS NOT NULL AND l.status = 'active' AND l.source_id NOT IN ({ids});""")
    # Təkrar elanlar: yeni elan daha köhnə (kiçik id) elanla ≥2 ortaq şəkil faylı paylaşırsa,
    # və ya eyni marka/model/il/rəng/şəhər və yürüş fərqi ≤1% olarsa → dup_of = ən köhnə uyğun elan.
    out.append(r"""WITH img AS (
  SELECT DISTINCT listing_id, regexp_replace(url, '^.*/uploads/full/', '') AS name FROM listing_images  -- full upload path: the bare file name is NOT unique on turbo.az
), by_img AS (
  SELECT a.listing_id AS id, min(b.listing_id) AS old_id
  FROM img a JOIN img b ON b.name = a.name AND b.listing_id < a.listing_id
  GROUP BY a.listing_id, b.listing_id HAVING count(*) >= 2
), by_specs AS (
  SELECT n.id, min(o.id) AS old_id FROM listings n JOIN listings o
    ON o.id < n.id AND o.brand_id = n.brand_id AND o.model_id = n.model_id AND o.year = n.year
   AND o.color_id = n.color_id AND o.city_id = n.city_id
   AND abs(o.mileage_km - n.mileage_km) <= least(2000, greatest(o.mileage_km, n.mileage_km) * 0.01)
  WHERE n.source_id IS NOT NULL AND o.source_id IS NOT NULL AND n.source_id <> o.source_id
    AND NOT n.is_new AND NOT o.is_new AND n.mileage_km >= 5000 AND o.mileage_km >= 5000
  GROUP BY n.id
), cand AS (
  SELECT id, min(old_id) AS old_id FROM (SELECT * FROM by_img UNION ALL SELECT * FROM by_specs) u GROUP BY id
)
UPDATE listings l SET dup_of = c.old_id
FROM (SELECT x.id, cand.old_id FROM listings x LEFT JOIN cand ON cand.id = x.id WHERE x.source_id IS NOT NULL) c
WHERE l.id = c.id AND l.dup_of IS DISTINCT FROM c.old_id;""")
    out.append("COMMIT;")
    print("\n".join(out))


if __name__ == "__main__":
    main()
