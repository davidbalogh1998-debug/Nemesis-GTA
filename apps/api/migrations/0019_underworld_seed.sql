-- CORE 7.0 – NEMESIS UNDERWORLD katalógusadatok.
-- Minden tárgy, recept és küldetés FIKTÍV, absztrakt játékelem: nincs benne valós előállítási, behatolási, csempészési vagy
-- elrejtési módszer. A minijátékok általános fejtörők (kódfejtés, sorbarendezés, időzítés).

-- ===================== SDK-modulok =====================
INSERT INTO sdk_modules(id, name, version, dependencies, config_schema, config, status, builtin) VALUES
 ('crime.core', 'Crime Engine (bűnözési keretrendszer)', '7.0.0-dev', '{"core.sdk":"^6.0.0-dev","life.interactions":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
 ('crime.groups', 'Bandák és bűnszervezetek', '7.0.0-dev', '{"crime.core":"^7.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
 ('crime.territory', 'Területek és befolyás', '7.0.0-dev', '{"crime.groups":"^7.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
 ('crime.robbery', 'Rablás és betörés', '7.0.0-dev', '{"crime.core":"^7.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
 ('crime.heist', 'Heist Engine (többjátékos rablásesemények)', '7.0.0-dev', '{"crime.core":"^7.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
 ('crime.vehicle', 'Járműbűnözés', '7.0.0-dev', '{"crime.core":"^7.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
 ('crime.blackmarket', 'Feketepiac', '7.0.0-dev', '{"crime.core":"^7.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
 ('crime.contraband', 'Csempészáru (absztrakt termelés)', '7.0.0-dev', '{"crime.groups":"^7.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
 ('crime.economy', 'Illegális RP-gazdaság', '7.0.0-dev', '{"crime.core":"^7.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
 ('crime.racing', 'Utcai versenyek', '7.0.0-dev', '{"crime.core":"^7.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
 ('crime.evidence', 'Evidence Engine (bizonyítékok)', '7.0.0-dev', '{"crime.core":"^7.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
 ('crime.reputation', 'Bizalmas bűnözői hírnév', '7.0.0-dev', '{"crime.core":"^7.0.0-dev","life.reputation":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE', true)
ON CONFLICT (id) DO NOTHING;
UPDATE sdk_modules SET name = 'Bűnözés (CORE 7.0 – a crime.* modulokban megvalósítva)', version = '7.0.0-dev', dependencies = '{"crime.core":"^7.0.0-dev"}', status = 'ACTIVE', updated_at = now() WHERE id = 'game.crime';

-- ===================== fiktív tárgyak =====================
INSERT INTO item_catalog(code, name, category, weight_g, stackable, max_stack, base_price, sold_in_shops, active, storage_class, unit) VALUES
 ('LOPOTT_EKSZER', 'Lopott ékszer (játékbeli)', 'Értéktárgy', 120, true, 50, 0, false, true, 'SZARAZ', 'db'),
 ('LOPOTT_ELEKTRONIKA', 'Lopott elektronika (játékbeli)', 'Elektronika', 1500, true, 20, 0, false, true, 'SZARAZ', 'db'),
 ('JELOLT_ARANYRUD', 'Jelölt aranyrúd (fiktív)', 'Értéktárgy', 1000, true, 20, 0, false, true, 'SZARAZ', 'db'),
 ('ZSETONCSOMAG', 'Kaszinózseton-csomag (fiktív)', 'Értéktárgy', 400, true, 20, 0, false, true, 'SZARAZ', 'db'),
 ('ERTEKKAZETTA', 'Lepecsételt értékkazetta (fiktív)', 'Értéktárgy', 3000, true, 10, 0, false, true, 'SZARAZ', 'db'),
 ('ALVILAGI_SZERSZAMKESZLET', 'Alvilági szerszámkészlet (játékbeli)', 'Eszköz', 2500, false, 1, 0, false, true, 'SZARAZ', 'db'),
 ('TECHNIKUSI_KESZLET', 'Technikusi készlet (játékbeli)', 'Eszköz', 1800, false, 1, 0, false, true, 'SZARAZ', 'db'),
 ('MASZK', 'Arcot takaró maszk', 'Ruházat', 150, true, 10, 0, false, true, 'SZARAZ', 'db'),
 ('TITKOSITOTT_TELEFON', 'Eldobható telefon (játékbeli)', 'Elektronika', 180, true, 10, 0, false, true, 'SZARAZ', 'db'),
 ('SZURKE_KOMPONENS', 'Szürke komponens (fiktív alapanyag)', 'Nyersanyag', 500, true, 100, 0, false, true, 'SZARAZ', 'db'),
 ('KEK_KOMPONENS', 'Kék komponens (fiktív alapanyag)', 'Nyersanyag', 500, true, 100, 0, false, true, 'SZARAZ', 'db'),
 ('CSEMPESZARU', 'Csempészáru-csomag (fiktív)', 'Egyéb', 2000, true, 50, 0, false, true, 'SZARAZ', 'db'),
 ('HAMIS_LUXUSORA', 'Hamisított luxusóra (fiktív)', 'Értéktárgy', 200, true, 50, 0, false, true, 'SZARAZ', 'db'),
 ('FEKETEPIACI_ELEKTRONIKA', 'Feketepiaci elektronika (fiktív)', 'Elektronika', 900, true, 30, 0, false, true, 'SZARAZ', 'db')
ON CONFLICT (code) DO NOTHING;

-- ===================== interakciók (Interaction Engine) =====================
ALTER TABLE interaction_defs DROP CONSTRAINT interaction_defs_type_check;
ALTER TABLE interaction_defs ADD CONSTRAINT interaction_defs_type_check CHECK (type IN ('TARGY_HASZNALAT','TARGY_FELVETEL','TARGY_ATADAS','ETKEZES','IVAS','PIHENES','AJTO',
  'JARMU','VASARLAS','MUNKAVEGZES','SZOLGALTATAS','KARAKTER','BUNOZES','RENDOR'));
INSERT INTO interaction_defs(code, name, type, module_id, duration_ms, cooldown_s, interruptible, required_perm, required_item, required_state, config, active) VALUES
 ('BUNOZES_LEPES', 'Bűnözési esemény lépése', 'BUNOZES', 'crime.core', 5000, 0, true, NULL, NULL, '{"alive": true, "notIncapacitated": true}', '{}', true),
 ('HELYSZINELES', 'Helyszínelés (bizonyítékkeresés)', 'RENDOR', 'crime.evidence', 20000, 60, true, 'ic:police.evidence', NULL, '{"alive": true}', '{}', true),
 ('LABORVIZSGALAT', 'Bizonyíték laborvizsgálata', 'RENDOR', 'crime.evidence', 30000, 0, false, 'ic:police.evidence', NULL, '{"alive": true}', '{}', true)
ON CONFLICT (code) DO NOTHING;

-- ===================== fiktív NPC-kapcsolatok (szervezeti kapcsolati háló) =====================
INSERT INTO crime_npc_contacts(code, name, specialty, description, min_group_level, unlock_cost) VALUES
 ('CSENDES_BELA', 'Csendes Béla', 'INFORMATOR', 'Hírt hoz a városból: feloldja a felderítési küldetéseket és csökkenti a riasztás esélyét a szervezet küldetéseinél.', 1, 150000),
 ('KIS_FECO', 'Kis Fecó', 'SZERELO', 'Járművekkel foglalkozik: átveszi a lopott járműveket a „bontói” küldetésben.', 2, 300000),
 ('DR_SZURKE', 'Dr. Szürke', 'KONYVELO', 'Fedőcég-könyvelő: kedvezőbb tisztázási díj a szervezetnek.', 3, 750000),
 ('ROZI_NENI', 'Rozi néni', 'FEDOCEG', 'Egy belvárosi „büfé” üzemeltetője: nagyobb napi tisztázási keret.', 4, 1200000),
 ('VASOKLU_TIBI', 'Vasöklű Tibi', 'BIZTONSAG', 'A műhelyek „biztonsága”: csökkenti a razzia esélyét.', 3, 900000)
ON CONFLICT (code) DO NOTHING;

-- ===================== bűncselekmény-definíciók (fiktív, absztrakt) =====================
-- lépés: {code,name,durationS,minigame?:{type:KODFEJTES|SORRENDBE|IDOZITES,difficulty},physical?:true (csak Game Bridge / Mock Adapter igazolhatja),role?}
INSERT INTO crime_defs(code, module_id, category, name, description, difficulty, risk, min_participants, max_participants, roles, stages, prerequisites, interruptible, time_limit_s, cooldown_s, location_cooldown_s, daily_location_cap, reward, evidence, police_alert) VALUES
 ('BOLTRABLAS', 'crime.robbery', 'ROBBERY', 'Boltrablás', 'Kisbolt vagy benzinkút kasszájának kirablása (fiktív játékesemény).', 2, 3, 1, 3, '[]',
  '[{"code":"ERKEZES","name":"Helyszínre érkezés","durationS":5,"physical":true},{"code":"KASSZA","name":"Kassza kinyitása","durationS":20,"minigame":{"type":"KODFEJTES","difficulty":2}},{"code":"MENEKULES","name":"Elmenekülés","durationS":10,"physical":true}]',
  '{"locationTypes":["SHOP","FUEL"],"items":[{"code":"MASZK","qty":1,"consume":false}]}', true, 600, 3600, 5400, 3,
  '{"cashMin":15000,"cashMax":45000,"rep":4,"groupXp":20}',
  '[{"kind":"KAMERAFELVETEL","chance":70,"retentionH":72,"facts":["NEM","MAGASSAG","SZEMELY"]},{"kind":"TANUVALLOMAS","chance":40,"retentionH":48,"facts":["NEM","CSOPORT_JEL"]}]',
  '{"chance":100,"delayS":30,"priority":2}'),
 ('LAKASBETORES', 'crime.robbery', 'BURGLARY', 'Lakásbetörés', 'Lakóingatlanba való behatolás és átkutatás (fiktív játékesemény). A tulajdonos értesítést kap.', 2, 2, 1, 2, '[]',
  '[{"code":"ERKEZES","name":"Helyszínre érkezés","durationS":5,"physical":true},{"code":"BEJUTAS","name":"Bejutás","durationS":25,"minigame":{"type":"SORRENDBE","difficulty":2}},{"code":"ATKUTATAS","name":"Átkutatás","durationS":30,"minigame":{"type":"IDOZITES","difficulty":2}},{"code":"TAVOZAS","name":"Távozás","durationS":10,"physical":true}]',
  '{"locationTypes":["APARTMENT","PROPERTY"],"items":[{"code":"ALVILAGI_SZERSZAMKESZLET","qty":1,"consume":false}]}', true, 900, 7200, 86400, 1,
  '{"cashMin":2000,"cashMax":12000,"items":[{"code":"LOPOTT_EKSZER","min":1,"max":3,"chance":60},{"code":"LOPOTT_ELEKTRONIKA","min":1,"max":1,"chance":40}],"rep":5,"groupXp":25}',
  '[{"kind":"UJJLENYOMAT","chance":55,"retentionH":96,"facts":["MAGASSAG","SZEMELY"]},{"kind":"ELHAGYOTT_TARGY","chance":20,"retentionH":96,"facts":["CSOPORT_JEL"]}]',
  '{"chance":60,"delayS":120,"priority":3}'),
 ('UZLETI_KULDETES', 'crime.robbery', 'BURGLARY', 'Éjszakai raktárküldetés', 'Üzlethelyiséghez kapcsolódó illegális küldetés: zárt raktárból lepecsételt kazetta elhozatala (fiktív).', 3, 3, 1, 3, '[]',
  '[{"code":"ERKEZES","name":"Helyszínre érkezés","durationS":5,"physical":true},{"code":"RIASZTO","name":"Riasztópanel (fejtörő)","durationS":30,"minigame":{"type":"KODFEJTES","difficulty":3}},{"code":"KAZETTA","name":"Kazetta kiemelése","durationS":20,"minigame":{"type":"IDOZITES","difficulty":3}},{"code":"TAVOZAS","name":"Távozás","durationS":10,"physical":true}]',
  '{"locationTypes":["WAREHOUSE","WORKPLACE","FACTORY"],"items":[{"code":"TECHNIKUSI_KESZLET","qty":1,"consume":false}]}', true, 900, 7200, 14400, 2,
  '{"cashMin":20000,"cashMax":60000,"items":[{"code":"ERTEKKAZETTA","min":1,"max":1,"chance":70}],"rep":7,"groupXp":40}',
  '[{"kind":"KAMERAFELVETEL","chance":50,"retentionH":72,"facts":["NEM","JARMU_SZIN","SZEMELY"]},{"kind":"DIGITALIS_NYOM","chance":35,"retentionH":120,"facts":["CSOPORT_JEL"]}]',
  '{"chance":80,"delayS":60,"priority":2}'),
 ('BANKRABLAS', 'crime.heist', 'HEIST', 'Bankrablás', 'Többjátékos bankrablás-esemény szerepekkel és absztrakt fejtörőkkel (fiktív).', 5, 5, 3, 6,
  '[{"code":"VEZETO","name":"Vezető","min":1,"max":1},{"code":"TECHNIKUS","name":"Technikus","min":1,"max":2},{"code":"BIZTOSITO","name":"Biztosító","min":1,"max":2},{"code":"SOFOR","name":"Sofőr","min":0,"max":1}]',
  '[{"code":"ERKEZES","name":"Csapat a helyszínen","durationS":5,"physical":true,"role":"VEZETO"},{"code":"BEJUTAS","name":"Belső ajtó (fejtörő)","durationS":30,"minigame":{"type":"SORRENDBE","difficulty":4},"role":"TECHNIKUS"},{"code":"TREZOR","name":"Trezor (kódfejtés)","durationS":45,"minigame":{"type":"KODFEJTES","difficulty":5},"role":"TECHNIKUS"},{"code":"BIZTOSITAS","name":"Terem biztosítása (időzítés)","durationS":30,"minigame":{"type":"IDOZITES","difficulty":4},"role":"BIZTOSITO"},{"code":"MENEKULES","name":"Menekülés","durationS":15,"physical":true,"role":"SOFOR"}]',
  '{"locationTypes":["BANK"],"items":[{"code":"TECHNIKUSI_KESZLET","qty":1,"consume":true}],"groupKind":"ANY","groupMinLevel":2,"minPoliceOnDuty":0}', true, 1200, 14400, 172800, 1,
  '{"cashMin":400000,"cashMax":900000,"items":[{"code":"JELOLT_ARANYRUD","min":1,"max":4,"chance":50}],"rep":25,"groupXp":300}',
  '[{"kind":"KAMERAFELVETEL","chance":90,"retentionH":168,"facts":["NEM","MAGASSAG","CSOPORT_JEL","SZEMELY"]},{"kind":"HUVELY","chance":30,"retentionH":168,"facts":["CSOPORT_JEL"]},{"kind":"JARMUNYOM","chance":50,"retentionH":96,"facts":["JARMU_SZIN","JARMU_TIPUS","RENDSZAM_RESZLET"]}]',
  '{"chance":100,"delayS":20,"priority":1}'),
 ('EKSZERBOLT', 'crime.heist', 'HEIST', 'Ékszerbolti rablás', 'Gyors, többjátékos ékszerbolti esemény (fiktív).', 4, 4, 2, 4,
  '[{"code":"VEZETO","name":"Vezető","min":1,"max":1},{"code":"TECHNIKUS","name":"Technikus","min":1,"max":1},{"code":"BIZTOSITO","name":"Biztosító","min":0,"max":2}]',
  '[{"code":"ERKEZES","name":"Csapat a helyszínen","durationS":5,"physical":true,"role":"VEZETO"},{"code":"VITRIN","name":"Vitrinek (sorbarendezés)","durationS":30,"minigame":{"type":"SORRENDBE","difficulty":3},"role":"TECHNIKUS"},{"code":"MENEKULES","name":"Menekülés","durationS":10,"physical":true}]',
  '{"locationTypes":["JEWELRY"],"items":[{"code":"MASZK","qty":1,"consume":false}],"groupMinLevel":1}', true, 900, 10800, 86400, 1,
  '{"cashMin":30000,"cashMax":90000,"items":[{"code":"LOPOTT_EKSZER","min":3,"max":10,"chance":100}],"rep":15,"groupXp":150}',
  '[{"kind":"KAMERAFELVETEL","chance":85,"retentionH":120,"facts":["NEM","MAGASSAG","SZEMELY"]},{"kind":"TANUVALLOMAS","chance":60,"retentionH":72,"facts":["NEM","CSOPORT_JEL"]}]',
  '{"chance":100,"delayS":25,"priority":1}'),
 ('KASZINO', 'crime.heist', 'HEIST', 'Kaszinóesemény', 'Nagyszabású, többlépcsős kaszinóesemény (fiktív).', 5, 4, 4, 6,
  '[{"code":"VEZETO","name":"Vezető","min":1,"max":1},{"code":"TECHNIKUS","name":"Technikus","min":1,"max":2},{"code":"BIZTOSITO","name":"Biztosító","min":1,"max":2},{"code":"SOFOR","name":"Sofőr","min":1,"max":1}]',
  '[{"code":"ERKEZES","name":"Csapat a helyszínen","durationS":5,"physical":true,"role":"VEZETO"},{"code":"KAMERAK","name":"Kamerarendszer (kódfejtés)","durationS":40,"minigame":{"type":"KODFEJTES","difficulty":4},"role":"TECHNIKUS"},{"code":"PENZTAR","name":"Pénztár (sorbarendezés)","durationS":40,"minigame":{"type":"SORRENDBE","difficulty":5},"role":"TECHNIKUS"},{"code":"KIJARAT","name":"Kijárat biztosítása","durationS":30,"minigame":{"type":"IDOZITES","difficulty":4},"role":"BIZTOSITO"},{"code":"MENEKULES","name":"Menekülés","durationS":15,"physical":true,"role":"SOFOR"}]',
  '{"locationTypes":["CASINO"],"items":[{"code":"TECHNIKUSI_KESZLET","qty":1,"consume":true}],"groupKind":"ORG","groupMinLevel":3}', true, 1500, 21600, 259200, 1,
  '{"cashMin":600000,"cashMax":1400000,"items":[{"code":"ZSETONCSOMAG","min":2,"max":6,"chance":80}],"rep":30,"groupXp":450}',
  '[{"kind":"KAMERAFELVETEL","chance":95,"retentionH":168,"facts":["NEM","MAGASSAG","CSOPORT_JEL","SZEMELY"]},{"kind":"DIGITALIS_NYOM","chance":60,"retentionH":168,"facts":["CSOPORT_JEL"]}]',
  '{"chance":100,"delayS":20,"priority":1}'),
 ('RAKTARRABLAS', 'crime.heist', 'HEIST', 'Raktári rablás', 'Logisztikai raktár kirablása rakománnyal (fiktív).', 3, 3, 2, 4,
  '[{"code":"VEZETO","name":"Vezető","min":1,"max":1},{"code":"SOFOR","name":"Sofőr","min":1,"max":1},{"code":"BIZTOSITO","name":"Biztosító","min":0,"max":2}]',
  '[{"code":"ERKEZES","name":"Csapat a helyszínen","durationS":5,"physical":true,"role":"VEZETO"},{"code":"KAPU","name":"Rakodókapu (időzítés)","durationS":25,"minigame":{"type":"IDOZITES","difficulty":3}},{"code":"RAKODAS","name":"Rakodás (sorbarendezés)","durationS":30,"minigame":{"type":"SORRENDBE","difficulty":3}},{"code":"ELSZALLITAS","name":"Elszállítás","durationS":15,"physical":true,"role":"SOFOR"}]',
  '{"locationTypes":["WAREHOUSE"],"groupMinLevel":1}', true, 1200, 10800, 86400, 1,
  '{"cashMin":40000,"cashMax":120000,"items":[{"code":"SZURKE_KOMPONENS","min":5,"max":15,"chance":70},{"code":"KEK_KOMPONENS","min":5,"max":15,"chance":70}],"rep":12,"groupXp":120}',
  '[{"kind":"JARMUNYOM","chance":70,"retentionH":96,"facts":["JARMU_TIPUS","JARMU_SZIN","RENDSZAM_RESZLET"]},{"kind":"UJJLENYOMAT","chance":30,"retentionH":96,"facts":["SZEMELY"]}]',
  '{"chance":90,"delayS":60,"priority":2}'),
 ('PENZSZALLITO', 'crime.heist', 'HEIST', 'Páncélautós esemény', 'Páncélozott pénzszállító járműhöz kapcsolódó, többjátékos fiktív játékesemény.', 4, 5, 3, 5,
  '[{"code":"VEZETO","name":"Vezető","min":1,"max":1},{"code":"TECHNIKUS","name":"Technikus","min":1,"max":1},{"code":"BIZTOSITO","name":"Biztosító","min":1,"max":2},{"code":"SOFOR","name":"Sofőr","min":0,"max":1}]',
  '[{"code":"ERKEZES","name":"Útvonal-pont elérése","durationS":5,"physical":true,"role":"VEZETO"},{"code":"MEGALLITAS","name":"Megállítás (időzítés)","durationS":20,"minigame":{"type":"IDOZITES","difficulty":4},"role":"BIZTOSITO"},{"code":"ZAR","name":"Raktér (kódfejtés)","durationS":40,"minigame":{"type":"KODFEJTES","difficulty":4},"role":"TECHNIKUS"},{"code":"MENEKULES","name":"Menekülés","durationS":15,"physical":true}]',
  '{"locationTypes":["BANK","ATM"],"groupMinLevel":2}', true, 1200, 14400, 172800, 1,
  '{"cashMin":200000,"cashMax":500000,"items":[{"code":"ERTEKKAZETTA","min":1,"max":3,"chance":60}],"rep":20,"groupXp":250}',
  '[{"kind":"HUVELY","chance":40,"retentionH":168,"facts":["CSOPORT_JEL"]},{"kind":"JARMUNYOM","chance":80,"retentionH":120,"facts":["JARMU_TIPUS","RENDSZAM_RESZLET"]},{"kind":"TANUVALLOMAS","chance":70,"retentionH":72,"facts":["NEM","MAGASSAG","SZEMELY"]}]',
  '{"chance":100,"delayS":15,"priority":1}'),
 ('AUTOLOPAS', 'crime.vehicle', 'VEHICLE', 'Autólopás', 'Parkoló jármű eltulajdonítása (fiktív): a jármű „lopott” állapotba kerül, a hivatalos tulajdonos nem változik.', 2, 3, 1, 2, '[]',
  '[{"code":"ERKEZES","name":"A járműnél","durationS":5,"physical":true},{"code":"ZAR","name":"Zár (fejtörő)","durationS":20,"minigame":{"type":"SORRENDBE","difficulty":2}},{"code":"INDITAS","name":"Indítás (időzítés)","durationS":15,"minigame":{"type":"IDOZITES","difficulty":2}},{"code":"ELHAJTAS","name":"Elhajtás","durationS":5,"physical":true}]',
  '{"items":[{"code":"ALVILAGI_SZERSZAMKESZLET","qty":1,"consume":false}]}', true, 600, 3600, 21600, 1,
  '{"rep":4,"groupXp":20}',
  '[{"kind":"KAMERAFELVETEL","chance":40,"retentionH":72,"facts":["NEM","SZEMELY"]},{"kind":"FESTEKNYOM","chance":25,"retentionH":72,"facts":["JARMU_SZIN"]}]',
  '{"chance":50,"delayS":90,"priority":3}'),
 ('BONTOI_KULDETES', 'crime.vehicle', 'VEHICLE', 'Bontói küldetés', 'Lopott jármű leszállítása egy fiktív NPC-kapcsolatnak (Kis Fecó). A jármű „szétszedett” bűnügyi állapotba kerül.', 2, 2, 1, 2, '[]',
  '[{"code":"ATADAS","name":"Átadás a kapcsolatnak","durationS":10,"physical":true}]',
  '{"groupContact":"KIS_FECO"}', false, 900, 3600, 0, 100,
  '{"cashMin":20000,"cashMax":70000,"rep":5,"groupXp":40}',
  '[{"kind":"JARMUNYOM","chance":30,"retentionH":96,"facts":["JARMU_TIPUS","RENDSZAM_RESZLET"]}]',
  '{"chance":20,"delayS":300,"priority":3}'),
 ('CSEMPESZ_SZALLITAS', 'crime.contraband', 'DELIVERY', 'Csempészszállítás', 'Csempészáru-csomagok eljuttatása egy fiktív vevőhöz.', 2, 3, 1, 3, '[]',
  '[{"code":"FELVETEL","name":"Rakomány felvétele","durationS":10,"physical":true},{"code":"UTVONAL","name":"Útvonaltervezés (sorbarendezés)","durationS":20,"minigame":{"type":"SORRENDBE","difficulty":2}},{"code":"ATADAS","name":"Átadás","durationS":10,"physical":true}]',
  '{"items":[{"code":"CSEMPESZARU","qty":5,"consume":true}]}', true, 1200, 1800, 0, 100,
  '{"cashMin":60000,"cashMax":90000,"rep":6,"groupXp":60}',
  '[{"kind":"JARMUNYOM","chance":35,"retentionH":72,"facts":["JARMU_TIPUS","RENDSZAM_RESZLET"]}]',
  '{"chance":35,"delayS":120,"priority":3}'),
 ('FELDERITES', 'crime.territory', 'MISSION', 'Terület felderítése', 'Szervezeti küldetés: rivális területen befolyásszerzés (fiktív).', 1, 2, 1, 3, '[]',
  '[{"code":"ERKEZES","name":"Megérkezés a területre","durationS":5,"physical":true},{"code":"JELENLET","name":"Jelenlét fenntartása (időzítés)","durationS":30,"minigame":{"type":"IDOZITES","difficulty":1}}]',
  '{"groupKind":"ANY","locationTypes":["TERRITORY"]}', true, 900, 1800, 3600, 6,
  '{"influence":15,"rep":2,"groupXp":30}',
  '[{"kind":"TANUVALLOMAS","chance":15,"retentionH":48,"facts":["CSOPORT_JEL"]}]',
  '{"chance":10,"delayS":300,"priority":4}'),
 ('KAPCSOLATTARTAS', 'crime.groups', 'MISSION', 'Bizalmas csomag kézbesítése', 'Szervezeti küldetés egy NPC-kapcsolatnak; növeli a kapcsolat bizalmát (fiktív).', 1, 1, 1, 2, '[]',
  '[{"code":"FELVETEL","name":"Csomag átvétele","durationS":5,"physical":true},{"code":"ATADAS","name":"Csomag átadása","durationS":5,"physical":true}]',
  '{"groupKind":"ORG"}', false, 900, 3600, 0, 100,
  '{"cashMin":5000,"cashMax":15000,"rep":1,"groupXp":25,"contactTrust":5}',
  '[]', '{"chance":0,"delayS":0,"priority":4}')
ON CONFLICT (code) DO NOTHING;

-- ===================== feketepiac (zárt, hírnévhez kötött) =====================
INSERT INTO blackmarket_items(item_code, rarity, base_price, min_price, max_price, stock, max_stock, restock_per_day, min_rep, group_only, buyback_pct, risk_pct) VALUES
 ('MASZK', 'KOZONSEGES', 6000, 3000, 15000, 40, 40, 20, 0, false, 30, 2),
 ('TITKOSITOTT_TELEFON', 'KOZONSEGES', 15000, 8000, 40000, 25, 25, 10, 0, false, 30, 3),
 ('ALVILAGI_SZERSZAMKESZLET', 'RITKA', 45000, 25000, 120000, 15, 15, 5, 10, false, 30, 5),
 ('TECHNIKUSI_KESZLET', 'NAGYON_RITKA', 180000, 90000, 450000, 6, 6, 2, 40, true, 25, 8),
 ('SZURKE_KOMPONENS', 'KOZONSEGES', 4000, 2000, 12000, 200, 200, 80, 10, true, 40, 4),
 ('KEK_KOMPONENS', 'KOZONSEGES', 4500, 2200, 13000, 200, 200, 80, 10, true, 40, 4),
 ('HAMIS_LUXUSORA', 'RITKA', 25000, 12000, 60000, 0, 60, 0, 20, false, 55, 6),
 ('FEKETEPIACI_ELEKTRONIKA', 'RITKA', 30000, 15000, 70000, 0, 60, 0, 20, false, 55, 6),
 ('LOPOTT_EKSZER', 'RITKA', 18000, 8000, 40000, 0, 500, 0, 0, false, 60, 8),
 ('LOPOTT_ELEKTRONIKA', 'KOZONSEGES', 14000, 6000, 30000, 0, 500, 0, 0, false, 55, 6),
 ('JELOLT_ARANYRUD', 'NAGYON_RITKA', 120000, 60000, 200000, 0, 100, 0, 30, false, 50, 12),
 ('ZSETONCSOMAG', 'RITKA', 60000, 30000, 100000, 0, 100, 0, 30, false, 50, 10),
 ('ERTEKKAZETTA', 'RITKA', 70000, 35000, 120000, 0, 100, 0, 20, false, 50, 10),
 ('CSEMPESZARU', 'RITKA', 16000, 8000, 30000, 0, 400, 0, 10, true, 70, 8)
ON CONFLICT (item_code) DO NOTHING;

-- ===================== absztrakt csempészáru-receptek (FIKTÍV, valós folyamat nélkül) =====================
INSERT INTO contraband_recipes(code, name, description, inputs, output_item, output_qty, cycle_s, min_group_level) VALUES
 ('CSOMAGOLAS', 'Csempészáru-csomagolás', 'Két fiktív komponensből csempészáru-csomag (absztrakt játékciklus).', '[{"code":"SZURKE_KOMPONENS","qty":4},{"code":"KEK_KOMPONENS","qty":4}]', 'CSEMPESZARU', 3, 1800, 1),
 ('HAMISORA', 'Hamisított luxusóra „műhely”', 'Fiktív műhelyciklus: komponensekből hamis luxusóra.', '[{"code":"SZURKE_KOMPONENS","qty":6}]', 'HAMIS_LUXUSORA', 2, 3600, 2),
 ('ELEKTRONIKA', 'Feketepiaci elektronika', 'Fiktív műhelyciklus: komponensekből feketepiaci elektronika.', '[{"code":"KEK_KOMPONENS","qty":6}]', 'FEKETEPIACI_ELEKTRONIKA', 2, 3600, 2)
ON CONFLICT (code) DO NOTHING;
