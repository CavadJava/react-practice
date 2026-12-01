#!/usr/bin/env bash
# turbo.az axtarışındakı bütün elanları yığıb günlük JSON faylına yazır:
#   data/turbo/YYYY-MM-DD.json   (eyni gün təkrar işləsə, fayl yenilənir)
#
# İstifadə:
#   scripts/turbo_daily.sh                       # default: Tesla Model Y
#   scripts/turbo_daily.sh "https://turbo.az/autos?q%5Bmake%5D%5B%5D=245"
#
# Proxy (istəyə görə):
#   PROXY=http://user:pass@host:port scripts/turbo_daily.sh
#   PROXY_FILE=proxies.txt scripts/turbo_daily.sh   # hər sətirdə bir proxy, növbə ilə istifadə olunur
#
# Bloklanmamaq üçün: sorğular arasında təsadüfi gecikmə (DELAY_MIN..DELAY_MAX san.),
# real brauzer User-Agent-ləri, 403/429/5xx-də artan gözləmə ilə təkrar və proxy dəyişmə.
#
# SKIP_IDS_FILE=<fayl>: bu ID-lərin detal səhifəsi açılmır, yalnız VIP/Premium nişanı yenilənir.
# CACHE_DIR=<qovluq> CACHE_TTL_MIN=120: son 2 saatda yüklənmiş elan səhifələri yenidən istənmir.
# RATE_GAP=2: bütün qaçışlar üçün ortaq sorğu aralığı; 429-da Retry-After-a əməl olunur; ardıcıl xətalarda fasilə.
# TODAY_ONLY=1: yalnız kartında "bugün" yazılan elanlar (--mark-missing heç vaxt verilmir).
# IMPORT_DB=<postgres url> verilsə, JSON yazılandan sonra turbo_to_sql.py ilə bazaya da yüklənir.
# Qaçış tam olubsa (bütün siyahı səhifələri və elanlar xətasız alınıbsa) --mark-missing verilir:
# faylda olmayan idxal elanları 'sold' (removed_at) işarələnir. Natamam qaçışda bu atlanır.
#
# Cron (hər 10 dəqiqədən bir; günün faylı hər qaçışda yenilənir, üst-üstə düşən qaçış atlanır):
#   */10 * * * * cd /path/to/muherrik.az && scripts/turbo_daily.sh >> data/turbo/cron.log 2>&1
set -euo pipefail

SEARCH_URL="${1:-https://turbo.az/autos?q%5Bmake%5D%5B%5D=245&q%5Bmodel%5D%5B%5D=3751}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="${OUT_DIR:-$ROOT/data/turbo}"
DAY="$(date +%Y-%m-%d)"
DELAY_MIN="${DELAY_MIN:-2}"
DELAY_MAX="${DELAY_MAX:-5}"
RETRIES="${RETRIES:-4}"
MAX_PAGES="${MAX_PAGES:-50}"

mkdir -p "$OUT_DIR"

# Kilid: əvvəlki qaçış hələ bitməyibsə, bu qaçışı atla
LOCK="$OUT_DIR/.turbo_daily.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  if [[ -f "$LOCK/pid" ]] && kill -0 "$(cat "$LOCK/pid")" 2>/dev/null; then
    echo "[$(date +%H:%M:%S)] əvvəlki qaçış hələ işləyir (pid $(cat "$LOCK/pid")) — atlanır" >&2; exit 0
  fi
  rm -rf "$LOCK"; mkdir "$LOCK"           # köhnə (ölü) kilid
fi
echo $$ > "$LOCK/pid"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK" "$LOCK"' EXIT

UAS=(
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15"
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) Gecko/20100101 Firefox/131.0"
)

