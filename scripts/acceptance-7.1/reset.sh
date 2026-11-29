#!/bin/sh
# CORE 7.1 böngészős elfogadási teszt előkészítése – CSAK fejlesztői adatbázison!
DB="${DATABASE_URL:-postgresql://postgres@localhost:5432/nemesis_dev}"
case "$DB" in *prod*) echo "Éles adatbázison nem futtatható."; exit 1;; esac
psql "$DB" -q -v ON_ERROR_STOP=1 <<'SQL'
UPDATE users SET is_test = true WHERE username = 'vevo1';
CREATE TEMP TABLE ch AS SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605');
-- korábbi tesztfogvatartás lezárása (a szabadulás a rendes úton is a tárgyakat visszaadná; itt csak a tesztállapot tisztul)
UPDATE inmates SET last_tick_at = now() - interval '10000 minutes' WHERE character_id IN (SELECT id FROM ch) AND status = 'IN_CUSTODY';
DELETE FROM interaction_runs WHERE character_id IN (SELECT id FROM ch) AND status='STARTED';
UPDATE sdk_modules SET status='ACTIVE' WHERE id IN ('prison.life','crime.racing');
SQL
echo "Börtönélet tesztállapot előkészítve."
