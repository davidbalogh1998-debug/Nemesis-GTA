-- CORE 6.1 – IC telefon: valódi magyar telefonszámmal ütköző formátum (+36 99 …) megszüntetése.
-- Új formátum: NMS-ddd-dddd – betűs előtagú, belső, NEM tárcsázható NEMESIS-azonosító (valós számmal nem téveszthető össze).
-- A meglévő számok átalakítása: '+36 99 648 6331' → 'NMS-648-6331' (az utolsó 7 számjegy egyedi volt, így az új is egyedi).

CREATE TEMP TABLE phone_map ON COMMIT DROP AS
  SELECT number AS old, 'NMS-' || substr(regexp_replace(number, '\D', '', 'g'), 5, 3) || '-' || right(regexp_replace(number, '\D', '', 'g'), 4) AS new
  FROM phone_numbers;

-- a phone_numbers(number)-re hivatkozó idegen kulcsok ideiglenes eltávolítása (definíciójuk megőrzésével), majd visszaállítása
CREATE TEMP TABLE phone_fks ON COMMIT DROP AS
  SELECT c.conrelid::regclass::text AS tbl, c.conname, pg_get_constraintdef(c.oid) AS def
  FROM pg_constraint c WHERE c.contype = 'f' AND c.confrelid = 'phone_numbers'::regclass;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT * FROM phone_fks LOOP EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname); END LOOP;
END $$;

ALTER TABLE phone_numbers DROP CONSTRAINT IF EXISTS phone_numbers_number_check;
UPDATE phone_numbers p SET number = m.new FROM phone_map m WHERE p.number = m.old;
UPDATE sim_cards x SET number = m.new FROM phone_map m WHERE x.number = m.old;
UPDATE phone_thread_members x SET number = m.new FROM phone_map m WHERE x.number = m.old;
UPDATE phone_messages x SET from_number = m.new FROM phone_map m WHERE x.from_number = m.old;
UPDATE phone_notifications x SET number = m.new FROM phone_map m WHERE x.number = m.old;
UPDATE phone_contacts x SET number = m.new FROM phone_map m WHERE x.number = m.old;
UPDATE phone_threads x SET created_by_number = m.new FROM phone_map m WHERE x.created_by_number = m.old;
UPDATE phone_calls x SET from_number = m.new FROM phone_map m WHERE x.from_number = m.old;
UPDATE phone_calls x SET to_number = m.new FROM phone_map m WHERE x.to_number = m.old;
UPDATE taxi_requests x SET from_number = m.new FROM phone_map m WHERE x.from_number = m.old;
-- közvetlen beszélgetés kulcsa: a két szám rendezve, '|'-lal elválasztva → újraképezve az új számokból
UPDATE phone_threads t SET direct_key = (
  SELECT string_agg(COALESCE(m.new, part), '|' ORDER BY COALESCE(m.new, part) COLLATE "C") FROM unnest(string_to_array(t.direct_key, '|')) AS part LEFT JOIN phone_map m ON m.old = part)
  WHERE t.direct_key IS NOT NULL;
-- a SIM-kártya tárgy metaadata
UPDATE item_instances i SET metadata = jsonb_set(i.metadata, '{number}', to_jsonb(m.new)) FROM phone_map m WHERE i.item_code = 'SIM_KARTYA' AND i.metadata->>'number' = m.old;

ALTER TABLE phone_numbers ADD CONSTRAINT phone_numbers_number_check CHECK (number ~ '^NMS-\d{3}-\d{4}$');
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT * FROM phone_fks LOOP EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', r.tbl, r.conname, r.def); END LOOP;
END $$;
