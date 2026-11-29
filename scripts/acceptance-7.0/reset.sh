#!/bin/sh
# CORE 7.0 elfogadási teszt előkészítése – CSAK fejlesztői adatbázison! (éles adatbázison tilos futtatni)
DB="${DATABASE_URL:-postgresql://postgres@localhost:5432/nemesis_dev}"
case "$DB" in *prod*) echo "Éles adatbázison nem futtatható."; exit 1;; esac
psql "$DB" -q -v ON_ERROR_STOP=1 <<'SQL'
UPDATE users SET is_test = true WHERE username = 'vevo1';
-- a két teszt-karakter alvilági állapotának törlése (a főkönyvi tételek append-only módon megmaradnak)
CREATE TEMP TABLE ch AS SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605');
UPDATE crime_runs SET state='ABORTED', finished_at=now() WHERE state IN ('PLANNING','ACTIVE') AND id IN (SELECT run_id FROM crime_run_participants WHERE character_id IN (SELECT id FROM ch));
UPDATE crime_runs SET state='ABORTED', finished_at=now() WHERE state IN ('PLANNING','ACTIVE') AND location_id IN (SELECT id FROM map_locations WHERE name='Elfogadási kisbolt');
DELETE FROM crime_cooldowns WHERE ref IN (SELECT id::text FROM ch) OR scope='LOCATION';
UPDATE crime_group_members SET status='LEFT', left_at=now() WHERE character_id IN (SELECT id FROM ch) AND status='ACTIVE';
UPDATE crime_group_invites SET status='REVOKED' WHERE character_id IN (SELECT id FROM ch) AND status='PENDING';
UPDATE crime_groups SET status='DISSOLVED', dissolved_at=now(), name = name || ' ' || to_char(now(),'HH24MISS'), tag = left(tag,2) || to_char(now(),'SS') WHERE status <> 'DISSOLVED' AND name LIKE 'Elfogadási%';
UPDATE crime_evidence SET status='EXPIRED' WHERE status='UNCOLLECTED';
DELETE FROM interaction_runs WHERE character_id IN (SELECT id FROM ch) AND status='STARTED';
-- determinisztikus nyom a helyszínelési lépéshez (dev): a boltrablás minden esetben nyomot hagy
UPDATE crime_defs SET evidence='[{"kind":"UJJLENYOMAT","chance":100,"retentionH":48,"facts":["NEM","MAGASSAG","CSOPORT_JEL","SZEMELY"]}]' WHERE code='BOLTRABLAS';
SQL
echo "Alvilági tesztállapot visszaállítva."
