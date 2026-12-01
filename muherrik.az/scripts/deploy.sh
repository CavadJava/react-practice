#!/usr/bin/env bash
# Deploy muherrik.az (frontend + Go backend) to the shared myteslahubs host.
#
# Usage:
#   scripts/deploy.sh             # build both, upload, swap, restart, verify
#   scripts/deploy.sh --rollback  # restore previous frontend + backend (*.old)
#   scripts/deploy.sh --dry-run   # build and package only, nothing is uploaded
#
# DB schema/data is NOT touched here (one-off setup is in my-servers/muherrik-myteslahubs-deploy.md).
# Server env (PORT, DATABASE_URL, CORS_ORIGIN) lives root-only in /etc/muherrik/env.
#
# Environment overrides (no secrets stored here):
#   DEPLOY_HOST default 157.180.73.79   DEPLOY_USER default root
#   DEPLOY_KEY  default ~/.ssh/youtube-remote-webrtc_ed25519
#   DEPLOY_URL  default https://muherrik.myteslahubs.com/
set -euo pipefail

HOST="${DEPLOY_HOST:-157.180.73.79}"
USER_="${DEPLOY_USER:-root}"
KEY="${DEPLOY_KEY:-$HOME/.ssh/youtube-remote-webrtc_ed25519}"
URL="${DEPLOY_URL:-https://muherrik.myteslahubs.com/}"
FE=/opt/muherrik-frontend/dist
BE=/opt/muherrik-backend/muherrik-backend
SVC=muherrik-backend
PORT=8110

SSH_OPTS=(-i "$KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10)
REMOTE="$USER_@$HOST"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"
STAMP="$(date +%Y%m%d%H%M%S)"

log() { printf '[deploy] %s\n' "$*"; }
die() { printf '[deploy] ERROR: %s\n' "$*" >&2; exit 1; }
trap 'rm -rf "$WORK"' EXIT

if [[ "${1:-}" == "--rollback" ]]; then
  log "Rolling back frontend + backend"
  ssh "${SSH_OPTS[@]}" "$REMOTE" bash -s <<EOF
set -euo pipefail
test -d $FE.old && test -f $BE.old || { echo "no previous release (*.old)" >&2; exit 1; }
rm -rf $FE.failed; mv $FE $FE.failed; mv $FE.old $FE
mv $BE $BE.failed; mv $BE.old $BE
systemctl restart $SVC; sleep 2; curl -fsS 127.0.0.1:$PORT/healthz
EOF
  log "Rollback done. Verify: $URL"
  exit 0
fi
DRY_RUN=false; [[ "${1:-}" == "--dry-run" ]] && DRY_RUN=true

command -v npx >/dev/null || die "npx not found"
command -v go >/dev/null || die "go not found"
[[ -f "$KEY" ]] || die "SSH key not found: $KEY"

# 1. Build
cd "$ROOT_DIR"
log "Building frontend"
npx vite build >"$WORK/build.log" 2>&1 || { tail -40 "$WORK/build.log"; die "frontend build failed"; }
LOCAL_BUNDLE="$(grep -o 'assets/index-[^"]*\.js' dist/index.html | head -1)"
[[ -n "$LOCAL_BUNDLE" ]] || die "no JS bundle in dist/index.html"
log "Building backend (linux/amd64)"
(cd backend && GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -o "$WORK/muherrik-backend" ./cmd/api) || die "go build failed"
tar -czf "$WORK/dist.tgz" -C dist .
log "Frontend $(du -h "$WORK/dist.tgz" | cut -f1), backend $(du -h "$WORK/muherrik-backend" | cut -f1), bundle $LOCAL_BUNDLE"
$DRY_RUN && { log "Dry run complete. Nothing uploaded."; exit 0; }

# 2. Upload + swap (previous release kept as *.old)
scp "${SSH_OPTS[@]}" "$WORK/dist.tgz" "$REMOTE:/tmp/muherrik-dist-$STAMP.tgz"
scp "${SSH_OPTS[@]}" "$WORK/muherrik-backend" "$REMOTE:/tmp/muherrik-backend-$STAMP"
ssh "${SSH_OPTS[@]}" "$REMOTE" bash -s <<EOF
set -euo pipefail
rm -rf $FE.new; mkdir -p $FE.new
tar -xzf /tmp/muherrik-dist-$STAMP.tgz -C $FE.new 2>/dev/null; rm -f /tmp/muherrik-dist-$STAMP.tgz
test -f $FE.new/index.html
rm -rf $FE.old; [ -d $FE ] && mv $FE $FE.old; mv $FE.new $FE
[ -f $BE ] && cp -p $BE $BE.old
install -m 755 /tmp/muherrik-backend-$STAMP $BE; rm -f /tmp/muherrik-backend-$STAMP
systemctl restart $SVC; sleep 2
curl -fsS 127.0.0.1:$PORT/healthz >/dev/null || { echo "backend health failed" >&2; exit 1; }
EOF

# 3. Verify
LIVE_BUNDLE="$(curl -fsS "$URL" | grep -o 'assets/index-[^"]*\.js' | head -1 || true)"
API_OK="$(curl -fsS "${URL}api/listings?limit=1" | grep -c '"items"' || true)"
if [[ "$LIVE_BUNDLE" != "$LOCAL_BUNDLE" || "$API_OK" == 0 ]]; then
  log "Live bundle '$LIVE_BUNDLE' (expected '$LOCAL_BUNDLE'), api ok=$API_OK"
  log "If the site is broken: scripts/deploy.sh --rollback"
  exit 2
fi
log "Deploy OK: $LOCAL_BUNDLE + API live at $URL (rollback: scripts/deploy.sh --rollback)"
