#!/bin/sh
# CORE 6.0 elfogadási teszt előkészítése – CSAK fejlesztői adatbázison! (éles adatbázison tilos futtatni)
DB="${DATABASE_URL:-postgresql://postgres@localhost:5432/nemesis_dev}"
case "$DB" in *prod*) echo "Éles adatbázison nem futtatható."; exit 1;; esac
psql "$DB" -q -v ON_ERROR_STOP=1 <<'SQL'
-- a Mock Game Adapter csak teszt-fiók karakterén hathat: vevo1 a teszt-fiók
UPDATE users SET is_test = true WHERE username = 'vevo1';
-- telefonok, SIM-ek, számok, üzenetek
DELETE FROM phone_messages WHERE thread_id IN (SELECT thread_id FROM phone_thread_members WHERE number IN (SELECT number FROM phone_numbers WHERE subscriber_character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'))));
DELETE FROM phone_thread_members WHERE thread_id IN (SELECT thread_id FROM phone_thread_members WHERE number IN (SELECT number FROM phone_numbers WHERE subscriber_character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'))));
DELETE FROM phone_threads t WHERE NOT EXISTS (SELECT 1 FROM phone_thread_members m WHERE m.thread_id=t.id);
DELETE FROM phone_calls WHERE from_number IN (SELECT number FROM phone_numbers WHERE subscriber_character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605')));
DELETE FROM phone_contacts WHERE phone_id IN (SELECT p.id FROM phones p JOIN item_instances i ON i.id=p.item_instance_id JOIN containers c ON c.id=i.container_id WHERE c.ref_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605')));
DELETE FROM phone_notifications WHERE number IN (SELECT number FROM phone_numbers WHERE subscriber_character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605')));
UPDATE phone_numbers SET sim_id = NULL WHERE subscriber_character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'));
UPDATE phones SET sim_id = NULL WHERE item_instance_id IN (SELECT i.id FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.ref_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605')));
UPDATE phones SET sim_id = NULL WHERE sim_id IN (SELECT id FROM sim_cards WHERE number IN (SELECT number FROM phone_numbers WHERE subscriber_character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'))));
DELETE FROM sim_cards WHERE number IN (SELECT number FROM phone_numbers WHERE subscriber_character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605')));
DELETE FROM phone_numbers WHERE subscriber_character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'));
DELETE FROM phones WHERE item_instance_id IN (SELECT i.id FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.ref_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605')) AND i.item_code IN ('NEMESIS_N1','NEMESIS_N1_PRO','TELEFON'));
DELETE FROM item_instances WHERE item_code IN ('NEMESIS_N1','NEMESIS_N1_PRO','TELEFON','SIM_KARTYA') AND container_id IN (SELECT id FROM containers WHERE kind='CHARACTER' AND ref_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605')));
-- oktatás, kapcsolatok, ruházat
DELETE FROM course_exam_attempts WHERE enrollment_id IN (SELECT e.id FROM course_enrollments e JOIN characters c ON c.id=e.character_id WHERE c.public_id IN ('NB-10604','NB-10605'));
DELETE FROM certificates WHERE character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'));
DELETE FROM course_enrollments WHERE character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'));
DELETE FROM character_licenses WHERE type='AUTOSZERELO_KEPESITES' AND character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'));
DELETE FROM ic_relationships WHERE a_character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605')) OR b_character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'));
DELETE FROM character_outfit WHERE character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'));
-- életállapot és sérülések: tiszta kiinduló állapot (az interakciós várakozási idők is)
DELETE FROM interaction_runs WHERE character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'));
UPDATE character_injuries SET status='HEALED', healed_at=now() WHERE status<>'HEALED' AND character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'));
DELETE FROM incapacities WHERE character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'));
UPDATE character_vitals SET hunger=55, thirst=50, energy=70, fatigue=45, health=100, life_state='ALIVE', downed_at=NULL, bac=0, last_calc_at=now() WHERE character_id IN (SELECT id FROM characters WHERE public_id IN ('NB-10604','NB-10605'));
SQL
psql "$DB" -Atc "select json_object_agg(id, correct) from course_questions" > "$(dirname "$0")/answers.json"
echo "reset kész"
