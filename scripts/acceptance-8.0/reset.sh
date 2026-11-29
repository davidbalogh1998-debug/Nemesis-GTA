#!/bin/sh
# CORE 8.0 böngészős elfogadási teszt előkészítése – CSAK fejlesztői adatbázison!
DB="${DATABASE_URL:-postgresql://postgres@localhost:5432/nemesis_dev}"
case "$DB" in *prod*) echo "Éles adatbázison nem futtatható."; exit 1;; esac
psql "$DB" -q -v ON_ERROR_STOP=1 <<'SQL'
UPDATE users SET is_test = true WHERE username = 'vevo1';
CREATE TEMP TABLE ch AS SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605');
-- korábbi tesztállapot: nyitott intézkedések, egységek, eszközök lezárása (a napló megmarad)
UPDATE police_actions SET state='LEZARVA', closed_at=now() WHERE (subject_character_id IN (SELECT id FROM ch) OR officer_character_id IN (SELECT id FROM ch)) AND closed_at IS NULL;
UPDATE police_equipment_checkouts SET returned_at=now(), return_reason='Elfogadási teszt előkészítése' WHERE character_id IN (SELECT id FROM ch) AND returned_at IS NULL;
UPDATE dispatch_unit_members SET left_at=now() WHERE character_id IN (SELECT id FROM ch) AND left_at IS NULL;
UPDATE traffic_stops SET closed_at=now() WHERE officer_character_id IN (SELECT id FROM ch) AND closed_at IS NULL;
UPDATE police_discipline SET status='ANNULLED' WHERE character_id IN (SELECT id FROM ch) AND status='ACTIVE';
INSERT INTO police_training_records(public_id, character_id, training_code, status, score, passed_at)
  SELECT 'RKP-ACC80-' || t.code, (SELECT id FROM characters WHERE public_id='NB-10605'), t.code, 'PASSED', 100, now() FROM police_trainings t WHERE t.code IN ('ALAPKEPZES','SZOLG_JARMU','VEZETOI')
  ON CONFLICT DO NOTHING;
INSERT INTO vehicles(plate, vin, registration_no, model_code, owner_institution_id, insured_until)
  SELECT 'RR-901', 'RNDACC80SVC000001', 'FORG-RR-901', 'PANNON_CITY', id, now() + interval '1 year' FROM institutions WHERE code='RENDORSEG' ON CONFLICT DO NOTHING;
UPDATE sdk_modules SET status='ACTIVE' WHERE id LIKE 'police.%';
SQL
echo "CORE 8.0 rendőrségi tesztállapot előkészítve."
