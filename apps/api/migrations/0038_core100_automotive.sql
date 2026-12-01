-- CORE 10.0 AUTOMOTIVE – NEMESIS Vehicle Engine 2.0.
-- Elv: EGYETLEN járműnyilvántartás (vehicles) – a rendőrségi, hatósági, bűnözési, munka- és FiveM-modul ugyanezt használja.
-- Minden pénzmozgás a meglévő főkönyvön (ledger_post) megy; ez a migráció csak adatszerkezetet és katalógust ad.
-- A meglévő járművek értékét és szerződéseit NEM írja át: az új állapotmezők 100%-ról indulnak, a vételár (purchase_price) változatlan.

-- ===================== 1. MAGYAR JÁRMŰKATALÓGUS (vehicle_models bővítése) =====================
ALTER TABLE vehicle_models DROP CONSTRAINT IF EXISTS vehicle_models_class_check;
ALTER TABLE vehicle_models ADD CONSTRAINT vehicle_models_class_check CHECK (class IN ('KOMPAKT','SZEDAN','SUV','SPORT','SZUPER','MOTOR','KISTEHER','TEHER','KLASSZIKUS',
  'KOMBI','FURGON','BUSZ','TAXI','RENDOR','MENTO','TUZOLTO','MEZOGAZDASAGI','EPITOIPARI','KOZUT','PREMIUM','KABRIO'));
ALTER TABLE vehicle_models
  ADD COLUMN category text NOT NULL DEFAULT 'CIVIL' CHECK (category IN ('CIVIL','HASZON','FURGON','KAMION','BUSZ','MOTOR','TAXI','RENDOR','MENTO','TUZOLTO','MEZOGAZDASAGI','EPITOIPARI','KOZUT')),
  ADD COLUMN hu_name text,
  ADD COLUMN price_tier text NOT NULL DEFAULT 'KOZEP' CHECK (price_tier IN ('REGI_HASZNALT','HASZNALT','BELEPO','KOZEP','PREMIUM','SPORT','SZUPER','SZOLGALATI')),
  ADD COLUMN fuel_type text NOT NULL DEFAULT 'BENZIN' CHECK (fuel_type IN ('BENZIN','DIZEL','ELEKTROMOS','HIBRID')),
  ADD COLUMN tank_l numeric(6,1) NOT NULL DEFAULT 50 CHECK (tank_l >= 0),
  ADD COLUMN battery_kwh numeric(6,1) NOT NULL DEFAULT 0 CHECK (battery_kwh >= 0),
  ADD COLUMN cons_l100 numeric(5,1) NOT NULL DEFAULT 7 CHECK (cons_l100 >= 0),
  ADD COLUMN cons_kwh100 numeric(5,1) NOT NULL DEFAULT 0 CHECK (cons_kwh100 >= 0),
  ADD COLUMN power_kw int NOT NULL DEFAULT 80,
  ADD COLUMN top_speed int NOT NULL DEFAULT 170,
  ADD COLUMN weight_kg int NOT NULL DEFAULT 1300,
  ADD COLUMN year_from int NOT NULL DEFAULT 2015,
  ADD COLUMN license_class text NOT NULL DEFAULT 'B',
  -- licencstátusz: SAJAT_FIKTIV = saját, kitalált márka; LICENCELT = igazolt felhasználási jog; FELULVIZSGALANDO = valós márkára emlékeztet, jogi ellenőrzés kell
  ADD COLUMN license_status text NOT NULL DEFAULT 'SAJAT_FIKTIV' CHECK (license_status IN ('SAJAT_FIKTIV','LICENCELT','FELULVIZSGALANDO')),
  -- platformonkénti modell-leképezés: {"fivem": "<GTA V alapjármű>", "gta6": null} – GTA VI-azonosító nincs (nincs hivatalos API)
  ADD COLUMN platform_map jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN integration_status text NOT NULL DEFAULT 'CSAK_WEB' CHECK (integration_status IN ('CSAK_WEB','FIVEM_ELONEZET','GTA6_ADAPTERRE_VAR')),
  ADD COLUMN spec jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN plate_template text NOT NULL DEFAULT 'SZEMELY',
  ADD COLUMN dealer_sold boolean NOT NULL DEFAULT true,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

