#!/usr/bin/env bash
# investisiya.myteslahubs.com — deploy (Node server + gündəlik job-lar, Caddy reverse proxy).
# Köhnə ünvanlar (muqayise.myteslahubs.com, pulum.myteslahubs.com) yeni ünvana 301 ilə yönləndirilir.
#
#   scripts/deploy.sh             # paketlə, yüklə, quraşdır/yenilə, yoxla
#   scripts/deploy.sh --rollback  # əvvəlki versiyaya qayıt (/opt/pulum.old)
#   scripts/deploy.sh --dry-run   # yalnız lokal paket, heç nə yüklənmir
#
# Mühit dəyişənləri (sirr saxlanmır):
#   DEPLOY_HOST, DEPLOY_USER (root), DEPLOY_KEY (~/.ssh/youtube-remote-webrtc_ed25519)
#   DOMAIN (investisiya.myteslahubs.com), OLD_DOMAINS (muqayise.myteslahubs.com pulum.myteslahubs.com — 301), APP_PORT (8107)
# Serverdəki daxili adlar (xidmət, istifadəçi, qovluq) tarixi səbəbdən "pulum" olaraq qalır.

set -euo pipefail

# Lokal parametrlər (git-ə və paketə düşmür): invoice-transport-site/.deploy.env
#   DEPLOY_HOST=...   (və istəyə görə DEPLOY_KEY, DOMAIN, OLD_DOMAINS, APP_PORT)
ENV_FILE="$(cd "$(dirname "$0")/.." && pwd)/.deploy.env"
# shellcheck disable=SC1090
[[ -f "$ENV_FILE" ]] && set -a && source "$ENV_FILE" && set +a

HOST="${DEPLOY_HOST:?DEPLOY_HOST təyin edin (.deploy.env faylında və ya mühit dəyişəni kimi)}"
USER_="${DEPLOY_USER:-root}"
KEY="${DEPLOY_KEY:-$HOME/.ssh/youtube-remote-webrtc_ed25519}"
DOMAIN="${DOMAIN:-investisiya.myteslahubs.com}"
OLD_DOMAINS="${OLD_DOMAINS:-muqayise.myteslahubs.com pulum.myteslahubs.com}"
APP_PORT="${APP_PORT:-8107}"
APP_DIR="/opt/pulum"
SERVICE="pulum"

