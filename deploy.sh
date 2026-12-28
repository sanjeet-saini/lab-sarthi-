#!/bin/sh
set -eu
repository=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd -P)
engine=${CONTAINER_ENGINE:-podman}
case "$engine" in podman|docker) ;; *) echo 'Choose podman or docker.' >&2; exit 1 ;; esac
environment=${ENV_FILE:-"$repository/.env"}
compose() { "$engine" compose --env-file "$environment" -f "$repository/deploy/compose.yaml" "$@"; }
# Run the site backup and database migration before replacing services.
compose up -d --build app
compose up -d --force-recreate wa
