#!/usr/bin/env bash
set -Eeuo pipefail

# Auto-deploy hanya menyalin frontend statis. Migrasi database, Docker Compose,
# dan .env sengaja tidak pernah diterapkan otomatis.
umask 077

BASE="/home/pustaka5/.local/share/web-absen-autodeploy"
REPO_DIR="$BASE/repository"
RELEASES_DIR="$BASE/releases"
BACKUPS_DIR="$BASE/backups"
LIVE_DIR="/home/pustaka5/web-absen-public"
STATE_FILE="$BASE/last-deployed-commit"
LOG_FILE="$BASE/autodeploy.log"
REPOSITORY="https://github.com/Syif107/web-absen.git"
BRANCH="main"

mkdir -p "$BASE" "$RELEASES_DIR" "$BACKUPS_DIR" "$LIVE_DIR"
exec >>"$LOG_FILE" 2>&1

log() {
  printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S %Z')" "$*"
}

exec 9>"$BASE/deploy.lock"
if ! /usr/bin/flock -n 9; then
  exit 0
fi

if [[ ! -d "$REPO_DIR/.git" ]]; then
  log "Mengkloning $REPOSITORY"
  /usr/bin/git clone --single-branch --branch "$BRANCH" "$REPOSITORY" "$REPO_DIR"
fi

/usr/bin/git -C "$REPO_DIR" remote set-url origin "$REPOSITORY"
/usr/bin/git -C "$REPO_DIR" fetch --quiet --prune origin "$BRANCH"
REMOTE_COMMIT="$(/usr/bin/git -C "$REPO_DIR" rev-parse "origin/$BRANCH")"
CURRENT_COMMIT="$(test -f "$STATE_FILE" && cat "$STATE_FILE" || true)"

if [[ "${FORCE_DEPLOY:-0}" != "1" && "$REMOTE_COMMIT" == "$CURRENT_COMMIT" ]]; then
  exit 0
fi

log "Memeriksa kandidat commit $REMOTE_COMMIT"
/usr/bin/git -C "$REPO_DIR" checkout --quiet -f "$BRANCH"
/usr/bin/git -C "$REPO_DIR" reset --quiet --hard "$REMOTE_COMMIT"
/usr/bin/git -C "$REPO_DIR" clean --quiet -fdx

(
  cd "$REPO_DIR"
  /usr/bin/node --test tests/*.test.mjs
)

SHORT_COMMIT="${REMOTE_COMMIT:0:12}"
RELEASE_DIR="$RELEASES_DIR/$REMOTE_COMMIT"
if [[ ! -d "$RELEASE_DIR" ]]; then
  mkdir -p "$RELEASE_DIR"
  for directory in assets css js; do
    if [[ -d "$REPO_DIR/$directory" ]]; then
      /usr/bin/rsync -a "$REPO_DIR/$directory/" "$RELEASE_DIR/$directory/"
    fi
  done
  for file in "$REPO_DIR"/*.html "$REPO_DIR/icon.png" "$REPO_DIR/manifest.json" "$REPO_DIR/sw.js"; do
    if [[ -f "$file" ]]; then
      /usr/bin/install -m 0644 "$file" "$RELEASE_DIR/"
    fi
  done

  # Cache browser dibuat unik per commit agar perubahan langsung terlihat.
  /usr/bin/perl -pi -e "s/\\?v=[A-Za-z0-9._-]+/?v=$SHORT_COMMIT/g" "$RELEASE_DIR"/*.html
  if [[ -f "$RELEASE_DIR/sw.js" ]]; then
    /usr/bin/perl -pi -e "s/relawansync-v[A-Za-z0-9._-]+-self-host-cache/relawansync-v$SHORT_COMMIT-self-host-cache/g" "$RELEASE_DIR/sw.js"
  fi
fi

if find "$RELEASE_DIR" -type f \( -name '.env' -o -name '*.dump' -o -name '*.sql.gz' -o -name '*.pem' -o -name '*.key' \) -print -quit | grep -q .; then
  log "DITOLAK: kandidat mengandung file sensitif"
  exit 1
fi

BACKUP_DIR="$BACKUPS_DIR/$(date '+%Y%m%d-%H%M%S')-${CURRENT_COMMIT:-initial}"
mkdir -p "$BACKUP_DIR"
/usr/bin/rsync -a "$LIVE_DIR/" "$BACKUP_DIR/"

log "Menerapkan commit $REMOTE_COMMIT ke frontend"
/usr/bin/rsync -a --delete --delay-updates "$RELEASE_DIR/" "$LIVE_DIR/"

if ! /usr/bin/curl --fail --silent --show-error --max-time 15 -o /dev/null http://127.0.0.1:8090/; then
  log "Health check gagal; melakukan rollback"
  /usr/bin/rsync -a --delete "$BACKUP_DIR/" "$LIVE_DIR/"
  exit 1
fi

printf '%s\n' "$REMOTE_COMMIT" >"$STATE_FILE.tmp"
mv "$STATE_FILE.tmp" "$STATE_FILE"
log "BERHASIL: commit $REMOTE_COMMIT aktif"
