-- CORE ENGINE 6.0 – NEMESIS LIFE alapadatok (katalógusok). Ezek játékszabály-adatok, nem demóadatok:
-- nincs bennük játékos, karakter, egyenleg vagy tranzakció. A tulajdonos az Owner Control Centerben módosíthatja őket.

-- ---------- SDK: beépített modulok és tervezett modulok ----------
INSERT INTO sdk_modules(id, name, version, dependencies, config_schema, config, status) VALUES
 ('core.sdk',            'NEMESIS Gameplay Module SDK',      '6.0.0-dev', '{}', '{}', '{}', 'ACTIVE'),
 ('life.vitals',         'Életállapotok',                    '6.0.0-dev', '{"core.sdk":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE'),
 ('life.food',           'Étel és ital',                     '6.0.0-dev', '{"core.sdk":"^6.0.0-dev","life.vitals":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE'),
 ('life.health',         'Egészségügy 2.0',                  '6.0.0-dev', '{"core.sdk":"^6.0.0-dev","life.vitals":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE'),
 ('life.skills',         'Képességek',                       '6.0.0-dev', '{"core.sdk":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE'),
 ('life.education',      'Oktatás és képzések',              '6.0.0-dev', '{"core.sdk":"^6.0.0-dev","life.skills":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE'),
 ('life.housing',        'Lakás 2.0',                        '6.0.0-dev', '{"core.sdk":"^6.0.0-dev","life.vitals":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE'),
 ('life.clothing',       'Ruházat',                          '6.0.0-dev', '{"core.sdk":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE'),
 ('life.relationships',  'IC kapcsolatok',                   '6.0.0-dev', '{"core.sdk":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE'),
 ('life.reputation',     'Hírnév',                           '6.0.0-dev', '{"core.sdk":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE'),
 ('life.phone',          'IC telefon',                       '6.0.0-dev', '{"core.sdk":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE'),
 ('life.interactions',   'Interakciós keretrendszer',        '6.0.0-dev', '{"core.sdk":"^6.0.0-dev","life.vitals":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE'),
 ('world.assets',        'Magyar világ – eszközkatalógus',   '6.0.0-dev', '{"core.sdk":"^6.0.0-dev"}', '{}', '{}', 'ACTIVE'),
 ('game.crime',          'Bűnözés (CORE 7.0)',               '0.0.0', '{"core.sdk":"^6.0.0-dev","life.reputation":"^6.0.0-dev","life.interactions":"^6.0.0-dev"}', '{}', '{}', 'PLANNED'),
 ('game.police',         'Rendőrségi játékmenet',            '0.0.0', '{"core.sdk":"^6.0.0-dev","life.interactions":"^6.0.0-dev"}', '{}', '{}', 'PLANNED'),
 ('game.jobs',           'Munkavégzési scriptek',            '0.0.0', '{"core.sdk":"^6.0.0-dev","life.interactions":"^6.0.0-dev","life.skills":"^6.0.0-dev"}', '{}', '{}', 'PLANNED'),
 ('game.vehicles',       'Járműscriptek',                    '0.0.0', '{"core.sdk":"^6.0.0-dev","life.interactions":"^6.0.0-dev"}', '{}', '{}', 'PLANNED'),
 ('game.fuel',           'Üzemanyag',                        '0.0.0', '{"core.sdk":"^6.0.0-dev","game.vehicles":"^0.0.0"}', '{}', '{}', 'PLANNED'),
 ('game.housing',        'Lakás – játékbeli elhelyezés',     '0.0.0', '{"core.sdk":"^6.0.0-dev","life.housing":"^6.0.0-dev"}', '{}', '{}', 'PLANNED'),
 ('game.hungarian-assets','Magyar eszközök integrációja',    '0.0.0', '{"core.sdk":"^6.0.0-dev","world.assets":"^6.0.0-dev"}', '{}', '{}', 'PLANNED'),
 ('game.hud',            'HUD',                              '0.0.0', '{"core.sdk":"^6.0.0-dev","life.vitals":"^6.0.0-dev","life.phone":"^6.0.0-dev"}', '{}', '{}', 'PLANNED'),
 ('game.npc',            'NPC',                              '0.0.0', '{"core.sdk":"^6.0.0-dev"}', '{}', '{}', 'PLANNED'),
 ('game.world-events',   'Világesemények',                   '0.0.0', '{"core.sdk":"^6.0.0-dev"}', '{}', '{}', 'PLANNED');

