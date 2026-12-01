#!/usr/bin/env bash
# Deploy tedris-webapp (interview site) to the production server.
#
# Usage:
#   scripts/deploy.sh             # build, upload, swap, verify
#   scripts/deploy.sh --rollback  # restore previous release (/var/www/interview.old)
#   scripts/deploy.sh --dry-run   # build and package only, nothing is uploaded
#
# Environment overrides (no secrets are stored in this file):
#   DEPLOY_HOST   default 157.180.73.79
#   DEPLOY_USER   default root
#   DEPLOY_KEY    default ~/.ssh/youtube-remote-webrtc_ed25519
#   DEPLOY_WEBROOT default /var/www/interview
#   DEPLOY_URL    default https://interview.myteslahubs.com/

set -euo pipefail

HOST="${DEPLOY_HOST:-157.180.73.79}"
USER_="${DEPLOY_USER:-root}"
KEY="${DEPLOY_KEY:-$HOME/.ssh/youtube-remote-webrtc_ed25519}"
WEBROOT="${DEPLOY_WEBROOT:-/var/www/interview}"
URL="${DEPLOY_URL:-https://interview.myteslahubs.com/}"

SSH_OPTS=(-i "$KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10)
REMOTE="$USER_@$HOST"

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ARCHIVE="$(mktemp -t tedris-dist.XXXXXX).tgz"
REMOTE_TMP="/tmp/tedris-dist-$(date +%Y%m%d%H%M%S).tgz"

log() { printf '[deploy] %s\n' "$*"; }
die() { printf '[deploy] ERROR: %s\n' "$*" >&2; exit 1; }

cleanup() { rm -f "$ARCHIVE"; }
trap cleanup EXIT

live_bundle() {
  # Prints the JS bundle name referenced by a given index.html source
  grep -o 'assets/index-[^"]*\.js' "$1" | head -1
}

remote_bundle() {
  ssh "${SSH_OPTS[@]}" "$REMOTE" "grep -o 'assets/index-[^\"]*\.js' $WEBROOT/index.html | head -1"
}

rollback() {
  log "Rolling back to $WEBROOT.old"
  ssh "${SSH_OPTS[@]}" "$REMOTE" bash -s <<EOF
set -euo pipefail
test -d $WEBROOT.old || { echo "No previous release at $WEBROOT.old" >&2; exit 1; }
rm -rf $WEBROOT.failed
mv $WEBROOT $WEBROOT.failed
mv $WEBROOT.old $WEBROOT
EOF
  log "Rollback done. Verify: $URL"
  exit 0
}

if [[ "${1:-}" == "--rollback" ]]; then
  rollback
fi

DRY_RUN=false
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=true
fi

# 1. Pre-flight checks
command -v npx >/dev/null || die "npx not found"
command -v ssh >/dev/null || die "ssh not found"
[[ -f "$KEY" ]] || die "SSH key not found: $KEY"
[[ -f "$ROOT_DIR/.env.production" ]] || die ".env.production missing (VITE_IDENTITY_BASE_URL required)"

# 2. Build
log "Building in $ROOT_DIR"
cd "$ROOT_DIR"
npx vite build >/tmp/tedris-build.log 2>&1 || { tail -40 /tmp/tedris-build.log; die "build failed"; }
[[ -f dist/index.html ]] || die "dist/index.html missing after build"
LOCAL_BUNDLE="$(live_bundle dist/index.html)"
[[ -n "$LOCAL_BUNDLE" ]] || die "no JS bundle found in dist/index.html"
log "Local bundle: $LOCAL_BUNDLE"

# 3. Package
tar -czf "$ARCHIVE" -C dist .
log "Archive: $(du -h "$ARCHIVE" | cut -f1)"

if $DRY_RUN; then
  log "Dry run complete. Nothing uploaded."
  exit 0
fi

# 4. Upload and swap (atomic-ish: old release kept as .old)
log "Uploading to $REMOTE"
scp "${SSH_OPTS[@]}" "$ARCHIVE" "$REMOTE:$REMOTE_TMP"

ssh "${SSH_OPTS[@]}" "$REMOTE" bash -s <<EOF
set -euo pipefail
rm -rf $WEBROOT.new
mkdir -p $WEBROOT.new
tar -xzf $REMOTE_TMP -C $WEBROOT.new 2>/dev/null
rm -f $REMOTE_TMP
test -f $WEBROOT.new/index.html
rm -rf $WEBROOT.old
if [ -d $WEBROOT ]; then mv $WEBROOT $WEBROOT.old; fi
mv $WEBROOT.new $WEBROOT
EOF

# 5. Verify
REMOTE_BUNDLE="$(remote_bundle)"
[[ "$REMOTE_BUNDLE" == "$LOCAL_BUNDLE" ]] || {
  log "Server bundle ($REMOTE_BUNDLE) differs from local ($LOCAL_BUNDLE)."
  log "Run: scripts/deploy.sh --rollback"
  die "verification failed"
}

LIVE_BUNDLE="$(curl -fsS "$URL" | grep -o 'assets/index-[^"]*\.js' | head -1 || true)"
if [[ "$LIVE_BUNDLE" != "$LOCAL_BUNDLE" ]]; then
  log "Live site serves '$LIVE_BUNDLE' (expected '$LOCAL_BUNDLE'). May be CDN/caching; re-check in a minute."
  log "If the site is broken: scripts/deploy.sh --rollback"
  exit 2
fi

log "Deploy OK: $LOCAL_BUNDLE is live at $URL"
log "Previous release kept at $WEBROOT.old (rollback: scripts/deploy.sh --rollback)"
