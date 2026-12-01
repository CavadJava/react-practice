#!/usr/bin/env python3
"""turbo_daily.sh-in yüklədiyi elan HTML-lərini bir JSON-a çevirir.

Usage: python3 scripts/turbo_parse.py <dir-with-ID.html> <search_url> > YYYY-MM-DD.json

Layihənin qaydasına uyğun olaraq satıcının adı və telefonu saxlanmır.
"""
import html, json, os, re, sys, time

T = lambda s: html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()


def one(r, s):
    m = re.search(r, s, re.S)
    return T(m.group(1)) if m else None


def parse(i, d):
    props = {T(a): T(b) for a, b in re.findall(
        r'product-properties__i-name">(.*?)</span><span class="product-properties__i-value">(.*?)</span></div>', d)}
    stats = [T(x) for x in re.findall(r'product-statistics__i-text">(.*?)</span>', d)]
    st = {k.strip(): v.strip() for k, _, v in (x.partition(":") for x in stats) if v}
    desc = re.search(r'product-description__content[^>]*>(.*?)</div>', d, re.S)
    price = one(r'product-price__i product-price__i--bold">(.*?)</div>', d)
    x = {
        "id": int(i),
        "source_url": one(r'<link rel="canonical" href="([^"]+)"', d) or f"https://turbo.az/autos/{i}",
        "title": one(r"<h1[^>]*>(.*?)</h1>", d),
        "price_raw": price,
        "props": props,
        "features": [T(x) for x in re.findall(r'product-extras__i">(.*?)</li>', d)],
        "description": T(re.sub(r"<br\s*/?>", "\n", desc.group(1))) if desc else None,
        "is_shop": "product-shop" in d,
        "views": int(re.sub(r"\D", "", st.get("Baxışların sayı", "")) or 0) or None,
        "updated": st.get("Yeniləndi"),
        "images": list(dict.fromkeys(re.findall(r'href="(https://turbo\.azstatic\.com/uploads/full/[^"]+)"', d))),
        # VIN (satıcı göstəribsə): <div class="product-vin__title">VIN-kod:<span class='js-copy-text'>XXXXXXXXXXXXXXXXX</span>
        "vin": (lambda m: m.group(1).upper() if m else None)(re.search(r'product-vin__title">[^<]*<span[^>]*>\s*([A-HJ-NPR-Za-hj-npr-z0-9]{11,17})\s*<', d)),
    }
    # şəkil fayl adları (son %2F-dən sonrakı hissə) — təkrar elan aşkarlanması üçün (turbo_to_sql.py)
    x["image_names"] = [u.rsplit("%2F", 1)[-1].split("?")[0] for u in x["images"]]
    return x


def main():
    folder, src = sys.argv[1], sys.argv[2]
    # optional 3rd arg: flags.tsv from the list pages (id, vip, premium)
    flags = {}
    if len(sys.argv) > 3 and os.path.exists(sys.argv[3]):
        for line in open(sys.argv[3], encoding="utf-8"):
            p = line.split()
            if len(p) == 3:
                flags[int(p[0])] = (p[1] == "1", p[2] == "1")
    out = []
    for f in sorted(os.listdir(folder)):
        if f.endswith(".html"):
            d = open(os.path.join(folder, f), encoding="utf-8", errors="replace").read()
            x = parse(f[:-5], d)
            if x["props"]:
                if x["id"] in flags:
                    x["is_vip"], x["is_premium"] = flags[x["id"]]
                out.append(x)
    have = {x["id"] for x in out}
    flags_only = [{"id": i, "is_vip": v, "is_premium": pr} for i, (v, pr) in sorted(flags.items()) if i not in have]
    json.dump({"source": src, "date": time.strftime("%Y-%m-%d"), "scraped_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
               "count": len(out), "listings": out, "flags_only": flags_only}, sys.stdout, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
