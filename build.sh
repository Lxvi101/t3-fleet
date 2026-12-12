#!/bin/sh
# Serialize manual and launchd builds, including the final folder swap.
set -eu
umask 077
cd "$(dirname "$0")"
exec /usr/bin/lockf -kt 60 "$PWD/.build.lock" /bin/sh "$PWD/rebuild.sh" "$@"