-- ---------- Új tárgyak a meglévő katalógusban (bolti ár = állami/NPC bolt; játékosboltok saját árat szabnak) ----------
INSERT INTO item_catalog(code, name, category, weight_g, stackable, max_stack, base_price, sold_in_shops, storage_class, is_raw) VALUES
 -- élelmiszer / gyorsétterem / étterem
 ('SZENDVICS','Tojásos szendvics','Élelmiszer',250,true,10,900,true,'HUTOTT',false),
 ('PIZZA_SZELET','Pizzaszelet','Élelmiszer',200,true,10,1100,true,'SZARAZ',false),
 ('HAMBURGER','Hamburger','Élelmiszer',300,true,10,1900,true,'SZARAZ',false),
 ('GULYAS','Gulyásleves (adag)','Élelmiszer',450,true,5,2600,true,'HUTOTT',false),
 ('PALACSINTA','Túrós palacsinta','Élelmiszer',150,true,10,700,true,'HUTOTT',false),
 ('SULT_HAL','Rántott ponty','Élelmiszer',300,true,5,2900,false,'HUTOTT',false),
 ('ALMA','Alma','Élelmiszer',180,true,20,150,true,'SZARAZ',false),
 -- alapanyagok
 ('TOJAS','Tojás','Élelmiszer',60,true,30,80,true,'HUTOTT',true),
 ('TEJ','Tej 1 l','Ital',1030,true,10,420,true,'HUTOTT',true),
 ('HUS_NYERS','Marhahús (nyers, 500 g)','Élelmiszer',500,true,10,2900,true,'HUTOTT',true),
 ('BURGONYA','Burgonya (1 kg)','Élelmiszer',1000,true,10,450,true,'SZARAZ',true),
 ('PAPRIKA','Fűszerpaprika-őrlemény','Élelmiszer',100,true,20,600,true,'SZARAZ',true),
 -- italok
 ('UDITO','Szénsavas üdítő 0,5 l','Ital',540,true,24,450,true,'FOLYEKONY',false),
 ('ENERGIAITAL','Energiaital 0,25 l','Ital',270,true,24,550,true,'FOLYEKONY',false),
 ('SOR','Sör 0,5 l','Ital',540,true,24,550,true,'FOLYEKONY',false),
 ('BOR','Vörösbor 1 dl (pohár)','Ital',110,true,10,600,true,'FOLYEKONY',false),
 ('PALINKA','Pálinka 4 cl','Ital',45,true,10,900,true,'FOLYEKONY',false),
 -- gyógyszer (virtuális, játékbeli hatással)
 ('ANTIBIOTIKUM','Antibiotikum (virtuális)','Egészség',30,true,10,4500,false,'SZARAZ',false),
 ('LAZCSILLAPITO','Lázcsillapító (virtuális)','Egészség',30,true,20,1600,true,'SZARAZ',false),
 -- bútorok és háztartási gépek (nem halmozható, egyedi példány, tulajdonossal)
 ('AGY','Franciaágy','Bútor',60000,false,1,189000,true,'SZARAZ',false),
 ('ZUHANYZO','Zuhanykabin','Bútor',45000,false,1,149000,true,'SZARAZ',false),
 ('KONYHAPULT','Konyhabútor tűzhellyel','Bútor',120000,false,1,420000,true,'SZARAZ',false),
 ('HUTOSZEKRENY','Hűtőszekrény','Bútor',55000,false,1,159000,true,'SZARAZ',false),
 ('SZEKRENY','Tárolószekrény','Bútor',40000,false,1,69000,true,'SZARAZ',false),
 ('RUHASZEKRENY','Ruhásszekrény','Bútor',50000,false,1,89000,true,'SZARAZ',false),
 ('SZEF','Széf','Bútor',35000,false,1,129000,true,'SZARAZ',false),
 ('LAMPA','Állólámpa','Bútor',4000,false,1,19000,true,'SZARAZ',false),
 ('MOSOGEP','Mosógép','Bútor',65000,false,1,139000,true,'SZARAZ',false),
 ('KANAPE','Kanapé','Bútor',70000,false,1,239000,true,'SZARAZ',false),
 ('ETKEZOASZTAL','Étkezőasztal székekkel','Bútor',45000,false,1,99000,true,'SZARAZ',false),
 ('TELEVIZIO','Televízió 55"','Bútor',18000,false,1,199000,true,'SZARAZ',false),
 -- ruházat (nem halmozható, állapottal)
 ('FARMER','Farmernadrág','Ruházat',600,false,1,14900,true,'SZARAZ',false),
 ('ING','Ing','Ruházat',250,false,1,9900,true,'SZARAZ',false),
 ('PULOVER','Pulóver','Ruházat',450,false,1,12900,true,'SZARAZ',false),
 ('SPORTCIPO','Sportcipő','Ruházat',800,false,1,24900,true,'SZARAZ',false),
 ('BAKANCS','Téli bakancs','Ruházat',1200,false,1,32900,true,'SZARAZ',false),
 ('BASEBALLSAPKA','Baseballsapka','Ruházat',120,false,1,5900,true,'SZARAZ',false),
 ('KARORA','Karóra','Ruházat',90,false,1,39000,true,'SZARAZ',false),
 ('NYAKLANC','Ezüst nyaklánc','Ruházat',30,false,1,45000,true,'SZARAZ',false),
 ('MUNKARUHA_OVERALL','Munkásoverall','Ruházat',900,false,1,15900,true,'SZARAZ',false),
 ('EGYENRUHA_RENDOR','Rendőrségi egyenruha','Ruházat',1100,false,1,0,false,'SZARAZ',false),
 ('EGYENRUHA_MENTOS','Mentőszolgálati egyenruha','Ruházat',1000,false,1,0,false,'SZARAZ',false),
 ('EGYENRUHA_TUZOLTO','Tűzoltó védőruha','Ruházat',2500,false,1,0,false,'SZARAZ',false),
 -- telefon, SIM, töltő
 ('NEMESIS_N1','NEMESIS N1 okostelefon','Elektronika',190,false,1,149000,true,'SZARAZ',false),
 ('NEMESIS_N1_PRO','NEMESIS N1 Pro okostelefon','Elektronika',210,false,1,289000,true,'SZARAZ',false),
 ('SIM_KARTYA','SIM-kártya','Elektronika',5,false,1,0,false,'SZARAZ',false),
 ('TOLTO','Telefontöltő','Elektronika',80,false,1,4900,true,'SZARAZ',false)
ON CONFLICT (code) DO NOTHING;

