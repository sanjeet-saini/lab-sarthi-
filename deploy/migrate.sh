#!/bin/sh
set -eu

repository=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
engine=${CONTAINER_ENGINE:-podman}
case "$engine" in podman|docker) ;; *) printf '%s\n' 'Choose podman or docker.' >&2; exit 1 ;; esac
environment=${ENV_FILE:-"$repository/.env"}
if [ ! -f "$environment" ]; then printf '%s\n' 'The private environment file is missing.' >&2; exit 1; fi
exec "$engine" compose --env-file "$environment" -f "$repository/deploy/compose.yaml" run --rm migrate
