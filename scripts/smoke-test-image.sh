#!/usr/bin/env bash
# Starts a built image the way the server runs it (read-only, no capabilities)
# and checks that it really answers. Usage: scripts/smoke-test-image.sh <image>
set -euo pipefail

IMAGE="${1:?usage: $0 <image>}"
NAME="party-smoke-$$"
PORT="${SMOKE_PORT:-3999}"

cleanup() {
  docker logs "$NAME" 2>&1 | sed 's/^/  [container] /' || true
  docker rm -f --volumes "$NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# A throwaway volume for the database, like party-data in compose.yaml (removed with the container).
docker run -d --name "$NAME" --read-only --cap-drop ALL \
  --memory 512m --memory-swap 512m --pids-limit 200 \
  --security-opt no-new-privileges:true --mount type=volume,dst=/app/data \
  -p "127.0.0.1:$PORT:3000" "$IMAGE" >/dev/null

echo "Waiting for the server…"
# Right after start Docker may accept and then drop connections: just retry for a while.
for _ in $(seq 30); do
  if curl -fsS "http://127.0.0.1:$PORT/health" 2>/dev/null | grep -q '"ok":true'; then break; fi
  sleep 1
done
curl -fsS "http://127.0.0.1:$PORT/health" | grep -q '"ok":true'
echo "  /health ok"

curl -fsS "http://127.0.0.1:$PORT/health" | grep -q '"db":true'
if curl -fsS "http://127.0.0.1:$PORT/health" | grep -q '"rooms"'; then
  echo "public /health must not show room counts"
  exit 1
fi
echo "  /health is public-safe"

docker exec "$NAME" node -e \
  "fetch('http://localhost:9300/status').then(r => r.json()).then(j => process.exit(j.rooms === 0 ? 0 : 1))"
echo "  internal /status answers on 9300"

docker exec "$NAME" node -e \
  "fetch('http://localhost:9300/metrics').then(r => r.text()).then(t => process.exit(/^party_rooms 0$/m.test(t) ? 0 : 1))"
echo "  internal /metrics answers on 9300"

docker exec "$NAME" test -s /app/data/party.db
echo "  database created on the volume"

# A pack is written to SQLite on the volume (the rest of the container is read-only) and read back.
pack='{"type":"words","title":"Smoke","items":[{"text":"a"},{"text":"b"},{"text":"c"},{"text":"d"},{"text":"e"}]}'
created=$(curl -fsS -X POST -H 'content-type: application/json' --data "$pack" "http://127.0.0.1:$PORT/api/packs")
token=$(echo "$created" | sed -n 's/.*"ownerToken":"\([^"]*\)".*/\1/p')
[ -n "$token" ] || { echo "POST /api/packs gave no owner token: $created"; exit 1; }
curl -fsS -H "authorization: Bearer $token" "http://127.0.0.1:$PORT/api/packs" | grep -q '"title":"Smoke"'
echo "  /api/packs creates a pack and lists it for its owner"

curl -fsS "http://127.0.0.1:$PORT/" | grep -q '<div id="root">'
echo "  / serves the app"

curl -fsS "http://127.0.0.1:$PORT/spy" | grep -q '<div id="root">'
echo "  /spy serves the app"

curl -fsS "http://127.0.0.1:$PORT/packs" | grep -q '<div id="root">'
echo "  /packs serves the app"

headers=$(curl -fsS -o /dev/null -D - "http://127.0.0.1:$PORT/spy" | tr -d '\r')
for header in "content-security-policy: .*script-src 'self';.*frame-ancestors 'none'" \
  'x-content-type-options: nosniff' 'referrer-policy: no-referrer' 'permissions-policy: camera=()' \
  'cross-origin-opener-policy: same-origin'; do
  grep -qi "^$header" <<<"$headers" || { echo "missing header: $header"; echo "$headers"; exit 1; }
done
echo "  security headers are sent"

curl -fsS -o /dev/null "http://127.0.0.1:$PORT/manifest.webmanifest"
echo "  static files are served"

curl -fsS "http://127.0.0.1:$PORT/socket.io/?EIO=4&transport=polling" | grep -q '"sid"'
echo "  Socket.IO answers"

user=$(docker exec "$NAME" id -un)
[ "$user" != "root" ] || { echo "container runs as root"; exit 1; }
echo "  runs as '$user', not root"

echo "Smoke test passed"