-- a meglévő 11 típus besorolása (az ár NEM változik; a valós márkára emlékeztető nevek felülvizsgálandók)
UPDATE vehicle_models SET category='MOTOR', hu_name='Csepel 250 Street motorkerékpár', price_tier='KOZEP', tank_l=12, cons_l100=3, license_class='A', plate_template='MOTOR', license_status='FELULVIZSGALANDO', platform_map='{"fivem":"faggio2","gta6":null}', integration_status='FIVEM_ELONEZET' WHERE code='CSEPEL_250';
UPDATE vehicle_models SET hu_name='Pannon City kisautó', price_tier='PREMIUM', tank_l=40, cons_l100=6, platform_map='{"fivem":"blista","gta6":null}', integration_status='FIVEM_ELONEZET' WHERE code='PANNON_CITY';
UPDATE vehicle_models SET hu_name='Pannon Sedan 1.6', price_tier='SPORT', tank_l=50, cons_l100=7, platform_map='{"fivem":"asea","gta6":null}', integration_status='FIVEM_ELONEZET' WHERE code='PANNON_SEDAN';
UPDATE vehicle_models SET hu_name='Duna Kombi TDI', fuel_type='DIZEL', price_tier='SPORT', tank_l=55, cons_l100=6, platform_map='{"fivem":"regina","gta6":null}', integration_status='FIVEM_ELONEZET' WHERE code='DUNA_KOMBI';
UPDATE vehicle_models SET category='FURGON', hu_name='Rába Cargo furgon', fuel_type='DIZEL', price_tier='SPORT', tank_l=70, cons_l100=10, license_status='FELULVIZSGALANDO', platform_map='{"fivem":"speedo","gta6":null}', integration_status='FIVEM_ELONEZET' WHERE code='RABA_VAN';
UPDATE vehicle_models SET hu_name='Zemplén 1972 klasszikus', price_tier='SPORT', tank_l=55, cons_l100=12, year_from=1972, platform_map='{"fivem":"peyote","gta6":null}', integration_status='FIVEM_ELONEZET' WHERE code='ZEMPLEN_CLASSIC';
UPDATE vehicle_models SET hu_name='Tisza Terra 4x4', fuel_type='DIZEL', price_tier='SPORT', tank_l=70, cons_l100=10, platform_map='{"fivem":"baller","gta6":null}', integration_status='FIVEM_ELONEZET' WHERE code='TISZA_SUV';
UPDATE vehicle_models SET hu_name='Mátra GT Coupé', price_tier='SZUPER', tank_l=60, cons_l100=12, platform_map='{"fivem":"comet2","gta6":null}', integration_status='FIVEM_ELONEZET' WHERE code='MATRA_GT';
UPDATE vehicle_models SET category='KAMION', hu_name='Rába H18 pótkocsis teherautó', fuel_type='DIZEL', price_tier='SZUPER', tank_l=300, cons_l100=30, license_class='C', plate_template='TEHER', license_status='FELULVIZSGALANDO', platform_map='{"fivem":"mule","gta6":null}', integration_status='FIVEM_ELONEZET' WHERE code='RABA_TRUCK';
UPDATE vehicle_models SET hu_name='Balaton RS Turbo', price_tier='SZUPER', tank_l=60, cons_l100=11, platform_map='{"fivem":"sultan","gta6":null}', integration_status='FIVEM_ELONEZET' WHERE code='BALATON_RS';
UPDATE vehicle_models SET hu_name='Hunnia V12 Corsa', price_tier='SZUPER', tank_l=90, cons_l100=20, platform_map='{"fivem":"adder","gta6":null}', integration_status='FIVEM_ELONEZET' WHERE code='HUNNIA_V12';

