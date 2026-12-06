-- NEMESIS CORE 12.0 – HUNGARIAN WORLD: helyszínkezelő, épületkatalógus, intézményi és kereskedelmi arculat, reklámmotor, világszerkesztő.
-- Generált: world-hu/tools/gen_schema.py. Koordináták: a webes magyar térkép (map.html, 0–1100) egysége.
-- A FiveM (GTA V Los Santos) koordináták KÜLÖN táblában (world_platform_map), ellenőrzési jelzővel. GTA VI azonosító nincs (tiltva).
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE world_places (
  code text PRIMARY KEY CHECK (code ~ '^HW-[A-Z]{2,4}-[0-9]{4,6}$'),
  kind text NOT NULL CHECK (kind IN ('VARMEGYE','VAROS','KERULET','VAROSRESZ','FALU','UTCA','TER','SUGARUT','AUTOPALYA','FOUT','HID','IPARI','LAKOPARK','KIKOTO','REPULOTER','MEZOGAZD','TERMVED','SZIGET','VIZ','SZABADIDO','INTEZMENYI','SZOLGALTATASI_TERULET','BUSZMEGALLO','PARKOLO','TAXIALLOMAS')),
  name_hu text NOT NULL CHECK (length(name_hu) BETWEEN 2 AND 120),
  original_name text,
  original_source text CHECK (original_source IS NULL OR original_source = 'MAGYAR_TERKEP_FORRAS'),
  parent_code text REFERENCES world_places(code) DEFERRABLE INITIALLY DEFERRED,
  county text, settlement text, district text,
  postcode text CHECK (postcode IS NULL OR postcode ~ '^[1-9][0-9]{3}$'),
  address text NOT NULL CHECK (length(address) BETWEEN 3 AND 200),
  x numeric(7,2) NOT NULL CHECK (x BETWEEN 0 AND 1100),
  y numeric(7,2) NOT NULL CHECK (y BETWEEN 0 AND 1100),
  geom jsonb,
  tags jsonb NOT NULL DEFAULT '{}'::jsonb,
  source text NOT NULL CHECK (source IN ('MAGYAR_TERKEP','NEMESIS','TULAJDONOS')),
  status text NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('DRAFT','PUBLISHED','HIDDEN','RETIRED')),
  version int NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT original_needs_source CHECK ((original_name IS NULL) = (original_source IS NULL))
);
CREATE INDEX world_places_kind ON world_places(kind);
CREATE INDEX world_places_settlement ON world_places(settlement, district);
CREATE INDEX world_places_name_trgm ON world_places USING gin (lower(name_hu) gin_trgm_ops);

-- platformonkénti leképezés: a FiveM (GTA V Los Santos) koordináták függetlenek a magyar térképtől
CREATE TABLE world_platform_map (
  entity text NOT NULL CHECK (entity IN ('PLACE','BUILDING','ENTRANCE','POINT','AD_SURFACE')),
  entity_code text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('FIVEM','GTA6')),
  x numeric(9,2) NOT NULL, y numeric(9,2) NOT NULL, z numeric(8,2) NOT NULL, heading numeric(6,2),
  catalog_point text,
  verified boolean NOT NULL DEFAULT false,
  verified_note text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity, entity_code, platform),
  CONSTRAINT gta6_blocked CHECK (platform <> 'GTA6'),
  CONSTRAINT fivem_bounds CHECK (platform <> 'FIVEM' OR (x BETWEEN -4500 AND 4500 AND y BETWEEN -4500 AND 8500 AND z BETWEEN -200 AND 1500))
);

