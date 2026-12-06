-- CORE 12.0 / 11.1 – márkacsere (VOLTERA → ZENGŐ, IKARON → VÁRKONY) és a fejlesztői pénzkibocsátás elkülönítése
-- A járműtípusok kódja, a járművek, a tulajdonjog és a szerződések NEM változnak – csak a márkakód és a megjelenített név.
INSERT INTO vehicle_brands (code, name, segment, tier, colors, tagline, description, dealer_look, logo_asset, trademark_status, trademark_note) SELECT 'ZENGO', 'Zengő', segment, tier, '["#00A88F", "#0E2A2F", "#E8FFF9"]'::jsonb, 'Csendben, messzire', 'Elektromos és hibrid személyautók. A villámot és levelet egyesítő jel a tiszta energiára utal.', 'Zengő Stúdió – világos, zöld növényfal, töltőoszlop-bemutató, tesztvezetés-foglalás', 'HU-BRAND-ZENGO', 'MUNKANEV_NEM_ELLENORZOTT', 'CORE 11.1: a VOLTERA helyett. Webes előkeresés (2026-12-06): járműipari ütközést nem találtunk. Végleges, nyilvános használat előtt jogi védjegykutatás szükséges.' FROM vehicle_brands WHERE code = 'VOLTERA';
UPDATE vehicle_models SET brand_code = 'ZENGO', make = 'Zengő', hu_name = replace(hu_name, 'Voltera', 'Zengő'), legacy_make = COALESCE(legacy_make, make), updated_at = now() WHERE brand_code = 'VOLTERA';
UPDATE vehicle_brands SET active = false, trademark_status = 'UTKOZES_GYANU', trademark_note = 'Visszavonva (CORE 11.1): helyette ZENGO. ' || COALESCE(trademark_note, ''), updated_at = now() WHERE code = 'VOLTERA';
UPDATE asset_registry SET enabled = false, status_flags = array_append(array_remove(status_flags, 'SOURCE_READY'), 'CONCEPT_ONLY'), last_check = '{"retired": true}'::jsonb, updated_at = now() WHERE id = 'HU-BRAND-VOLTERA';
INSERT INTO vehicle_brands (code, name, segment, tier, colors, tagline, description, dealer_look, logo_asset, trademark_status, trademark_note) SELECT 'VARKONY', 'Várkony', segment, tier, '["#0057B8", "#FFFFFF", "#7FB3E6"]'::jsonb, 'Együtt utazunk', 'Városi és helyközi autóbuszok. A szárnyas kör a közösségi közlekedés szabadságát jelképezi.', 'Várkony Flottacentrum – önkormányzati és céges flottaértékesítés, buszbemutató', 'HU-BRAND-VARKONY', 'MUNKANEV_NEM_ELLENORZOTT', 'CORE 11.1: a IKARON helyett. Webes előkeresés (2026-12-06): járműipari ütközést nem találtunk. Végleges, nyilvános használat előtt jogi védjegykutatás szükséges.' FROM vehicle_brands WHERE code = 'IKARON';
UPDATE vehicle_models SET brand_code = 'VARKONY', make = 'Várkony', hu_name = replace(hu_name, 'Ikaron', 'Várkony'), legacy_make = COALESCE(legacy_make, make), updated_at = now() WHERE brand_code = 'IKARON';
UPDATE vehicle_brands SET active = false, trademark_status = 'UTKOZES_GYANU', trademark_note = 'Visszavonva (CORE 11.1): helyette VARKONY. ' || COALESCE(trademark_note, ''), updated_at = now() WHERE code = 'IKARON';
UPDATE asset_registry SET enabled = false, status_flags = array_append(array_remove(status_flags, 'SOURCE_READY'), 'CONCEPT_ONLY'), last_check = '{"retired": true}'::jsonb, updated_at = now() WHERE id = 'HU-BRAND-IKARON';

-- Fejlesztői kibocsátás jelölése: a főkönyv csak hozzáfűzhető, ezért külön táblában jelöljük, mely tételek CSAK fejlesztői/teszt környezetben keletkezhettek.
-- Éles módban az API nem indul el, ha ilyen jelölt tétel van az adatbázisban (fejlesztői mentés visszatöltése elleni védelem).
CREATE TABLE dev_only_entries (
  entry_id uuid PRIMARY KEY REFERENCES journal_entries(id),
  environment text NOT NULL CHECK (environment IN ('development','test')),
  note text NOT NULL,
  marked_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION dev_only_entries_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'DEV_MARK_IMMUTABLE: a fejlesztői jelölés nem törölhető és nem módosítható'; END $$;
CREATE TRIGGER dev_only_entries_guard BEFORE UPDATE OR DELETE ON dev_only_entries FOR EACH ROW EXECUTE FUNCTION dev_only_entries_no_delete();
CREATE TRIGGER dev_only_entries_no_truncate BEFORE TRUNCATE ON dev_only_entries EXECUTE FUNCTION dev_only_entries_no_delete();
-- visszamenőleges jelölés: minden eddigi kibocsátás fejlesztői környezetben történt (éles adatbázis még nem létezik)
INSERT INTO dev_only_entries (entry_id, environment, note)
  SELECT id, 'development', 'CORE 11.1 visszamenőleges jelölés: a CORE 12.0 előtti kibocsátások fejlesztői/teszt adatbázisban történtek' FROM journal_entries WHERE type = 'MINT'
  ON CONFLICT DO NOTHING;