-- új, saját (kitalált) márkák minden kategóriában – a tesztprofil árai (CORE 9.6). A régi típusok árát nem írjuk felül.
INSERT INTO vehicle_models(code, make, model, class, price, seats, trunk_capacity_g, category, hu_name, price_tier, fuel_type, tank_l, battery_kwh, cons_l100, cons_kwh100, power_kw, top_speed, weight_kg, year_from, license_class, platform_map, integration_status, plate_template, dealer_sold, spec) VALUES
 ('TATRAI_ROZSDA','Tátrai','Rozsdás 1.1','KOMPAKT',  160000,4,150000,'CIVIL','Tátrai 1.1 (öreg, használt)','REGI_HASZNALT','BENZIN',35,0,7.5,0,40,140,850,1998,'B','{"fivem":"emperor2","gta6":null}','FIVEM_ELONEZET','SZEMELY',false,'{"megjegyzes":"csak használtpiacon"}'),
 ('PANNON_ALFA_H','Pannon','Alfa 1.4 (használt)','KOMPAKT',380000,5,250000,'CIVIL','Pannon Alfa 1.4 (használt)','HASZNALT','BENZIN',45,0,6.5,0,60,165,1050,2009,'B','{"fivem":"blista","gta6":null}','FIVEM_ELONEZET','SZEMELY',false,'{}'),
 ('DUNA_D_H','Duna','D 1.9 dízel (használt)','KOMBI',460000,5,450000,'CIVIL','Duna D 1.9 kombi (használt)','HASZNALT','DIZEL',55,0,5.8,0,77,180,1350,2011,'B','{"fivem":"regina","gta6":null}','FIVEM_ELONEZET','SZEMELY',false,'{}'),
 ('PANNON_START','Pannon','Start 1.0','KOMPAKT',   690000,4,220000,'CIVIL','Pannon Start 1.0 (új)','BELEPO','BENZIN',38,0,5.4,0,55,160,950,2026,'B','{"fivem":"panto","gta6":null}','FIVEM_ELONEZET','SZEMELY',true,'{}'),
 ('VOLTA_E1','Volta','E1 városi villany','KOMPAKT',850000,4,180000,'CIVIL','Volta E1 elektromos kisautó','BELEPO','ELEKTROMOS',0,38,0,15,60,140,1150,2026,'B','{"fivem":"dilettante","gta6":null}','FIVEM_ELONEZET','ZOLD',true,'{}'),
 ('DUNA_HIBRID','Duna','Hibrid 1.8','SZEDAN',     1450000,5,400000,'CIVIL','Duna Hibrid 1.8 szedán','KOZEP','HIBRID',43,1.3,4.2,0,100,180,1400,2026,'B','{"fivem":"asea","gta6":null}','FIVEM_ELONEZET','SZEMELY',true,'{"hibrid":true}'),
 ('TISZA_KOMBI','Tisza','Kombi 2.0 TDI','KOMBI',  1750000,5,550000,'CIVIL','Tisza Kombi 2.0 dízel','KOZEP','DIZEL',55,0,5.2,0,110,200,1500,2026,'B','{"fivem":"regina","gta6":null}','FIVEM_ELONEZET','SZEMELY',true,'{}'),
 ('HEGYVIDEK_LUX','Hegyvidék','Lux V6','PREMIUM', 3900000,5,500000,'CIVIL','Hegyvidék Lux V6 prémium szedán','PREMIUM','BENZIN',70,0,9.5,0,220,250,1800,2026,'B','{"fivem":"schafter2","gta6":null}','FIVEM_ELONEZET','SZEMELY',true,'{}'),
 ('VOLTA_E5','Volta','E5 Grand','PREMIUM',        4700000,5,450000,'CIVIL','Volta E5 elektromos prémium','PREMIUM','ELEKTROMOS',0,90,0,18,250,220,2200,2026,'B','{"fivem":"neon","gta6":null}','FIVEM_ELONEZET','ZOLD',true,'{}'),
 ('BALATON_GTS','Balaton','GTS','SPORT',          8900000,2,150000,'CIVIL','Balaton GTS sportkupé','SPORT','BENZIN',65,0,12,0,330,290,1450,2026,'B','{"fivem":"sultan","gta6":null}','FIVEM_ELONEZET','SZEMELY',true,'{}'),
 ('HUNNIA_V12_S','Hunnia','V12 Stradale','SZUPER',32000000,2,80000,'CIVIL','Hunnia V12 Stradale szuperautó','SZUPER','BENZIN',90,0,19,0,560,340,1500,2026,'B','{"fivem":"adder","gta6":null}','FIVEM_ELONEZET','SZEMELY',true,'{}'),
 ('KORONA_250','Korona','250 Túra','MOTOR',        450000,2,20000,'MOTOR','Korona 250 túramotor','BELEPO','BENZIN',14,0,3.4,0,18,135,150,2026,'A','{"fivem":"bati","gta6":null}','FIVEM_ELONEZET','MOTOR',true,'{}'),
 ('ALFOLD_PLATO','Alföld','Plató 3.5','KISTEHER', 2200000,3,1500000,'HASZON','Alföld Plató 3,5 t haszonjármű','KOZEP','DIZEL',75,0,9.5,0,105,160,2100,2026,'B','{"fivem":"bison","gta6":null}','FIVEM_ELONEZET','SZEMELY',true,'{}'),
 ('ALFOLD_FURGON','Alföld','Furgon L2H2','FURGON',2600000,3,2500000,'FURGON','Alföld Furgon L2H2','KOZEP','DIZEL',80,0,9.8,0,100,155,2300,2026,'B','{"fivem":"speedo","gta6":null}','FIVEM_ELONEZET','SZEMELY',true,'{}'),
 ('MAGYAR_TEHER_18','Mátyás','T18 nyerges','TEHER',22000000,2,20000000,'KAMION','Mátyás T18 nyerges vontató','SZOLGALATI','DIZEL',400,0,31,0,330,90,7500,2026,'C','{"fivem":"phantom","gta6":null}','FIVEM_ELONEZET','TEHER',true,'{}'),
 ('VAROSI_BUSZ_12','Városi','Busz 12 m','BUSZ',  45000000,90,0,'BUSZ','Városi 12 m-es csuklós busz','SZOLGALATI','DIZEL',300,0,38,0,240,90,11000,2026,'D','{"fivem":"bus","gta6":null}','FIVEM_ELONEZET','BUSZ',false,'{"csak_intezmeny":true}'),
 ('PANNON_TAXI','Pannon','Taxi Hibrid','TAXI',    1900000,5,400000,'TAXI','Pannon Hibrid taxi (sárga)','KOZEP','HIBRID',43,1.3,4.4,0,100,180,1450,2026,'B','{"fivem":"taxi","gta6":null}','FIVEM_ELONEZET','TAXI',true,'{"festes":"sarga"}'),
 ('RENDOR_TISZA','Tisza','Rendőr 4x4','RENDOR',  9000000,5,500000,'RENDOR','Rendőrségi Tisza 4x4 (szolgálati)','SZOLGALATI','DIZEL',70,0,10,0,160,220,1900,2026,'B','{"fivem":"police3","gta6":null}','FIVEM_ELONEZET','RENDOR',false,'{"csak_intezmeny":true}'),
 ('MENTO_ALFOLD','Alföld','Mentő furgon','MENTO', 18000000,4,800000,'MENTO','Mentőautó (Alföld furgon alap)','SZOLGALATI','DIZEL',80,0,11,0,120,160,3500,2026,'B','{"fivem":"ambulance","gta6":null}','FIVEM_ELONEZET','MENTO',false,'{"csak_intezmeny":true}'),
 ('TUZOLTO_MATYAS','Mátyás','Gyorsbeavatkozó','TUZOLTO',60000000,6,0,'TUZOLTO','Tűzoltó gyorsbeavatkozó jármű','SZOLGALATI','DIZEL',250,0,35,0,250,110,14000,2026,'C','{"fivem":"firetruk","gta6":null}','FIVEM_ELONEZET','TUZOLTO',false,'{"csak_intezmeny":true}'),
 ('MEZO_TRAKTOR','Puszta','Traktor 120','MEZOGAZDASAGI',14000000,1,0,'MEZOGAZDASAGI','Puszta 120 LE traktor','SZOLGALATI','DIZEL',180,0,20,0,90,40,5000,2026,'T','{"fivem":"tractor2","gta6":null}','FIVEM_ELONEZET','MEZOGAZDASAGI',true,'{}'),
 ('EPITO_KOTRO','Mátyás','Gumikerekes kotró','EPITOIPARI',26000000,1,0,'EPITOIPARI','Gumikerekes kotrógép','SZOLGALATI','DIZEL',150,0,15,0,110,30,14000,2026,'C','{"fivem":"bulldozer","gta6":null}','FIVEM_ELONEZET','EPITOIPARI',true,'{}'),
 ('KOZUT_SEPRO','Városi','Útseprő','KOZUT',        12000000,2,0,'KOZUT','Közútkezelő útseprő','SZOLGALATI','DIZEL',100,0,14,0,90,60,6000,2026,'C','{"fivem":"utillitruck","gta6":null}','FIVEM_ELONEZET','KOZUT',false,'{"csak_intezmeny":true}')
