#!/bin/sh
# Start of the backend container (and of the backup one, same image):
#  1. as root: pick the user that runs the app and give it the folders
#  2. as that user: make the secrets at the first start, then run the command
set -eu

if [ "$(id -u)" = 0 ]; then
    owner() { [ -d "$1" ] && [ "$(stat -c %u "$1")" != 0 ] && stat -c '%u:%g' "$1"; }
    # PUID/PGID if given, else the owner of the data (set at the first start),
    # else the owner of the host folders, so that the files written there belong to the person
    ids=""
    [ -n "${PUID:-}" ] && ids="$PUID:${PGID:-$PUID}"
    [ -n "$ids" ] || ids=$(owner /data) || ids=$(owner /downloads) || ids=$(owner /backups) || ids="1000:1000"
    for dir in /data /shared; do
        [ "$(stat -c '%u:%g' "$dir")" = "$ids" ] || chown -R "$ids" "$dir"
    done
    # host folders made by Docker belong to root: given to the user, never changed otherwise
    # (may be refused by Docker Desktop, whose shared folders are writable by anyone anyway)
    for dir in /downloads /backups; do
        if [ -d "$dir" ] && [ "$(stat -c %u "$dir")" = 0 ]; then chown "$ids" "$dir" 2>/dev/null || true; fi
    done
    exec setpriv --reuid="${ids%:*}" --regid="${ids#*:}" --clear-groups -- "$0" "$@"
fi

# HOME is still /root: yt-dlp keeps its cache with the data
export XDG_CACHE_HOME=/data/cache
node /app/docker/secrets.js
set -a
. /data/secrets.env
set +a
exec "$@"
