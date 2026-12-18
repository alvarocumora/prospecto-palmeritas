#!/bin/sh
# Run from a trusted scheduler with APP_ORIGIN and CRON_SECRET in its environment.
set -eu
: "${CRON_SECRET:?missing CRON_SECRET}" "${APP_ORIGIN:?missing APP_ORIGIN}"
case "$APP_ORIGIN" in https://*) ;; *) exit 2 ;; esac
printf 'x-cron-secret: %s\n' "$CRON_SECRET" |
  curl --silent --show-error --fail-with-body --max-time 120 --header @- \
    --request POST "${APP_ORIGIN%/}/hooks/sync-boletin-minero" |
  node -e 'const r=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
    if (!r.success || !r.scraped || !r.date) process.exit(1);
    console.log(JSON.stringify(r));
    if (!(Date.parse(r.date) >= Date.now()-4*86400000)) process.exit(2);'
