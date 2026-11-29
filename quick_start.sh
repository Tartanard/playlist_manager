#!/usr/bin/env bash
# Playlist Finder - quick start
#
#   ./quick_start.sh         start backend + frontend (Ctrl+C stops both)
#   ./quick_start.sh test    run backend tests, type check and lint
#   ./quick_start.sh help    show this help

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
LOGS="$ROOT/logs"
BACKEND_PORT=4000
FRONTEND_PORT=3001   # 3000 is taken by another app on this machine
APP_URL="http://127.0.0.1:$FRONTEND_PORT"   # not "localhost": Spotify refuses it

PIDS=()
TAIL_PID=""

info() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31mError:\033[0m %s\n' "$*" >&2; exit 1; }

# Read one value from an env file without executing the file.
env_value() {
    sed -n "s/^$2=//p" "$1" | head -n 1 | tr -d "\r\"'"
}

require_keys() {
    local file="$1" key
    shift
    [[ -f "$file" ]] || fail "$file is missing. Copy the .env.example next to it and fill it in."
    for key in "$@"; do
        [[ -n "$(env_value "$file" "$key")" ]] || fail "$key is empty or missing in $file"
    done
}

install_deps() {
    local dir
    for dir in "$BACKEND" "$FRONTEND"; do
        if [[ ! -d "$dir/node_modules" ]]; then
            info "Installing dependencies in ${dir##*/}"
            (cd "$dir" && npm install)
        fi
    done
}

check_config() {
    require_keys "$BACKEND/.env" ENCRYPTION_KEY INTERNAL_API_SECRET \
        SPOTIFY_CLIENT_ID SPOTIFY_CLIENT_SECRET SPOTIFY_REDIRECT_URI
    require_keys "$FRONTEND/.env.local" NEXTAUTH_URL NEXTAUTH_SECRET INTERNAL_API_SECRET
    [[ "$(env_value "$BACKEND/.env" INTERNAL_API_SECRET)" == "$(env_value "$FRONTEND/.env.local" INTERNAL_API_SECRET)" ]] \
        || fail "INTERNAL_API_SECRET differs between backend/.env and frontend/.env.local"
}

check_port() {
    if (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; then
        fail "Port $1 is already in use (is the app already running?). Find it with: ss -ltnp | grep :$1"
    fi
}

cleanup() {
    local pid
    trap - EXIT INT TERM
    [[ -n "$TAIL_PID" ]] && kill "$TAIL_PID" 2>/dev/null
    for pid in "${PIDS[@]}"; do
        kill -TERM -- "-$pid" 2>/dev/null || true   # whole process group (npm + children)
    done
    wait 2>/dev/null || true
}

# Wait until a URL answers, or stop if the server process dies first.
wait_for() {
    local name="$1" url="$2" pid="$3" log="$4"
    for _ in $(seq 1 60); do
        kill -0 "$pid" 2>/dev/null || break
        curl -fs -o /dev/null --max-time 30 "$url" && return 0
        sleep 1
    done
    tail -n 30 "$log" >&2
    fail "$name did not start. Full log: $log"
}

start_app() {
    command -v curl >/dev/null || fail "curl is not installed"
    check_config
    check_port "$BACKEND_PORT"
    check_port "$FRONTEND_PORT"
    install_deps
    mkdir -p "$LOGS"

    trap cleanup EXIT
    trap 'echo; info "Stopping"; exit 0' INT TERM

    info "Starting backend on port $BACKEND_PORT"
    (cd "$BACKEND" && PORT=$BACKEND_PORT exec setsid npm run dev) >"$LOGS/backend.log" 2>&1 &
    PIDS+=($!)
    wait_for "Backend" "http://127.0.0.1:$BACKEND_PORT/health" "${PIDS[0]}" "$LOGS/backend.log"

    info "Starting frontend on port $FRONTEND_PORT (first load can take a while)"
    (cd "$FRONTEND" && exec setsid npm run dev) >"$LOGS/frontend.log" 2>&1 &
    PIDS+=($!)
    wait_for "Frontend" "$APP_URL" "${PIDS[1]}" "$LOGS/frontend.log"

    cat <<EOF

  Playlist Finder is running: $APP_URL

  Manual test:
    1. Open $APP_URL and click "Connect Spotify" once (do not reload during the redirect)
    2. Open $APP_URL/dashboard and check that your playlists are shown
    3. Click "Refresh Spotify": no playlist should be duplicated
    4. Followed playlists should show "Tracks not accessible"
    5. Click a playlist card: its tracks are listed and scroll smoothly
    6. Search for a track or artist without typing the accents; try the sort menu
    7. Add your SoundCloud profile link: likes and playlists appear; try "Refresh SoundCloud"
    8. Create a meta playlist: add a base playlist, then others (Spotify and SoundCloud); reorder them, Save.
       The base comes first and a track present twice is kept once
    9. Create another one with single tracks only
   10. Edit it: add a playlist (added / skipped counts), rename, drag tracks (also on a touch screen), remove one
   11. Delete a meta playlist (a confirmation is asked)
   12. Go back to the home page and try "Disconnect"

  Logs: logs/backend.log and logs/frontend.log (shown below)
  Press Ctrl+C to stop.

EOF
    tail -n 0 -F "$LOGS/backend.log" "$LOGS/frontend.log" &
    TAIL_PID=$!
    wait -n "${PIDS[@]}" || true
    fail "A server stopped unexpectedly. See the logs in $LOGS"
}

run_tests() {
    install_deps
    info "Backend tests"
    (cd "$BACKEND" && npm test)
    info "Frontend type check"
    (cd "$FRONTEND" && npx --no-install tsc --noEmit)
    info "Frontend lint"
    (cd "$FRONTEND" && npm run lint)
    info "All checks passed"
}

command -v node >/dev/null && command -v npm >/dev/null || fail "Node.js and npm are required"

case "${1:-start}" in
    start) start_app ;;
    test)  run_tests ;;
    help|-h|--help) sed -n '2,6s/^# \{0,1\}//p' "${BASH_SOURCE[0]}" ;;
    *) fail "Unknown command '$1' (use: start, test, help)" ;;
esac