-- ---------- Fogyasztási adatok (a meglévő és az új tárgyakhoz) ----------
INSERT INTO consumables(item_code, kind, kcal, hunger, thirst, energy, stress, alcohol_g, effects, spoil_hours, edible) VALUES
 ('KENYER','FOOD',260,18,-2,4,0,0,'{}',120,true),
 ('LANGOS','FOOD',540,35,-5,8,-3,0,'{}',12,true),
 ('SZENDVICS','FOOD',380,25,0,6,0,0,'{}',48,true),
 ('PIZZA_SZELET','FOOD',290,20,-2,5,-2,0,'{}',24,true),
 ('HAMBURGER','FOOD',560,38,-4,8,-3,0,'{}',12,true),
 ('GULYAS','FOOD',420,40,8,10,-5,0,'{}',72,true),
 ('PALACSINTA','FOOD',230,15,0,6,-2,0,'{}',48,true),
 ('SULT_HAL','FOOD',480,36,-3,9,-2,0,'{}',36,true),
 ('ALMA','FOOD',90,8,4,3,0,0,'{}',240,true),
 ('HAL','INGREDIENT',0,0,0,0,0,0,'{}',48,false),
 ('LISZT','INGREDIENT',0,0,0,0,0,0,'{}',NULL,false),
 ('TOJAS','INGREDIENT',0,0,0,0,0,0,'{}',336,false),
 ('HUS_NYERS','INGREDIENT',0,0,0,0,0,0,'{}',72,false),
 ('BURGONYA','INGREDIENT',0,0,0,0,0,0,'{}',720,false),
 ('PAPRIKA','INGREDIENT',0,0,0,0,0,0,'{}',NULL,false),
 ('TEJ','DRINK',640,8,25,4,0,0,'{}',120,true),
 ('VIZ','DRINK',0,0,30,0,0,0,'{}',NULL,true),
 ('KAVE','DRINK',5,0,8,18,-4,0,'{"fatigue":-12}',NULL,true),
 ('UDITO','DRINK',210,2,24,8,-2,0,'{}',NULL,true),
 ('ENERGIAITAL','DRINK',115,0,15,25,4,0,'{"fatigue":-20}',NULL,true),
 ('SOR','ALCOHOL',210,4,15,0,-6,20,'{}',NULL,true),
 ('BOR','ALCOHOL',85,0,6,0,-5,10,'{}',NULL,true),
 ('PALINKA','ALCOHOL',110,0,0,0,-6,13,'{}',NULL,true),
 ('GYOGYSZER','MEDICINE',0,0,0,0,-5,0,'{"painRelief":25}',NULL,true),
 ('LAZCSILLAPITO','MEDICINE',0,0,0,0,-2,0,'{"feverRelief":true}',NULL,true),
 ('ANTIBIOTIKUM','MEDICINE',0,0,0,0,0,0,'{"curesIllness":true}',NULL,true),
 ('KOTSZER','MEDICINE',0,0,0,0,0,0,'{"stopsBleeding":true,"firstAid":true}',NULL,false),
 ('ELSOSEGELY','MEDICINE',0,0,0,0,0,0,'{"stopsBleeding":true,"stabilize":true,"firstAid":true}',NULL,false)
ON CONFLICT (item_code) DO NOTHING;

INSERT INTO cooking_recipes(code, name, output_item, output_qty, inputs, duration_s, skill_min, needs_kitchen) VALUES
 ('GULYASFOZES','Gulyásleves főzése','GULYAS',2,'[{"item":"HUS_NYERS","qty":1},{"item":"BURGONYA","qty":1},{"item":"PAPRIKA","qty":1}]',90,1,true),
 ('PALACSINTASUTES','Palacsinta sütése','PALACSINTA',4,'[{"item":"LISZT","qty":1},{"item":"TOJAS","qty":2},{"item":"TEJ","qty":1}]',60,0,true),
 ('SZENDVICSKESZITES','Szendvics készítése','SZENDVICS',2,'[{"item":"KENYER","qty":1},{"item":"TOJAS","qty":1}]',20,0,false),
 ('HALSUTES','Rántott ponty sütése','SULT_HAL',2,'[{"item":"HAL","qty":1},{"item":"LISZT","qty":1},{"item":"TOJAS","qty":1}]',75,2,true);

-- ---------- Bútorok ----------
INSERT INTO furniture_defs(item_code, function, capacity_g, power_w, water_l_per_use, kwh_per_use, comfort, wear_per_use) VALUES
 ('AGY','BED',0,0,0,0,8,1), ('ZUHANYZO','SHOWER',0,0,60,1.5,4,1), ('KONYHAPULT','KITCHEN',30000,0,5,1.2,3,1),
 ('HUTOSZEKRENY','FRIDGE',60000,40,0,0,0,0), ('SZEKRENY','STORAGE',120000,0,0,0,0,0), ('RUHASZEKRENY','WARDROBE',80000,0,0,0,0,0),
 ('SZEF','SAFE',25000,0,0,0,0,0), ('LAMPA','LIGHT',0,10,0,0,1,0), ('MOSOGEP','APPLIANCE',0,2,50,0.9,0,1),
 ('KANAPE','SEATING',0,0,0,0,6,1), ('ETKEZOASZTAL','TABLE',0,0,0,0,2,0), ('TELEVIZIO','APPLIANCE',0,1,0,0.1,3,0);

-- ---------- Ruházat (belső NEMESIS azonosítók; játékbeli modell: NULL) ----------
INSERT INTO clothing_defs(item_code, nemesis_code, slot, gender, style, color, warmth, uniform_institution_code, uniform_min_rank) VALUES
 ('POLO','NMS-CL-00001','FELSO','U','Hétköznapi','Fehér',0,NULL,NULL),
 ('ING','NMS-CL-00002','FELSO','U','Elegáns','Világoskék',0,NULL,NULL),
 ('PULOVER','NMS-CL-00003','FELSO','U','Hétköznapi','Szürke',2,NULL,NULL),
 ('FARMER','NMS-CL-00004','NADRAG','U','Hétköznapi','Kék',1,NULL,NULL),
 ('SPORTCIPO','NMS-CL-00005','CIPO','U','Sportos','Fehér',0,NULL,NULL),
 ('BAKANCS','NMS-CL-00006','CIPO','U','Téli','Barna',2,NULL,NULL),
 ('KABAT','NMS-CL-00007','KABAT','U','Téli','Fekete',4,NULL,NULL),
 ('BASEBALLSAPKA','NMS-CL-00008','SAPKA','U','Sportos','Fekete',0,NULL,NULL),
 ('NAPSZEMUVEG','NMS-CL-00009','SZEMUVEG','U','Hétköznapi','Fekete',0,NULL,NULL),
 ('KARORA','NMS-CL-00010','KIEGESZITO','U','Elegáns','Ezüst',0,NULL,NULL),
 ('NYAKLANC','NMS-CL-00011','EKSZER','U','Elegáns','Ezüst',0,NULL,NULL),
 ('HATIZSAK','NMS-CL-00012','TASKA','U','Sportos','Fekete',0,NULL,NULL),
 ('MUNKARUHA_OVERALL','NMS-CL-00013','MUNKARUHA','U','Munkaruha','Sötétkék',1,NULL,NULL),
 ('EGYENRUHA_RENDOR','NMS-CL-00014','EGYENRUHA','U','Egyenruha','Sötétkék',1,'RENDORSEG',NULL),
 ('EGYENRUHA_MENTOS','NMS-CL-00015','EGYENRUHA','U','Egyenruha','Piros-sárga',1,'MENTOK',NULL),
 ('EGYENRUHA_TUZOLTO','NMS-CL-00016','EGYENRUHA','U','Egyenruha','Homok',3,'TUZOLTOSAG',NULL);

-- ---------- Telefonok ----------
INSERT INTO phone_models(item_code, name, battery_hours, charge_pct_per_min, features) VALUES
 ('TELEFON','Okostelefon',18,1.5,'{"camera":true}'),
 ('NEMESIS_N1','NEMESIS N1',24,2,'{"camera":true,"nfc":true}'),
 ('NEMESIS_N1_PRO','NEMESIS N1 Pro',36,3,'{"camera":true,"nfc":true,"satellite112":true}');

-- ---------- Képességek ----------
INSERT INTO skill_defs(code, name, category, description, daily_xp_cap) VALUES
 ('VEZETES','Vezetés','Közlekedés','Járművezetés biztonsága és ügyessége.',300),
 ('ERONLET','Erőnlét','Fizikum','Testi erő – edzésből és fizikai munkából fejlődik.',250),
 ('ALLOKEPESSEG','Állóképesség','Fizikum','Kitartás futásnál, úszásnál, hosszú munkánál.',250),
 ('AUTOSZERELES','Autószerelés','Szakma','Járműjavítás, diagnosztika.',300),
 ('INFORMATIKA','Informatika','Szakma','Számítógépek, hálózatok, szoftverek.',300),
 ('FOZES','Főzés','Szakma','Ételek elkészítése – a minőséget is befolyásolja.',300),
 ('KERESKEDELEM','Kereskedelem','Gazdaság','Adásvétel, tárgyalás, értékesítés.',300),
 ('EPITOIPAR','Építőipar','Szakma','Építési és szerelési munkák.',300),
 ('MEZOGAZDASAG','Mezőgazdaság','Szakma','Termesztés, állattartás.',300),
 ('LOGISZTIKA','Logisztika','Szakma','Szállítás, raktározás, tervezés.',300),
 ('EGESZSEGUGY','Egészségügy','Szakma','Elsősegély, betegellátás.',300),
 ('KOMMUNIKACIO','Kommunikáció','Társas','Ügyfélkezelés, meggyőzés, csapatmunka.',250),
 ('VALLALKOZAS','Vállalkozásvezetés','Gazdaság','Cégvezetés, bérszámfejtés, tervezés.',300),
 ('LOVESZET','Lövészet (játékképesség)','Szolgálat','Szolgálati lőgyakorlat – kizárólag játékbeli képesség.',200),
 ('NYOMOZAS','Nyomozás (játékképesség)','Szolgálat','Helyszínelés, kihallgatás – kizárólag játékbeli képesség.',250);

