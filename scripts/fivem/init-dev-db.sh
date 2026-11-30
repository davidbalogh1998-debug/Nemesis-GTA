#!/usr/bin/env bash
# NEMESIS CORE 9.5 – KÜLÖN FiveM-tesztadatbázis létrehozása.
# A FiveM fejlesztői szerver SOHA nem kapcsolódhat a fő / éles adatbázishoz: ez a szkript egy új, üres adatbázist hoz létre,
# lefuttatja a migrációkat, megjelöli FiveM-tesztadatbázisként (fivem_dev_db) és létrehozza a tulajdonosi fiókot.
# Használat:  OWNER_EMAIL=te@pelda.hu OWNER_PASSWORD='ErősJelszó123' bash scripts/fivem/init-dev-db.sh [adatbázisnév]
set -euo pipefail
DB="${1:-nemesis_fivem}"
ADMIN="${PG_ADMIN_URL:-postgresql://postgres@localhost:5432/postgres}"
case "$DB" in *fivem*) ;; *) echo "[NEMESIS] Biztonsági okból az adatbázis nevének tartalmaznia kell: fivem (pl. nemesis_fivem)."; exit 1;; esac
[[ "$DB" =~ ^[a-z0-9_]+$ ]] || { echo "[NEMESIS] Érvénytelen adatbázisnév."; exit 1; }
: "${OWNER_EMAIL:?Add meg az OWNER_EMAIL környezeti változót}"; : "${OWNER_PASSWORD:?Add meg az OWNER_PASSWORD környezeti változót}"
URL="${ADMIN%/*}/$DB"
cd "$(dirname "$0")/../../apps/api"
[ -f dist/main.js ] || npm run build
if psql "$ADMIN" -Atc "SELECT 1 FROM pg_database WHERE datname='$DB'" | grep -q 1; then
  echo "[NEMESIS] A(z) $DB adatbázis már létezik – csak migráció és jelölés."
else
  psql "$ADMIN" -c "CREATE DATABASE $DB" >/dev/null && echo "[NEMESIS] Létrehozva: $DB"
fi
DATABASE_URL="$URL" node dist/db/migrate-cli.js
psql "$URL" -c "INSERT INTO fivem_dev_db(id, marker, note) VALUES (1, 'NEMESIS-FIVEM-DEV', 'init-dev-db.sh $(date -Iseconds)') ON CONFLICT (id) DO NOTHING" >/dev/null
DATABASE_URL="$URL" OWNER_EMAIL="$OWNER_EMAIL" OWNER_PASSWORD="$OWNER_PASSWORD" node dist/db/seed.js --dev
cat <<EOT

[NEMESIS] Kész. A FiveM-tesztadatbázis: $URL
Indítsd az API-t ERRE az adatbázisra, FiveM-előnézettel:
  cd apps/api && DATABASE_URL=$URL REDIS_URL=redis://localhost:6379/9 FIVEM_PREVIEW=on SCHEDULER=on node dist/main.js
(Külön Redis-adatbázis is ajánlott, pl. /9.) Ezután: node scripts/fivem/seed-dev.js
EOT