CREATE TABLE world_institution_brands (
  code text PRIMARY KEY,
  function text NOT NULL UNIQUE CHECK (function IN ('RENDORKAPITANYSAG','KULONLEGES_EGYSEG','MENTOALLOMAS','KORHAZ','SURGOSSEGI','TUZOLTOSAG','BIROSAG','UGYESZSEG','BV_INTEZET','KORMANYABLAK','VAROSHAZA','ONKORMANYZAT','ADOHATOSAG','KOZPONTI_BANK','AUTOSISKOLA','RENDORAKADEMIA','SZAKKEPZO','KOZLEKEDESI_HATOSAG','KOZUTKEZELO')),
  name_hu text NOT NULL, short_name text NOT NULL, building_text text NOT NULL,
  colors jsonb NOT NULL, tagline text, description text,
  institution_code text REFERENCES institutions(code),
  nemesis_service text NOT NULL,
  assets jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE retail_brands (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z0-9_]{3,30}$'),
  name_hu text NOT NULL, category text NOT NULL CHECK (category IN ('ELELMISZER','SZUPERMARKET','DOHANYBOLT','BENZINKUT','EV_TOLTO','GYOGYSZERTAR','RUHABOLT','ETTEREM','PEKSEG','KAVEZO','GYORSETTEREM','AUTOKERESKEDES','HASZNALTAUTO','AUTOSZERVIZ','AUTOMOSO','EPITOANYAG','BARKACS','BANKFIOK','BIZTOSITO','INGATLANIRODA','FUTARSZOLGALAT','FUVAROZO','SZALLODA','SZORAKOZOHELY','EDZOTEREM')),
  colors jsonb NOT NULL, tagline text, description text,
  business_activity text NOT NULL,
  assets jsonb NOT NULL DEFAULT '{}'::jsonb,
  trademark_status text NOT NULL DEFAULT 'MUNKANEV_NEM_ELLENORZOTT' CHECK (trademark_status IN ('MUNKANEV_NEM_ELLENORZOTT','UTKOZES_GYANU','ELLENORIZVE_SZABAD')),
  trademark_note text,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- játékosi cégek egyedi, moderált arculata (Business 2.0)
CREATE TABLE business_brandings (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  business_id uuid NOT NULL REFERENCES businesses(id),
  retail_brand_code text REFERENCES retail_brands(code),
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 2 AND 60),
  colors jsonb NOT NULL DEFAULT '[]'::jsonb,
  tagline text CHECK (tagline IS NULL OR length(tagline) <= 80),
  status text NOT NULL DEFAULT 'BEKULDVE' CHECK (status IN ('BEKULDVE','JOVAHAGYVA','ELUTASITVA','VISSZAVONVA')),
  moderation_note text, moderated_by uuid REFERENCES users(id), moderated_at timestamptz,
  requested_by uuid NOT NULL REFERENCES characters(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX business_branding_one_active ON business_brandings(business_id) WHERE status = 'JOVAHAGYVA';

CREATE TABLE world_buildings (
  code text PRIMARY KEY CHECK (code ~ '^HW-EP-[0-9]{5}$'),
  name_hu text NOT NULL CHECK (length(name_hu) BETWEEN 2 AND 120),
  function text NOT NULL CHECK (function IN ('RENDORKAPITANYSAG','KULONLEGES_EGYSEG','MENTOALLOMAS','KORHAZ','SURGOSSEGI','TUZOLTOSAG','BIROSAG','UGYESZSEG','BV_INTEZET','KORMANYABLAK','VAROSHAZA','ONKORMANYZAT','ADOHATOSAG','KOZPONTI_BANK','AUTOSISKOLA','RENDORAKADEMIA','SZAKKEPZO','KOZLEKEDESI_HATOSAG','KOZUTKEZELO','ELELMISZER','SZUPERMARKET','DOHANYBOLT','BENZINKUT','EV_TOLTO','GYOGYSZERTAR','RUHABOLT','ETTEREM','PEKSEG','KAVEZO','GYORSETTEREM','AUTOKERESKEDES','HASZNALTAUTO','AUTOSZERVIZ','AUTOMOSO','EPITOANYAG','BARKACS','BANKFIOK','BIZTOSITO','INGATLANIRODA','FUTARSZOLGALAT','FUVAROZO','SZALLODA','SZORAKOZOHELY','EDZOTEREM','LAKOEPULET','RAKTAR','GYAR','PARKOLOHAZ','EGYEB')),
  place_code text REFERENCES world_places(code),
  postcode text NOT NULL CHECK (postcode ~ '^[1-9][0-9]{3}$'),
  address text NOT NULL CHECK (length(address) BETWEEN 5 AND 200),
  map_location_id uuid REFERENCES map_locations(id),
  operator_type text NOT NULL CHECK (operator_type IN ('INTEZMENY','VALLALKOZAS','ALLAM','NINCS')),
  institution_brand text REFERENCES world_institution_brands(code),
  institution_code text REFERENCES institutions(code),
  retail_brand text REFERENCES retail_brands(code),
  business_id uuid REFERENCES businesses(id),
  opening_hours jsonb NOT NULL DEFAULT '{"*":["00:00","24:00"]}'::jsonb,
  services jsonb NOT NULL DEFAULT '[]'::jsonb,
  access jsonb NOT NULL DEFAULT '{"public":true}'::jsonb,
  assets text[] NOT NULL DEFAULT '{}',
  interior jsonb NOT NULL DEFAULT '{"supported":false,"note":"Meglévő játékbeli épület; saját belső tér nincs."}'::jsonb,
  x numeric(7,2) NOT NULL CHECK (x BETWEEN 0 AND 1100), y numeric(7,2) NOT NULL CHECK (y BETWEEN 0 AND 1100),
  status text NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('DRAFT','PUBLISHED','HIDDEN','RETIRED')),
  version int NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX world_buildings_function ON world_buildings(function);

CREATE TABLE world_entrances (
  code text PRIMARY KEY CHECK (code ~ '^HW-BJ-[0-9]{5}$'),
  building_code text NOT NULL REFERENCES world_buildings(code) ON DELETE CASCADE,
  name_hu text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('FO','SZEMELYZETI','GARAZS','VESZKIJARAT','AKADALYMENTES')),
  access text NOT NULL DEFAULT 'PUBLIC' CHECK (access IN ('PUBLIC','STAFF','OWNER')),
  x numeric(7,2) NOT NULL CHECK (x BETWEEN 0 AND 1100), y numeric(7,2) NOT NULL CHECK (y BETWEEN 0 AND 1100)
);

-- interakciós pontok: a meglévő NEMESIS-szolgáltatásokra mutatnak (nincs párhuzamos gazdasági rendszer)
CREATE TABLE world_points (
  code text PRIMARY KEY CHECK (code ~ '^HW-IP-[0-9]{5}$'),
  building_code text REFERENCES world_buildings(code) ON DELETE CASCADE,
  place_code text REFERENCES world_places(code),
  kind text NOT NULL CHECK (kind IN ('BANK_UGYINTEZES','ATM','TANKOLAS','EV_TOLTES','BOLT_PENZTAR','JAVITAS','AUTOMOSAS','KORHAZ_FELVETEL','MDT_TERMINAL','KORMANYABLAK_UGYFELSZOLGALAT','BIROSAGI_IRODA','ADOUGYINTEZES','VIZSGAHELY','BUSZMEGALLO','TAXIALLOMAS','PARKOLO','JARMU_KIADO','MUNKAHELY','INFORMACIO')),
  name_hu text NOT NULL,
  service_route text NOT NULL,
  access text NOT NULL DEFAULT 'PUBLIC' CHECK (access IN ('PUBLIC','STAFF','DUTY')),
  x numeric(7,2) NOT NULL CHECK (x BETWEEN 0 AND 1100), y numeric(7,2) NOT NULL CHECK (y BETWEEN 0 AND 1100),
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE ad_surfaces (
  code text PRIMARY KEY CHECK (code ~ '^HW-RF-[0-9]{4}$'),
  kind text NOT NULL CHECK (kind IN ('OPLAKAT','BUSZMEGALLO','KIRAKAT','DIGITALIS','BENZINKUT','VAROSI_INFO','WEB','TELEFON','VALLALKOZAS')),
  name_hu text NOT NULL,
  place_code text REFERENCES world_places(code), building_code text REFERENCES world_buildings(code),
  x numeric(7,2) CHECK (x BETWEEN 0 AND 1100), y numeric(7,2) CHECK (y BETWEEN 0 AND 1100),
  daily_fee bigint NOT NULL CHECK (daily_fee > 0),
  size_px text NOT NULL,
  game_display text NOT NULL DEFAULT 'NONE' CHECK (game_display IN ('NONE','FIVEM_TEXTURED_MARKER')),
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE ad_campaigns (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  business_id uuid NOT NULL REFERENCES businesses(id),
  surface_code text NOT NULL REFERENCES ad_surfaces(code),
  asset_id text NOT NULL REFERENCES asset_registry(id),
  title text NOT NULL CHECK (length(title) BETWEEN 3 AND 80),
  starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
  days int NOT NULL CHECK (days BETWEEN 1 AND 90),
  fee bigint NOT NULL CHECK (fee > 0),
  status text NOT NULL DEFAULT 'BEKULDVE' CHECK (status IN ('BEKULDVE','JOVAHAGYVA','ELUTASITVA','VISSZAVONVA','LEJART')),
  fee_entry_id uuid NOT NULL UNIQUE REFERENCES journal_entries(id),
  refund_entry_id uuid UNIQUE REFERENCES journal_entries(id),
  idempotency_key text NOT NULL UNIQUE,
  moderation_note text, moderated_by uuid REFERENCES users(id), moderated_at timestamptz,
  created_by uuid NOT NULL REFERENCES characters(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  -- egy felületen egy időszakban csak egy jóváhagyott kampány
  CONSTRAINT ad_no_overlap EXCLUDE USING gist (surface_code WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (status = 'JOVAHAGYVA')
);
CREATE INDEX ad_campaigns_live ON ad_campaigns(surface_code, starts_at, ends_at) WHERE status = 'JOVAHAGYVA';
CREATE SEQUENCE ad_campaign_seq; CREATE SEQUENCE business_branding_seq;

-- világszerkesztő: publikált pillanatképek (verziók) és változásnapló
CREATE TABLE world_versions (
  version int PRIMARY KEY,
  note text NOT NULL,
  snapshot jsonb NOT NULL,
  checks jsonb NOT NULL DEFAULT '{}'::jsonb,
  published boolean NOT NULL DEFAULT false,
  restored_from int,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE world_change_log (
  id bigserial PRIMARY KEY,
  entity text NOT NULL, entity_code text NOT NULL, action text NOT NULL,
  before jsonb, after jsonb, reason text NOT NULL CHECK (length(reason) >= 3),
  actor_user_id uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX world_change_log_entity ON world_change_log(entity, entity_code, id DESC);

ALTER TABLE journal_entries DROP CONSTRAINT IF EXISTS journal_entries_type_check;
ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_type_check CHECK (type IN ('MINT','TRANSFER','CASH_DEPOSIT','CASH_WITHDRAW','SAVINGS_DEPOSIT','SAVINGS_WITHDRAW','STARTER_GRANT','INTEREST','TAX','GRANT','CHARGE','ADJUSTMENT','PURCHASE','SALE','RENT','UTILITY','FEE','INSURANCE','DEPOSIT_REFUND','CAPITAL','BUSINESS_TRANSFER','PAYROLL','STATE_SALARY','IMPORT','PRODUCTION','WHOLESALE','RETAIL','SHIPPING_ESCROW','SHIPPING_PAYOUT','SHIPPING_REFUND','LOAN_DISBURSE','LOAN_REPAY','LATE_FEE','BANK_CAPITAL','CREDIT_CREATION','WRITE_OFF','SUBSIDY','PROCUREMENT','FINE','BUSINESS_SALE','DISSOLUTION','GOV_BUDGET','GOV_FEE','BAIL','BAIL_REFUND','DAMAGES','MEDICAL_BILL','HEALTH_INSURANCE','ENFORCEMENT','TAX_PAYMENT','CRIME_PAYOUT','ILLEGAL_PURCHASE','ILLEGAL_SALE','CONFISCATION','LAUNDERING','GROUP_DEPOSIT','GROUP_WITHDRAW','GROUP_PAYOUT','GROUP_DISSOLUTION','TERRITORY_REWARD','RACE_ENTRY','RACE_PRIZE','RACE_REFUND','INSURANCE_CLAIM','PRISON_WAGE','PRISON_COMMISSARY','SERVICE_FEE','INVOICE_PAYMENT','BROKER_FEE','PROPERTY_SALE','LAND_PURCHASE','LAND_LEASE','RESOURCE_COST','DEMAND_FUNDING','DEMAND_RESERVE','DEMAND_PAYOUT','DEMAND_RELEASE','INSOLVENCY_DISTRIBUTION','TICKET','VEHICLE_SALE','VEHICLE_FINANCE','VEHICLE_RENTAL','FUEL','PARKING','TOLL','SCRAP','AD_FEE','AD_REFUND'));
