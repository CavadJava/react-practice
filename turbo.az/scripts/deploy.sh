#!/usr/bin/env bash
# Deploy https://avtoaxtar.myteslahubs.com (frontend + Go API).
#   scripts/deploy.sh             build + upload both (previous release kept as *.old)
#   scripts/deploy.sh --rollback  restore the previous frontend and API binary
# Server layout: /opt/avtoaxtar-frontend/dist (Caddy), /opt/avtoaxtar-api/avtoaxtar-api
# (systemd avtoaxtar-api, 127.0.0.1:8111, TURBO_FETCH=1). See deploy/ for unit + Caddy block.
set -euo pipefail
cd "$(dirname "$0")/.."
KEY=${KEY:-~/.ssh/youtube-remote-webrtc_ed25519}
HOST=${HOST:-root@157.180.73.79}
FE=/opt/avtoaxtar-frontend
BE=/opt/avtoaxtar-api
SSH=(ssh -i "$KEY" -o BatchMode=yes "$HOST")

if [[ "${1:-}" == "--rollback" ]]; then
  "${SSH[@]}" "set -e
    test -d $FE/dist.old && rm -rf $FE/dist && mv $FE/dist.old $FE/dist
    test -f $BE/avtoaxtar-api.old && mv $BE/avtoaxtar-api.old $BE/avtoaxtar-api && systemctl restart avtoaxtar-api
    echo rolled back"
  exit 0
fi

echo "› build frontend + API (linux/amd64)"
(cd web && npx vite build --outDir dist-deploy --emptyOutDir >/dev/null)
(cd api && GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags '-s -w' -o ../web/avtoaxtar-api ./cmd/server)

echo "› upload"
"${SSH[@]}" "mkdir -p $FE $BE && rm -rf $FE/dist.new"
rsync -a --delete -e "ssh -i $KEY -o BatchMode=yes" web/dist-deploy/ "$HOST:$FE/dist.new/"
scp -q -i "$KEY" web/avtoaxtar-api "$HOST:$BE/avtoaxtar-api.new"
rm -f web/avtoaxtar-api
"${SSH[@]}" "set -e
  cd $FE && rm -rf dist.old && { [ -d dist ] && mv dist dist.old || true; } && mv dist.new dist && chmod -R a+rX dist
  cd $BE && { [ -f avtoaxtar-api ] && mv avtoaxtar-api avtoaxtar-api.old || true; } && mv avtoaxtar-api.new avtoaxtar-api && chmod 755 avtoaxtar-api
  systemctl restart avtoaxtar-api && sleep 1 && systemctl is-active avtoaxtar-api"

echo "› verify (from the server, through Caddy)"
"${SSH[@]}" "for p in / /autos /api/health /api/catalog '/api/turbo?q%5Bmake%5D%5B%5D=245'; do printf '%-36s %s\n' \"\$p\" \$(curl -sk -o /dev/null -w '%{http_code}' --resolve avtoaxtar.myteslahubs.com:443:127.0.0.1 \"https://avtoaxtar.myteslahubs.com\$p\"); done"