ON CONFLICT (code) DO NOTHING;

-- magyar jellegű rendszámsablonok (formátum: L=betű, D=szám; a meglévő „AB CD-123” a SZEMELY sablon)
CREATE TABLE plate_templates (
  code text PRIMARY KEY,
  name text NOT NULL,
  pattern text NOT NULL,          -- pl. 'LL LL-DDD'
  prefix text,                    -- fix előtag (pl. 'TX', 'RR')
  gta_text text NOT NULL,         -- GTA V táblán (≤ 8 karakter): szóköz nélkül
  note text
);
INSERT INTO plate_templates VALUES
 ('SZEMELY','Személygépkocsi (új, 2022-es formátum)','LL LL-DDD',NULL,'LLLL-DDD','Fehér alap, EU-sáv, kék szegély'),
 ('ZOLD','Elektromos (zöld rendszám)','LL LL-DDD',NULL,'LLLL-DDD','Zöld alapú tábla'),
 ('MOTOR','Motorkerékpár','LL LL-DD',NULL,'LLLL-DD','Kisebb tábla'),
 ('TEHER','Tehergépkocsi','LL LL-DDD',NULL,'LLLL-DDD',NULL),
 ('BUSZ','Autóbusz','LL LL-DDD',NULL,'LLLL-DDD',NULL),
 ('TAXI','Taxi (sárga tábla)','TX DD-DD','TX','TXDD-DD','Sárga alapú tábla'),
 ('RENDOR','Rendőrség','RR DD-DD','RR','RRDD-DD','Hatósági jelzés'),
 ('MENTO','Mentőszolgálat','MA DD-DD','MA','MADD-DD',NULL),
 ('TUZOLTO','Tűzoltóság','TU DD-DD','TU','TUDD-DD',NULL),
 ('MEZOGAZDASAGI','Lassú jármű / mezőgazdasági','LL-DDD',NULL,'LL-DDD',NULL),
 ('EPITOIPARI','Munkagép','LL-DDD',NULL,'LL-DDD',NULL),
 ('KOZUT','Közútkezelő','KK DD-DD','KK','KKDD-DD',NULL),
 ('IDEIGLENES','Ideiglenes (P-s) rendszám','P-DDDDD','P','P-DDDDD','Próbarendszám / vásárlás utáni ideiglenes');

-- ===================== 2. JÁRMŰÁLLAPOT (vehicles bővítése, egyetlen nyilvántartás) =====================
ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_status_check;
ALTER TABLE vehicles ADD CONSTRAINT vehicles_status_check CHECK (status IN ('ACTIVE','IMPOUNDED','SCRAPPED','REPOSSESSED'));
ALTER TABLE vehicles
  ADD COLUMN model_year int,
  ADD COLUMN engine_pct numeric(5,2) NOT NULL DEFAULT 100 CHECK (engine_pct BETWEEN 0 AND 100),
  ADD COLUMN gearbox_pct numeric(5,2) NOT NULL DEFAULT 100 CHECK (gearbox_pct BETWEEN 0 AND 100),
  ADD COLUMN brakes_pct numeric(5,2) NOT NULL DEFAULT 100 CHECK (brakes_pct BETWEEN 0 AND 100),
  ADD COLUMN tires_pct numeric(5,2) NOT NULL DEFAULT 100 CHECK (tires_pct BETWEEN 0 AND 100),
  ADD COLUMN battery_pct numeric(5,2) NOT NULL DEFAULT 100 CHECK (battery_pct BETWEEN 0 AND 100),
  ADD COLUMN body_pct numeric(5,2) NOT NULL DEFAULT 100 CHECK (body_pct BETWEEN 0 AND 100),
  ADD COLUMN oil_km bigint NOT NULL DEFAULT 0 CHECK (oil_km >= 0),          -- utolsó olajcsere óta megtett km
  ADD COLUMN fuel_l numeric(7,2) NOT NULL DEFAULT 20 CHECK (fuel_l >= 0),
  ADD COLUMN charge_kwh numeric(7,2) NOT NULL DEFAULT 0 CHECK (charge_kwh >= 0),
  ADD COLUMN locked boolean NOT NULL DEFAULT true,
  ADD COLUMN casco_until date,
  ADD COLUMN plate_template text,
  ADD COLUMN deregistered_at timestamptz,
  ADD COLUMN finance_lock text;     -- aktív finanszírozás publikus azonosítója (amíg van, nem adható el / ajándékozható)

-- kilométeróra-manipuláció elleni védelem ADATBÁZIS-szinten: a km-állás csak nőhet (a hatósági javítás külön, auditált)
CREATE OR REPLACE FUNCTION vehicles_odometer_guard() RETURNS trigger AS $$
BEGIN
  IF NEW.mileage_km < OLD.mileage_km AND coalesce(current_setting('nemesis.odometer_override', true), '') <> 'on' THEN
    RAISE EXCEPTION 'ODOMETER_ROLLBACK: a kilométeróra-állás nem csökkenhet (% → %)', OLD.mileage_km, NEW.mileage_km USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER vehicles_odometer BEFORE UPDATE OF mileage_km ON vehicles FOR EACH ROW EXECUTE FUNCTION vehicles_odometer_guard();

-- adapterből érkező telemetria (csak hiteles játékadapter; a Mock kizárólag teszt-fiók járművére)
CREATE TABLE vehicle_telemetry (
  id bigserial PRIMARY KEY,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('GAME_BRIDGE','MOCK_ADAPTER','FIVEM_DEV')),
  event_ref text NOT NULL,
  odometer_km bigint NOT NULL,
  delta_km numeric(9,2) NOT NULL,
  fuel_used_l numeric(8,3) NOT NULL DEFAULT 0,
  energy_used_kwh numeric(8,3) NOT NULL DEFAULT 0,
  damage jsonb NOT NULL DEFAULT '{}'::jsonb,
  rejected text,
  at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vehicle_id, event_ref)
);
CREATE INDEX vehicle_telemetry_vehicle ON vehicle_telemetry (vehicle_id, id DESC);

-- digitális szervizkönyv (a meglévő service_orders munkalapokból + hatósági vizsgákból)
CREATE TABLE vehicle_service_log (
  id bigserial PRIMARY KEY,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  kind text NOT NULL,                  -- OLAJCSERE, GUMICSERE, FEKCSERE, MOTORJAVITAS, KAROSSZERIA, FESTES, MOSAS, TUNING_*, MUSZAKI_VIZSGA, DIAGNOSZTIKA, BONTAS
  odometer_km bigint NOT NULL,
  workshop_business_id uuid REFERENCES businesses(id),
  mechanic_character_id uuid REFERENCES characters(id),
  service_order_id uuid REFERENCES service_orders(id),
  parts jsonb NOT NULL DEFAULT '[]'::jsonb,
  before jsonb, after jsonb,
  cost bigint NOT NULL DEFAULT 0,
  warranty_until date,
  note text,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vehicle_service_log_v ON vehicle_service_log (vehicle_id, at DESC);

CREATE TABLE vehicle_accidents (
  id bigserial PRIMARY KEY,
  public_id text NOT NULL UNIQUE,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('GAME_BRIDGE','MOCK_ADAPTER','FIVEM_DEV','POLICE','OWNER')),
  severity int NOT NULL CHECK (severity BETWEEN 1 AND 5),
  damage jsonb NOT NULL DEFAULT '{}'::jsonb,
  police_accident_ref text,
  odometer_km bigint NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vehicle_accidents_v ON vehicle_accidents (vehicle_id, at DESC);

-- beépített tuning- és extra alkatrészek
CREATE TABLE vehicle_parts_installed (
  id bigserial PRIMARY KEY,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  slot text NOT NULL CHECK (slot IN ('MOTOR','FUTOMU','OPTIKA','FELNI','BELSO','FENY','KIPUFOGO')),
  item_code text NOT NULL REFERENCES item_catalog(code),
  instance_serial text,
  installed_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  service_order_id uuid REFERENCES service_orders(id)
);
CREATE UNIQUE INDEX vehicle_parts_slot_active ON vehicle_parts_installed (vehicle_id, slot) WHERE removed_at IS NULL;

-- ===================== 3. KULCSOK =====================
CREATE TABLE vehicle_keys (
  id bigserial PRIMARY KEY,
  public_id text NOT NULL UNIQUE,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  holder_character_id uuid REFERENCES characters(id),
  kind text NOT NULL CHECK (kind IN ('MESTER','POT','BERLES','TESZTVEZETES','FLOTTA','HATOSAGI')),
  valid_until timestamptz,
  revoked_at timestamptz,
  revoke_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vehicle_keys_holder ON vehicle_keys (holder_character_id) WHERE revoked_at IS NULL;
CREATE INDEX vehicle_keys_vehicle ON vehicle_keys (vehicle_id) WHERE revoked_at IS NULL;

-- ===================== 4. KERESKEDELEM ÉS FINANSZÍROZÁS =====================
-- finanszírozási / használati szerződések (a banki autóhitel a meglévő loans táblában marad)
CREATE TABLE vehicle_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('RESZLET','LIZING','BERLES','ALLAMI_LIZING','TESZTVEZETES')),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  character_id uuid REFERENCES characters(id),
  business_id uuid REFERENCES businesses(id),
  provider text NOT NULL CHECK (provider IN ('AUTOKERESKEDES','ALLAM','BERBEADO')),
  price bigint NOT NULL DEFAULT 0,
  down_payment bigint NOT NULL DEFAULT 0,
  principal bigint NOT NULL DEFAULT 0,
  rate_bps int NOT NULL DEFAULT 0,
  periods int NOT NULL DEFAULT 0,
  period_days int NOT NULL DEFAULT 7,
  installment bigint NOT NULL DEFAULT 0,
  paid_periods int NOT NULL DEFAULT 0,
  outstanding bigint NOT NULL DEFAULT 0,
  missed int NOT NULL DEFAULT 0,
  late_fees bigint NOT NULL DEFAULT 0,
  deposit bigint NOT NULL DEFAULT 0,
  next_due_at timestamptz,
  ends_at timestamptz,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAID','CLOSED','REPOSSESSED','CANCELLED')),
  idempotency_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  CHECK (num_nonnulls(character_id, business_id) = 1)
);
CREATE INDEX vehicle_contracts_due ON vehicle_contracts (status, next_due_at);
CREATE UNIQUE INDEX vehicle_contracts_one_active ON vehicle_contracts (vehicle_id) WHERE status = 'ACTIVE' AND kind <> 'TESZTVEZETES';
CREATE TABLE vehicle_contract_payments (
  id bigserial PRIMARY KEY,
  contract_id uuid NOT NULL REFERENCES vehicle_contracts(id),
  seq int NOT NULL,
  kind text NOT NULL CHECK (kind IN ('ONERESZ','RESZLET','ELOTORLESZTES','KESEDELMI_DIJ','BERLETI_DIJ','KAUCIO','KAUCIO_VISSZA')),
  amount bigint NOT NULL,
  entry_id uuid,
  at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contract_id, kind, seq)
);