PROXIES=()
if [[ -n "${PROXY_FILE:-}" && -f "$PROXY_FILE" ]]; then
  while IFS= read -r l; do [[ -n "$l" && "$l" != \#* ]] && PROXIES+=("$l"); done < "$PROXY_FILE"
elif [[ -n "${PROXY:-}" ]]; then
  PROXIES=("$PROXY")
fi
PIDX=0

log() { echo "[$(date +%H:%M:%S)] $*" >&2; }
pause() { sleep "$(awk -v a="$DELAY_MIN" -v b="$DELAY_MAX" 'BEGIN{srand(); printf "%.2f", a+rand()*(b-a)}')"; }

# fetch URL OUTFILE -> 0 uğurlu, 1 alınmadı
# --- Bloklanmamaq üçün ---
# RATE_GAP: serverdəki BÜTÜN qaçışlar (cron, TODAY_ONLY, VIP) üçün ortaq minimum sorğu aralığı (san.)
# BLOCK_PAUSE: ardıcıl STREAK_MAX uğursuz sorğudan sonra fasilə (san.); MAX_PAUSES dəfədən sonra qaçış dayanır
RATE_GAP="${RATE_GAP:-2}"; RATE_FILE="${RATE_FILE:-/tmp/turbo-rate.stamp}"
BLOCK_PAUSE="${BLOCK_PAUSE:-900}"; STREAK_MAX="${STREAK_MAX:-5}"; MAX_PAUSES="${MAX_PAUSES:-3}"
STREAK=0; PAUSES=0

rate_gate() {   # ortaq sürət limiti (flock varsa — Linux serverdə)
  command -v flock >/dev/null || return 0
  exec 9>>"$RATE_FILE.lock"; flock 9
  local now last wait
  now=$(date +%s.%N 2>/dev/null || date +%s); last=$(cat "$RATE_FILE" 2>/dev/null || echo 0)
  wait=$(awk -v n="$now" -v l="$last" -v g="$RATE_GAP" 'BEGIN{w=l+g-n; if (w>0) printf "%.2f", w; else print 0}')
  [[ "$wait" != 0 ]] && sleep "$wait"
  date +%s.%N 2>/dev/null > "$RATE_FILE" || date +%s > "$RATE_FILE"
  flock -u 9; exec 9>&-
}

looks_blocked() {   # HTTP 200, amma captcha / boş səhifə
  local f="$1"
  [[ $(wc -c < "$f") -lt 5000 ]] && return 0
  grep -qiE 'captcha|cf-chl|challenge-platform|Access denied|too many requests' "$f"
}

fetch() {
  local url="$1" out="$2" attempt code proxy_args hdr retry
  hdr="$WORK/.hdr"
  for ((attempt = 1; attempt <= RETRIES; attempt++)); do
    proxy_args=()
    if ((${#PROXIES[@]})); then
      proxy_args=(-x "${PROXIES[PIDX % ${#PROXIES[@]}]}")
    fi
    rate_gate
    code=$(curl -sS -L --compressed --max-time 30 -o "$out" -D "$hdr" -w '%{http_code}' \
      -A "${UAS[RANDOM % ${#UAS[@]}]}" \
      -H 'Accept: text/html,application/xhtml+xml' -H 'Accept-Language: az,en;q=0.8' \
      -H 'Referer: https://turbo.az/' \
      ${proxy_args[@]+"${proxy_args[@]}"} "$url" 2>/dev/null) || code=000
    if [[ "$code" == 200 ]] && ! looks_blocked "$out"; then STREAK=0; return 0; fi
    [[ "$code" == 200 ]] && code="200-blok"
    STREAK=$((STREAK + 1))
    log "HTTP $code ($attempt/$RETRIES, ardıcıl $STREAK) $url"
    PIDX=$((PIDX + 1))                      # növbəti proxy-yə keç
    if ((STREAK >= STREAK_MAX)); then
      PAUSES=$((PAUSES + 1))
      if ((PAUSES > MAX_PAUSES)); then log "XƏBƏRDARLIQ: turbo.az bloklayır — qaçış dayandırıldı"; exit 3; fi
      log "çox ardıcıl xəta — ${BLOCK_PAUSE}s fasilə ($PAUSES/$MAX_PAUSES)"; sleep "$BLOCK_PAUSE"; STREAK=0
    fi
    retry=$(awk 'tolower($1)=="retry-after:"{gsub(/\r/,"",$2); print $2}' "$hdr" 2>/dev/null | tail -1)
    if [[ "$retry" =~ ^[0-9]+$ ]] && ((retry < 3600)); then sleep "$retry"
    else sleep $((attempt * attempt * 5)); fi  # 5, 20, 45... san.
  done
  return 1
}

# 1) Siyahı səhifələri -> elan ID-ləri
: > "$WORK/ids"; : > "$WORK/flags.tsv"
COMPLETE=1
sep='?'; [[ "$SEARCH_URL" == *\?* ]] && sep='&'
for ((page = 1; page <= MAX_PAGES; page++)); do
  fetch "${SEARCH_URL}${sep}page=${page}" "$WORK/list.html" || { log "siyahı səhifəsi $page alınmadı"; COMPLETE=0; break; }
  if [[ "${TODAY_ONLY:-0}" == 1 ]]; then
    # yalnız kartında "bugün" yazılan elanlar; səhifədə heç biri qalmayanda dayan
    new=$(python3 -I -c 'import re,sys
s=open(sys.argv[1],encoding="utf-8",errors="replace").read()
for c in re.split(r"(?=<div class=\"products-i[ \"])",s)[1:]:
    m=re.search(r"data-ad-id=\"(\d+)\"",c); d=re.search(r"products-i__datetime\">([^<]*)",c)
    if m and d and "bugün" in d.group(1): print(m.group(1))' "$WORK/list.html" | awk '!s[$0]++' | grep -vxF -f "$WORK/ids" || true)
  else
    new=$(grep -o 'data-ad-id="[0-9]*"' "$WORK/list.html" | grep -o '[0-9]*' | awk '!s[$0]++' | grep -vxF -f "$WORK/ids" || true)
  fi
  # kartdakı VIP / Premium (featured) nişanları: id<TAB>vip<TAB>premium
  python3 -I -c 'import re,sys
s=open(sys.argv[1],encoding="utf-8",errors="replace").read()
for m in re.finditer(r"<div class=\"products-i ([^\"]*)\" data-ad-id=\"(\d+)\"",s):
    c=m.group(1).split(); print(m.group(2), int("vipped" in c), int("featured" in c), sep="\t")' "$WORK/list.html" >> "$WORK/flags.tsv" || true
  [[ -z "$new" ]] && break
  [[ "$page" -eq "$MAX_PAGES" ]] && COMPLETE=0   # limitə çatdıq — daha çox səhifə ola bilər
  echo "$new" >> "$WORK/ids"
  log "səhifə $page: $(echo "$new" | wc -l | tr -d ' ') elan"
  pause
done
total=$(wc -l < "$WORK/ids" | tr -d ' ')
log "cəmi $total elan"
[[ "$total" -eq 0 ]] && { log "heç nə tapılmadı — fayl yazılmadı"; exit 1; }

# 2) Hər elanın detal səhifəsi
mkdir -p "$WORK/ads"
CACHE_DIR="${CACHE_DIR:-}"; CACHE_TTL_MIN="${CACHE_TTL_MIN:-120}"; CACHED=0
[[ -n "$CACHE_DIR" ]] && mkdir -p "$CACHE_DIR"
n=0
while read -r id; do
  n=$((n + 1))
  if [[ -n "${SKIP_IDS_FILE:-}" ]] && grep -qxF "$id" "$SKIP_IDS_FILE" 2>/dev/null; then continue; fi
  # keş: son CACHE_TTL_MIN dəqiqədə yüklənmiş elan səhifəsi yenidən istənmir (qiymət siyahı kartından da gəlir)
  if [[ -n "$CACHE_DIR" ]] && [[ -n $(find "$CACHE_DIR/$id.html" -mmin -"$CACHE_TTL_MIN" 2>/dev/null) ]]; then
    cp "$CACHE_DIR/$id.html" "$WORK/ads/$id.html"; CACHED=$((CACHED + 1)); continue
  fi
  if fetch "https://turbo.az/autos/$id" "$WORK/ads/$id.html"; then
    [[ -n "$CACHE_DIR" ]] && cp "$WORK/ads/$id.html" "$CACHE_DIR/$id.html"
    log "$n/$total  $id"
  else
    rm -f "$WORK/ads/$id.html"; COMPLETE=0; log "$n/$total  $id alınmadı"
  fi
  pause
done < "$WORK/ids"
((CACHED > 0)) && log "keşdən götürüldü: $CACHED elan (turbo.az-a sorğu göndərilmədi)"

# 3) HTML -> günlük JSON
python3 -I "$ROOT/scripts/turbo_parse.py" "$WORK/ads" "$SEARCH_URL" "$WORK/flags.tsv" > "$WORK/out.json"
mv "$WORK/out.json" "$OUT_DIR/$DAY.json"
log "yazıldı: $OUT_DIR/$DAY.json ($(jq '.count' "$OUT_DIR/$DAY.json") elan)"

# 4) İstəyə görə bazaya idxal:  IMPORT_DB=postgres://localhost:5432/muherrik_dev scripts/turbo_daily.sh
if [[ -n "${IMPORT_DB:-}" ]]; then
  # TODAY_ONLY bütün bazarın yalnız bir hissəsidir — "itən" elanları satılmış saymaq olmaz
  [[ "${TODAY_ONLY:-0}" == 1 ]] && COMPLETE=0
  MARK=(); [[ "$COMPLETE" -eq 1 ]] && MARK=(--mark-missing) || log "natamam / TODAY_ONLY qaçış — --mark-missing atlanır"
  python3 "$ROOT/scripts/turbo_to_sql.py" "$OUT_DIR/$DAY.json" ${MARK[@]+"${MARK[@]}"} | psql -q -v ON_ERROR_STOP=1 "$IMPORT_DB"
  log "bazaya idxal olundu"
fi
