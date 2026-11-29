-- CORE 8.0 törzsadatok (magyar rendőrségi jellegű, fiktív). A tulajdonos mindent módosíthat a felületen.

-- új IC-jogok a meglévő rendőrségi rangokhoz (alapjogok; az egységjogok a beosztással, szolgálatban aktiválódnak)
UPDATE institution_ranks r SET permissions = (SELECT array_agg(DISTINCT x) FROM unnest(r.permissions || ARRAY['police.traffic','police.custody','police.investigate','police.equipment','dispatch.radio']) x)
  FROM institutions i WHERE i.id = r.institution_id AND i.code = 'RENDORSEG';
UPDATE institution_ranks r SET permissions = (SELECT array_agg(DISTINCT x) FROM unnest(r.permissions || ARRAY['police.unit.manage','police.promote','police.review']) x)
  FROM institutions i WHERE i.id = r.institution_id AND i.code = 'RENDORSEG' AND r.level >= 3;
-- további konfigurálható rendfokozatok (a meglévő négy megmarad)
INSERT INTO institution_ranks(institution_id, code, name, level, salary_hourly, permissions)
SELECT i.id, x.code, x.name, x.level, x.salary, x.perms FROM institutions i, (VALUES
  ('ZASZLOS', 'Zászlós', 2, 4200, ARRAY['police.mdt','police.case','police.fine','police.arrest','police.evidence','police.bolo','police.warrant','dispatch.view','dispatch.manage','police.traffic','police.custody','police.investigate','police.equipment','dispatch.radio']),
  ('ORNAGY', 'Őrnagy', 4, 5600, ARRAY['police.mdt','police.case','police.fine','police.arrest','police.evidence','police.bolo','police.warrant','police.reports','dispatch.view','dispatch.manage','faction.manage','police.traffic','police.custody','police.investigate','police.equipment','dispatch.radio','police.unit.manage','police.promote','police.review']),
  ('EZREDES', 'Ezredes', 5, 7400, ARRAY['police.mdt','police.case','police.fine','police.arrest','police.evidence','police.bolo','police.warrant','police.reports','police.audit','dispatch.view','dispatch.manage','faction.manage','police.traffic','police.custody','police.investigate','police.equipment','dispatch.radio','police.unit.manage','police.promote','police.review','police.discipline'])
) AS x(code, name, level, salary, perms) WHERE i.code = 'RENDORSEG' AND NOT EXISTS (SELECT 1 FROM institution_ranks r WHERE r.institution_id = i.id AND r.code = x.code);
UPDATE institution_ranks r SET permissions = (SELECT array_agg(DISTINCT x) FROM unnest(r.permissions || ARRAY['police.discipline']) x)
  FROM institutions i WHERE i.id = r.institution_id AND i.code = 'RENDORSEG' AND r.code = 'KAPITANY';

-- szervezeti egységek (fiktív, budapesti jellegű)
INSERT INTO police_units(code, name, kind, institution_id, district, permissions, max_members)
SELECT x.code, x.name, x.kind, i.id, x.district, x.perms, x.maxm FROM institutions i, (VALUES
  ('BRFK', 'NEMESIS Budapesti Rendőr-főkapitányság', 'KAPITANYSAG', NULL, ARRAY[]::text[], NULL::int),
  ('V-KER', 'V. kerületi Rendőrkapitányság', 'KAPITANYSAG', 'V.', ARRAY[]::text[], NULL),
  ('VIII-KER', 'VIII. kerületi Rendőrkapitányság', 'KAPITANYSAG', 'VIII.', ARRAY[]::text[], NULL),
  ('JAROR', 'Járőrszolgálati Osztály', 'JAROR', NULL, ARRAY[]::text[], NULL),
  ('KOZL', 'Közlekedésrendészeti Osztály', 'KOZLEKEDES', NULL, ARRAY['police.traffic.camera','police.impound.release'], NULL),
  ('BUN', 'Bűnügyi Osztály', 'BUNUGYI', NULL, ARRAY['police.investigate.lead','police.lab'], NULL),
  ('NYOM', 'Nyomozó Alosztály', 'NYOMOZO', NULL, ARRAY['police.investigate.lead','police.lab','police.camera'], NULL),
  ('KULONL', 'Különleges Műveleti Egység', 'KULONLEGES', NULL, ARRAY['police.special','police.special.command'], 24),
  ('BELSO', 'Belső Ellenőrzési Osztály', 'BELSO_ELLENORZES', NULL, ARRAY['police.ia','police.audit'], 8),
  ('AKAD', 'NEMESIS Rendőrakadémia', 'AKADEMIA', NULL, ARRAY['police.training'], NULL)
) AS x(code, name, kind, district, perms, maxm) WHERE i.code = 'RENDORSEG' ON CONFLICT (code) DO NOTHING;
UPDATE police_units SET parent_id = (SELECT id FROM police_units WHERE code = 'BRFK') WHERE code <> 'BRFK' AND parent_id IS NULL;

