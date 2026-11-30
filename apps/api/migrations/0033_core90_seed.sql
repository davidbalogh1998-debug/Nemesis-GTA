-- CORE 9.0 – WORKFORCE kezdőadatok. GENERÁLT FÁJL: scripts/workforce/gen_seed.py (forrás: professions.py). Kézzel ne módosítsd.

INSERT INTO item_catalog(code, name, category, weight_g, base_price, is_raw, sold_in_shops) VALUES
  ('VETOMAG_BUZA', 'Búza vetőmag', 'Nyersanyag', 1000, 220, true, false),
  ('VETOMAG_BURGONYA', 'Vetőburgonya', 'Nyersanyag', 1000, 260, true, false),
  ('VETOMAG_PAPRIKA', 'Paprika palánta (csomag)', 'Nyersanyag', 500, 400, true, false),
  ('VETOMAG_PAMUT', 'Pamut vetőmag', 'Nyersanyag', 1000, 300, true, false),
  ('HULLADEK', 'Vegyes hulladék', 'Nyersanyag', 1000, 5, true, false),
  ('FESTEK', 'Falfesték (5 l)', 'Építőanyag', 5000, 6500, false, true),
  ('CSEMPE', 'Csempe (m²)', 'Építőanyag', 18000, 4800, false, true),
  ('VILLANYKABEL', 'Villanykábel (10 m)', 'Építőanyag', 1500, 3900, false, true),
  ('VIZCSO', 'Vízcső (3 m)', 'Építőanyag', 2500, 3200, false, true),
  ('SZAKACSKABAT', 'Szakácskabát', 'Ruházat', 600, 9000, false, true),
  ('BIZTONSAGI_EGYENRUHA', 'Biztonsági őr egyenruha', 'Ruházat', 900, 14000, false, true),
  ('DIAGNOSZTIKAI_MUSZER', 'Virtuális diagnosztikai műszer', 'Eszköz', 1200, 85000, false, true),
  ('CSOMAGSZKENNER', 'Csomagszkenner', 'Eszköz', 400, 25000, false, true),
  ('TAXIORA', 'Taxióra', 'Eszköz', 700, 60000, false, true),
  ('TACHOGRAF', 'Digitális tachográf', 'Eszköz', 900, 70000, false, true),
  ('LANCFURESZ', 'Láncfűrész', 'Eszköz', 6000, 95000, false, true),
  ('CSAKANY', 'Csákány', 'Eszköz', 3000, 12000, false, true),
  ('VEDOSISAK', 'Védősisak', 'Eszköz', 450, 7000, false, true),
  ('VEDORUHA', 'Tűzoltó védőruha', 'Eszköz', 4000, 120000, false, true),
  ('PENZTARGEP', 'Pénztárgép', 'Eszköz', 5000, 90000, false, true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO job_types(code, name, category, employer_kind, pay_type, default_rate, unit_name, work_hours, requirements, tools, permissions, levels) VALUES
  ('KOMUVES', 'Kőműves', 'Építőipar', 'BUSINESS', 'HOURLY', 2600, '', '7:00–15:00', '{"licenses": ["EPITOIPARI_KEPESITES"]}'::jsonb, '{"Szerszám"}', '{}', '[{"level": 1, "title": "Kőműves", "mult": 100}, {"level": 2, "title": "Kőművesmester", "mult": 125}]'::jsonb),
  ('FESTO', 'Festő', 'Építőipar', 'BUSINESS', 'HOURLY', 2500, '', '7:00–15:00', '{"licenses": ["EPITOIPARI_KEPESITES"]}'::jsonb, '{"Szerszám"}', '{}', '[{"level": 1, "title": "Festő", "mult": 100}, {"level": 2, "title": "Festőmester", "mult": 125}]'::jsonb),
  ('BURKOLO', 'Burkoló', 'Építőipar', 'BUSINESS', 'HOURLY', 2700, '', '7:00–15:00', '{"licenses": ["EPITOIPARI_KEPESITES"]}'::jsonb, '{"Szerszám"}', '{}', '[{"level": 1, "title": "Burkoló", "mult": 100}, {"level": 2, "title": "Burkolómester", "mult": 125}]'::jsonb),
  ('VILLANYSZERELO', 'Villanyszerelő', 'Építőipar', 'BUSINESS', 'HOURLY', 3100, '', '7:00–15:00', '{"licenses": ["VILLANYSZERELO_KEPESITES"]}'::jsonb, '{"Szerszám"}', '{}', '[{"level": 1, "title": "Villanyszerelő", "mult": 100}, {"level": 2, "title": "Villanyszerelő-mester", "mult": 125}]'::jsonb),
  ('VIZSZERELO', 'Vízszerelő', 'Építőipar', 'BUSINESS', 'HOURLY', 2900, '', '7:00–15:00', '{"licenses": ["EPITOIPARI_KEPESITES"]}'::jsonb, '{"Szerszám"}', '{}', '[{"level": 1, "title": "Vízszerelő", "mult": 100}, {"level": 2, "title": "Vízszerelőmester", "mult": 125}]'::jsonb),
  ('ASZTALOS', 'Asztalos', 'Építőipar', 'BUSINESS', 'HOURLY', 2700, '', '7:00–15:00', '{"licenses": ["EPITOIPARI_KEPESITES"]}'::jsonb, '{"Szerszám"}', '{}', '[{"level": 1, "title": "Asztalos", "mult": 100}, {"level": 2, "title": "Asztalosmester", "mult": 125}]'::jsonb),
  ('KARBANTARTO', 'Általános karbantartó', 'Építőipar', 'ANY', 'HOURLY', 2300, '', '8:00–16:00', '{}'::jsonb, '{"Szerszám"}', '{}', '[{"level": 1, "title": "Karbantartó", "mult": 100}]'::jsonb),
  ('AUTOMENTO', 'Autómentő-sofőr', 'Szállítás', 'BUSINESS', 'PIECE', 3500, 'mentés', 'ügyelet', '{"licenses": ["JOGOSITVANY_C"]}'::jsonb, '{}', '{}', '[{"level": 1, "title": "Autómentő", "mult": 100}, {"level": 2, "title": "Rangidős autómentő", "mult": 115}]'::jsonb),
  ('HALASZ', 'Halász', 'Termelés', 'BUSINESS', 'PIECE', 180, 'kg', 'rugalmas', '{"licenses": ["HALASZJEGY"]}'::jsonb, '{"Horgászbot"}', '{}', '[{"level": 1, "title": "Halász", "mult": 100}]'::jsonb),
  ('BANYASZ', 'Bányász', 'Termelés', 'BUSINESS', 'PIECE', 30, 'kg', '6:00–14:00', '{"licenses": ["GEPKEZELO"]}'::jsonb, '{"Csákány"}', '{}', '[{"level": 1, "title": "Bányász", "mult": 100}, {"level": 2, "title": "Vájár", "mult": 120}]'::jsonb),
  ('ERDESZ', 'Erdészeti dolgozó', 'Termelés', 'BUSINESS', 'PIECE', 600, 'rönk', '7:00–15:00', '{}'::jsonb, '{"Láncfűrész"}', '{}', '[{"level": 1, "title": "Erdészeti dolgozó", "mult": 100}]'::jsonb),
  ('HULLADEKGYUJTO', 'Hulladékgyűjtő', 'Termelés', 'ANY', 'PIECE', 25, 'kg', '6:00–14:00', '{}'::jsonb, '{}', '{}', '[{"level": 1, "title": "Hulladékgyűjtő", "mult": 100}]'::jsonb),
  ('UJRAHASZNOSITO', 'Újrahasznosítási dolgozó', 'Termelés', 'BUSINESS', 'PIECE', 60, 'kg', '8:00–16:00', '{}'::jsonb, '{}', '{}', '[{"level": 1, "title": "Válogató", "mult": 100}]'::jsonb),
  ('PINCER', 'Éttermi dolgozó', 'Vendéglátás', 'BUSINESS', 'HOURLY', 1900, '', 'váltott műszak', '{}'::jsonb, '{}', '{}', '[{"level": 1, "title": "Felszolgáló", "mult": 100}, {"level": 2, "title": "Üzletvezető-helyettes", "mult": 125}]'::jsonb),
  ('INGATLANKOZVETITO', 'Ingatlanközvetítő', 'Kereskedelem', 'BUSINESS', 'HOURLY', 1900, '', 'rugalmas', '{"licenses": ["INGATLAN_KEPESITES"]}'::jsonb, '{}', '{}', '[{"level": 1, "title": "Ingatlanközvetítő", "mult": 100}, {"level": 2, "title": "Irodavezető", "mult": 125}]'::jsonb),
  ('JARMUKERESKEDO', 'Járműkereskedő', 'Kereskedelem', 'BUSINESS', 'HOURLY', 1900, '', '9:00–17:00', '{}'::jsonb, '{}', '{}', '[{"level": 1, "title": "Értékesítő", "mult": 100}, {"level": 2, "title": "Szalonvezető", "mult": 125}]'::jsonb),
  ('BIZTOSITASI', 'Biztosítási ügyintéző', 'Pénzügy', 'BUSINESS', 'HOURLY', 2400, '', '8:00–16:00', '{"licenses": ["BIZTOSITASI_KEPESITES"]}'::jsonb, '{}', '{}', '[{"level": 1, "title": "Ügyintéző", "mult": 100}, {"level": 2, "title": "Szakértő", "mult": 120}]'::jsonb),
  ('BIZTONSAGI_OR', 'Biztonsági őr', 'Szolgáltatás', 'BUSINESS', 'HOURLY', 2100, '', 'váltott műszak', '{"licenses": ["VAGYONOR_IGAZOLVANY"]}'::jsonb, '{}', '{}', '[{"level": 1, "title": "Biztonsági őr", "mult": 100}, {"level": 2, "title": "Objektumvezető", "mult": 120}]'::jsonb),
  ('UJSAGIRO', 'Újságíró', 'Média', 'BUSINESS', 'PIECE', 6000, 'cikk', 'rugalmas', '{}'::jsonb, '{}', '{}', '[{"level": 1, "title": "Riporter", "mult": 100}, {"level": 2, "title": "Szerkesztő", "mult": 130}]'::jsonb),
  ('KONYVELO', 'Könyvelő', 'Pénzügy', 'BUSINESS', 'PIECE', 12000, 'beszámoló', '8:00–16:00', '{"licenses": ["KONYVELOI_KEPESITES"]}'::jsonb, '{}', '{}', '[{"level": 1, "title": "Könyvelő", "mult": 100}, {"level": 2, "title": "Mérlegképes könyvelő", "mult": 130}]'::jsonb),
  ('KOZUTKEZELO', 'Közútkezelő', 'Közszolgálat', 'ANY', 'HOURLY', 2400, '', '7:00–15:00', '{}'::jsonb, '{}', '{}', '[{"level": 1, "title": "Útkarbantartó", "mult": 100}]'::jsonb),
  ('SZAKACS', 'Szakács', 'Vendéglátás', 'BUSINESS', 'PIECE', 450, 'adag', 'váltott műszak', '{"licenses": ["SZAKACS"]}'::jsonb, '{}', '{}', '[{"level": 1, "title": "Szakács", "mult": 100}, {"level": 2, "title": "Séf", "mult": 130}]'::jsonb)
ON CONFLICT (code) DO NOTHING;

INSERT INTO courses(code, name, category, provider, institution_code, fee, exam_fee, lessons, lesson_gap_min, required_skills, required_courses, required_licenses, required_education, exam_questions, exam_pass_pct, retry_wait_min, grants_license, grants_skill_xp, validity_days) VALUES
  ('AUTOSISKOLA_C', 'Tehergépjármű-vezetői képzés (C)', 'SZAKMAI', 'Budai Autósiskola', NULL, 160000, 9000, 4, 10, '{}', '{}', '{}', NULL, 5, 80, 60, 'JOGOSITVANY_C', '{"VEZETES": 200}'::jsonb, 1825),
  ('EPITOIPARI_SZAKMUNKAS', 'Építőipari szakmunkásképzés', 'SZAKMAI', 'Építőipari Szakképző Centrum', NULL, 85000, 6000, 3, 10, '{}', '{}', '{}', NULL, 5, 80, 60, 'EPITOIPARI_KEPESITES', '{"EPITOIPAR": 200}'::jsonb, 1825),
  ('VILLANYSZERELO_VIZSGA', 'Villanyszerelő-képzés (fiktív, absztrakt)', 'SZAKMAI', 'Építőipari Szakképző Centrum', NULL, 110000, 8000, 4, 10, '{}', '{}', '{}', NULL, 5, 80, 60, 'VILLANYSZERELO_KEPESITES', '{"EPITOIPAR": 250}'::jsonb, 1825),
  ('HALASZJEGY', 'Halászjegy-vizsga', 'SZAKMAI', 'Nemesis Halászati Felügyelet', NULL, 25000, 3000, 2, 10, '{}', '{}', '{}', NULL, 5, 80, 60, 'HALASZJEGY', '{"MEZOGAZDASAG": 80}'::jsonb, 1825),
  ('VAGYONOR', 'Személy- és vagyonőr képzés', 'SZAKMAI', 'Biztonsági Szakképző', NULL, 60000, 5000, 3, 10, '{}', '{}', '{}', NULL, 5, 80, 60, 'VAGYONOR_IGAZOLVANY', '{"KOMMUNIKACIO": 100}'::jsonb, 1825),
  ('INGATLANKOZVETITOI', 'Ingatlanközvetítői képzés', 'SZAKMAI', 'Nemesis Ingatlanpiaci Akadémia', NULL, 70000, 6000, 3, 10, '{}', '{}', '{}', NULL, 5, 80, 60, 'INGATLAN_KEPESITES', '{"KERESKEDELEM": 150}'::jsonb, 1825),
  ('BIZTOSITASI_UGYINTEZO', 'Biztosítási ügyintézői képzés', 'SZAKMAI', 'Pénzügyi Szakképző', NULL, 65000, 5000, 3, 10, '{}', '{}', '{}', NULL, 5, 80, 60, 'BIZTOSITASI_KEPESITES', '{"KERESKEDELEM": 120}'::jsonb, 1825),
  ('KONYVELOI', 'Mérlegképes könyvelői képzés (fiktív)', 'SZAKMAI', 'Pénzügyi Szakképző', NULL, 90000, 7000, 4, 10, '{}', '{}', '{}', NULL, 5, 80, 60, 'KONYVELOI_KEPESITES', '{"VALLALKOZAS": 200}'::jsonb, 1825)
ON CONFLICT (code) DO NOTHING;

INSERT INTO course_questions(course_code, question, options, correct) SELECT * FROM (VALUES
  ('AUTOSISKOLA_C', 'Mit kell ellenőrizni indulás előtt a rakománynál?', '["A rögzítést és a súlyelosztást", "Csak a színét", "Semmit", "A rádiót"]'::jsonb, 0),
  ('AUTOSISKOLA_C', 'Mi a szállítólevél szerepe?', '["A rakomány és a felelősség dokumentálása", "Dísz", "Reklám", "Nincs szerepe"]'::jsonb, 0),
  ('AUTOSISKOLA_C', 'Mi a teendő sérült rakomány esetén?', '["Rögzíteni és jelenteni a megbízónak", "Eltitkolni", "Eldobni", "Eladni"]'::jsonb, 0),
  ('AUTOSISKOLA_C', 'Mire figyelj tolatáskor nagy járművel?', '["Holttér, segítő irányítás", "Gyorsaságra", "Zenére", "Semmire"]'::jsonb, 0),
  ('AUTOSISKOLA_C', 'Mit jelent a határidő a fuvarnál?', '["A megbízóval vállalt kézbesítési időpontot", "Ajánlást", "Semmit", "Pihenőt"]'::jsonb, 0),
  ('EPITOIPARI_SZAKMUNKAS', 'Mi a teljesítésigazolás?', '["A megrendelő vagy kivitelező igazolása a kész munkáról", "Számla", "Bírság", "Reklám"]'::jsonb, 0),
  ('EPITOIPARI_SZAKMUNKAS', 'Mi az anyaglista célja?', '["A szükséges anyagok előre tervezése", "Díszítés", "Nincs célja", "Adó"]'::jsonb, 0),
  ('EPITOIPARI_SZAKMUNKAS', 'Mit kell viselni a munkaterületen?', '["Előírt védőfelszerelést", "Bármit", "Öltönyt", "Semmit"]'::jsonb, 0),
  ('EPITOIPARI_SZAKMUNKAS', 'Mi az átadás-átvétel?', '["A kész munka hivatalos átadása a megrendelőnek", "Ebédszünet", "Kölcsön", "Bérlet"]'::jsonb, 0),
  ('EPITOIPARI_SZAKMUNKAS', 'Ki dönt az alvállalkozó bevonásáról?', '["A kivitelező cég vezetése", "A járókelő", "A rendőrség", "Senki"]'::jsonb, 0),
  ('VILLANYSZERELO_VIZSGA', 'A játékban mi szükséges egy villanyszerelési fázis elkezdéséhez?', '["Lefoglalt anyag és képesítés", "Semmi", "Rendőri engedély", "Bankkártya"]'::jsonb, 0),
  ('VILLANYSZERELO_VIZSGA', 'Ki igazolja a fázis teljesítését?', '["A kivitelező vezetője / megrendelő", "Bárki", "A dolgozó egyedül", "A bank"]'::jsonb, 0),
  ('VILLANYSZERELO_VIZSGA', 'Mi történik hiányzó anyag esetén?', '["A fázis nem kezdhető el", "Magától lesz anyag", "Ingyen jár", "Semmi"]'::jsonb, 0),
  ('VILLANYSZERELO_VIZSGA', 'Hol tárolódik az anyag?', '["A cég raktárában", "A zsebben", "Sehol", "A rendőrségen"]'::jsonb, 0),
  ('VILLANYSZERELO_VIZSGA', 'Valós villanyszerelési útmutatót ad-e a játék?', '["Nem, csak absztrakt feladat", "Igen", "Néha", "Csak éjjel"]'::jsonb, 0),
  ('HALASZJEGY', 'Végtelen-e a halállomány a játékban?', '["Nem, naponta regenerálódik", "Igen", "Csak hétvégén", "Nem tudni"]'::jsonb, 0),
  ('HALASZJEGY', 'Hová kerül a fogás?', '["A cég raktárába", "Eltűnik", "A rendőrségre", "Sehová"]'::jsonb, 0),
  ('HALASZJEGY', 'Mi kell a halászathoz?', '["Halászjegy és felszerelés", "Semmi", "Fegyver", "Útlevél"]'::jsonb, 0),
  ('HALASZJEGY', 'Mi a napi kvóta szerepe?', '["A túlhalászás megelőzése", "Dísz", "Adó", "Semmi"]'::jsonb, 0),
  ('HALASZJEGY', 'Ki fizeti a halászat költségét?', '["A munkáltató cég", "Az állam", "Senki", "A rendőrség"]'::jsonb, 0),
  ('VAGYONOR', 'Van-e rendőrségi hatásköre a biztonsági őrnek?', '["Nincs – csak bejelentést tehet", "Igen, teljes", "Csak éjjel", "Ha akar"]'::jsonb, 0),
  ('VAGYONOR', 'Mit tesz bűncselekmény észlelésekor?', '["Bejelenti a 112-n", "Letartóztat", "Bírságol", "Elmegy"]'::jsonb, 0),
  ('VAGYONOR', 'Hozzáfér-e a rendőrségi adatbázishoz?', '["Nem", "Igen", "Részben", "Hétvégén"]'::jsonb, 0),
  ('VAGYONOR', 'Mi az őrjárat igazolása?', '["A játékadapter által rögzített ellenőrzőpontok", "A saját szava", "Fénykép a netről", "Semmi"]'::jsonb, 0),
  ('VAGYONOR', 'Ki köti az őrzési szerződést?', '["A biztonsági cég és a megbízó", "A rendőrség", "Az őr magánszemélyként", "Senki"]'::jsonb, 0),
  ('INGATLANKOZVETITOI', 'Mi a közvetítői díj?', '["Az eladási ár dokumentált százaléka az irodának", "Ajándék", "Adó", "Bírság"]'::jsonb, 0),
  ('INGATLANKOZVETITOI', 'Ki fizeti az ingatlan vételárát?', '["A vevő az eladónak (a díj levonásával)", "Az iroda", "Az állam", "Senki"]'::jsonb, 0),
  ('INGATLANKOZVETITOI', 'Lehet-e egy ingatlanra két aktív megbízás?', '["Nem", "Igen", "Korlátlan", "Csak péntek"]'::jsonb, 0),
  ('INGATLANKOZVETITOI', 'Mi kell a megbízáshoz?', '["Az eladó tulajdonjoga és hozzájárulása", "Semmi", "Rendőri engedély", "Szerencse"]'::jsonb, 0),
  ('INGATLANKOZVETITOI', 'Hol jelenik meg az eladás?', '["A meglévő ingatlannyilvántartásban és a főkönyvben", "Sehol", "Csak papíron", "A rádióban"]'::jsonb, 0),
  ('BIZTOSITASI_UGYINTEZO', 'Mit hosszabbít meg a gépjármű-kötvény?', '["A jármű biztosítási érvényességét", "A jogosítványt", "A lakcímet", "Semmit"]'::jsonb, 0),
  ('BIZTOSITASI_UGYINTEZO', 'Hová kerül a biztosítási díj?', '["A biztosító cég számlájára", "Az ügyintézőhöz", "Az államhoz", "Sehova"]'::jsonb, 0),
  ('BIZTOSITASI_UGYINTEZO', 'Köthet-e kötvényt idegen járműre a tulajdonos tudta nélkül?', '["Nem", "Igen", "Néha", "Ha drága"]'::jsonb, 0),
  ('BIZTOSITASI_UGYINTEZO', 'Ki igazolja a kötvénykötést?', '["A szerver a sikeres díjfizetés után", "Bárki", "A rendőr", "Senki"]'::jsonb, 0),
  ('BIZTOSITASI_UGYINTEZO', 'Valós biztosítási tanácsot ad-e a játék?', '["Nem, csak fiktív mechanika", "Igen", "Csak tavasszal", "Néha"]'::jsonb, 0),
  ('KONYVELOI', 'Honnan készül az eredménykimutatás?', '["A cég főkönyvi tételeiből", "Kitalálva", "A rádióból", "Semmiből"]'::jsonb, 0),
  ('KONYVELOI', 'Kinek az adatait láthatja a könyvelő?', '["Csak a megbízó cégét", "Mindenkiét", "A rendőrségét", "A bankét"]'::jsonb, 0),
  ('KONYVELOI', 'Mi az adó a játékban?', '["A meglévő adórendszer szerinti NFt-levonás", "Valódi pénz", "Kripto", "Semmi"]'::jsonb, 0),
  ('KONYVELOI', 'Ki fogadja el a beszámolót?', '["A megbízó cég vezetője", "Bárki", "A könyvelő maga", "Senki"]'::jsonb, 0),
  ('KONYVELOI', 'Lehet-e a beszámolóban módosítani a főkönyvet?', '["Nem, csak olvasható", "Igen", "Néha", "Ha fizetnek"]'::jsonb, 0)
) v(c, qq, o, k) WHERE NOT EXISTS (SELECT 1 FROM course_questions x WHERE x.course_code = v.c AND x.question = v.qq);

INSERT INTO wf_professions(code, module_id, name, category, job_code, required_licenses, uniform_item, tools, vehicle_class, task_kinds, adapter_events, daily_task_cap) VALUES
  ('KAMIONSOFOR', 'wf.trucking', 'Kamionsofőr', 'TRANSPORT', 'KAMIONSOFOR', '{"JOGOSITVANY_C"}', 'MUNKARUHA_OVERALL', '{"TACHOGRAF"}', 'KAMION', '{"FUVAR": {"name": "Fuvar (szállítólevél szerint)", "states": ["ACCEPTED", "LOADING", "LOADED", "IN_TRANSIT", "UNLOADING", "DELIVERED"], "adapter": {"CARGO_LOADED": "LOADED", "CARGO_ARRIVED": "UNLOADING", "CARGO_UNLOADED": "DELIVERED"}, "minSeconds": {"LOADED": 60, "DELIVERED": 60}, "verify": "ADAPTER", "reward": "PIECE"}}'::jsonb, '{"CARGO_ARRIVED","CARGO_LOADED","CARGO_UNLOADED"}', 12),
  ('TAXIS', 'wf.taxi', 'Taxis', 'TRANSPORT', 'TAXIS', '{"JOGOSITVANY_B"}', NULL, '{"TAXIORA"}', 'SZEMELYAUTO', '{"FUVAR": {"name": "Taxifuvar", "states": ["ASSIGNED", "PICKED_UP", "COMPLETED"], "adapter": {"TAXI_PICKUP": "PICKED_UP", "TAXI_DROPOFF": "COMPLETED"}, "minSeconds": {"COMPLETED": 60}, "verify": "ADAPTER", "reward": "PIECE"}}'::jsonb, '{"TAXI_DROPOFF","TAXI_PICKUP"}', 40),
  ('BUSZSOFOR', 'wf.bus', 'Buszsofőr', 'TRANSPORT', 'BUSZSOFOR', '{"JOGOSITVANY_C"}', 'MUNKARUHA_OVERALL', '{}', 'BUSZ', '{"JARAT": {"name": "Menetrend szerinti járat", "states": ["VEHICLE_ISSUED", "IN_SERVICE", "COMPLETED"], "adapter": {"BUS_DEPARTED": "IN_SERVICE", "BUS_TRIP_END": "COMPLETED"}, "minSeconds": {"COMPLETED": 120}, "verify": "ADAPTER", "reward": "CONTRACT"}}'::jsonb, '{"BUS_DEPARTED","BUS_TRIP_END"}', 16),
  ('FUTAR', 'wf.courier', 'Futár', 'TRANSPORT', 'FUTAR', '{"JOGOSITVANY_B"}', NULL, '{"CSOMAGSZKENNER"}', 'SZEMELYAUTO', '{"KEZBESITES": {"name": "Csomagkézbesítés", "states": ["PICKED_UP", "IN_TRANSIT", "DELIVERED"], "adapter": {"PARCEL_ARRIVED": "IN_TRANSIT"}, "minSeconds": {"DELIVERED": 60}, "verify": "CUSTOMER", "reward": "PIECE"}}'::jsonb, '{"PARCEL_ARRIVED"}', 40),
  ('AUTOMENTO', 'wf.tow', 'Autómentő', 'TRANSPORT', 'AUTOMENTO', '{"JOGOSITVANY_C"}', 'MUNKARUHA_OVERALL', '{}', 'AUTOMENTO', '{"VONTATAS": {"name": "Járműmentés / elszállítás", "states": ["ASSIGNED", "HOOKED", "DELIVERED"], "adapter": {"TOW_HOOKED": "HOOKED", "TOW_DROPPED": "DELIVERED"}, "minSeconds": {"DELIVERED": 60}, "verify": "ADAPTER", "reward": "PIECE"}}'::jsonb, '{"TOW_DROPPED","TOW_HOOKED"}', 20),
  ('AUTOSZERELO', 'wf.mechanic', 'Autószerelő', 'TECHNICAL', 'AUTOSZERELO', '{"AUTOSZERELO_KEPESITES"}', 'MUNKARUHA_OVERALL', '{"DIAGNOSZTIKAI_MUSZER","SZERSZAM"}', NULL, '{"SZERVIZ": {"name": "Szervizmunka", "states": ["DIAGNOSED", "QUOTED", "APPROVED", "IN_REPAIR", "DONE"], "adapter": {}, "minSeconds": {"DONE": 0}, "verify": "CUSTOMER", "reward": "CONTRACT"}}'::jsonb, '{}', 12),
  ('EPITOIPARI', 'wf.construction', 'Építőipari vállalkozás', 'CONSTRUCTION', 'EPITOIPARI', '{}', 'MUNKARUHA_OVERALL', '{"VEDOSISAK"}', NULL, '{"FAZIS": {"name": "Építési munkafázis", "states": ["MATERIALS_RESERVED", "IN_PROGRESS", "COMPLETED", "CERTIFIED"], "adapter": {"CONSTRUCTION_WORK_DONE": "COMPLETED"}, "minSeconds": {"COMPLETED": 120}, "verify": "SUPERVISOR", "reward": "CONTRACT"}}'::jsonb, '{"CONSTRUCTION_WORK_DONE"}', 20),
  ('KOMUVES', 'wf.mason', 'Kőműves', 'CONSTRUCTION', 'KOMUVES', '{"EPITOIPARI_KEPESITES"}', 'MUNKARUHA_OVERALL', '{"SZERSZAM"}', NULL, '{"FAZIS": {"name": "Kőműves-munkafázis", "states": ["MATERIALS_RESERVED", "IN_PROGRESS", "COMPLETED", "CERTIFIED"], "adapter": {"CONSTRUCTION_WORK_DONE": "COMPLETED"}, "minSeconds": {"COMPLETED": 120}, "verify": "SUPERVISOR", "reward": "CONTRACT"}}'::jsonb, '{"CONSTRUCTION_WORK_DONE"}', 20),
  ('FESTO', 'wf.painter', 'Festő', 'CONSTRUCTION', 'FESTO', '{"EPITOIPARI_KEPESITES"}', 'MUNKARUHA_OVERALL', '{"SZERSZAM"}', NULL, '{"FAZIS": {"name": "Festési munkafázis", "states": ["MATERIALS_RESERVED", "IN_PROGRESS", "COMPLETED", "CERTIFIED"], "adapter": {"CONSTRUCTION_WORK_DONE": "COMPLETED"}, "minSeconds": {"COMPLETED": 120}, "verify": "SUPERVISOR", "reward": "CONTRACT"}}'::jsonb, '{"CONSTRUCTION_WORK_DONE"}', 20),
  ('BURKOLO', 'wf.tiler', 'Burkoló', 'CONSTRUCTION', 'BURKOLO', '{"EPITOIPARI_KEPESITES"}', 'MUNKARUHA_OVERALL', '{"SZERSZAM"}', NULL, '{"FAZIS": {"name": "Burkolási munkafázis", "states": ["MATERIALS_RESERVED", "IN_PROGRESS", "COMPLETED", "CERTIFIED"], "adapter": {"CONSTRUCTION_WORK_DONE": "COMPLETED"}, "minSeconds": {"COMPLETED": 120}, "verify": "SUPERVISOR", "reward": "CONTRACT"}}'::jsonb, '{"CONSTRUCTION_WORK_DONE"}', 20),
  ('VILLANYSZERELO', 'wf.electrician', 'Villanyszerelő', 'CONSTRUCTION', 'VILLANYSZERELO', '{"VILLANYSZERELO_KEPESITES"}', 'MUNKARUHA_OVERALL', '{"SZERSZAM"}', NULL, '{"FAZIS": {"name": "Villanyszerelési munkafázis", "states": ["MATERIALS_RESERVED", "IN_PROGRESS", "COMPLETED", "CERTIFIED"], "adapter": {"CONSTRUCTION_WORK_DONE": "COMPLETED"}, "minSeconds": {"COMPLETED": 120}, "verify": "SUPERVISOR", "reward": "CONTRACT"}}'::jsonb, '{"CONSTRUCTION_WORK_DONE"}', 20),
  ('VIZSZERELO', 'wf.plumber', 'Vízszerelő', 'CONSTRUCTION', 'VIZSZERELO', '{"EPITOIPARI_KEPESITES"}', 'MUNKARUHA_OVERALL', '{"SZERSZAM"}', NULL, '{"FAZIS": {"name": "Vízszerelési munkafázis", "states": ["MATERIALS_RESERVED", "IN_PROGRESS", "COMPLETED", "CERTIFIED"], "adapter": {"CONSTRUCTION_WORK_DONE": "COMPLETED"}, "minSeconds": {"COMPLETED": 120}, "verify": "SUPERVISOR", "reward": "CONTRACT"}}'::jsonb, '{"CONSTRUCTION_WORK_DONE"}', 20),
  ('ASZTALOS', 'wf.carpenter', 'Asztalos', 'CONSTRUCTION', 'ASZTALOS', '{"EPITOIPARI_KEPESITES"}', 'MUNKARUHA_OVERALL', '{"SZERSZAM"}', NULL, '{"FAZIS": {"name": "Asztalosmunka", "states": ["MATERIALS_RESERVED", "IN_PROGRESS", "COMPLETED", "CERTIFIED"], "adapter": {"CONSTRUCTION_WORK_DONE": "COMPLETED"}, "minSeconds": {"COMPLETED": 120}, "verify": "SUPERVISOR", "reward": "CONTRACT"}}'::jsonb, '{"CONSTRUCTION_WORK_DONE"}', 20),
  ('KARBANTARTO', 'wf.maintenance', 'Általános karbantartó', 'CONSTRUCTION', 'KARBANTARTO', '{}', 'MUNKARUHA_OVERALL', '{"SZERSZAM"}', NULL, '{"FAZIS": {"name": "Karbantartási munka", "states": ["MATERIALS_RESERVED", "IN_PROGRESS", "COMPLETED", "CERTIFIED"], "adapter": {"CONSTRUCTION_WORK_DONE": "COMPLETED"}, "minSeconds": {"COMPLETED": 120}, "verify": "SUPERVISOR", "reward": "CONTRACT"}}'::jsonb, '{"CONSTRUCTION_WORK_DONE"}', 20),
  ('MEZOGAZDASAGI', 'wf.agriculture', 'Mezőgazdasági dolgozó', 'RESOURCE', 'MEZOGAZDASAGI', '{}', 'MUNKARUHA_OVERALL', '{}', 'TRAKTOR', '{"VETES": {"name": "Vetés", "states": ["STARTED", "SOWN"], "adapter": {"FIELD_WORK_DONE": "SOWN"}, "minSeconds": {"SOWN": 60}, "verify": "ADAPTER", "reward": "CONTRACT"}, "ARATAS": {"name": "Betakarítás", "states": ["STARTED", "HARVESTED"], "adapter": {"FIELD_WORK_DONE": "HARVESTED"}, "minSeconds": {"HARVESTED": 60}, "verify": "ADAPTER", "reward": "CONTRACT"}}'::jsonb, '{"FIELD_WORK_DONE"}', 20),
  ('HALASZ', 'wf.fishing', 'Halász', 'RESOURCE', 'HALASZ', '{"HALASZJEGY"}', NULL, '{"HORGASZBOT"}', NULL, '{"KITERMELES": {"name": "Halászat", "states": ["STARTED", "EXTRACTED", "STORED"], "adapter": {"RESOURCE_GATHERED": "EXTRACTED"}, "minSeconds": {"EXTRACTED": 60}, "verify": "ADAPTER", "reward": "PIECE"}}'::jsonb, '{"RESOURCE_GATHERED"}', 20),
  ('BANYASZ', 'wf.mining', 'Bányász', 'RESOURCE', 'BANYASZ', '{"GEPKEZELO"}', 'MUNKARUHA_OVERALL', '{"CSAKANY"}', NULL, '{"KITERMELES": {"name": "Bányászat", "states": ["STARTED", "EXTRACTED", "STORED"], "adapter": {"RESOURCE_GATHERED": "EXTRACTED"}, "minSeconds": {"EXTRACTED": 60}, "verify": "ADAPTER", "reward": "PIECE"}}'::jsonb, '{"RESOURCE_GATHERED"}', 20),
  ('ERDESZ', 'wf.forestry', 'Erdészeti dolgozó', 'RESOURCE', 'ERDESZ', '{}', 'MUNKARUHA_OVERALL', '{"LANCFURESZ"}', NULL, '{"KITERMELES": {"name": "Fakitermelés", "states": ["STARTED", "EXTRACTED", "STORED"], "adapter": {"RESOURCE_GATHERED": "EXTRACTED"}, "minSeconds": {"EXTRACTED": 60}, "verify": "ADAPTER", "reward": "PIECE"}}'::jsonb, '{"RESOURCE_GATHERED"}', 20),
  ('HULLADEKGYUJTO', 'wf.waste', 'Hulladékgyűjtő', 'RESOURCE', 'HULLADEKGYUJTO', '{}', 'MUNKARUHA_OVERALL', '{}', 'KUKASAUTO', '{"KITERMELES": {"name": "Hulladékgyűjtési kör", "states": ["STARTED", "EXTRACTED", "STORED"], "adapter": {"RESOURCE_GATHERED": "EXTRACTED"}, "minSeconds": {"EXTRACTED": 60}, "verify": "ADAPTER", "reward": "PIECE"}}'::jsonb, '{"RESOURCE_GATHERED"}', 20),
  ('UJRAHASZNOSITO', 'wf.recycling', 'Újrahasznosító', 'RESOURCE', 'UJRAHASZNOSITO', '{}', 'MUNKARUHA_OVERALL', '{}', NULL, '{"FELDOLGOZAS": {"name": "Újrahasznosítás", "states": ["STARTED", "PROCESSED"], "adapter": {}, "minSeconds": {"PROCESSED": 60}, "verify": "SERVER", "reward": "PIECE"}}'::jsonb, '{}', 20),
  ('GYARI', 'wf.factory', 'Gyári munkás', 'RESOURCE', 'GYARI', '{}', 'MUNKARUHA_OVERALL', '{}', NULL, '{"GYARTAS": {"name": "Gyártási műszakfeladat", "states": ["STARTED", "COMPLETED"], "adapter": {}, "minSeconds": {"COMPLETED": 60}, "verify": "SERVER", "reward": "CONTRACT"}}'::jsonb, '{}', 20),
  ('ELADO', 'wf.retail', 'Bolti eladó', 'COMMERCIAL', 'ELADO', '{}', NULL, '{"PENZTARGEP"}', NULL, '{"ELADAS": {"name": "Kiszolgálás (valódi bolti eladás)", "states": ["SERVED"], "adapter": {}, "minSeconds": {}, "verify": "SERVER", "reward": "COMMISSION"}}'::jsonb, '{}', 200),
  ('SZAKACS', 'wf.cook', 'Szakács', 'COMMERCIAL', 'SZAKACS', '{"SZAKACS"}', 'SZAKACSKABAT', '{}', NULL, '{"FOZES": {"name": "Főzés (valódi alapanyagból)", "states": ["COOKING", "COOKED"], "adapter": {}, "minSeconds": {"COOKED": 20}, "verify": "SERVER", "reward": "PIECE"}}'::jsonb, '{}', 60),
  ('PINCER', 'wf.restaurant', 'Éttermi dolgozó', 'COMMERCIAL', 'PINCER', '{}', NULL, '{}', NULL, '{"KISZOLGALAS": {"name": "Kiszolgálás (étterem)", "states": ["SERVED"], "adapter": {}, "minSeconds": {}, "verify": "SERVER", "reward": "COMMISSION"}}'::jsonb, '{}', 200),
  ('RAKTAROS', 'wf.warehouse', 'Raktáros', 'COMMERCIAL', 'RAKTAROS', '{"TARGONCA"}', 'MUNKARUHA_OVERALL', '{}', NULL, '{"BEVETELEZES": {"name": "Bevételezés / komissiózás", "states": ["STARTED", "CHECKED"], "adapter": {}, "minSeconds": {"CHECKED": 30}, "verify": "SERVER", "reward": "PIECE"}}'::jsonb, '{}', 60),
  ('INGATLANKOZVETITO', 'wf.realestate', 'Ingatlanközvetítő', 'COMMERCIAL', 'INGATLANKOZVETITO', '{"INGATLAN_KEPESITES"}', NULL, '{}', NULL, '{"KOZVETITES": {"name": "Ingatlanközvetítés", "states": ["LISTED", "SOLD"], "adapter": {}, "minSeconds": {}, "verify": "SERVER", "reward": "COMMISSION"}}'::jsonb, '{}', 20),
  ('JARMUKERESKEDO', 'wf.cardealer', 'Járműkereskedő', 'COMMERCIAL', 'JARMUKERESKEDO', '{}', NULL, '{}', NULL, '{"ELADAS": {"name": "Járműeladás", "states": ["SOLD"], "adapter": {}, "minSeconds": {}, "verify": "SERVER", "reward": "COMMISSION"}}'::jsonb, '{}', 20),
  ('BIZTOSITASI', 'wf.insurance', 'Biztosítási ügyintéző', 'COMMERCIAL', 'BIZTOSITASI', '{"BIZTOSITASI_KEPESITES"}', NULL, '{}', NULL, '{"KOTVENY": {"name": "Kötvénykötés", "states": ["ISSUED"], "adapter": {}, "minSeconds": {}, "verify": "SERVER", "reward": "COMMISSION"}}'::jsonb, '{}', 60),
  ('BANKI', 'wf.bank', 'Banki ügyintéző', 'COMMERCIAL', 'BANKI', '{}', NULL, '{}', NULL, '{"UGYINTEZES": {"name": "Ügyfélügyintézés", "states": ["OPENED", "SERVED"], "adapter": {}, "minSeconds": {"SERVED": 30}, "verify": "CUSTOMER", "reward": "CONTRACT"}}'::jsonb, '{}', 40),
  ('BIZTONSAGI_OR', 'wf.security', 'Biztonsági őr', 'COMMERCIAL', 'BIZTONSAGI_OR', '{"VAGYONOR_IGAZOLVANY"}', 'BIZTONSAGI_EGYENRUHA', '{}', NULL, '{"ORJARAT": {"name": "Őrjárat", "states": ["PATROLLING", "COMPLETED"], "adapter": {"SECURITY_ROUND_DONE": "COMPLETED"}, "minSeconds": {"COMPLETED": 120}, "verify": "ADAPTER", "reward": "CONTRACT"}}'::jsonb, '{"SECURITY_ROUND_DONE"}', 20),
  ('UJSAGIRO', 'wf.journalism', 'Újságíró', 'COMMERCIAL', 'UJSAGIRO', '{}', NULL, '{}', NULL, '{"CIKK": {"name": "Hírcikk", "states": ["DRAFT", "REVIEW", "PUBLISHED"], "adapter": {}, "minSeconds": {}, "verify": "SUPERVISOR", "reward": "PIECE"}}'::jsonb, '{}', 20),
  ('KONYVELO', 'wf.accounting', 'Könyvelő', 'COMMERCIAL', 'KONYVELO', '{"KONYVELOI_KEPESITES"}', NULL, '{}', NULL, '{"BESZAMOLO": {"name": "Könyvelési beszámoló", "states": ["PREPARED", "DELIVERED"], "adapter": {}, "minSeconds": {"DELIVERED": 30}, "verify": "CUSTOMER", "reward": "PIECE"}}'::jsonb, '{}', 20),
  ('UGYVED', 'wf.legal', 'Ügyvéd', 'COMMERCIAL', 'UGYVED', '{}', NULL, '{}', NULL, '{"MEGBIZAS": {"name": "Ügyvédi megbízás", "states": ["ACCEPTED", "REPRESENTED", "CLOSED"], "adapter": {}, "minSeconds": {}, "verify": "CUSTOMER", "reward": "PIECE"}}'::jsonb, '{}', 20),
  ('KOZUTKEZELO', 'wf.roads', 'Közútkezelő', 'COMMERCIAL', 'KOZUTKEZELO', '{}', 'MUNKARUHA_OVERALL', '{}', 'MUNKAGEP', '{"UTJAVITAS": {"name": "Útjavítás / karbantartás", "states": ["IN_PROGRESS", "COMPLETED"], "adapter": {"ROADWORK_DONE": "COMPLETED"}, "minSeconds": {"COMPLETED": 120}, "verify": "ADAPTER", "reward": "CONTRACT"}}'::jsonb, '{"ROADWORK_DONE"}', 20),
  ('MENTOS', 'wf.ems', 'Mentőszolgálat', 'PUBLIC', 'MENTOS', '{"MENTOS_KEPESITES"}', 'EGYENRUHA_MENTOS', '{"ELSOSEGELY"}', 'MENTOAUTO', '{"BETEGSZALLITAS": {"name": "Betegellátás és -szállítás", "states": ["DISPATCHED", "ON_SCENE", "TREATING", "TRANSPORTING", "HANDED_OVER"], "adapter": {"EMS_ON_SCENE": "ON_SCENE", "EMS_HANDOVER": "HANDED_OVER"}, "minSeconds": {"HANDED_OVER": 60}, "verify": "ADAPTER", "reward": "CONTRACT"}}'::jsonb, '{"EMS_HANDOVER","EMS_ON_SCENE"}', 30),
  ('TUZOLTO', 'wf.fire', 'Tűzoltóság', 'PUBLIC', 'TUZOLTO', '{}', 'EGYENRUHA_TUZOLTO', '{"VEDORUHA"}', 'TUZOLTOAUTO', '{"TUZOLTAS": {"name": "Tűzoltás / műszaki mentés", "states": ["EN_ROUTE", "ON_SCENE", "CONTAINED", "EXTINGUISHED"], "adapter": {"FIRE_ON_SCENE": "ON_SCENE", "FIRE_CONTAINED": "CONTAINED", "FIRE_OUT": "EXTINGUISHED"}, "minSeconds": {"EXTINGUISHED": 60}, "verify": "ADAPTER", "reward": "CONTRACT"}}'::jsonb, '{"FIRE_CONTAINED","FIRE_ON_SCENE","FIRE_OUT"}', 30);

-- a munkakörök a szakmamodulhoz kötve (állásportál-szűrés, követelmények)
INSERT INTO sdk_modules(id, name, version, dependencies, config_schema, config, status, builtin) VALUES
  ('wf.core', 'NEMESIS Job Engine (munkavégzési keretrendszer)', '9.0.0-dev', '{"core.sdk": "^6.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.business', 'NEMESIS Business 2.0', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.demand', 'Keresletvezérelt NPC-megrendelések', '9.0.0-dev', '{"wf.core": "^9.0.0-dev", "wf.business": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.trucking', 'Szakma: Kamionsofőr', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.taxi', 'Szakma: Taxis', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.bus', 'Szakma: Buszsofőr', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.courier', 'Szakma: Futár', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.tow', 'Szakma: Autómentő', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.mechanic', 'Szakma: Autószerelő', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.construction', 'Szakma: Építőipari vállalkozás', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.mason', 'Szakma: Kőműves', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.painter', 'Szakma: Festő', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.tiler', 'Szakma: Burkoló', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.electrician', 'Szakma: Villanyszerelő', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.plumber', 'Szakma: Vízszerelő', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.carpenter', 'Szakma: Asztalos', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.maintenance', 'Szakma: Általános karbantartó', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.agriculture', 'Szakma: Mezőgazdasági dolgozó', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.fishing', 'Szakma: Halász', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.mining', 'Szakma: Bányász', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.forestry', 'Szakma: Erdészeti dolgozó', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.waste', 'Szakma: Hulladékgyűjtő', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.recycling', 'Szakma: Újrahasznosító', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.factory', 'Szakma: Gyári munkás', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.retail', 'Szakma: Bolti eladó', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.cook', 'Szakma: Szakács', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.restaurant', 'Szakma: Éttermi dolgozó', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.warehouse', 'Szakma: Raktáros', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.realestate', 'Szakma: Ingatlanközvetítő', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.cardealer', 'Szakma: Járműkereskedő', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.insurance', 'Szakma: Biztosítási ügyintéző', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.bank', 'Szakma: Banki ügyintéző', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.security', 'Szakma: Biztonsági őr', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.journalism', 'Szakma: Újságíró', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.accounting', 'Szakma: Könyvelő', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.legal', 'Szakma: Ügyvéd', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.roads', 'Szakma: Közútkezelő', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.ems', 'Szakma: Mentőszolgálat', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true),
  ('wf.fire', 'Szakma: Tűzoltóság', '9.0.0-dev', '{"wf.core": "^9.0.0-dev"}'::jsonb, '{}', '{}', 'ACTIVE', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO crop_types(code, name, seed_item, seed_per_ha, output_item, yield_per_ha, grow_hours, machine_class) VALUES
  ('BUZA', 'Búza', 'VETOMAG_BUZA', 20, 'BUZA', 400, 72, 'TRAKTOR'),
  ('BURGONYA', 'Burgonya', 'VETOMAG_BURGONYA', 25, 'BURGONYA', 300, 96, 'TRAKTOR'),
  ('PAPRIKA', 'Paprika', 'VETOMAG_PAPRIKA', 10, 'PAPRIKA', 150, 120, NULL),
  ('PAMUT', 'Pamut', 'VETOMAG_PAMUT', 15, 'PAMUT', 120, 96, 'TRAKTOR');

INSERT INTO land_parcels(public_id, name, area_ha, soil_quality, list_price, lease_price, status) VALUES
  ('FOLD-0001', 'Alföldi tábla 1', 5, 80, 4500000, 60000, 'STATE'),
  ('FOLD-0002', 'Alföldi tábla 2', 8, 70, 6200000, 85000, 'STATE'),
  ('FOLD-0003', 'Dunamenti tábla', 3, 90, 3400000, 45000, 'STATE'),
  ('FOLD-0004', 'Pesti peremkert', 1.5, 75, 1900000, 25000, 'STATE'),
  ('FOLD-0005', 'Tiszaháti tábla', 10, 65, 7000000, 95000, 'STATE'),
  ('FOLD-0006', 'Mátraalji kert', 2, 85, 2600000, 35000, 'STATE');

INSERT INTO resource_nodes(code, kind, name, item_code, capacity, available, regen_per_day, per_task_max, operating_cost, required_tool) VALUES
  ('TO_BALATONI', 'FISHING', 'Balatoni halászterület', 'HAL', 400, 400, 60, 15, 800, 'HORGASZBOT'),
  ('TO_DUNAI', 'FISHING', 'Dunai halászterület', 'HAL', 300, 300, 45, 12, 700, 'HORGASZBOT'),
  ('BANYA_ERC', 'MINING', 'Rudabányai érclelőhely', 'VASERC', 3000, 3000, 150, 200, 6000, 'CSAKANY'),
  ('BANYA_MESZKO', 'MINING', 'Gerecsei kőfejtő', 'MESZKO', 5000, 5000, 300, 300, 4000, 'CSAKANY'),
  ('BANYA_HOMOK', 'MINING', 'Szentendrei homokbánya', 'HOMOK', 8000, 8000, 600, 500, 2500, NULL),
  ('ERDO_BUKK', 'FORESTRY', 'Bükki erdőrészlet', 'FA_RONK', 200, 200, 10, 6, 3000, 'LANCFURESZ'),
  ('ERDO_ORSEG', 'FORESTRY', 'Őrségi erdőrészlet', 'FA_RONK', 150, 150, 8, 5, 3000, 'LANCFURESZ'),
  ('HULL_VIII', 'WASTE', 'VIII. kerületi gyűjtőpont', 'HULLADEK', 2000, 2000, 800, 300, 1500, NULL),
  ('HULL_XIII', 'WASTE', 'XIII. kerületi gyűjtőpont', 'HULLADEK', 2000, 2000, 800, 300, 1500, NULL);

INSERT INTO bus_lines(code, name, institution_id, stops, ticket_price, departures) VALUES
  ('7', '7-es busz – Bosnyák tér ↔ Kelenföld', (SELECT id FROM institutions WHERE code = 'KOZLEKEDES'), '[{"code": "BOSNYAK", "name": "Bosnyák tér"}, {"code": "KELETI", "name": "Keleti pályaudvar"}, {"code": "ASTORIA", "name": "Astoria"}, {"code": "FERENCIEK", "name": "Ferenciek tere"}, {"code": "KELENFOLD", "name": "Kelenföld vasútállomás"}]'::jsonb, 450, '{"06:00","07:00","08:00","12:00","16:00","18:00"}'),
  ('105', '105-ös busz – Apor Vilmos tér ↔ Gyöngyösi utca', (SELECT id FROM institutions WHERE code = 'KOZLEKEDES'), '[{"code": "APOR", "name": "Apor Vilmos tér"}, {"code": "DEAK", "name": "Deák Ferenc tér"}, {"code": "NYUGATI", "name": "Nyugati pályaudvar"}, {"code": "GYONGYOSI", "name": "Gyöngyösi utca"}]'::jsonb, 450, '{"06:30","09:30","13:30","17:30"}');

INSERT INTO demand_profiles(code, kind, name, base_per_day, price_min, price_max, price_elasticity_pct, params, test_only) VALUES
  ('NPC_TAXI', 'TAXI', 'NPC taxiutas (tesztkörnyezet)', 20, 1500, 6000, 60, '{}'::jsonb, true),
  ('NPC_CSOMAG', 'COURIER', 'Céges csomagküldés', 40, 1200, 3500, 50, '{}'::jsonb, false),
  ('NPC_FUVAR', 'FREIGHT', 'Nagykereskedelmi fuvar', 10, 30000, 120000, 40, '{"item": "BUZA", "qty": 200}'::jsonb, false),
  ('NPC_SZERVIZ', 'SERVICE', 'Flotta-karbantartás (NPC cég)', 6, 20000, 90000, 40, '{}'::jsonb, false),
  ('NPC_EPITES', 'CONSTRUCTION', 'Lakásfelújítás (NPC megrendelő)', 2, 300000, 1200000, 30, '{}'::jsonb, false),
  ('NPC_BOLT', 'RETAIL', 'Lakossági vásárlás (NPC kereslet)', 200, 300, 3000, 80, '{}'::jsonb, false),
  ('NPC_VONTATAS', 'TOW', 'Lerobbant jármű (NPC)', 6, 12000, 30000, 30, '{}'::jsonb, true),
  ('NPC_UTJAVITAS', 'ROADWORK', 'Önkormányzati útjavítás', 4, 40000, 90000, 20, '{}'::jsonb, false),
  ('NPC_ORZES', 'SECURITY', 'Rendezvénybiztosítás (NPC)', 2, 30000, 80000, 30, '{}'::jsonb, false);

-- újrahasznosítás: hulladékból műanyag (a meglévő gyártási receptrendszerben, kapacitással és költséggel)
INSERT INTO recipes(code, name, category, output_item, output_qty, inputs, duration_min, labor_hours, energy_kwh, extra_cost, site_kind, quality) VALUES
  ('UJRAHASZNOSITAS', 'Műanyag-újrahasznosítás', 'Feldolgozás', 'MUANYAG', 10, '[{"item": "HULLADEK", "qty": 40}]', 60, 1.0, 30, 500, 'FACTORY', 60)
ON CONFLICT (code) DO NOTHING;

-- NPC flotta (Közlekedési Hatóság): a keresletvezérelt flottakarbantartási megrendelések járművei
INSERT INTO vehicles(plate, vin, registration_no, model_code, owner_institution_id, insured_until, purchase_price) SELECT v.plate, v.vin, 'FORG-' || v.plate, 'PANNON_CITY', i.id, now() + interval '1 year', 4500000 FROM institutions i, (VALUES ('NPC-001','NPCFLOTTA00000001'),('NPC-002','NPCFLOTTA00000002'),('NPC-003','NPCFLOTTA00000003')) v(plate, vin) WHERE i.code = 'KOZLEKEDES' ON CONFLICT DO NOTHING;

-- nincs végtelen nyersanyag: a bemenet nélküli mezőgazdasági receptek kikapcsolva – termény csak földterületen, vetőmagból, ciklussal
UPDATE recipes SET active = false, updated_at = now() WHERE site_kind = 'FARM' AND inputs = '[]'::jsonb;

-- vetőmag NPC-beszerzési forrásból (napi korláttal, árazással – a meglévő npc_sources rendszerben)
INSERT INTO npc_sources(code, name, item_code, unit_price, base_price, min_price, max_price, daily_limit, available, sold_today, last_reset, active) VALUES
  ('IMP_VETOMAG_BUZA', 'Búza vetőmag (vetőmag-nagykereskedés)', 'VETOMAG_BUZA', 220, 220, 110, 660, 2000, 2000, 0, CURRENT_DATE, true),
  ('IMP_VETOMAG_BURGONYA', 'Vetőburgonya (vetőmag-nagykereskedés)', 'VETOMAG_BURGONYA', 260, 260, 130, 780, 2000, 2000, 0, CURRENT_DATE, true),
  ('IMP_VETOMAG_PAPRIKA', 'Paprika palánta (csomag) (vetőmag-nagykereskedés)', 'VETOMAG_PAPRIKA', 400, 400, 200, 1200, 2000, 2000, 0, CURRENT_DATE, true),
  ('IMP_VETOMAG_PAMUT', 'Pamut vetőmag (vetőmag-nagykereskedés)', 'VETOMAG_PAMUT', 300, 300, 150, 900, 2000, 2000, 0, CURRENT_DATE, true)
ON CONFLICT (code) DO NOTHING;
