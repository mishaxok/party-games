#!/usr/bin/env bash
# Pull-based deploy, run every few minutes by a systemd timer (deploy/systemd/).
#   1. Pull the newest image from GHCR (CI publishes it after every green push to main).
#   2. Nothing new → done.
#   3. Someone is playing → postpone (a restart wipes the rooms kept in memory),
#      but not forever: after FORCE_AFTER seconds (3 h) of waiting, deploy anyway.
#      Players get a "server is updating" notice either way (the server sends it on SIGTERM).
#   4. Restart the container and wait until it answers /health.
#   5. It does not → roll back to the previous image and never retry that image.
# Every run ends with a heartbeat to an Uptime Kuma push monitor (if configured),
# so a broken deploy (e.g. an expired GHCR token) does not go unnoticed.
# Every deployed version stays tagged $REPO:sha-<commit> (the newest KEEP_VERSIONS=3),
# so scripts/rollback.sh can put an older one back by hand.
# Usage: scripts/deploy.sh [--force]   (--force: deploy even if rooms are open)
set -euo pipefail

# Container, image and state paths: see scripts/lib.sh.
KEEP_VERSIONS="${KEEP_VERSIONS:-3}" # images kept on this machine for scripts/rollback.sh
FORCE_AFTER="${FORCE_AFTER:-10800}" # 3 hours
FORCED=""
# Push monitor token from Uptime Kuma; set in ~/.config/party-deploy/env (not in git).
KUMA_PUSH_TOKEN="${KUMA_PUSH_TOKEN:-}"
FORCE=false
[ "${1:-}" = "--force" ] && FORCE=true

cd "$(dirname "$0")/.."
. scripts/lib.sh
mkdir -p "$STATE_DIR"

STATUS_MSG="up to date"
DEPLOY_OK=true # false = Kuma should alert, even if the site itself still works
log() {
  echo "[deploy] $*"
  STATUS_MSG="$*"
}

report_to_kuma() {
  local code=$? status=up
  if [ $code -ne 0 ] || ! $DEPLOY_OK; then status=down; fi
  kuma_push "$KUMA_PUSH_TOKEN" "$status" "$STATUS_MSG"
  exit $code
}
trap report_to_kuma EXIT

# A backup, restore or rollback is busy with the container: skip this run, the timer comes back in 5 min.
if ! take_lock 0; then
  STATUS_MSG="skipped: a backup, restore or rollback is running"
  exit 0
fi

# --- 0. keep the running image for a rollback ---
# The tag "party-games:last-good" keeps it: Docker may delete an image as soon as
# it loses its last tag (the pull below moves "latest" to the new image).
current=$(running_image_id)
if [ "$current" != none ]; then
  if [ "$(image_id "$LAST_GOOD")" = none ]; then
    docker tag "$current" "$LAST_GOOD" 2>/dev/null || true
  fi
  remember_version "$current"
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
  rm -f "$WAITING_FILE"
  STATUS_MSG="up to date: $(revision "$new")"
  exit 0 # up to date: stay quiet, this runs every few minutes
fi
bad_why=$(bad_image_reason "$new")
if [ -n "$bad_why" ]; then
  if [ "$bad_why" = rollback ]; then
    # Rolled back by hand (scripts/rollback.sh): a known state, not an alert.
    STATUS_MSG="skipping $(revision "$new"): rolled back by hand, waiting for a newer image"
  else
    log "skipping $new: it failed the health check before, waiting for a newer image"
    DEPLOY_OK=false
  fi
  exit 0
fi

# --- 3. is anyone playing? ---
if [ "$current" != none ] && ! $FORCE; then
  rooms=$(party_rooms "$CONTAINER")
  if [ -n "$rooms" ] && [ "$rooms" -gt 0 ]; then
    now=$(date +%s)
    [ -s "$WAITING_FILE" ] || echo "$now" >"$WAITING_FILE"
    waited=$((now - $(cat "$WAITING_FILE")))
    if [ "$waited" -lt "$FORCE_AFTER" ]; then
      log "new image is ready, but $rooms room(s) are open: will try again later (waiting $((waited / 60)) min)"
      exit 0
    fi
    FORCED=", forced after $((waited / 60)) min of waiting ($rooms room(s) were open)"
    log "waited $((waited / 60)) min and $rooms room(s) are still open: deploying anyway"
  fi
fi
rm -f "$WAITING_FILE"

# --- 4. deploy ---
log "deploying $IMAGE ($new)"
start
if wait_until_healthy; then
  log "deployed $(revision "$new"), server is healthy${FORCED}"
  docker tag "$new" "$LAST_GOOD"
  remember_version "$new"
  keep_versions "$KEEP_VERSIONS"
  # Drop our old untagged images (only ours: CI puts this label on them).
  docker image prune --force \
    --filter "label=org.opencontainers.image.source=https://github.com/mishaxok/party-games" >/dev/null
  exit 0
fi

# --- 5. roll back ---
log "new image did not become healthy, rolling back"
docker logs --tail 30 "$CONTAINER" 2>&1 | sed 's/^/[container] /' || true
mark_bad_image "$new" health-check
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
