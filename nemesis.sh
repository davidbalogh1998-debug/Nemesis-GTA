#!/usr/bin/env bash
# NEMESIS üzemeltetési segédszkript
# Használat: ./nemesis.sh <dev|prod> <parancs> [paraméter]
#   up | down | logs | ps | migrate | seed | verify | backup | restore <fájl> | psql | build
set -euo pipefail
cd "$(dirname "$0")"
ENVN="${1:-}"; CMD="${2:-}"; ARG="${3:-}"
case "$ENVN" in
  dev)  EF=.env.dev;  OV=docker-compose.dev.yml ;;
  prod) EF=.env.prod; OV=docker-compose.prod.yml
        [ -f .env.prod ] || { echo "Hiányzik a .env.prod – másold a .env.prod.example fájlt és töltsd ki."; exit 1; } ;;
  *) sed -n '2,5p' "$0"; exit 1 ;;
esac
set -a; . "./$EF"; set +a
DC="docker compose --env-file $EF -f docker-compose.yml -f $OV"
case "$CMD" in
  up)      $DC up -d --build
           if [ "$ENVN" = dev ]; then $DC exec api node dist/db/seed.js --dev; else $DC exec api node dist/db/seed.js; fi
           $DC ps ;;
  down)    $DC down ;;
  build)   $DC build ;;
  logs)    $DC logs -f --tail=200 ${ARG:-} ;;
  ps)      $DC ps ;;
  migrate) $DC exec api node dist/db/migrate-cli.js ;;
  seed)    if [ "$ENVN" = dev ]; then $DC exec api node dist/db/seed.js --dev; else $DC exec api node dist/db/seed.js; fi ;;
  verify)  $DC exec api node dist/db/verify-cli.js ;;
  psql)    shift 2   # minden további paraméter a psql-é (pl. -c "SELECT …"); nem interaktív hívásnál -T
           if [ $# -gt 0 ]; then $DC exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"; else $DC exec postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"; fi ;;
  backup)  TS=$(date +%Y%m%d_%H%M%S); mkdir -p "$BACKUP_DIR"
           $DC exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -Z 6 > "$BACKUP_DIR/nemesis_${TS}_manual.dump"
           echo "Mentés kész: $BACKUP_DIR/nemesis_${TS}_manual.dump" ;;
  restore) [ -f "$ARG" ] || { echo "Add meg a mentés fájlját: ./nemesis.sh $ENVN restore backups/…/nemesis_….dump"; exit 1; }
           read -r -p "A(z) $POSTGRES_DB adatbázis tartalma FELÜLÍRÓDIK ezzel: $ARG. Biztos? (igen/nem) " a; [ "$a" = igen ] || exit 1
           $DC exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc > "$BACKUP_DIR/pre_restore_$(date +%Y%m%d_%H%M%S).dump"
           $DC stop api
           $DC exec -T postgres psql -U "$POSTGRES_USER" -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$POSTGRES_DB' AND pid<>pg_backend_pid();" >/dev/null
           $DC exec -T postgres dropdb -U "$POSTGRES_USER" "$POSTGRES_DB"
           $DC exec -T postgres createdb -U "$POSTGRES_USER" "$POSTGRES_DB"
           $DC exec -T postgres pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error < "$ARG"
           $DC start api; sleep 5; $DC exec api node dist/db/verify-cli.js
           echo "Visszaállítás kész (a felülírt állapotról biztonsági mentés készült)." ;;
  *) sed -n '2,5p' "$0"; exit 1 ;;
esac
