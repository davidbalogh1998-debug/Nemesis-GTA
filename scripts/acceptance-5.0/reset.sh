#!/bin/sh
# Elfogadási teszt előkészítése a dev adatbázison (csak dev!)
psql "${DATABASE_URL:-postgresql://postgres@localhost:5432/nemesis_dev}" -q <<'SQL'
DELETE FROM friendships WHERE requester_id IN (SELECT id FROM users WHERE username IN ('vevo1','vevo2')) OR addressee_id IN (SELECT id FROM users WHERE username IN ('vevo1','vevo2'));
DELETE FROM exam_attempts WHERE application_id IN (SELECT a.id FROM whitelist_applications a JOIN users u ON u.id=a.user_id WHERE u.username='jatekos1');
DELETE FROM interview_slots;
DELETE FROM interviews WHERE application_id IN (SELECT a.id FROM whitelist_applications a JOIN users u ON u.id=a.user_id WHERE u.username='jatekos1');
DELETE FROM whitelist_applications WHERE user_id=(SELECT id FROM users WHERE username='jatekos1');
SQL
psql "${DATABASE_URL:-postgresql://postgres@localhost:5432/nemesis_dev}" -qc "UPDATE tickets SET status='CLOSED', closed_at=now() WHERE status<>'CLOSED' AND user_id IN (SELECT id FROM users WHERE username='vevo1');" 2>&1 | grep -v '^$'
# vizsgakulcs a teszt "szabályt ismerő" jelentkezőjének (csak dev adatbázisból, nem kerül a repóba)
psql "${DATABASE_URL:-postgresql://postgres@localhost:5432/nemesis_dev}" -Atc "select json_agg(json_build_object('q',question,'a',options->>correct)) from exam_questions where active" > "$(dirname "$0")/answers.json"
