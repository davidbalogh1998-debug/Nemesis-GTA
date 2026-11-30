#!/bin/sh
# CORE 9.0 böngészős elfogadási teszt előkészítése – CSAK fejlesztői adatbázison!
DB="${DATABASE_URL:-postgresql://postgres@localhost:5432/nemesis_dev}"
case "$DB" in *prod*) echo "Éles adatbázison nem futtatható."; exit 1;; esac
psql "$DB" -q -v ON_ERROR_STOP=1 <<'SQL'
UPDATE users SET is_test = true WHERE username IN ('vevo1');
UPDATE sdk_modules SET status='ACTIVE' WHERE id LIKE 'wf.%';
UPDATE wf_professions SET active = true, daily_task_cap = GREATEST(daily_task_cap, 40) WHERE code = 'TAXIS';
-- korábbi futás nyitott műszakjai / fuvarjai lezárva (a napló megmarad)
UPDATE work_shifts s SET status = 'ENDED', ended_at = now() FROM employment_contracts e JOIN characters c ON c.id = e.character_id
  WHERE e.id = s.contract_id AND c.public_id IN ('NB-10604','NB-10605') AND s.ended_at IS NULL;
UPDATE taxi_rides SET status = 'CANCELLED' WHERE status IN ('REQUESTED','ASSIGNED','PICKED_UP') AND customer_character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'));
UPDATE wf_tasks SET state = 'CANCELLED' WHERE state NOT IN ('VERIFIED','FAILED','CANCELLED','EXPIRED') AND (assignee_character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605')) OR customer_character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605')));
SQL
echo "CORE 9.0 tesztállapot előkészítve."