-- ---------- Képzések ----------
INSERT INTO courses(code, name, category, provider, institution_code, fee, exam_fee, lessons, lesson_gap_min, required_skills, required_courses, required_licenses, required_education, exam_questions, exam_pass_pct, retry_wait_min, grants_license, grants_skill_xp, validity_days) VALUES
 ('AUTOSISKOLA_B','Autósiskola – B kategória','AUTOSISKOLA','Budai Autósiskola',NULL,120000,8000,4,10,'{}','{}','{}',NULL,5,80,60,NULL,'{"VEZETES":150}',NULL),
 ('SZAKACS','Szakácsképzés','SZAKMAI','Vendéglátóipari Szakképző',NULL,90000,6000,3,10,'{}','{}','{}',NULL,5,80,60,'SZAKACS','{"FOZES":150}',NULL),
 ('RENDOR_AKADEMIA','Rendőrakadémia – járőr alapképzés','RENDOR','NEMESIS Rendőrtiszti Akadémia','RENDORSEG',0,0,5,15,'{}','{}','{JOGOSITVANY_B}','Érettségi',5,80,120,'RENDOR_VIZSGA','{"LOVESZET":100,"NYOMOZAS":100}',NULL),
 ('MENTOS_KEPZES','Mentőápoló-képzés','MENTOS','NEMESIS Mentőszolgálat Oktatási Központ','MENTOK',60000,5000,4,10,'{}','{}','{}',NULL,5,80,60,'MENTOS_KEPESITES','{"EGESZSEGUGY":200}',NULL),
 ('ORVOSI_KEPZES','Orvosi szakvizsga-felkészítés','ORVOSI','NEMESIS Egyetemi Klinika','MENTOK',250000,20000,6,15,'{"EGESZSEGUGY":2}','{MENTOS_KEPZES}','{}','Egyetem',5,85,180,'ORVOSI_ENGEDELY','{"EGESZSEGUGY":300}',NULL),
 ('AUTOSZERELO','Autószerelő-képzés','AUTOSZERELO','Csepeli Autószerelő Szakképző',NULL,110000,8000,4,10,'{}','{}','{}',NULL,5,80,60,'AUTOSZERELO_KEPESITES','{"AUTOSZERELES":200}',NULL),
 ('VALLALKOZOI','Vállalkozói alapismeretek','VALLALKOZOI','NEMESIS Kamara',NULL,45000,3000,3,10,'{}','{}','{}',NULL,5,75,60,NULL,'{"VALLALKOZAS":150}',NULL),
 ('GEPKEZELO','Építőgép-kezelői képzés','GEPKEZELO','Építőipari Gépkezelő Iskola',NULL,95000,7000,4,10,'{}','{}','{}',NULL,5,80,60,'GEPKEZELO','{"EPITOIPAR":200}',1825),
 ('TARGONCA','Targoncavezetői képzés','GEPKEZELO','Logisztikai Képzőközpont',NULL,55000,4000,3,10,'{}','{}','{}',NULL,5,80,60,'TARGONCA','{"LOGISZTIKA":150}',1825);

