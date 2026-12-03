#!/bin/sh
set -eu

export HOST="${HOST:-127.0.0.1}"
export PORT="${PORT:-4321}"
export APRS_DATA_DIR="${APRS_DATA_DIR:-/app/data}"

mkdir -p "$APRS_DATA_DIR"

node /app/aprs-worker.mjs &
WORKER_PID=$!

node /app/dist/server/entry.mjs &
NODE_PID=$!

trap 'kill "$WORKER_PID" "$NODE_PID" 2>/dev/null || true' TERM INT

exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile