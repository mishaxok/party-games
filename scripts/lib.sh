# Shared helpers for the scripts run by the systemd timers (deploy.sh, backup.sh).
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
# Only one of deploy.sh / backup.sh / restore.sh may touch the container at a time
# (a deploy must not start the container in the middle of a restore).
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
