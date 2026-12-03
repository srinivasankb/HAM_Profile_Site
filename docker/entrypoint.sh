#!/bin/sh
set -eu

export HOST="${HOST:-127.0.0.1}"
export PORT="${PORT:-4321}"

node /app/dist/server/entry.mjs &
NODE_PID=$!

trap 'kill "$NODE_PID" 2>/dev/null || true' TERM INT

exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile