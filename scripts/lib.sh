# Shared helpers for the scripts run by the systemd timers and by hand (deploy, rollback, backup, restore).
# Use: . "$(dirname "$0")/lib.sh"

KUMA_CONTAINER="${KUMA_CONTAINER:-uptime-kuma}"

# kuma_push <token> <up|down> <message>
# Sends a heartbeat to an Uptime Kuma push monitor. Kuma is not on our Docker network,
# so we ask its own curl to call its push API on localhost. No token → does nothing.
# Never fails: a monitoring hiccup must not break a deploy or a backup.
kuma_push() {
  local token=$1 status=$2 msg=$3
  [ -n "$token" ] || return 0
  docker exec "$KUMA_CONTAINER" curl -fsS -o /dev/null -G \
    --data-urlencode "status=$status" --data-urlencode "msg=$msg" \
    "http://localhost:3001/api/push/$token" 2>/dev/null ||
    echo "could not report to Uptime Kuma" >&2
  return 0
}

# take_lock <seconds-to-wait>
# Only one of deploy.sh / rollback.sh / backup.sh / restore.sh may touch the container at a time
# (a deploy must not start the container in the middle of a restore or a rollback).
# Returns non-zero if the lock is still busy after waiting. Released when the script exits.
LOCK_FILE="${XDG_STATE_HOME:-$HOME/.local/state}/party-deploy/lock"
take_lock() {
  mkdir -p "$(dirname "$LOCK_FILE")"
  exec 9>"$LOCK_FILE"
  flock -w "$1" 9
}

# party_rooms <container>
# Prints how many rooms are open on the server (a restart wipes them), or nothing if it
# does not answer. Asks the internal port (/status). Images from before the internal port
# (until 2026-12) reported `rooms` in the public /health: used as a fallback so the first
# deploy of the new image still waits for players.
party_rooms() {
  docker exec "$1" node -e "
    const get = (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject()));
    get('http://localhost:' + (process.env.INTERNAL_PORT || 9300) + '/status')
      .catch(() => get('http://localhost:3000/health'))
      .then((j) => { if (typeof j.rooms === 'number') console.log(j.rooms); })
      .catch(() => {});
  " 2>/dev/null || true
}

# --- Images and the container (deploy.sh, rollback.sh) ---
# Overridable, so a test run can use its own container, registry and state (never the live ones).
SERVICE="${PARTY_SERVICE:-party}"     # compose service name
CONTAINER="${PARTY_CONTAINER:-party}" # container_name in compose.yaml
IMAGE="${PARTY_IMAGE:-ghcr.io/mishaxok/party-games:latest}"
REPO="${IMAGE%:*}" # versions are kept here as $REPO:sha-<7 chars> (the same tags CI publishes)
# The image that last passed the health check: the automatic rollback goes back to it.
LAST_GOOD="${LAST_GOOD_TAG:-party-games:last-good}"
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/party-deploy"
# Images deploy.sh must not deploy again, one "<image id> <why>" per line
# (why: health-check = failed it after a deploy, rollback = rolled back by hand).
BAD_IMAGE_FILE="$STATE_DIR/bad-image"
# When deploy.sh started waiting for the rooms to close (unix time); gone when not waiting.
WAITING_FILE="$STATE_DIR/waiting-since"

# Both print "none" when there is no such image/container
# (docker prints an empty line even when it fails, so don't just `|| echo none`).
image_id() {
  local id
  id=$(docker image inspect --format '{{.Id}}' "$1" 2>/dev/null) || id=none
  echo "$id"
}
running_image_id() {
  local id
  id=$(docker container inspect --format '{{.Image}}' "$CONTAINER" 2>/dev/null) || id=none
  echo "$id"
}
# mark_bad_image <image id> <why>; unmark_bad_image <image id>
mark_bad_image() {
  mkdir -p "$STATE_DIR"
  unmark_bad_image "$1"
  echo "$1 $2" >>"$BAD_IMAGE_FILE"
  # Only the newest 20 matter: an image that old is never "latest" again.
  tail -n 20 "$BAD_IMAGE_FILE" >"$BAD_IMAGE_FILE.tmp" && mv "$BAD_IMAGE_FILE.tmp" "$BAD_IMAGE_FILE"
}
unmark_bad_image() {
  [ -f "$BAD_IMAGE_FILE" ] || return 0
  awk -v id="$1" '$1 != id' "$BAD_IMAGE_FILE" >"$BAD_IMAGE_FILE.tmp" && mv "$BAD_IMAGE_FILE.tmp" "$BAD_IMAGE_FILE"
}
# Prints why the image is marked bad (nothing if it is not). A line without a reason
# comes from older deploy.sh versions: those only marked failed health checks.
bad_image_reason() {
  [ -f "$BAD_IMAGE_FILE" ] || return 0
  awk -v id="$1" '$1 == id { why = ($2 == "" ? "health-check" : $2) } END { if (why != "") print why }' "$BAD_IMAGE_FILE"
}
# Short git commit the image was built from (CI puts it in a label); empty for local builds.
revision() {
  local rev
  rev=$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$1" 2>/dev/null) || rev=""
  echo "${rev:0:7}"
}

# Deployed versions, oldest first, one tag (sha-<7 chars>) per line. Only deploy.sh adds to it:
# a rollback does not, so "the version before" always means the one deployed before.
VERSIONS_FILE="$STATE_DIR/versions"

# remember_version <image id>: tags it $REPO:sha-<rev> and adds it to the end of $VERSIONS_FILE
# (once: a version already there keeps its place). Local builds have no revision: skipped.
remember_version() {
  local rev
  rev=$(revision "$1")
  [ -n "$rev" ] || return 0
  docker tag "$1" "$REPO:sha-$rev" 2>/dev/null || return 0
  mkdir -p "$STATE_DIR"
  grep -qx "sha-$rev" "$VERSIONS_FILE" 2>/dev/null || echo "sha-$rev" >>"$VERSIONS_FILE"
}
# Prints the remembered versions that are still on this machine, newest first.
list_versions() {
  local tag
  tac "$VERSIONS_FILE" 2>/dev/null | while read -r tag; do
    docker image inspect "$REPO:$tag" >/dev/null 2>&1 && echo "$tag"
  done
  return 0
}
# keep_versions <n>: forgets all but the <n> newest versions and untags the rest
# (never the running image or last-good). `docker image prune` then deletes them.
keep_versions() {
  local keep running good tag id
  keep=$(tail -n "$1" "$VERSIONS_FILE" 2>/dev/null) || keep=""
  printf '%s\n' "$keep" | grep . >"$VERSIONS_FILE.tmp" || true
  mv "$VERSIONS_FILE.tmp" "$VERSIONS_FILE"
  running=$(running_image_id)
  good=$(image_id "$LAST_GOOD")
  docker image ls "$REPO" --format '{{.Tag}}' 2>/dev/null | grep '^sha-' | while read -r tag; do
    grep -qx "$tag" "$VERSIONS_FILE" && continue
    id=$(image_id "$REPO:$tag")
    if [ "$id" != "$running" ] && [ "$id" != "$good" ]; then
      docker rmi "$REPO:$tag" >/dev/null
    fi
  done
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
# (Re)creates the container from whatever image $IMAGE points to now.
start() { docker compose up --detach --no-build --quiet-pull "$SERVICE"; }
