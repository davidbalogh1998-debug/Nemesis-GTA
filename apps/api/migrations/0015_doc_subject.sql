-- CORE 6.0 javítás: egy karakternek több, különböző TÁRGYÚ azonos típusú okmánya lehet (pl. autószerelő ÉS targoncás szakmai bizonyítvány).
-- A korábbi egyediség (karakter + típus + jármű) a 2. szakmai bizonyítványnál kényszer-hibát okozott.
ALTER TABLE documents ADD COLUMN IF NOT EXISTS subject_ref text;
UPDATE documents SET subject_ref = data->>'courseCode' WHERE type_code = 'SZAKMAI_BIZONYITVANY' AND subject_ref IS NULL;
DROP INDEX IF EXISTS documents_one_valid;
CREATE UNIQUE INDEX documents_one_valid ON documents(character_id, type_code, coalesce(vehicle_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(subject_ref, ''))
  WHERE status IN ('VALID','SUSPENDED');
