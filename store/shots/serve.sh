#!/bin/bash
# Runs a command while server.ts runs: serve.sh <time zone> <command...>
set -euo pipefail
cd "$(dirname "$0")"
TZ=$1 node --env-file-if-exists=../../.env server.ts &
server=$!
cd "$OLDPWD"
trap 'kill $server' EXIT
# Also loads the first times.
curl -sS --fail --retry 10 --retry-delay 1 --retry-all-errors -o /dev/null 'http://localhost:8787/nearby?lat=37.7648&lon=-122.4240'
"${@:2}"
