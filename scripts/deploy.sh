#!/usr/bin/env bash
# Pull-based deploy, run every few minutes by a systemd timer (deploy/systemd/).
#   1. Pull the newest image from GHCR (CI publishes it after every green push to main).
#   2. Nothing new → done.
#   3. Someone is playing → postpone (a restart wipes the rooms kept in memory).
#   4. Restart the container and wait until it answers /health.
#   5. It does not → roll back to the previous image and never retry that image.
# Every run ends with a heartbeat to an Uptime Kuma push monitor (if configured),
# so a broken deploy (e.g. an expired GHCR token) does not go unnoticed.
# Usage: scripts/deploy.sh [--force]   (--force: deploy even if rooms are open)
set -euo pipefail

SERVICE=party      # compose service name
CONTAINER=party    # container_name in compose.yaml
IMAGE="${PARTY_IMAGE:-ghcr.io/mishaxok/party-games:latest}"
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/party-deploy"
BAD_IMAGE_FILE="$STATE_DIR/bad-image"
# Push monitor token from Uptime Kuma; set in ~/.config/party-deploy/env (not in git).
KUMA_PUSH_TOKEN="${KUMA_PUSH_TOKEN:-}"
KUMA_CONTAINER="${KUMA_CONTAINER:-uptime-kuma}"
FORCE=false
[ "${1:-}" = "--force" ] && FORCE=true

cd "$(dirname "$0")/.."
mkdir -p "$STATE_DIR"

STATUS_MSG="up to date"
DEPLOY_OK=true # false = Kuma should alert, even if the site itself still works
log() {
  echo "[deploy] $*"
  STATUS_MSG="$*"
}

# Kuma is not on our network, so ask its own curl to call its push API on localhost.
report_to_kuma() {
  local code=$? status=up
  if [ $code -ne 0 ] || ! $DEPLOY_OK; then status=down; fi
  if [ -n "$KUMA_PUSH_TOKEN" ]; then
    docker exec "$KUMA_CONTAINER" curl -fsS -o /dev/null -G \
      --data-urlencode "status=$status" --data-urlencode "msg=$STATUS_MSG" \
      "http://localhost:3001/api/push/$KUMA_PUSH_TOKEN" 2>/dev/null ||
      echo "[deploy] could not report to Uptime Kuma"
  fi
  exit $code
}
trap report_to_kuma EXIT

# Both print "none" when there is no such image/container
# (docker prints an empty line even when it fails, so don't just `|| echo none`).
image_id() {
  local id
  id=$(docker image inspect --format '{{.Id}}' "$1" 2>/dev/null) || id=none
  echo "$id"
}
# Short git commit the image was built from (CI puts it in a label).
revision() {
  local rev
  rev=$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$1" 2>/dev/null) || rev=""
  echo "${rev:0:7}"
}
running_image_id() {
  local id
  id=$(docker container inspect --format '{{.Image}}' "$CONTAINER" 2>/dev/null) || id=none
  echo "$id"
}

# Asks the server inside the container (the image has node, not curl).
# Prints the JSON, or nothing if the server does not answer.
health() {
  docker exec "$CONTAINER" node -e \
    "fetch('http://localhost:3000/health').then(r => r.text()).then(t => console.log(t))" \
    2>/dev/null || true
}

wait_until_healthy() {
  for _ in $(seq 60); do
    if health | grep -q '"ok":true'; then return 0; fi
    sleep 1
  done
  return 1
}

start() { docker compose up --detach --no-build --quiet-pull "$SERVICE"; }

# --- 0. keep the running image for a rollback ---
# The tag "party-games:last-good" keeps it: Docker may delete an image as soon as
# it loses its last tag (the pull below moves "latest" to the new image).
LAST_GOOD=party-games:last-good
current=$(running_image_id)
if [ "$current" != none ] && [ "$(image_id "$LAST_GOOD")" = none ]; then
  docker tag "$current" "$LAST_GOOD" 2>/dev/null || true
fi

# --- 1. pull --- (quiet unless it fails: this runs every few minutes)
if ! output=$(docker compose pull --quiet "$SERVICE" 2>&1); then
  echo "$output"
  log "pull failed (\"denied\" = GHCR token expired? run 'docker login ghcr.io' with a read:packages token)"
  exit 1
fi
new=$(image_id "$IMAGE")

# --- 2. anything new? ---
if [ "$new" = none ]; then
  log "no image $IMAGE after pull"
  exit 1
fi
if [ "$new" = "$current" ]; then
  STATUS_MSG="up to date: $(revision "$new")"
  exit 0 # up to date: stay quiet, this runs every few minutes
fi
if [ "$new" = "$(cat "$BAD_IMAGE_FILE" 2>/dev/null)" ]; then
  log "skipping $new: it failed the health check before, waiting for a newer image"
  DEPLOY_OK=false
  exit 0
fi

# --- 3. is anyone playing? ---
if [ "$current" != none ] && ! $FORCE; then
  rooms=$(health | sed -n 's/.*"rooms":\([0-9]*\).*/\1/p')
  if [ -n "$rooms" ] && [ "$rooms" -gt 0 ]; then
    log "new image is ready, but $rooms room(s) are open: will try again later"
    exit 0
  fi
fi

# --- 4. deploy ---
log "deploying $IMAGE ($new)"
start
if wait_until_healthy; then
  log "deployed $(revision "$new"), server is healthy"
  docker tag "$new" "$LAST_GOOD"
  # Drop our old untagged images (only ours: CI puts this label on them).
  docker image prune --force \
    --filter "label=org.opencontainers.image.source=https://github.com/mishaxok/party-games" >/dev/null
  exit 0
fi

# --- 5. roll back ---
log "new image did not become healthy, rolling back"
docker logs --tail 30 "$CONTAINER" 2>&1 | sed 's/^/[container] /' || true
echo "$new" >"$BAD_IMAGE_FILE"
if ! docker tag "$LAST_GOOD" "$IMAGE" 2>/dev/null; then
  log "no previous image to roll back to"
  exit 1
fi
start
if wait_until_healthy; then
  log "rolled back to the previous image"
else
  log "previous image is not healthy either!"
fi
exit 1
