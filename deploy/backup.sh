#!/bin/sh
set -eu
umask 077

# Each published directory is one complete database, roles and data backup.
requested=${BACKUP_DIR:-/backups}
mkdir -p -- "$requested"
directory=$(CDPATH='' cd -- "$requested" && pwd -P)
if [ "$directory" = / ]; then printf '%s\n' 'Choose a dedicated backup directory.' >&2; exit 1; fi
stamp=$(date -u +%Y%m%dT%H%M%SZ)
temporary=$(mktemp -d "$directory/.labsarthi-$stamp-XXXXXX")
trap 'if [ -n "$temporary" ]; then rm -f -- "$temporary/database.dump" "$temporary/roles.sql" "$temporary/data.tar.gz" "$temporary/.complete"; rmdir -- "$temporary"; fi' EXIT HUP INT TERM
pg_dump --format=custom --file="$temporary/database.dump"
pg_restore --list "$temporary/database.dump" >/dev/null
pg_dumpall --roles-only > "$temporary/roles.sql"
tar -czf "$temporary/data.tar.gz" -C "${DATA_DIR:-/data}" .
tar -tzf "$temporary/data.tar.gz" >/dev/null
printf '%s\n' 'Lab Sarthi backup v1' > "$temporary/.complete"
final="$directory/labsarthi-$stamp-${temporary##*-}"
if [ -e "$final" ]; then printf '%s\n' 'The backup filename is already present.' >&2; exit 1; fi
mv -- "$temporary" "$final"
temporary=''
# Retain fourteen completed copies, even when backups run more than once a day.
# Remove only known files from marked sets. Unrelated files are preserved.
find "$directory" -mindepth 1 -maxdepth 1 -type d -name 'labsarthi-*' -printf '%T@ %f\n' |
  sort -rn | cut -d ' ' -f 2- |
  (
    copies=0
    while IFS= read -r name; do
      saved="$directory/$name"
      if [ ! -f "$saved/.complete" ] || ! grep -qx 'Lab Sarthi backup v1' "$saved/.complete"; then continue; fi
      copies=$((copies + 1))
      if [ "$copies" -gt 14 ]; then
        rm -f -- "$saved/database.dump" "$saved/roles.sql" "$saved/data.tar.gz" "$saved/.complete"
        rmdir -- "$saved"
      fi
    done
  )
printf '%s\n' 'Database, roles and data backup completed and verified.'