INSERT INTO course_questions(course_code, question, options, correct) VALUES
 ('AUTOSISKOLA_B','Mennyi a megengedett legnagyobb sebesség lakott területen, ha tábla másként nem rendelkezik?','["30 km/h","50 km/h","70 km/h","90 km/h"]',1),
 ('AUTOSISKOLA_B','Mit kell tenni a „STOP” tábla előtt?','["Lassítani","Meg kell állni","Kürtölni","Gyorsítani"]',1),
 ('AUTOSISKOLA_B','Kinek van elsőbbsége egyenrangú útkereszteződésben?','["A balról érkezőnek","A jobbról érkezőnek","A nagyobb járműnek","Senkinek"]',1),
 ('AUTOSISKOLA_B','Mi a teendő, ha megkülönböztető jelzést használó mentőautó közeledik?','["Gyorsítani","Félrehúzódni és utat engedni","Megállni az útkereszteződés közepén","Nem kell foglalkozni vele"]',1),
 ('AUTOSISKOLA_B','Mekkora véralkoholszinttel szabad Magyarországon gépjárművet vezetni?','["0,0 ezrelék","0,5 ezrelék","0,8 ezrelék","1,0 ezrelék"]',0),
 ('SZAKACS','Hány fokon kell tárolni a hűtést igénylő ételeket?','["0–5 °C","10–15 °C","20 °C","Mindegy"]',0),
 ('SZAKACS','Mi a gulyásleves alapvető fűszere?','["Fahéj","Fűszerpaprika","Vanília","Szerecsendió"]',1),
 ('SZAKACS','Mit jelent a HACCP?','["Élelmiszer-biztonsági rendszer","Konyhai eszköz","Receptkönyv","Adónem"]',0),
 ('SZAKACS','Mi a teendő a lejárt szavatosságú alapanyaggal?','["Felhasználni","Megsemmisíteni","Lefagyasztani","Újracsomagolni"]',1),
 ('SZAKACS','Miért kell külön vágódeszka a nyers húshoz?','["Esztétikai okból","A keresztszennyeződés elkerülésére","Gyorsabb vágás miatt","Nem kell"]',1),
 ('RENDOR_AKADEMIA','Mi az igazoltatás célja?','["A személyazonosság megállapítása","Bírság kiszabása","Letartóztatás","Házkutatás"]',0),
 ('RENDOR_AKADEMIA','Mikor használható kényszerítő eszköz?','["Bármikor","Arányosan, jogszerű intézkedés érvényesítéséhez","Csak éjszaka","Soha"]',1),
 ('RENDOR_AKADEMIA','Mi az első teendő baleseti helyszínen?','["Helyszínbiztosítás és sérültek ellátásának szervezése","Fényképezés","Bírságolás","Elhagyni a helyszínt"]',0),
 ('RENDOR_AKADEMIA','Ki dönt a bűnösség kérdésében?','["A rendőr","A bíróság","Az ügyész","A sértett"]',1),
 ('RENDOR_AKADEMIA','Mit kell tartalmaznia a jelentésnek?','["Csak a nevet","A tényeket, időpontot, helyszínt és intézkedést","Véleményt","Semmit"]',1),
 ('MENTOS_KEPZES','Mi a mellkaskompresszió ajánlott üteme felnőttnél?','["60/perc","100–120/perc","200/perc","30/perc"]',1),
 ('MENTOS_KEPZES','Mi az első lépés eszméletlen sérültnél?','["Itatás","A helyszín biztonságának és a légzésnek az ellenőrzése","Felültetés","Etetés"]',1),
 ('MENTOS_KEPZES','Erős vérzésnél mit alkalmazunk elsőként?','["Közvetlen nyomást","Jeget","Hajszárítót","Semmit"]',0),
 ('MENTOS_KEPZES','Mi a stabil oldalfekvés célja?','["Kényelem","A légutak szabadon tartása","Gyorsabb szállítás","Nincs célja"]',1),
 ('MENTOS_KEPZES','Mi az európai segélyhívó szám?','["104","112","107","105"]',1),
 ('ORVOSI_KEPZES','Mi a normál testhőmérséklet?','["34 °C körül","36–37 °C","39 °C","41 °C"]',1),
 ('ORVOSI_KEPZES','Mit jelent a triázs?','["Sürgősségi osztályozás","Gyógyszer","Műtéti eszköz","Kórházi számla"]',0),
 ('ORVOSI_KEPZES','Mire való az antibiotikum?','["Vírusos náthára","Bakteriális fertőzésre","Csonttörésre","Égésre"]',1),
 ('ORVOSI_KEPZES','Mi a teendő nyílt törésnél?','["Visszaigazítani a helyszínen","Rögzíteni, sebet fedni, szállítani","Megmozgatni","Semmit"]',1),
 ('ORVOSI_KEPZES','Mit jelent a betegjog szerinti tájékoztatás?','["A beteget érthetően tájékoztatni kell","Csak a családot kell tájékoztatni","Titokban kell kezelni","Nincs ilyen"]',0),
 ('AUTOSZERELO','Mi jelzi a fékbetét kopását?','["Csikorgó hang fékezéskor","Erősebb motorhang","Halkabb rádió","Semmi"]',0),
 ('AUTOSZERELO','Milyen gyakran kell olajat cserélni átlagosan?','["Soha","Gyártói előírás szerint, jellemzően 10–15 ezer km-enként","Naponta","Csak műszaki vizsgán"]',1),
 ('AUTOSZERELO','Mit mér a nyomatékkulcs?','["Feszültséget","Meghúzási nyomatékot","Nyomást","Hőmérsékletet"]',1),
 ('AUTOSZERELO','Mit kell tenni akkumulátor-csere előtt?','["Kikapcsolni a gyújtást és a negatív sarut leválasztani először","Járatni a motort","Vizet önteni rá","Semmit"]',0),
 ('AUTOSZERELO','Mire utal a kék kipufogófüst?','["Olajégésre","Hűtővízre","Tökéletes működésre","Benzinhiányra"]',0),
 ('VALLALKOZOI','Mi az áfa?','["Általános forgalmi adó","Járulék","Bírság","Kamat"]',0),
 ('VALLALKOZOI','Mi a cash flow?','["Pénzáramlás","Cégnév","Raktár","Szerződés"]',0),
 ('VALLALKOZOI','Mi a Kft. tagjainak felelőssége főszabály szerint?','["Korlátlan","A vagyoni hozzájárulásuk erejéig korlátozott","Nincs felelősség","Személyes"]',1),
 ('VALLALKOZOI','Mit tartalmaz a munkaszerződés?','["Munkakör, munkabér, munkavégzés helye","Csak a nevet","Semmit","Csak az aláírást"]',0),
 ('VALLALKOZOI','Mi a fedezeti pont?','["Ahol a bevétel fedezi a költségeket","A cég székhelye","A legnagyobb bevétel","Adóbevallás"]',0),
 ('GEPKEZELO','Mit kell ellenőrizni munkakezdés előtt?','["A gép műszaki állapotát és a munkaterületet","Csak az üzemanyagot","Semmit","A rádiót"]',0),
 ('GEPKEZELO','Szabad-e személyt szállítani a kanálban?','["Igen","Nem","Csak röviden","Csak hétvégén"]',1),
 ('GEPKEZELO','Mi a teendő közmű-vezeték közelében?','["Gyors ásás","Előzetes egyeztetés és óvatos, kézi feltárás","Robbantás","Nincs teendő"]',1),
 ('GEPKEZELO','Mit jelez a borulásveszély?','["Lejtőn oldalirányú mozgás közben fokozott veszély","Semmit","Gyorsabb munkát","Jobb tapadást"]',0),
 ('GEPKEZELO','Kötelező-e a védősisak az építési területen?','["Igen","Nem","Csak esőben","Csak a vezetőnek"]',0),
 ('TARGONCA','Merre kell nézni hátramenetben?','["Előre","Hátra, a haladás irányába","Felfelé","Sehova"]',1),
 ('TARGONCA','Hogyan szállítjuk a terhet?','["Magasra emelve","Alacsonyan, a villát hátrabillentve","Egy villán","Lógatva"]',1),
 ('TARGONCA','Mit jelent a teherbírási diagram?','["Az adott emelési magassághoz tartozó megengedett terhet","Az üzemanyag-fogyasztást","A sebességet","A színt"]',0),
 ('TARGONCA','Szabad-e utast szállítani a targoncán?','["Igen","Nem","Csak raktárvezetőt","Csak éjjel"]',1),
 ('TARGONCA','Mi a teendő a műszak végén?','["A villát leengedni, a gépet biztonságosan leállítani","Járva hagyni","Felemelt villával parkolni","Semmit"]',0);

