#!/usr/bin/env python3
"""Bir neçə turbo.az elanını tez yığmaq üçün (dev). Tam axtarış üçün turbo_daily.sh istifadə edin.

Çıxış formatı turbo_daily.sh ilə eynidir ({"listings": [...]}), parser turbo_parse.py-dır:
id, source_url, props, price_raw, features, description, images. Satıcının adı/telefonu saxlanmır.

Usage:  python3 scripts/import_turbo.py [N] > out.json
        python3 scripts/import_turbo.py https://turbo.az/autos/123-x [...] > out.json
        python3 scripts/turbo_to_sql.py out.json | psql -d muherrik_dev
"""
import json, os, re, sys, time, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from turbo_parse import parse as parse_ad  # noqa: E402

BASE = "https://turbo.az"
UA = "Mozilla/5.0 (Macintosh; dev-import)"
URLS = [a for a in sys.argv[1:] if a.startswith("http")]
N = int(sys.argv[1]) if len(sys.argv) > 1 and not URLS else 10


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "az"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read().decode("utf-8", "replace")




def main():
    if URLS:
        links = [re.sub(r"^https?://(www\.)?turbo\.az", "", u).split("?")[0] for u in URLS]
    else:
        links, page = [], 1
        while len(links) < N and page <= 20:
            found = re.findall(r'href="(/autos/\d+-[^"/]+)"', get(f"{BASE}/autos?page={page}"))
            new = [h for h in dict.fromkeys(found) if h not in links]
            if not new:
                break
            links += new
            page += 1
            time.sleep(1.5)
        links = links[:N]
    out = []
    for href in links:
        time.sleep(1.5)  # be polite
        try:
            ad = parse_ad(re.search(r"/autos/(\d+)", href).group(1), get(BASE + href))
            if not ad["props"]:
                raise ValueError("boş səhifə")
            out.append(ad)
            print("ok", href, file=sys.stderr)
        except Exception as e:  # noqa: BLE001
            print("fail", href, e, file=sys.stderr)
    json.dump({"source": "import_turbo.py", "date": time.strftime("%Y-%m-%d"), "count": len(out), "listings": out},
              sys.stdout, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
