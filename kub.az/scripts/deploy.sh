#!/usr/bin/env bash
# Deploy https://emlakaxtar.myteslahubs.com (frontend + Go API).
#   scripts/deploy.sh             build + upload both (previous release kept as *.old)
#   scripts/deploy.sh --setup     first time: also install systemd unit + Caddy block
#   scripts/deploy.sh --rollback  restore the previous frontend and API binary
set -euo pipefail
cd "$(dirname "$0")/.."
# Targets (override via env):
#   default: Germany — kub.myteslahubs.com (main site, runs the Telegram bot)
#   Finland (retired 2026-11-29, emlakaxtar.myteslahubs.com now 301 → kub.myteslahubs.com):
#            HOST=root@157.180.73.79 KEY=~/.ssh/youtube-remote-webrtc_ed25519 DOMAIN=emlakaxtar.myteslahubs.com scripts/deploy.sh
KEY=${KEY:-~/.ssh/hetzner-fsn1_ed25519}
HOST=${HOST:-ge}
DOMAIN=${DOMAIN:-kub.myteslahubs.com}
SOURCES=${SOURCES:-arenda,ipoteka,binam,evv,unvan,tezbazar,evonline}
FE=/opt/emlakaxtar-frontend
BE=/opt/emlakaxtar-api
SSH=(ssh -i "$KEY" -o BatchMode=yes -o ConnectTimeout=10 "$HOST")

if [[ "${1:-}" == "--rollback" ]]; then
  "${SSH[@]}" "set -e
    test -d $FE/dist.old && rm -rf $FE/dist && mv $FE/dist.old $FE/dist
    test -f $BE/emlakaxtar-api.old && mv $BE/emlakaxtar-api.old $BE/emlakaxtar-api && systemctl restart emlakaxtar-api
    echo rolled back"
  exit 0
fi

echo "› build frontend + API (linux/amd64)"
(cd web && npx vite build --outDir dist-deploy --emptyOutDir >/dev/null)
(cd api && GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags '-s -w' -o ../web/emlakaxtar-api ./cmd/server)

echo "› upload"
"${SSH[@]}" "mkdir -p $FE $BE && rm -rf $FE/dist.new"
rsync -a --delete -e "ssh -i $KEY -o BatchMode=yes" web/dist-deploy/ "$HOST:$FE/dist.new/"
scp -q -i "$KEY" web/emlakaxtar-api "$HOST:$BE/emlakaxtar-api.new"
rm -rf web/emlakaxtar-api web/dist-deploy

if [[ "${1:-}" == "--setup" ]]; then
  echo "› install systemd unit + Caddy block"
  sed -e "s#https://emlakaxtar.myteslahubs.com#https://$DOMAIN#" -e "s#^Environment=SOURCE=.*#Environment=SOURCE=$SOURCES#" \
    deploy/emlakaxtar-api.service > /tmp/emlakaxtar-api.service.$$
  sed -e "s#^emlakaxtar.myteslahubs.com {#$DOMAIN {#" deploy/emlakaxtar.caddy > /tmp/emlakaxtar.caddy.$$
  scp -q -i "$KEY" /tmp/emlakaxtar-api.service.$$ "$HOST:/etc/systemd/system/emlakaxtar-api.service"
  scp -q -i "$KEY" /tmp/emlakaxtar.caddy.$$ "$HOST:/tmp/emlakaxtar.caddy"
  rm -f /tmp/emlakaxtar-api.service.$$ /tmp/emlakaxtar.caddy.$$
  "${SSH[@]}" "set -e
    systemctl daemon-reload && systemctl enable emlakaxtar-api >/dev/null 2>&1
    if ! grep -q '^$DOMAIN {' /etc/caddy/Caddyfile; then
      cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-\$(date +%Y%m%d-%H%M%S)-emlakaxtar
      printf '\n' >> /etc/caddy/Caddyfile && cat /tmp/emlakaxtar.caddy >> /etc/caddy/Caddyfile
      caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || { echo 'caddy validate FAILED'; exit 1; }
      systemctl reload caddy && echo 'caddy block added'
    else echo 'caddy block already present'; fi
    rm -f /tmp/emlakaxtar.caddy"
fi

"${SSH[@]}" "set -e
  cd $FE && rm -rf dist.old && { [ -d dist ] && mv dist dist.old || true; } && mv dist.new dist && chmod -R a+rX dist
  cd $BE
  test -s emlakaxtar-api.new || { echo 'uploaded binary missing'; exit 1; }
  chmod 755 emlakaxtar-api.new
  if [ -f emlakaxtar-api ]; then cp -p emlakaxtar-api emlakaxtar-api.old; fi
  mv -f emlakaxtar-api.new emlakaxtar-api
  systemctl restart emlakaxtar-api
  for i in 1 2 3 4 5 6 7 8 9 10; do curl -sf -m 2 127.0.0.1:8112/api/health >/dev/null && break; sleep 1; done
  if ! curl -sf -m 2 127.0.0.1:8112/api/health >/dev/null; then
    echo 'API unhealthy after deploy -> rolling back binary'
    [ -f emlakaxtar-api.old ] && cp -p emlakaxtar-api.old emlakaxtar-api && systemctl restart emlakaxtar-api
    exit 1
  fi
  systemctl is-active emlakaxtar-api"

echo "› verify (from the server, through Caddy)"
"${SSH[@]}" "for p in / '/?q=yasamal' /api/health /api/config '/api/search?src=arenda&elan_novu%5B1%5D=1&emlak_novu%5B370%5D=370&otaq=3&rayon%5B%5D=162&city%5B%5D=64'; do printf '%-70s %s\n' \"\$p\" \$(curl -sk -o /dev/null -w '%{http_code}' --resolve $DOMAIN:443:127.0.0.1 \"https://$DOMAIN\$p\"); done"
