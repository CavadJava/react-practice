#!/bin/sh
# Gündəlik job-ların hamısını işlədir. Biri xəta versə də digəri işləyir.
# launchd / cron bu faylı çağırır.
cd "$(dirname "$0")/.." || exit 1
NODE="${NODE:-/opt/homebrew/bin/node}"

status=0
"$NODE" scripts/fetch-banks.mjs || status=1
"$NODE" scripts/fetch-pasha.mjs || status=1
exit $status
