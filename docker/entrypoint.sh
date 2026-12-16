#!/bin/sh
# Prepares the storage volume, then runs the server. Without an APP_KEY in the environment, a key is
# generated once and kept in the volume, so sessions survive restarts.
set -eu

mkdir -p storage/app storage/logs

if [ -z "${APP_KEY:-}" ]; then
    if [ ! -s storage/app_key ]; then
        home-hq key:generate --show > storage/app_key
    fi
    APP_KEY=$(cat storage/app_key)
    export APP_KEY
fi

home-hq migrate --force
exec "$@"
