#!/usr/bin/env bash
# Puts an older version back by hand: for when a new version passed the health check
# but something in the game is broken. Run it on the server:
#   scripts/rollback.sh                 the version deployed before the running one
#   scripts/rollback.sh sha-abc1234     that version (not on this machine → pulled from GHCR)
#   scripts/rollback.sh --list          versions kept on this machine, newest first (deploy.sh keeps 3)
#     --yes    don't ask for confirmation
#     --force  roll back even if rooms are open (a restart wipes them)
# The running image is marked bad, so the deploy timer won't bring it back:
# the next deploy is the next new image from main (the fix).
set -euo pipefail

TARGET="" YES=false FORCE=false LIST=false
for arg in "$@"; do
  case "$arg" in
    --yes) YES=true ;;
    --force) FORCE=true ;;
    --list) LIST=true ;;
    -*) echo "unknown option $arg" >&2; exit 2 ;;
    *) TARGET="sha-${arg#sha-}" ;;
  esac
done
# Push monitor token from Uptime Kuma; set in ~/.config/party-deploy/env (not in git).
KUMA_PUSH_TOKEN="${KUMA_PUSH_TOKEN:-}"
[ -z "$KUMA_PUSH_TOKEN" ] && [ -f ~/.config/party-deploy/env ] && . ~/.config/party-deploy/env

cd "$(dirname "$0")/.."
. scripts/lib.sh

log() { echo "[rollback] $*"; }
die() { log "$*"; exit 1; }

current=$(running_image_id)

if $LIST; then
  [ -n "$(list_versions)" ] || { log "no versions kept here yet (deploy.sh tags them as it deploys)"; exit 0; }
  list_versions | while read -r tag; do
    if [ "$(image_id "$REPO:$tag")" = "$current" ]; then echo "$tag  ← running"; else echo "$tag"; fi
  done
  exit 0
fi

[ "$current" != none ] || die "no container $CONTAINER: nothing to roll back"

# --- 1. which version? ---
if [ -n "$TARGET" ]; then
  if [ "$(image_id "$REPO:$TARGET")" = none ]; then
    log "$TARGET is not on this machine, pulling it"
    docker pull --quiet "$REPO:$TARGET" >/dev/null || die "could not pull $REPO:$TARGET (no such version?)"
  fi
else
  # The version deployed before the running one.
  seen=false
  while read -r tag; do
    if $seen; then TARGET=$tag; break; fi
    if [ "$(image_id "$REPO:$tag")" = "$current" ]; then seen=true; fi
  done < <(list_versions)
  [ -n "$TARGET" ] || die "no earlier version kept here; name one: $0 sha-<commit> (see $0 --list, git log)"
fi
target=$(image_id "$REPO:$TARGET")
[ "$target" != "$current" ] || die "$TARGET is already running"
from=$(revision "$current")
from=${from:-${current:7:12}}

# --- 2. is anyone playing? ---
if ! $FORCE; then
  rooms=$(party_rooms "$CONTAINER")
  [ "${rooms:-0}" -eq 0 ] || die "$rooms room(s) are open: a restart wipes them (use --force to roll back anyway)"
fi

if ! $YES; then
  read -rp "Replace the running version $from with $TARGET? [y/N] " answer
  [[ "$answer" =~ ^[yY] ]] || die "cancelled, nothing changed"
fi

# Keep deploy.sh and backup.sh away from the container until we are done.
take_lock 300 || die "a deploy or backup is still running, try again later"
mkdir -p "$STATE_DIR"

# --- 3. mark the running image bad, start the older one ---
bad_before=$(cat "$BAD_IMAGE_FILE" 2>/dev/null || true) # to put back if this fails
mark_bad_image "$current" rollback
unmark_bad_image "$target" # chosen by hand: it is fine again
rm -f "$WAITING_FILE"
log "starting $TARGET"
docker tag "$target" "$IMAGE"
start
if wait_until_healthy; then
  docker tag "$target" "$LAST_GOOD"
  log "rolled back from $from to $TARGET, server is healthy"
  log "deploy.sh skips $from now and deploys the next new image from main"
  kuma_push "$KUMA_PUSH_TOKEN" up "rolled back by hand from $from to ${TARGET#sha-}"
  exit 0
fi

# --- 4. the older one does not start either: go back to what was running ---
docker logs --tail 20 "$CONTAINER" 2>&1 | sed 's/^/[container] /' || true
log "$TARGET did not become healthy, starting $from again"
printf '%s\n' "$bad_before" | grep . >"$BAD_IMAGE_FILE" || rm -f "$BAD_IMAGE_FILE"
docker tag "$current" "$IMAGE"
start
if wait_until_healthy; then
  die "back on $from, nothing changed"
fi
die "$from is not healthy either! check: docker logs $CONTAINER"