-- képzések (virtuális vizsga: szerveroldali kérdéssor a képzési anyagból – nem valós rendőri tananyag)
INSERT INTO police_trainings(code, name, kind, unit_kind, min_rank_level, questions, pass_pct, validity_days, description) VALUES
  ('ALAPKEPZES', 'Rendőri alapképzés', 'ALAP', NULL, 1, 6, 80, NULL, 'Szolgálati szabályzat, jogalap, intézkedési rend (fiktív játékszabályok).'),
  ('KOZL_ALAP', 'Közlekedésrendészeti képzés', 'KOZLEKEDES', 'KOZLEKEDES', 1, 5, 80, 365, 'Igazoltatás, okmányellenőrzés, traffipax-nyilvántartás.'),
  ('NYOMOZOI', 'Nyomozói képzés', 'NYOMOZAS', 'NYOMOZO', 2, 6, 80, NULL, 'Ügykezelés, bizonyítéklánc, kihallgatási rend.'),
  ('DISZPECSER', 'Diszpécserképzés', 'DISZPECSER', NULL, 1, 4, 75, NULL, 'Riasztások, egységirányítás, rádióforgalmazás.'),
  ('SZOLG_JARMU', 'Szolgálati járművezetés', 'JARMU', NULL, 1, 4, 75, 730, 'Szolgálati jármű átvétele, megkülönböztető jelzés (fiktív szabályok).'),
  ('KULONLEGES', 'Különleges műveleti alapképzés', 'KULONLEGES', 'KULONLEGES', 2, 6, 90, 180, 'Virtuális szerepjátékos gyakorlat – valós taktikai tartalom nélkül.'),
  ('VEZETOI', 'Rendőri vezetőképzés', 'VEZETES', NULL, 3, 5, 80, NULL, 'Egységvezetés, értékelés, fegyelmi eljárás rendje.')
ON CONFLICT (code) DO NOTHING;
INSERT INTO police_rank_requirements(rank_code, required_trainings, min_days_in_rank, min_avg_review) VALUES
  ('JARORI', '{ALAPKEPZES}', 0, 0), ('ZASZLOS', '{ALAPKEPZES}', 3, 3.0), ('ORMESTER', '{ALAPKEPZES}', 3, 3.0),
  ('HADNAGY', '{ALAPKEPZES,VEZETOI}', 7, 3.5), ('KAPITANY', '{ALAPKEPZES,VEZETOI}', 14, 3.5), ('ORNAGY', '{ALAPKEPZES,VEZETOI}', 14, 3.5), ('EZREDES', '{ALAPKEPZES,VEZETOI}', 30, 4.0)
ON CONFLICT (rank_code) DO NOTHING;