-- ---------- Okmánytípusok (a meglévő aláírt okmányrendszerben) ----------
INSERT INTO document_types(code, name, prefix, issuer_type, fee, validity_days, requires_review, license_type, prerequisites, per_vehicle, active) VALUES
 ('SZAKMAI_BIZONYITVANY','NEMESIS szakmai bizonyítvány','NRP-SZB','GOV_WINDOW',0,NULL,false,NULL,'{}',false,true),
 ('HAZASSAGI_ANYAKONYVI','NEMESIS házassági anyakönyvi kivonat','NRP-HA','GOV_WINDOW',0,NULL,false,NULL,'{}',false,true)
ON CONFLICT (code) DO NOTHING;

-- ---------- Munkakörök képesítési követelményei (a meglévő jelentkezési ellenőrzésre épül) ----------
UPDATE job_types SET requirements = requirements || '{"licenses":["AUTOSZERELO_KEPESITES"]}' WHERE code = 'AUTOSZERELO';
UPDATE job_types SET requirements = requirements || '{"licenses":["GEPKEZELO"]}' WHERE code = 'EPITOIPARI';
UPDATE job_types SET requirements = requirements || '{"licenses":["TARGONCA"]}' WHERE code = 'RAKTAROS';
UPDATE job_types SET requirements = '{"licenses":["JOGOSITVANY_B","MENTOS_KEPESITES"]}' WHERE code = 'MENTOS';
UPDATE job_types SET requirements = '{"education":"Egyetem","licenses":["ORVOSI_ENGEDELY"]}' WHERE code = 'ORVOS';
UPDATE job_types SET requirements = '{"licenses":["JOGOSITVANY_B","RENDOR_VIZSGA"]}' WHERE code = 'RENDOR';

-- ---------- Interakciók ----------
INSERT INTO interaction_defs(code, name, type, module_id, duration_ms, cooldown_s, interruptible, required_perm, required_item, required_state, config) VALUES
 ('ETKEZES','Étkezés','ETKEZES','life.food',4000,0,true,NULL,NULL,'{"alive":true}','{}'),
 ('IVAS','Ivás','IVAS','life.food',2000,0,true,NULL,NULL,'{"alive":true}','{}'),
 ('PIHENES','Pihenés','PIHENES','life.vitals',30000,60,true,NULL,NULL,'{"alive":true}','{"fatigue":-15,"stress":-8,"energy":8}'),
 ('ALVAS','Alvás ágyban','PIHENES','life.housing',60000,300,true,NULL,NULL,'{"alive":true}','{"fatigue":-60,"energy":40,"stress":-15}'),
 ('ZUHANYZAS','Zuhanyzás','SZOLGALTATAS','life.housing',15000,120,true,NULL,NULL,'{"alive":true}','{"hygiene":60,"stress":-5}'),
 ('AJTO_NYITAS','Ajtó nyitása','AJTO','life.housing',1000,0,false,NULL,NULL,'{"alive":true}','{}'),
 ('TARGY_HASZNALAT','Tárgy használata','TARGY_HASZNALAT','life.interactions',2000,0,true,NULL,NULL,'{"alive":true}','{}'),
 ('TARGY_FELVETEL','Tárgy felvétele','TARGY_FELVETEL','life.interactions',1500,0,true,NULL,NULL,'{"alive":true}','{}'),
 ('TARGY_ATADAS','Tárgy átadása','TARGY_ATADAS','life.interactions',1500,0,true,NULL,NULL,'{"alive":true}','{}'),
 ('JARMU_HASZNALAT','Jármű használata','JARMU','life.interactions',1000,0,false,NULL,NULL,'{"alive":true,"notIncapacitated":false}','{}'),
 ('VASARLAS','Vásárlás','VASARLAS','life.interactions',2000,0,true,NULL,NULL,'{"alive":true}','{}'),
 ('MUNKAVEGZES','Munkavégzés','MUNKAVEGZES','life.interactions',60000,300,true,NULL,NULL,'{"alive":true,"notIncapacitated":true,"maxFatigue":95}','{"fatigue":6,"stress":3,"energy":-5}'),
 ('FOZES','Főzés','SZOLGALTATAS','life.food',20000,0,true,NULL,NULL,'{"alive":true}','{}'),
 ('ELSOSEGELY_NYUJTAS','Elsősegély nyújtása','KARAKTER','life.health',8000,0,true,NULL,NULL,'{"alive":true}','{}'),
 ('KEZFOGAS','Bemutatkozás / kézfogás','KARAKTER','life.interactions',1500,30,true,NULL,NULL,'{"alive":true}','{}'),
 ('EDZES','Edzés','PIHENES','life.vitals',45000,600,true,NULL,NULL,'{"alive":true,"notIncapacitated":true,"maxFatigue":85}','{"fatigue":12,"stamina":-20,"hygiene":-10,"stress":-6}'),
 ('TELEFON_TOLTES','Telefon töltése','TARGY_HASZNALAT','life.phone',1000,0,true,NULL,'TOLTO','{}','{}');

