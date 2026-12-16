#!/usr/bin/env bash
# Daily database backup, run by a systemd timer (deploy/systemd/party-backup.timer).
#   1. Inside the container, VACUUM INTO makes a consistent copy of the live database
#      (safe while people play: SQLite copies one moment in time).
#   2. The copy is checked (PRAGMA integrity_check) and taken out to $BACKUP_DIR.
#   3. Only the newest $KEEP copies stay.
# Every run reports up/down to an Uptime Kuma push monitor (KUMA_BACKUP_PUSH_TOKEN), if configured.
# Usage: scripts/backup.sh
set -euo pipefail

CONTAINER="${PARTY_CONTAINER:-party}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/party}"
KEEP="${KEEP:-14}"
DB=/app/data/party.db
TMP=/app/data/.backup-tmp.db # on the volume: the only writable place in the container
# Push monitor token from Uptime Kuma; set in ~/.config/party-deploy/env (not in git).
KUMA_BACKUP_PUSH_TOKEN="${KUMA_BACKUP_PUSH_TOKEN:-}"

cd "$(dirname "$0")/.."
. scripts/lib.sh

STATUS_MSG="backup failed"
log() {
  echo "[backup] $*"
  STATUS_MSG="$*"
}
report_to_kuma() {
  local code=$? status=up
  [ $code -eq 0 ] || status=down
  kuma_push "$KUMA_BACKUP_PUSH_TOKEN" "$status" "$STATUS_MSG"
  exit $code
}
trap report_to_kuma EXIT

# Wait while a deploy or a restore is busy with the container.
if ! take_lock 600; then
  log "another job held the lock for 10 minutes"
  exit 1
fi

# Runs a bit of JS with node:sqlite inside the container (the image has node, not sqlite3).
in_container() {
  docker exec "$CONTAINER" node -e "const { DatabaseSync } = require('node:sqlite'); $1"
}

# A deploy may be restarting the container right now: give it a minute.
for _ in $(seq 30); do
  if [ "$(docker inspect --format '{{.State.Running}}' "$CONTAINER" 2>/dev/null)" = true ]; then break; fi
  sleep 2
done
if [ "$(docker inspect --format '{{.State.Running}}' "$CONTAINER" 2>/dev/null)" != true ]; then
  log "container $CONTAINER is not running"
  exit 1
fi

# --- 1. consistent copy inside the container ---
in_container "
  const fs = require('node:fs');
  fs.rmSync('$TMP', { force: true });
  const db = new DatabaseSync('$DB', { readOnly: true });
  db.exec(\"VACUUM INTO '$TMP'\");
  db.close();
"

# --- 2. check it, then take it out ---
check=$(in_container "
  const db = new DatabaseSync('$TMP', { readOnly: true });
  console.log(db.prepare('PRAGMA integrity_check').get().integrity_check);
  db.close();
")
if [ "$check" != ok ]; then
  docker exec "$CONTAINER" rm -f "$TMP" || true
  log "copy failed the integrity check: $check"
  exit 1
fi

mkdir -p "$BACKUP_DIR"
name="party-$(date +%Y-%m-%d_%H%M%S).db"
docker cp --quiet "$CONTAINER:$TMP" "$BACKUP_DIR/$name.part"
mv "$BACKUP_DIR/$name.part" "$BACKUP_DIR/$name" # a half-copied file never looks like a backup
docker exec "$CONTAINER" rm -f "$TMP"

# --- 3. keep the newest $KEEP (names sort by date) ---
ls -1 "$BACKUP_DIR" | grep -E '^party-[0-9_-]+\.db$' | sort | head -n -"$KEEP" |
  while read -r old; do rm -f "$BACKUP_DIR/$old"; done

count=$(ls -1 "$BACKUP_DIR" | grep -cE '^party-[0-9_-]+\.db$')
size=$(du -h "$BACKUP_DIR/$name" | cut -f1)
log "saved $name ($size), $count kept"
