#!/usr/bin/env bash
# Starts a built image the way the server runs it (read-only, no capabilities)
# and checks that it really answers. Usage: scripts/smoke-test-image.sh <image>
set -euo pipefail

IMAGE="${1:?usage: $0 <image>}"
NAME="party-smoke-$$"
PORT="${SMOKE_PORT:-3999}"

cleanup() {
  docker logs "$NAME" 2>&1 | sed 's/^/  [container] /' || true
  docker rm -f "$NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker run -d --name "$NAME" --read-only --cap-drop ALL \
  --security-opt no-new-privileges:true -p "127.0.0.1:$PORT:3000" "$IMAGE" >/dev/null

echo "Waiting for the server…"
# Right after start Docker may accept and then drop connections: just retry for a while.
for _ in $(seq 30); do
  if curl -fsS "http://127.0.0.1:$PORT/health" 2>/dev/null | grep -q '"ok":true'; then break; fi
  sleep 1
done
curl -fsS "http://127.0.0.1:$PORT/health" | grep -q '"ok":true'
echo "  /health ok"

curl -fsS "http://127.0.0.1:$PORT/spy" | grep -q '<div id="root">'
echo "  /spy serves the app"

curl -fsS -o /dev/null "http://127.0.0.1:$PORT/manifest.webmanifest"
echo "  static files are served"

curl -fsS "http://127.0.0.1:$PORT/socket.io/?EIO=4&transport=polling" | grep -q '"sid"'
echo "  Socket.IO answers"

user=$(docker exec "$NAME" id -un)
[ "$user" != "root" ] || { echo "container runs as root"; exit 1; }
echo "  runs as '$user', not root"

echo "Smoke test passed"