-- eszközkatalógus: belső NEMESIS azonosító, magyar név, kategória, jogosultság, licenc- és integrációs állapot.
-- A tényleges magyar járműmodellek, egyenruhák, textúrák és feliratok KÉSŐBBI verzióban készülnek – itt csak az adatmodell.
INSERT INTO police_assets(code, name_hu, category, checkout, required_perm, required_training, required_unit_kind, license_status, integration_status, stock, notes) VALUES
  ('NMS-RND-AUTO-01', 'Járőrautó (kék-fehér, „RENDŐRSÉG” felirattal)', 'JAROR_AUTO', true, 'police.mdt', 'SZOLG_JARMU', NULL, 'SAJAT_TERVEZES', 'CSAK_ADATMODELL', NULL, 'Modell, festés, fényhíd későbbi verzióban.'),
  ('NMS-RND-TEREP-01', 'Rendőrségi terepjáró', 'TEREPJARO', true, 'police.mdt', 'SZOLG_JARMU', NULL, 'SAJAT_TERVEZES', 'CSAK_ADATMODELL', NULL, ''),
  ('NMS-RND-MOTOR-01', 'Közlekedésrendészeti motor', 'MOTOR', true, 'police.traffic', 'KOZL_ALAP', 'KOZLEKEDES', 'SAJAT_TERVEZES', 'CSAK_ADATMODELL', NULL, ''),
  ('NMS-RND-KUL-01', 'Különleges egység szállítójárműve', 'KULONLEGES_JARMU', true, 'police.special', 'KULONLEGES', 'KULONLEGES', 'SAJAT_TERVEZES', 'CSAK_ADATMODELL', NULL, ''),
  ('NMS-RND-RENDSZAM', 'Magyar rendőrségi rendszám (RR-sorozat, fiktív formátum)', 'RENDSZAM', false, NULL, NULL, NULL, 'SAJAT_TERVEZES', 'CSAK_ADATMODELL', NULL, 'Formátum: RR-123 (fiktív); játékbeli tábla későbbi verzióban.'),
  ('NMS-RND-EGYEN-01', 'Rendőrségi szolgálati egyenruha', 'EGYENRUHA', true, 'police.mdt', 'ALAPKEPZES', NULL, 'SAJAT_TERVEZES', 'NINCS_INTEGRALVA', NULL, 'Ruházati modell későbbi verzióban.'),
  ('NMS-RND-MELL-01', 'Láthatósági mellény „RENDŐRSÉG”', 'MELLENY', true, 'police.mdt', NULL, NULL, 'SAJAT_TERVEZES', 'NINCS_INTEGRALVA', NULL, ''),
  ('NMS-RND-RADIO-01', 'Szolgálati rádió (NEMESIS Connect rádiócsatornák)', 'RADIO', true, 'dispatch.radio', NULL, NULL, 'SAJAT_TERVEZES', 'CSAK_ADATMODELL', NULL, 'Szöveges csatorna működik; hang (LiveKit) ellenőrizetlen.'),
  ('NMS-RND-BILINCS', 'Bilincs', 'BILINCS', true, 'police.arrest', 'ALAPKEPZES', NULL, 'SAJAT_TERVEZES', 'NINCS_INTEGRALVA', NULL, 'A fizikai bilincselés hiteles játékadaptert igényel.'),
  ('NMS-RND-BIZ-01', 'Helyszínelő készlet (fiktív bizonyítékgyűjtő felszerelés)', 'BIZONYITEK_KESZLET', true, 'police.evidence', NULL, NULL, 'SAJAT_TERVEZES', 'CSAK_ADATMODELL', NULL, ''),
  ('NMS-RND-TESTKAM', 'Szolgálati testkamera', 'KAMERA', true, 'police.mdt', NULL, NULL, 'SAJAT_TERVEZES', 'MOCK_ADAPTER', NULL, 'Eseménymetaadat; játékbeli kép csak hiteles adapterrel.'),
  ('NMS-RND-KUL-FELSZ', 'Különleges egység védőfelszerelése (absztrakt)', 'KULONLEGES_FELSZERELES', true, 'police.special', 'KULONLEGES', 'KULONLEGES', 'SAJAT_TERVEZES', 'NINCS_INTEGRALVA', NULL, 'Valós taktikai felszerelés-leírás nélkül.'),
  ('NMS-RND-FELIRAT', 'Rendőrkapitánysági feliratok', 'FELIRAT', false, NULL, NULL, NULL, 'SAJAT_TERVEZES', 'NINCS_INTEGRALVA', NULL, 'Épületfeliratok későbbi verzióban.'),
  ('NMS-RND-EPULET', 'Rendőrkapitánysági épület', 'EPULET', false, NULL, NULL, NULL, 'SAJAT_TERVEZES', 'NINCS_INTEGRALVA', NULL, 'A térképi helyszín (POLICE) a térképszerkesztőben.'),
  ('NMS-RND-FOGDA', 'Rendőrségi fogda', 'FOGDA', false, NULL, NULL, NULL, 'SAJAT_TERVEZES', 'NINCS_INTEGRALVA', NULL, 'Az őrizet szerveroldali állapot; a fizikai cella adapterfüggő.'),
  ('NMS-RND-AKAD', 'Rendőrakadémia épülete', 'AKADEMIA', false, NULL, NULL, NULL, 'SAJAT_TERVEZES', 'NINCS_INTEGRALVA', NULL, '')
