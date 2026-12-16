#!/usr/bin/env bash
# Restores the database from a backup made by scripts/backup.sh. Run it by hand:
#   scripts/restore.sh ~/backups/party/party-2026-12-17_040000.db [--yes] [--force]
#     --yes    don't ask for confirmation
#     --force  restore even if rooms are open (a restart wipes them)
# Steps: check the backup → stop the container → save the current database next to the
# backups (before-restore-*.db, to undo) → put the backup in place → start → wait for /health.
set -euo pipefail

CONTAINER="${PARTY_CONTAINER:-party}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/party}"

FILE="" YES=false FORCE=false
for arg in "$@"; do
  case "$arg" in
    --yes) YES=true ;;
    --force) FORCE=true ;;
    -*) echo "unknown option $arg" >&2; exit 2 ;;
    *) FILE="$arg" ;;
  esac
done
[ -n "$FILE" ] || { echo "usage: $0 <backup.db> [--yes] [--force]" >&2; exit 2; }
[ -f "$FILE" ] || { echo "no such file: $FILE" >&2; exit 2; }
FILE="$(realpath "$FILE")"

cd "$(dirname "$0")/.."
. scripts/lib.sh

log() { echo "[restore] $*"; }
die() { log "$*"; exit 1; }

# Where the container keeps its database, and which image it runs.
VOLUME=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/app/data"}}{{.Name}}{{end}}{{end}}' "$CONTAINER" 2>/dev/null) ||
  die "no container $CONTAINER"
[ -n "$VOLUME" ] || die "$CONTAINER has no volume at /app/data"
IMAGE=$(docker inspect --format '{{.Image}}' "$CONTAINER")

# Runs node:sqlite in a throwaway container from the same image, with the database volume
# at /app/data and the backup at /restore.db (read-only). Works while $CONTAINER is stopped.
helper() {
  docker run --rm --user node --network none -v "$VOLUME:/app/data" -v "$FILE:/restore.db:ro" \
    --entrypoint node "$IMAGE" -e "const { DatabaseSync } = require('node:sqlite'); $1"
}

# --- 1. is the backup any good? ---
check=$(helper "
  try {
    const db = new DatabaseSync('/restore.db', { readOnly: true });
    const ok = db.prepare('PRAGMA integrity_check').get().integrity_check;
    const version = db.prepare('PRAGMA user_version').get().user_version;
    const meta = db.prepare(\"SELECT count(*) AS n FROM sqlite_master WHERE name = 'meta'\").get().n;
    console.log(ok === 'ok' && version > 0 && meta === 1 ? 'ok v' + version : 'integrity ' + ok + ', schema version ' + version);
  } catch (error) {
    console.log(error.message);
  }
" 2>&1) || true
[[ "$check" == ok* ]] || die "backup is not usable ($check)"
log "backup checked: integrity ok, schema version ${check#ok v}"

# --- 2. is anyone playing? ---
if ! $FORCE; then
  rooms=$(docker exec "$CONTAINER" node -e \
    "fetch('http://localhost:3000/health').then(r => r.json()).then(j => console.log(j.rooms ?? 0))" 2>/dev/null || echo 0)
  [ "$rooms" -eq 0 ] || die "$rooms room(s) are open: a restart wipes them (use --force to restore anyway)"
fi

if ! $YES; then
  read -rp "Replace the database of $CONTAINER with $(basename "$FILE")? The current one is saved first. [y/N] " answer
  [[ "$answer" =~ ^[yY] ]] || die "cancelled, nothing changed"
fi

# Keep deploy.sh and backup.sh away from the container until we are done.
take_lock 300 || die "a deploy or backup is still running, try again later"

# --- 3. stop, keep the current database to undo ---
log "stopping $CONTAINER"
docker stop "$CONTAINER" >/dev/null
mkdir -p "$BACKUP_DIR"
undo="before-restore-$(date +%Y-%m-%d_%H%M%S).db"
docker run --rm --user node --network none -v "$VOLUME:/app/data" -v "$BACKUP_DIR:/out" \
  --entrypoint node "$IMAGE" -e "
    const fs = require('node:fs');
    const { DatabaseSync } = require('node:sqlite');
    if (fs.existsSync('/app/data/party.db')) {
      const db = new DatabaseSync('/app/data/party.db');
      db.exec(\"VACUUM INTO '/out/$undo'\");
      db.close();
    }
  " || { docker start "$CONTAINER" >/dev/null; die "could not save the current database, nothing changed"; }
[ -f "$BACKUP_DIR/$undo" ] && log "current database saved as $BACKUP_DIR/$undo"

# --- 4. put the backup in place (old WAL files must go, or SQLite would replay them) ---
helper "
  const fs = require('node:fs');
  for (const f of ['party.db', 'party.db-wal', 'party.db-shm']) fs.rmSync('/app/data/' + f, { force: true });
  fs.copyFileSync('/restore.db', '/app/data/party.db');
"

# --- 5. start and wait for a healthy database ---
docker start "$CONTAINER" >/dev/null
for _ in $(seq 60); do
  health=$(docker exec "$CONTAINER" node -e \
    "fetch('http://localhost:3000/health').then(r => r.text()).then(t => console.log(t))" 2>/dev/null || true)
  if [[ "$health" == *'"db":true'* ]]; then
    log "restored from $(basename "$FILE"), server is healthy"
    log "to undo: $0 $BACKUP_DIR/$undo"
    exit 0
  fi
  sleep 1
done
docker logs --tail 20 "$CONTAINER" 2>&1 | sed 's/^/[container] /'
die "server did not become healthy; to undo: $0 $BACKUP_DIR/$undo --force"
