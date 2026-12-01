#!/usr/bin/env bash
# Deploy jira-site to the "fi" server (https://myjira.myteslahubs.com).
# Updates ONLY code (binary + frontend). The server DB (/opt/jira-site/data) is never touched;
# a DB backup is taken before the service restarts.
set -euo pipefail
cd "$(dirname "$0")"

npm test
npm run build
(cd backend && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o ../bin/jira-linux-amd64 .)

ssh fi /opt/jira-site/backup.sh
scp -q bin/jira-linux-amd64 fi:/opt/jira-site/jira.new
rsync -a --delete dist/ fi:/opt/jira-site/dist/
ssh fi 'mv /opt/jira-site/jira.new /opt/jira-site/jira && chmod 755 /opt/jira-site/jira && systemctl restart jira-site && sleep 2 && systemctl is-active jira-site && curl -s 127.0.0.1:8109/api/stats'
echo
echo "Deployed → https://myjira.myteslahubs.com"
