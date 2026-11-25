#!/bin/sh
# Automatikus adatbázismentés: BACKUP_INTERVAL_HOURS óránként egy tömörített, egyedi formátumú (pg_dump -Fc) mentés,
# a mentés ellenőrzése (pg_restore --list), és BACKUP_KEEP_DAYS napnál régebbi mentések törlése.
set -eu
INTERVAL=$(( ${BACKUP_INTERVAL_HOURS:-6} * 3600 ))
KEEP=${BACKUP_KEEP_DAYS:-14}
mkdir -p /backups
echo "[backup] indul: ${BACKUP_INTERVAL_HOURS:-6} óránként, megőrzés: ${KEEP} nap"
while true; do
  TS=$(date +%Y%m%d_%H%M%S)
  F="/backups/nemesis_${TS}.dump"
  if pg_dump -Fc -Z 6 -f "${F}.part" && pg_restore --list "${F}.part" > /dev/null; then
    mv "${F}.part" "$F"
    sha256sum "$F" > "$F.sha256"
    echo "[backup] kész: $F ($(du -h "$F" | cut -f1))"
  else
    echo "[backup] HIBA: a mentés sikertelen" >&2
    rm -f "${F}.part"
  fi
  find /backups -name 'nemesis_*.dump*' -mtime +"$KEEP" -delete
  sleep "$INTERVAL"
done