SSH_OPTS=(-i "$KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 -o BatchMode=yes)
REMOTE="$USER_@$HOST"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ARCHIVE="$(mktemp -t pulum.XXXXXX).tgz"
REMOTE_TMP="/tmp/pulum-$(date +%Y%m%d%H%M%S).tgz"

log() { printf '[deploy] %s\n' "$*"; }
die() { printf '[deploy] XƏTA: %s\n' "$*" >&2; exit 1; }
trap 'rm -f "$ARCHIVE"' EXIT

if [[ "${1:-}" == "--rollback" ]]; then
  log "Əvvəlki versiyaya qayıdılır"
  ssh "${SSH_OPTS[@]}" "$REMOTE" bash -s <<EOF
set -euo pipefail
test -d $APP_DIR.old || { echo "$APP_DIR.old yoxdur" >&2; exit 1; }
rm -rf $APP_DIR.failed && mv $APP_DIR $APP_DIR.failed && mv $APP_DIR.old $APP_DIR
systemctl restart $SERVICE
EOF
  log "Hazırdır: https://$DOMAIN/"
  exit 0
fi

# 1. Yoxlamalar və paket (yalnız saytın işləməsi üçün lazım olan fayllar)
command -v ssh >/dev/null || die "ssh tapılmadı"
[[ -f "$KEY" ]] || die "SSH açarı tapılmadı: $KEY"
cd "$ROOT_DIR"
for f in server.mjs index.html style.css; do [[ -f "$f" ]] || die "$f yoxdur"; done
for f in *.js server.mjs scripts/fetch-*.mjs; do node --check "$f" || die "sintaksis xətası: $f"; done

COPYFILE_DISABLE=1 tar --no-xattrs -czf "$ARCHIVE" index.html style.css *.js server.mjs scripts/fetch-banks.mjs scripts/fetch-pasha.mjs data/*.json
log "Paket: $(du -h "$ARCHIVE" | cut -f1) ($(tar -tzf "$ARCHIVE" | wc -l | tr -d ' ') fayl)"
[[ "${1:-}" == "--dry-run" ]] && { tar -tzf "$ARCHIVE"; log "dry-run: heç nə yüklənmədi"; exit 0; }

# 2. Yüklə
scp "${SSH_OPTS[@]}" -q "$ARCHIVE" "$REMOTE:$REMOTE_TMP"

# 3. Serverdə quraşdır / yenilə
ssh "${SSH_OPTS[@]}" "$REMOTE" bash -s <<EOF
set -euo pipefail

# Xüsusi sistem istifadəçisi (shell-siz)
id -u $SERVICE >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin $SERVICE

# Yeni versiyanı hazırla; data/ qovluğundakı job nəticələrini saxla
rm -rf $APP_DIR.new && mkdir -p $APP_DIR.new
tar -xzf $REMOTE_TMP -C $APP_DIR.new && rm -f $REMOTE_TMP
# Yalnız job-ların yaratdığı faylları saxla (deposits.json əllə yenilənir və paketdən gəlir)
for f in banks.json pasha.json jobs.log; do
  [ -f $APP_DIR/data/\$f ] && cp -a $APP_DIR/data/\$f $APP_DIR.new/data/\$f || true
done
chown -R root:root $APP_DIR.new && chown -R $SERVICE:$SERVICE $APP_DIR.new/data

# Atomik əvəzləmə (rollback üçün .old saxlanılır)
rm -rf $APP_DIR.old
[ -d $APP_DIR ] && mv $APP_DIR $APP_DIR.old
mv $APP_DIR.new $APP_DIR

# systemd xidməti
cat > /etc/systemd/system/$SERVICE.service <<UNIT
[Unit]
Description=$DOMAIN — maliyyə kalkulyatorları (Node) + gündəlik job-lar
After=network-online.target
Wants=network-online.target

[Service]
User=$SERVICE
WorkingDirectory=$APP_DIR
Environment=PORT=$APP_PORT
Environment=HOST=127.0.0.1
Environment=JOB_HOUR=9
Environment=TZ=Asia/Baku
ExecStart=/usr/bin/node $APP_DIR/server.mjs
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$APP_DIR/data

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now $SERVICE >/dev/null 2>&1
systemctl restart $SERVICE

# Lokal yoxlama
for i in 1 2 3 4 5 6 7 8 9 10; do curl -fs -o /dev/null http://127.0.0.1:$APP_PORT/ && break; sleep 1; done
curl -fsS -o /dev/null -w "lokal / → %{http_code}\n" http://127.0.0.1:$APP_PORT/
curl -s  -o /dev/null -w "lokal /server.mjs → %{http_code} (403 olmalı)\n" http://127.0.0.1:$APP_PORT/server.mjs
systemctl is-active $SERVICE
EOF

# 4. Caddy: yeni domen → reverse proxy; köhnə domen(lər) → 301 yönləndirmə.
#    Dəyişiklik əvvəl surətdə edilir və yoxlanılır (caddy validate); keçərsizdirsə Caddyfile-a toxunulmur.
ssh "${SSH_OPTS[@]}" "$REMOTE" "DOMAIN='$DOMAIN' OLD_DOMAINS='$OLD_DOMAINS' APP_PORT='$APP_PORT' bash -s" <<'EOF'
set -euo pipefail
CF=/etc/caddy/Caddyfile
NEW="$(mktemp /etc/caddy/Caddyfile.new.XXXXXX)"
trap 'rm -f "$NEW" "$NEW.tmp"' EXIT
cp "$CF" "$NEW"
changed=0

if ! grep -q "^$DOMAIN {" "$NEW"; then
  printf '\n%s {\n\tencode gzip\n\treverse_proxy 127.0.0.1:%s\n}\n' "$DOMAIN" "$APP_PORT" >> "$NEW"
  changed=1
  echo "Caddy: $DOMAIN → 127.0.0.1:$APP_PORT"
fi

for old in $OLD_DOMAINS; do
  grep -q "^$old {" "$NEW" || continue
  # Artıq hədəf ünvana yönləndirirsə toxunma; başqa ünvana (köhnə domen, əvvəlki yönləndirmə) yönləndirirsə yenisinə çevrilir
  if awk -v d="$old" -v t="https://$DOMAIN" '$0 == d " {" {b = 1} b && index($0, "redir " t "{uri}") {f = 1} b && $0 == "}" {b = 0} END {exit f ? 0 : 1}' "$NEW"; then
    continue
  fi
  awk -v d="$old" -v t="https://$DOMAIN" '
    $0 == d " {" { print d " {"; print "\tredir " t "{uri} permanent"; print "}"; skip = 1; next }
    skip && $0 == "}" { skip = 0; next }
    !skip { print }' "$NEW" > "$NEW.tmp"
  cat "$NEW.tmp" > "$NEW"
  changed=1
  echo "Caddy: $old → https://$DOMAIN (301)"
done

if [ "$changed" = 1 ]; then
  if ! caddy validate --adapter caddyfile --config "$NEW" >/dev/null 2>&1; then
    echo "Caddy konfiqurasiyası keçərsizdir — Caddyfile dəyişdirilmədi:" >&2
    caddy validate --adapter caddyfile --config "$NEW" 2>&1 | tail -5 >&2 || true
    exit 1
  fi
  cp -a "$CF" "$CF.bak-$(date +%Y%m%d%H%M%S)-muqayise"
  cat "$NEW" > "$CF"
  systemctl reload caddy
  echo "Caddy yeniləndi (köhnə fayl backup kimi saxlanıldı)"
else
  echo "Caddy: dəyişiklik lazım deyil"
fi
EOF

# 5. İctimai yoxlama (Cloudflare üzərindən); yeni domen üçün TLS sertifikatı bir az vaxt ala bilər
code=""
for i in $(seq 1 12); do
  code="$(curl -s -o /dev/null --max-time 15 -w '%{http_code}' "https://$DOMAIN/" || true)"
  [[ "$code" == "200" ]] && break
  sleep 5
done
if [[ "$code" == "200" ]]; then
  log "Hazırdır: https://$DOMAIN/ (200)"
else
  log "Server hazırdır, amma https://$DOMAIN/ → $code. Cloudflare-də qeydin (Proxied) olduğunu yoxlayın."
fi
for old in $OLD_DOMAINS; do
  log "Köhnə ünvan: https://$old/ → $(curl -s -o /dev/null --max-time 15 -w '%{http_code} %{redirect_url}' "https://$old/" || true)"
done
