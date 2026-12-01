#!/usr/bin/env bash
# cron wrapper: DB DSN /etc/muherrik/env-dən götürülür (parol bu faylda saxlanmır)
set -a; . /etc/muherrik/env; set +a
export TZ=Asia/Baku OUT_DIR=/var/lib/muherrik/turbo IMPORT_DB="$DATABASE_URL"
exec /opt/muherrik-scraper/scripts/turbo_daily.sh 'https://turbo.az/autos?q%5Bmake%5D%5B%5D=245'
