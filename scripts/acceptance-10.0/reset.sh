#!/bin/sh
# CORE 10.0 böngészős elfogadási teszt előkészítése – CSAK fejlesztői adatbázison!
DB="${DATABASE_URL:-postgresql://postgres@localhost:5432/nemesis_dev}"
case "$DB" in *prod*) echo "Éles adatbázison nem futtatható."; exit 1;; esac
psql "$DB" -q -v ON_ERROR_STOP=1 <<'SQL'
UPDATE users SET is_test = true WHERE username IN ('vevo1');
SQL
echo "CORE 10.0 tesztállapot előkészítve (vevo1 = teszt-fiók, csak így fogadja a Mock adapter eseményeit)."
