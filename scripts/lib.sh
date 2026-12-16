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