ON CONFLICT (code) DO NOTHING;

-- riasztási szabályok bűncselekmény-kategóriánként (a riasztás SOHA nem tartalmazza az elkövető személyazonosságát)
INSERT INTO police_alert_rules(category, enabled, priority, extra_delay_s, detail_level, notify_unit_kinds) VALUES
  ('*', true, 2, 0, 'HELYSZIN_ES_TIPUS', '{JAROR}'),
  ('ROBBERY', true, 1, 0, 'HELYSZIN_ES_TIPUS', '{JAROR,BUNUGYI}'),
  ('BURGLARY', true, 2, 0, 'HELYSZIN_ES_TIPUS', '{JAROR}'),
  ('HEIST', true, 1, 0, 'HELYSZIN_ES_TIPUS', '{JAROR,KULONLEGES,BUNUGYI}'),
  ('VEHICLE', true, 3, 0, 'HELYSZIN_ES_TIPUS', '{JAROR,KOZLEKEDES}'),
  ('RACE', true, 3, 0, 'HELYSZIN', '{KOZLEKEDES}'),
  ('CONTRABAND', true, 2, 0, 'HELYSZIN', '{BUNUGYI}')
ON CONFLICT (category) DO NOTHING;

-- SDK-modulok
INSERT INTO sdk_modules(id, name, version, dependencies, config_schema, config, status, builtin) VALUES
  ('police.org', 'Rendőrségi szervezet és karrier', '8.0.0-dev', '{"core.sdk":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
  ('police.patrol', 'Járőrözés és diszpécser', '8.0.0-dev', '{"police.org":"^8.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
  ('police.radio', 'Szolgálati rádió (Connect)', '8.0.0-dev', '{"police.org":"^8.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
  ('police.traffic', 'Közlekedésrendészet', '8.0.0-dev', '{"police.org":"^8.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
  ('police.custody', 'Rendőri intézkedés és őrizet', '8.0.0-dev', '{"police.org":"^8.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
  ('police.investigation', 'Nyomozás és bizonyítékok', '8.0.0-dev', '{"police.org":"^8.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
  ('police.cameras', 'Rendőrségi kamerák', '8.0.0-dev', '{"police.org":"^8.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
  ('police.special', 'Különleges műveleti egység', '8.0.0-dev', '{"police.org":"^8.0.0-dev","police.patrol":"^8.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
  ('police.equipment', 'Rendőrségi felszerelés', '8.0.0-dev', '{"police.org":"^8.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
  ('police.ia', 'Belső ellenőrzés', '8.0.0-dev', '{"police.org":"^8.0.0-dev"}', '{}', '{}', 'ACTIVE', true),
  ('police.mdt', 'MDT 2.0', '8.0.0-dev', '{"police.org":"^8.0.0-dev"}', '{}', '{}', 'ACTIVE', true)
ON CONFLICT (id) DO NOTHING;
