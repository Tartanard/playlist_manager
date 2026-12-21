#!/bin/sh
# Start of the frontend container (1000 is the "node" user of the image): the secrets made by the backend container, then the server without root rights
set -eu
if [ ! -f /shared/frontend.env ]; then
    echo "Missing /shared/frontend.env: the backend container makes it at its first start" >&2
    exit 1
fi
set -a
. /shared/frontend.env
set +a
if [ "$(id -u)" = 0 ]; then
    exec setpriv --reuid=1000 --regid=1000 --clear-groups -- "$@"
fi
exec "$@"
