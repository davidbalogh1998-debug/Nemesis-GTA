-- CORE 8.1 – korrekciós migráció a 0026 korai (a45b906 commit) változatához.
-- A korai 0026 a három szolgálati hivatkozást bigint típussal hozta létre; a duty_sessions.id uuid, ezért ezekbe a
-- táblákba a korai változat alatt sor nem kerülhetett (minden beszúrás típushibával elbukott) – adatvesztés nincs.
-- Idempotens: csak bigint esetén alakít át; a javított 0026-tal létrehozott adatbázison semmit nem változtat.
CREATE TABLE IF NOT EXISTS schema_migration_compat (
  id bigserial PRIMARY KEY,
  name text NOT NULL,
  old_checksum text NOT NULL,
  new_checksum text NOT NULL,
  note text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['police_equipment_checkouts', 'dispatch_unit_members', 'police_shift_reports'] LOOP
    IF (SELECT data_type FROM information_schema.columns WHERE table_name = t AND column_name = 'duty_session_id') = 'bigint' THEN
      EXECUTE format('ALTER TABLE %I ALTER COLUMN duty_session_id TYPE uuid USING NULL', t);
      RAISE NOTICE '0029: %.duty_session_id bigint -> uuid', t;
    END IF;
  END LOOP;
END $$;
-- a 8.0 fejlesztése közben a nemesis_dev adatbázison kézzel végzett igazítás dokumentálása (csak ott, ahol a jelölő megvan)
INSERT INTO schema_migration_compat(name, old_checksum, new_checksum, note)
SELECT '0026_core80.sql', '895bab9d080c1377a44134d6969f9bcfc95a33f77bd14515e2e2790c596d763c', checksum,
       'Történeti bejegyzés: ezen az adatbázison a 8.0 fejlesztése közben a duty_session_id oszlopokat kézi ALTER, a checksumot kézi UPDATE igazította (a 0029 bevezetése előtt).'
FROM schema_migrations WHERE name = '0026_core80.sql' AND current_database() = 'nemesis_dev'
  AND NOT EXISTS (SELECT 1 FROM schema_migration_compat WHERE name = '0026_core80.sql');