-- ---------- Magyar világ – eszközkatalógus (eredeti modellnév: SEHOL nincs kitöltve, mert nincs igazolt forrás) ----------
INSERT INTO life_counters(prefix, n) VALUES ('NMS-AS', 0) ON CONFLICT DO NOTHING;
INSERT INTO hu_assets(id, category, name_hu, planned_asset, license_status, dev_status, integration_status, notes)
SELECT life_next_id('NMS-AS'), v.category, v.name, v.plan, v.lic, v.dev, 'MODDING_NEM_ELERHETO', v.note FROM (VALUES
 ('RENDORAUTO','Magyar rendőrségi járőrkocsi (kék-fehér, sárga-kék fényvisszaverő csíkozás)','Fényezés-textúra + „RENDŐRSÉG” felirat, magyar megkülönböztető jelzés','SAJAT_MUNKA','TERVEZETT','Saját tervezésű fóliázás; valós rendszám nem használható.'),
 ('RENDORAUTO','Rendőrségi terepjáró (készenléti)','Fényezés-textúra, tetőfelirat','SAJAT_MUNKA','OTLET',NULL),
 ('MENTOAUTO','Mentőautó (sárga, piros csíkozás, „MENTŐK” felirat)','Fényezés-textúra, oldalfelirat','SAJAT_MUNKA','TERVEZETT','Az Országos Mentőszolgálat valós logója NEM használható – saját NEMESIS embléma.'),
 ('TUZOLTOAUTO','Tűzoltó gépjárműfecskendő (piros, „TŰZOLTÓSÁG”)','Fényezés-textúra, felirat','SAJAT_MUNKA','TERVEZETT',NULL),
 ('BUSZ','Fővárosi csuklós busz (kék)','Fényezés-textúra, viszonylatjelző tábla magyar szöveggel','SAJAT_MUNKA','OTLET','Valós közlekedési vállalat arculata nem használható.'),
 ('TAXI','Fővárosi taxi (sárga, tetőlámpa „TAXI”)','Fényezés-textúra, tetőlámpa','SAJAT_MUNKA','TERVEZETT',NULL),
 ('CIVIL_JARMU','Kompakt városi személyautó (magyar piaci kínálat)','Kiválasztandó meglévő játékbeli modell + magyar rendszám','ISMERETLEN','OTLET','A konkrét modellt csak a játék megjelenése után lehet igazoltan azonosítani.'),
 ('CEGES_JARMU','Futárcég kisteherautója (NEMESIS Futár)','Oldalfólia saját céges arculattal','SAJAT_MUNKA','OTLET',NULL),
 ('RENDSZAM','Magyar rendszám – új formátum (AA AA-123)','Rendszámtábla-textúra EU-csíkkal, „H” jelöléssel','SAJAT_MUNKA','TERVEZES_ALATT','A rendszámgenerátor már ezt a formátumot adja.'),
 ('RENDSZAM','Magyar rendszám – régi formátum (ABC-123)','Rendszámtábla-textúra','SAJAT_MUNKA','TERVEZETT',NULL),
 ('KOZLEKEDESI_TABLA','„STOP” tábla magyar szabvány szerint','Táblatextúra','SAJAT_MUNKA','TERVEZETT',NULL),
 ('KOZLEKEDESI_TABLA','Lakott terület kezdete tábla (településnévvel)','Táblatextúra, településnév-paraméter','SAJAT_MUNKA','TERVEZETT',NULL),
 ('KOZLEKEDESI_TABLA','Sebességkorlátozó tábla (30/50/70/90/110/130)','Táblatextúra-készlet','SAJAT_MUNKA','TERVEZETT',NULL),
 ('EPULETFELIRAT','„KORMÁNYABLAK” homlokzati felirat','Felirat-textúra','SAJAT_MUNKA','OTLET','A valós Kormányablak arculati elemei nem használhatók – saját NEMESIS változat.'),
 ('EPULETFELIRAT','„POSTA” felirat (NEMESIS Posta)','Felirat-textúra','SAJAT_MUNKA','OTLET',NULL),
 ('UZLETFELIRAT','„ÉLELMISZER” üzletfelirat','Felirat-textúra','SAJAT_MUNKA','OTLET',NULL),
 ('UZLETFELIRAT','„LÁNGOS” büfé felirat','Felirat-textúra','SAJAT_MUNKA','OTLET',NULL),
 ('UZLETFELIRAT','„GYÓGYSZERTÁR” felirat zöld kereszttel','Felirat-textúra','SAJAT_MUNKA','OTLET',NULL),
 ('REKLAMTABLA','Óriásplakát – NEMESIS Bank hirdetés','Plakát-textúra','SAJAT_MUNKA','OTLET','Valós márka nem szerepelhet.'),
 ('EGYENRUHA','Magyar rendőrségi egyenruha (NEMESIS)','Ruházati textúra','SAJAT_MUNKA','TERVEZETT','Belső azonosító: NMS-CL-00014.'),
 ('EGYENRUHA','Mentőszolgálati egyenruha (NEMESIS)','Ruházati textúra','SAJAT_MUNKA','TERVEZETT','Belső azonosító: NMS-CL-00015.'),
 ('UTCANEV','Utcanévtábla – magyar szabvány (kék alapon fehér betű)','Táblatextúra, utcanév-paraméter','SAJAT_MUNKA','TERVEZETT','A NEMESIS térkép magyar utcaneveihez.'),
 ('INTEZMENYI_FELIRAT','„RENDŐRSÉG” kapitánysági felirat','Felirat-textúra','SAJAT_MUNKA','OTLET',NULL),
 ('INTEZMENYI_FELIRAT','„TÖRVÉNYSZÉK” homlokzati felirat','Felirat-textúra','SAJAT_MUNKA','OTLET',NULL),
 ('INTEZMENYI_FELIRAT','„MENTŐÁLLOMÁS” felirat','Felirat-textúra','SAJAT_MUNKA','OTLET',NULL)
) AS v(category, name, plan, lic, dev, note);