-- használtautó-állomány (az autókereskedés készlete: NPC-beszámított, visszavett, régi járművek) – a jármű a vehicles táblában,
-- tulajdonosa a Közlekedési Hatóság mint „állami autókereskedés”; itt csak az eladási ár és állapot
CREATE TABLE used_car_stock (
  vehicle_id uuid PRIMARY KEY REFERENCES vehicles(id),
  price bigint NOT NULL CHECK (price > 0),
  source text NOT NULL CHECK (source IN ('BESZAMITAS','VISSZAVETEL','KESZLET','LEFOGLALAS')),
  listed_at timestamptz NOT NULL DEFAULT now(),
  sold_at timestamptz
);

-- állami kezdőautó-lízing: elkülönített költségvetési keret (a KOZLEKEDES intézmény számláján belül, külön nyilvántartva)
CREATE TABLE starter_lease_budget (
  period text PRIMARY KEY,              -- 'YYYY-MM'
  allocated bigint NOT NULL DEFAULT 0,
  committed bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ===================== 5. ÜZEMANYAG ÉS TÖLTÉS =====================
ALTER TABLE business_sites DROP CONSTRAINT IF EXISTS business_sites_kind_check;
ALTER TABLE business_sites ADD CONSTRAINT business_sites_kind_check CHECK (kind IN ('HQ','WAREHOUSE','FACTORY','SHOP','OFFICE','FARM','FUEL'));
CREATE TABLE fuel_stations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  location_id uuid REFERENCES map_locations(id),
  business_site_id uuid REFERENCES business_sites(id),     -- játékos által üzemeltetett: a készlet a stock táblában (BENZIN/DIZEL tételként)
  fivem_point text,                                         -- FiveM-tesztkatalógus pontja (elkülönített leképezés)
  sells text[] NOT NULL DEFAULT ARRAY['BENZIN','DIZEL'],
  ev_kw int NOT NULL DEFAULT 0,                             -- töltőteljesítmény (0 = nincs töltő)
  margin_bps int NOT NULL DEFAULT 1500,                     -- játékos-kútnál a tulajdonos árrése a beszerzési ár felett
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- állami (NPC) kutak készlete; a játékos-kutaké a stock táblában
CREATE TABLE fuel_station_stock (
  station_id uuid NOT NULL REFERENCES fuel_stations(id) ON DELETE CASCADE,
  fuel text NOT NULL CHECK (fuel IN ('BENZIN','DIZEL')),
  liters numeric(12,2) NOT NULL CHECK (liters >= 0),
  capacity numeric(12,2) NOT NULL CHECK (capacity > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (station_id, fuel)
);
CREATE TABLE fuel_sales (
  id bigserial PRIMARY KEY,
  station_id uuid NOT NULL REFERENCES fuel_stations(id),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  character_id uuid REFERENCES characters(id),
  fuel text NOT NULL CHECK (fuel IN ('BENZIN','DIZEL','ARAM')),
  qty numeric(10,3) NOT NULL CHECK (qty > 0),
  unit_price bigint NOT NULL,
  total bigint NOT NULL,
  entry_id uuid,
  idempotency_key text NOT NULL UNIQUE,
  at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO item_catalog(code, name, category, weight_g, stackable, max_stack, base_price, sold_in_shops, unit, storage_class)
  VALUES ('DIZEL','Dízel (liter)','Üzemanyag',840,true,100000,600,false,'l','FOLYEKONY') ON CONFLICT (code) DO NOTHING;
INSERT INTO recipes(code, name, category, output_item, output_qty, inputs, duration_min, labor_hours, energy_kwh, extra_cost, site_kind, quality, active)
  SELECT 'FINOMITAS_DIZEL','Kőolaj-finomítás (dízel)', category, 'DIZEL', 85, inputs, duration_min, labor_hours, energy_kwh, extra_cost, site_kind, quality, true FROM recipes WHERE code='FINOMITAS'
  ON CONFLICT (code) DO NOTHING;

-- ===================== 6. ALKATRÉSZEK (virtuális, valódi készlettel) =====================
INSERT INTO item_catalog(code, name, category, weight_g, stackable, max_stack, base_price, sold_in_shops, unit, storage_class) VALUES
 ('MOTOROLAJ','Motorolaj 5 l','Alkatrész',4500,true,50,9500,true,'db','SZARAZ'),
 ('OLAJSZURO','Olajszűrő','Alkatrész',400,true,50,3500,true,'db','SZARAZ'),
 ('GUMI_SZETT','Gumiabroncs-szett (4 db)','Alkatrész',40000,true,10,96000,false,'db','SZARAZ'),
 ('FEKBETET','Fékbetét-készlet','Alkatrész',2000,true,20,18000,false,'db','SZARAZ'),
 ('FEKTARCSA','Féktárcsa-pár','Alkatrész',9000,true,20,32000,false,'db','SZARAZ'),
 ('AKKUMULATOR','Indítóakkumulátor','Alkatrész',16000,true,10,42000,false,'db','SZARAZ'),
 ('MOTORALKATRESZ','Motorjavító készlet','Alkatrész',12000,true,10,120000,false,'db','SZARAZ'),
 ('VALTOALKATRESZ','Váltójavító készlet','Alkatrész',10000,true,10,95000,false,'db','SZARAZ'),
 ('KAROSSZERIA_ELEM','Karosszériaelem','Alkatrész',15000,true,10,55000,false,'db','SZARAZ'),
 ('FESTEK','Autófesték-készlet','Alkatrész',5000,true,20,38000,false,'db','SZARAZ'),
 ('AUTOSAMPON','Autósampon és wax','Alkatrész',1500,true,50,2500,true,'db','SZARAZ'),
 ('TUNING_MOTOR_1','Teljesítménytuning 1. szint','Tuning',8000,false,1,450000,false,'db','SZARAZ'),
 ('TUNING_FUTOMU_1','Sport futómű','Tuning',25000,false,1,320000,false,'db','SZARAZ'),
 ('TUNING_OPTIKA_1','Optikai csomag (spoiler, küszöb)','Tuning',12000,false,1,180000,false,'db','SZARAZ'),
 ('FELNI_SPORT','Sportfelni-szett','Tuning',36000,false,1,260000,false,'db','SZARAZ'),
 ('BELSO_SPORT','Sport belső tér (ülések, kormány)','Tuning',30000,false,1,240000,false,'db','SZARAZ'),
 ('BONTOTT_ALKATRESZ','Bontott alkatrész (vegyes)','Alkatrész',10000,true,50,15000,false,'db','SZARAZ')
ON CONFLICT (code) DO NOTHING;
-- nagykereskedelmi beszerzés (a meglévő importrendszeren át, a cégek fizetnek a kincstárnak)
INSERT INTO npc_sources(code, name, item_code, unit_price, base_price, min_price, max_price, daily_limit, available, sold_today, last_reset, active)
SELECT 'IMP_' || c.code, 'Nagykereskedelmi beszerzés – ' || c.name, c.code, (c.base_price * 70 / 100), (c.base_price * 70 / 100), (c.base_price * 50 / 100), (c.base_price * 95 / 100), lim, lim, 0, CURRENT_DATE, true
FROM item_catalog c JOIN (VALUES ('MOTOROLAJ',500),('OLAJSZURO',500),('GUMI_SZETT',80),('FEKBETET',200),('FEKTARCSA',120),('AKKUMULATOR',100),('MOTORALKATRESZ',40),
  ('VALTOALKATRESZ',40),('KAROSSZERIA_ELEM',80),('FESTEK',120),('AUTOSAMPON',500),('TUNING_MOTOR_1',10),('TUNING_FUTOMU_1',10),('TUNING_OPTIKA_1',15),('FELNI_SPORT',15),('BELSO_SPORT',10),
  ('BENZIN',200000),('DIZEL',200000)) AS x(code, lim) ON x.code = c.code
ON CONFLICT (code) DO NOTHING;

ALTER TABLE service_orders DROP CONSTRAINT IF EXISTS service_orders_kind_check;
ALTER TABLE service_orders ADD CONSTRAINT service_orders_kind_check CHECK (kind IN ('REPAIR','MAINTENANCE','TUNING','OLAJCSERE','GUMICSERE','FEKCSERE','MOTORJAVITAS','VALTOJAVITAS',
  'KAROSSZERIA','FESTES','MOSAS','AKKUCSERE','TUNING_MOTOR','TUNING_FUTOMU','TUNING_OPTIKA','FELNI','BELSO'));

-- ===================== 7. HASZNÁLAT ÉS HATÓSÁG =====================
CREATE TABLE parking_zones (
  code text PRIMARY KEY,
  name text NOT NULL,
  location_id uuid REFERENCES map_locations(id),
  fivem_point text,
  hourly_fee bigint NOT NULL DEFAULT 400,
  permit_30d_fee bigint NOT NULL DEFAULT 15000,
  capacity int NOT NULL DEFAULT 50,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE parking_sessions (
  id bigserial PRIMARY KEY,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  zone_code text NOT NULL REFERENCES parking_zones(code),
  character_id uuid REFERENCES characters(id),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  fee bigint,
  permit boolean NOT NULL DEFAULT false,
  entry_id uuid
);
CREATE UNIQUE INDEX parking_one_open ON parking_sessions (vehicle_id) WHERE ended_at IS NULL;
INSERT INTO parking_zones(code, name, hourly_fee, permit_30d_fee, capacity) VALUES
 ('BELVAROS','Belvárosi parkolózóna (I. díjzóna)',600,24000,120),('KULSO','Külső kerületi zóna (II. díjzóna)',250,9000,300),('PARKOLOHAZ','Parkolóház – Alkotmány utca',450,18000,200);

CREATE TABLE toll_roads (
  code text PRIMARY KEY,
  name text NOT NULL,
  fee_car bigint NOT NULL,
  fee_heavy bigint NOT NULL,
  active boolean NOT NULL DEFAULT true
);
INSERT INTO toll_roads VALUES ('M0','M0 autóút (szakasz)',600,2400,true),('M1','M1 autópálya (szakasz)',900,3600,true),('HID','Fizetős híd (városi útdíj)',300,1200,true);
CREATE TABLE vignettes (
  id bigserial PRIMARY KEY,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  kind text NOT NULL CHECK (kind IN ('HETI','HAVI','EVES')),
  valid_from timestamptz NOT NULL,
  valid_until timestamptz NOT NULL,
  entry_id uuid,
  idempotency_key text UNIQUE
);
CREATE TABLE toll_passages (
  id bigserial PRIMARY KEY,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  road_code text NOT NULL REFERENCES toll_roads(code),
  source text NOT NULL CHECK (source IN ('GAME_BRIDGE','MOCK_ADAPTER','FIVEM_DEV')),
  event_ref text NOT NULL,
  covered_by text,                 -- 'VIGNETTE' vagy NULL
  fee bigint NOT NULL DEFAULT 0,
  paid boolean NOT NULL DEFAULT false,
  entry_id uuid,
  fine_public_id text,
  at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vehicle_id, event_ref)
);

CREATE TABLE insurance_claims (
  id bigserial PRIMARY KEY,
  public_id text NOT NULL UNIQUE,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  character_id uuid NOT NULL REFERENCES characters(id),
  policy text NOT NULL CHECK (policy IN ('KGFB','CASCO')),
  accident_id bigint NOT NULL REFERENCES vehicle_accidents(id),
  assessed bigint NOT NULL DEFAULT 0,
  deductible bigint NOT NULL DEFAULT 0,
  paid bigint NOT NULL DEFAULT 0,
  status text NOT NULL CHECK (status IN ('PAID','REJECTED','REVIEW')),
  reason text,
  entry_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (accident_id, policy)       -- egy káreseményre egy kifizetés (visszaélés ellen)
);

-- új főkönyvi tételtípusok
ALTER TABLE journal_entries DROP CONSTRAINT IF EXISTS journal_entries_type_check;
ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_type_check CHECK (type IN ('MINT','TRANSFER','CASH_DEPOSIT','CASH_WITHDRAW','SAVINGS_DEPOSIT','SAVINGS_WITHDRAW','STARTER_GRANT','INTEREST','TAX','GRANT','CHARGE','ADJUSTMENT','PURCHASE','SALE','RENT','UTILITY','FEE','INSURANCE','DEPOSIT_REFUND','CAPITAL','BUSINESS_TRANSFER','PAYROLL','STATE_SALARY','IMPORT','PRODUCTION','WHOLESALE','RETAIL','SHIPPING_ESCROW','SHIPPING_PAYOUT','SHIPPING_REFUND','LOAN_DISBURSE','LOAN_REPAY','LATE_FEE','BANK_CAPITAL','CREDIT_CREATION','WRITE_OFF','SUBSIDY','PROCUREMENT','FINE','BUSINESS_SALE','DISSOLUTION','GOV_BUDGET','GOV_FEE','BAIL','BAIL_REFUND','DAMAGES','MEDICAL_BILL','HEALTH_INSURANCE','ENFORCEMENT','TAX_PAYMENT','CRIME_PAYOUT','ILLEGAL_PURCHASE','ILLEGAL_SALE','CONFISCATION','LAUNDERING','GROUP_DEPOSIT','GROUP_WITHDRAW','GROUP_PAYOUT','GROUP_DISSOLUTION','TERRITORY_REWARD','RACE_ENTRY','RACE_PRIZE','RACE_REFUND','INSURANCE_CLAIM','PRISON_WAGE','PRISON_COMMISSARY','SERVICE_FEE','INVOICE_PAYMENT','BROKER_FEE','PROPERTY_SALE','LAND_PURCHASE','LAND_LEASE','RESOURCE_COST','DEMAND_FUNDING','DEMAND_RESERVE','DEMAND_PAYOUT','DEMAND_RELEASE','INSOLVENCY_DISTRIBUTION','TICKET',
  'VEHICLE_SALE','VEHICLE_FINANCE','VEHICLE_RENTAL','FUEL','PARKING','TOLL','SCRAP'));
ALTER TABLE ownership_history DROP CONSTRAINT IF EXISTS ownership_history_kind_check;
ALTER TABLE ownership_history ADD CONSTRAINT ownership_history_kind_check CHECK (kind IN ('STATE_PURCHASE','MARKET_SALE','GIFT','ADMIN','REGISTRY_TRANSFER','ENFORCEMENT','INHERITANCE','CO_OWNERSHIP',
  'USED_PURCHASE','TRADE_IN','REPOSSESSION','SCRAP','FLEET_PURCHASE','LEASE_BUYOUT'));
CREATE SEQUENCE IF NOT EXISTS auto_seq;
-- műveleti idempotencia (azonos kulcsú ismétlés = ugyanaz az eredmény; járműduplikáció ellen)
CREATE TABLE auto_ops (
  key text PRIMARY KEY,
  result jsonb NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
-- állami kutak és töltőpont (FiveM-leképezés: a 9.5 tesztkatalógus pontjai)
INSERT INTO fuel_stations(code, name, sells, ev_kw, fivem_point) VALUES
 ('ALLAMI_KUT_RAKOCZI','Állami benzinkút – Rákóczi út','{BENZIN,DIZEL}',50,'KUT_GROVE'),
 ('ALLAMI_KUT_DOZSA','Állami benzinkút – Dózsa György út','{BENZIN,DIZEL}',0,'KUT_MIRROR'),
 ('TOLTO_SZABADSAG','Villámtöltő – Szabadság tér','{}',150,NULL)
ON CONFLICT (code) DO NOTHING;
INSERT INTO fuel_station_stock(station_id, fuel, liters, capacity)
 SELECT s.id, f, 12000, 20000 FROM fuel_stations s CROSS JOIN unnest(s.sells) f WHERE s.code LIKE 'ALLAMI_%' ON CONFLICT DO NOTHING;
