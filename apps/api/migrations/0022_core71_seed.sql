-- CORE 7.1 katalógusadatok (fiktív)
INSERT INTO sdk_modules(id, name, version, dependencies, config_schema, config, status, builtin) VALUES
 ('crime.organizations', 'Bűnszervezetek (Organized Crime)', '7.1.0-dev', '{"crime.groups":"^7.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
 ('crime.burglary', 'Betörés', '7.1.0-dev', '{"crime.core":"^7.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
 ('prison.life', 'Börtönélet (Prison Life)', '7.1.0-dev', '{"core.sdk":"^6.0.0-dev","life.vitals":"^6.0.0-dev","life.skills":"^6.0.0-dev","life.interactions":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE', true)
ON CONFLICT (id) DO NOTHING;
-- a betörési típusok a saját modulhoz kerülnek (a rablás modul kikapcsolása nem érinti őket)
UPDATE crime_defs SET module_id = 'crime.burglary' WHERE category = 'BURGLARY';

INSERT INTO interaction_defs(code, name, type, module_id, duration_ms, cooldown_s, interruptible, required_perm, required_item, required_state, config, active) VALUES
 ('BORTON_ETKEZES', 'Étkezés a börtönben', 'BORTON', 'prison.life', 60000, 0, true, NULL, NULL, '{"alive": true}', '{}', true),
 ('BORTON_PIHENES', 'Pihenés a zárkában', 'BORTON', 'prison.life', 300000, 0, true, NULL, NULL, '{"alive": true}', '{}', true),
 ('BORTON_EDZES', 'Edzés a börtönudvaron', 'BORTON', 'prison.life', 300000, 0, true, NULL, NULL, '{"alive": true, "notIncapacitated": true}', '{}', true),
 ('BORTON_MUNKA', 'Börtönmunka (műszak)', 'BORTON', 'prison.life', 1800000, 0, true, NULL, NULL, '{"alive": true, "notIncapacitated": true}', '{"minutes": 30}', true),
 ('BORTON_PROGRAM', 'Rehabilitációs / oktatási foglalkozás', 'BORTON', 'prison.life', 900000, 0, true, NULL, NULL, '{"alive": true}', '{}', true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO prison_jobs(code, name, description, credit_bonus_pct, wage_per_hour, skill, skill_xp_per_session, min_conduct, fatigue_per_session) VALUES
 ('KONYHA', 'Konyhai kisegítő', 'Ételosztás és mosogatás a börtönkonyhán.', 0, 600, 'FOZES', 15, 30, 5),
 ('MOSODA', 'Mosodai dolgozó', 'Ágyneműk és egyenruhák mosása, hajtogatása.', 0, 500, NULL, 0, 20, 4),
 ('KARBANTARTAS', 'Karbantartó', 'Kisebb javítások az épületben, őri felügyelettel.', 10, 800, 'EPITOIPAR', 20, 50, 6),
 ('KONYVTAR', 'Könyvtáros', 'A börtönkönyvtár rendben tartása, kölcsönzés.', 5, 450, 'KOMMUNIKACIO', 10, 60, 2),
 ('MUHELY', 'Asztalosműhely', 'Egyszerű bútorelemek készítése a műhelyben.', 15, 900, 'EPITOIPAR', 25, 70, 7)
ON CONFLICT (code) DO NOTHING;

INSERT INTO prison_routine(code, name, start_hour, end_hour, activities, position) VALUES
 ('EBRESZTO', 'Ébresztő és reggeli', 6, 8, ARRAY['ETKEZES'], 1),
 ('DELELOTT', 'Délelőtti munka és foglalkozások', 8, 12, ARRAY['MUNKA','PROGRAM'], 2),
 ('EBED', 'Ebéd', 12, 13, ARRAY['ETKEZES'], 3),
 ('DELUTAN', 'Délutáni munka, udvari edzés', 13, 17, ARRAY['MUNKA','EDZES','PROGRAM'], 4),
 ('VACSORA', 'Vacsora', 17, 18, ARRAY['ETKEZES'], 5),
 ('SZABADIDO', 'Szabadidő, látogatás, edzés', 18, 21, ARRAY['EDZES','LATOGATAS','BOLT','PIHENES'], 6),
 ('TAKARODO', 'Takarodó (pihenés)', 21, 24, ARRAY['PIHENES'], 7),
 ('EJSZAKA', 'Éjszakai pihenés', 0, 6, ARRAY['PIHENES'], 0)
ON CONFLICT (code) DO NOTHING;

INSERT INTO prison_shop_items(item_code, price, daily_limit) VALUES
 ('VIZ', 250, 5), ('KAVE', 400, 3), ('KENYER', 350, 3), ('ALMA', 300, 3), ('UDITO', 450, 2), ('SZENDVICS', 900, 2), ('LAZCSILLAPITO', 1200, 1)
ON CONFLICT (item_code) DO NOTHING;

INSERT INTO prison_programs(code, name, description, kind, sessions_required, credit_minutes, skill, skill_xp_per_session, conduct_bonus) VALUES
 ('KONFLIKTUSKEZELES', 'Konfliktuskezelési tréning', 'Csoportos foglalkozás: kommunikáció, önkontroll, egymás meghallgatása (fiktív program).', 'REHAB', 5, 120, 'KOMMUNIKACIO', 10, 5),
 ('ALAPKEPZES', 'Felzárkóztató oktatás', 'Alapismeretek, olvasás, számolás, ügyintézés.', 'OKTATAS', 6, 90, NULL, 0, 3),
 ('SZAKMATANULAS', 'Szakmatanulás – asztalos', 'Gyakorlati alapismeretek a műhelyben, vizsgával zárul.', 'SZAKMA', 8, 180, 'EPITOIPAR', 30, 4),
 ('PENZUGYI_ISMERETEK', 'Pénzügyi alapismeretek', 'Költségvetés, bankszámla, munkaszerződés – felkészülés a szabadulásra.', 'OKTATAS', 4, 60, 'VALLALKOZAS', 10, 2)
ON CONFLICT (code) DO NOTHING;
UPDATE crime_defs SET module_id = 'crime.organizations' WHERE code = 'KAPCSOLATTARTAS';
