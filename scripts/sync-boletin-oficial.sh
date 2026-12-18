#!/bin/sh
# Run from a trusted scheduler with APP_ORIGIN and CRON_SECRET in its environment.
set -eu
: "${CRON_SECRET:?missing CRON_SECRET}" "${APP_ORIGIN:?missing APP_ORIGIN}"
case "$APP_ORIGIN" in https://*) ;; *) exit 2 ;; esac
case "$#" in
  0) query="" ;;
  2)
    case "$1$2" in *[!0-9-]*) exit 2 ;; esac
    printf '%s\n' "$1" | grep -Eq '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' || exit 2
    printf '%s\n' "$2" | grep -Eq '^[0-9]{5,6}$' || exit 2
    query="?date=$1&edition=$2" ;;
  *) exit 2 ;;
esac
printf 'x-cron-secret: %s\n' "$CRON_SECRET" |
  curl --silent --show-error --fail-with-body --max-time 120 --header @- \
    --request POST "${APP_ORIGIN%/}/hooks/sync-boletin-minero$query" |
  EXPECT_DATE="${1:-}" EXPECT_EDITION="${2:-}" node -e 'const r=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
    if (!r.success || !r.scraped || !r.date) process.exit(1);
    console.log(JSON.stringify(r));
    if (process.env.EXPECT_DATE) process.exit(r.date===process.env.EXPECT_DATE && r.edition===process.env.EXPECT_EDITION ? 0 : 1);
    if (!(Date.parse(r.date) >= Date.now()-4*86400000)) process.exit(2);'
