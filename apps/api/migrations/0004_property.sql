-- =====================================================================
-- NEMESIS CORE ENGINE 2.0 – tulajdonrendszer
-- Gazdasági beállítások, térképi helyszínek, ingatlanok, bérletek, járművek,
-- tárgyak (inventory), piactér, tulajdonosi előzmények.
-- Minden pénzmozgás továbbra is kizárólag a főkönyvön (journal_entries/postings) keresztül történik.
-- =====================================================================

ALTER TABLE journal_entries DROP CONSTRAINT IF EXISTS journal_entries_type_check;
ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_type_check CHECK (type IN (
  'MINT','TRANSFER','CASH_DEPOSIT','CASH_WITHDRAW','SAVINGS_DEPOSIT','SAVINGS_WITHDRAW','STARTER_GRANT','INTEREST','TAX','GRANT','CHARGE','ADJUSTMENT',
  'PURCHASE','SALE','RENT','UTILITY','FEE','INSURANCE','DEPOSIT_REFUND'));

-- A nyilvános azonosító (public_id) soha nem változhat.
CREATE OR REPLACE FUNCTION public_id_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.public_id <> OLD.public_id THEN
    RAISE EXCEPTION 'Az azonosító nem módosítható (%).', TG_TABLE_NAME USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- ===================== GAZDASÁGI BEÁLLÍTÁSOK =====================
CREATE TABLE economy_settings (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_by  uuid REFERENCES users(id),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE economy_settings_history (
  id          bigserial PRIMARY KEY,
  key         text NOT NULL,
  old_value   jsonb,
  new_value   jsonb NOT NULL,
  reason      text NOT NULL CHECK (length(reason) BETWEEN 3 AND 300),
  actor_user_id uuid NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON economy_settings_history(key, id DESC);
CREATE TRIGGER settings_hist_no_update BEFORE UPDATE OR DELETE ON economy_settings_history FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

-- ===================== TÉRKÉPI HELYSZÍNEK =====================
CREATE SEQUENCE map_location_seq START 1;
CREATE TABLE map_locations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id   text NOT NULL UNIQUE,                 -- HLY-000001
  type        text NOT NULL CHECK (type IN ('PROPERTY','APARTMENT','GARAGE','SHOP','BANK','ATM','POLICE','HOSPITAL','FUEL','DEALERSHIP','WAREHOUSE','FACTORY','WORKPLACE','ADMIN_AREA')),
  name        text NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  address     text NOT NULL DEFAULT '',
  settlement  text NOT NULL DEFAULT 'Budapest',
  district    text,
  x           numeric(9,3) NOT NULL CHECK (x BETWEEN 0 AND 1100),
  y           numeric(9,3) NOT NULL CHECK (y BETWEEN 0 AND 1100),
  area        jsonb,                                 -- [[x,y],...] területhatár, ha alkalmazható
  price       bigint CHECK (price IS NULL OR price >= 0),
  status      text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','CLOSED','HIDDEN')),
  visibility  text NOT NULL DEFAULT 'PUBLIC' CHECK (visibility IN ('PUBLIC','STAFF')),
  required_permission text,                          -- későbbi frakció-/munkahelyi jogosultság
  metadata    jsonb NOT NULL DEFAULT '{}',
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);
CREATE INDEX ON map_locations(type);
CREATE TRIGGER map_locations_ids BEFORE UPDATE ON map_locations FOR EACH ROW EXECUTE FUNCTION public_id_immutable();

CREATE TABLE map_location_history (
  id          bigserial PRIMARY KEY,
  location_id uuid NOT NULL REFERENCES map_locations(id),
  action      text NOT NULL,                         -- CREATE / UPDATE / DELETE
  changes     jsonb NOT NULL,
  reason      text,
  actor_user_id uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON map_location_history(location_id, id DESC);
CREATE TRIGGER map_hist_no_update BEFORE UPDATE OR DELETE ON map_location_history FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

-- ===================== INGATLANOK =====================
CREATE SEQUENCE property_seq START 1;
CREATE TABLE properties (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id       text NOT NULL UNIQUE,              -- ING-000001
  location_id     uuid NOT NULL UNIQUE REFERENCES map_locations(id),
  kind            text NOT NULL CHECK (kind IN ('HOUSE','APARTMENT','GARAGE','COMMERCIAL')),
  owner_character_id uuid REFERENCES characters(id), -- NULL = állami tulajdon
  list_price      bigint NOT NULL CHECK (list_price >= 0),  -- állami eladási ár / becsült érték
  for_sale        boolean NOT NULL DEFAULT true,     -- államtól megvásárolható
  rooms           int NOT NULL DEFAULT 1 CHECK (rooms BETWEEN 0 AND 50),
  size_m2         int NOT NULL DEFAULT 50 CHECK (size_m2 BETWEEN 1 AND 100000),
  garage_capacity int NOT NULL DEFAULT 0 CHECK (garage_capacity BETWEEN 0 AND 100),
  storage_capacity_g bigint NOT NULL DEFAULT 200000 CHECK (storage_capacity_g >= 0),
  utilities_monthly bigint NOT NULL DEFAULT 0 CHECK (utilities_monthly >= 0),
  utilities_paid_until date,
  version         int NOT NULL DEFAULT 1,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON properties(owner_character_id);
CREATE TRIGGER properties_ids BEFORE UPDATE ON properties FOR EACH ROW EXECUTE FUNCTION public_id_immutable();

CREATE SEQUENCE lease_seq START 1;
CREATE TABLE leases (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id       text NOT NULL UNIQUE,              -- BER-000001 (bérleti szerződés száma)
  property_id     uuid NOT NULL REFERENCES properties(id),
  landlord_character_id uuid NOT NULL REFERENCES characters(id),
  tenant_character_id uuid NOT NULL REFERENCES characters(id),
  rent_amount     bigint NOT NULL CHECK (rent_amount > 0),
  period_days     int NOT NULL CHECK (period_days BETWEEN 1 AND 90),
  deposit         bigint NOT NULL DEFAULT 0 CHECK (deposit >= 0),
  starts_at       timestamptz NOT NULL DEFAULT now(),
  paid_until      timestamptz NOT NULL,
  ends_at         timestamptz,
  status          text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ENDED','TERMINATED')),
  terms           text NOT NULL DEFAULT '',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (landlord_character_id <> tenant_character_id)
);
CREATE UNIQUE INDEX leases_one_active ON leases(property_id) WHERE status = 'ACTIVE';
CREATE INDEX ON leases(tenant_character_id);
CREATE TRIGGER leases_ids BEFORE UPDATE ON leases FOR EACH ROW EXECUTE FUNCTION public_id_immutable();

-- ===================== JÁRMŰVEK =====================
CREATE TABLE vehicle_models (
  code          text PRIMARY KEY,                    -- pl. PANNON_SEDAN
  make          text NOT NULL,
  model         text NOT NULL,
  class         text NOT NULL CHECK (class IN ('KOMPAKT','SZEDAN','SUV','SPORT','SZUPER','MOTOR','KISTEHER','TEHER','KLASSZIKUS')),
  price         bigint NOT NULL CHECK (price > 0),
  seats         int NOT NULL DEFAULT 4,
  trunk_capacity_g bigint NOT NULL DEFAULT 50000,
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE vehicles (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plate         text NOT NULL UNIQUE,                -- magyar rendszám, pl. AA BC-123
  vin           text NOT NULL UNIQUE CHECK (length(vin) = 17),
  registration_no text NOT NULL UNIQUE,              -- forgalmi engedély száma
  model_code    text NOT NULL REFERENCES vehicle_models(code),
  owner_character_id uuid NOT NULL REFERENCES characters(id),
  garage_property_id uuid REFERENCES properties(id),
  color         text NOT NULL DEFAULT 'Fekete',
  condition_pct int NOT NULL DEFAULT 100 CHECK (condition_pct BETWEEN 0 AND 100),
  mileage_km    bigint NOT NULL DEFAULT 0 CHECK (mileage_km >= 0),
  insured_until date,
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','IMPOUNDED','SCRAPPED')),
  purchase_price bigint NOT NULL DEFAULT 0,
  version       int NOT NULL DEFAULT 1,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON vehicles(owner_character_id);
CREATE OR REPLACE FUNCTION vehicles_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.vin <> OLD.vin OR NEW.model_code <> OLD.model_code THEN
    RAISE EXCEPTION 'A jármű alvázszáma és típusa nem módosítható' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER vehicles_ids BEFORE UPDATE ON vehicles FOR EACH ROW EXECUTE FUNCTION vehicles_immutable();

-- ===================== TÁRGYAK (INVENTORY) =====================
CREATE TABLE item_catalog (
  code          text PRIMARY KEY,
  name          text NOT NULL,
  category      text NOT NULL,
  weight_g      int NOT NULL CHECK (weight_g >= 0),
  stackable     boolean NOT NULL DEFAULT true,
  max_stack     int NOT NULL DEFAULT 100 CHECK (max_stack >= 1),
  base_price    bigint NOT NULL CHECK (base_price >= 0),
  sold_in_shops boolean NOT NULL DEFAULT true,
  active        boolean NOT NULL DEFAULT true
);

CREATE TABLE containers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind          text NOT NULL CHECK (kind IN ('CHARACTER','PROPERTY','VEHICLE')),
  ref_id        uuid NOT NULL,
  capacity_g    bigint NOT NULL CHECK (capacity_g >= 0),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, ref_id)
);

CREATE TABLE item_instances (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  serial        text NOT NULL UNIQUE,                -- TRG-XXXXXXXX: egyedi példányazonosító
  item_code     text NOT NULL REFERENCES item_catalog(code),
  container_id  uuid NOT NULL REFERENCES containers(id),
  quantity      int NOT NULL CHECK (quantity >= 1),
  condition_pct int NOT NULL DEFAULT 100 CHECK (condition_pct BETWEEN 0 AND 100),
  metadata      jsonb NOT NULL DEFAULT '{}',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON item_instances(container_id);

CREATE TABLE item_events (
  id            bigserial PRIMARY KEY,
  idempotency_key text UNIQUE,
  kind          text NOT NULL CHECK (kind IN ('SHOP_PURCHASE','MOVE','GIVE','MARKET_SALE','ADMIN_GRANT','ADMIN_REMOVE','CONSUME')),
  item_code     text NOT NULL,
  instance_id   uuid,
  to_instance_id uuid,
  from_container uuid,
  to_container  uuid,
  quantity      int NOT NULL CHECK (quantity >= 1),
  actor_user_id uuid REFERENCES users(id),
  actor_character_id uuid REFERENCES characters(id),
  entry_id      uuid REFERENCES journal_entries(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON item_events(from_container, id DESC);
CREATE INDEX ON item_events(to_container, id DESC);
CREATE TRIGGER item_events_no_update BEFORE UPDATE OR DELETE ON item_events FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

-- ===================== TULAJDONOSI ELŐZMÉNYEK =====================
CREATE TABLE ownership_history (
  id            bigserial PRIMARY KEY,
  asset_type    text NOT NULL CHECK (asset_type IN ('VEHICLE','PROPERTY')),
  asset_id      uuid NOT NULL,
  from_character_id uuid REFERENCES characters(id),  -- NULL = állam
  to_character_id uuid REFERENCES characters(id),    -- NULL = állam
  kind          text NOT NULL CHECK (kind IN ('STATE_PURCHASE','MARKET_SALE','GIFT','ADMIN')),
  price         bigint NOT NULL DEFAULT 0,
  entry_id      uuid REFERENCES journal_entries(id),
  actor_user_id uuid REFERENCES users(id),
  note          text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON ownership_history(asset_type, asset_id, id DESC);
CREATE INDEX ON ownership_history(to_character_id);
CREATE INDEX ON ownership_history(from_character_id);
CREATE TRIGGER ownership_no_update BEFORE UPDATE OR DELETE ON ownership_history FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

-- ===================== PIACTÉR =====================
CREATE SEQUENCE listing_seq START 1;
CREATE TABLE market_listings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                -- HIR-000001
  seller_character_id uuid NOT NULL REFERENCES characters(id),
  asset_type    text NOT NULL CHECK (asset_type IN ('VEHICLE','PROPERTY','ITEM','RENTAL')),
  asset_id      uuid NOT NULL,                       -- vehicles.id / properties.id / item_instances.id
  quantity      int NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  price         bigint NOT NULL CHECK (price > 0),   -- RENTAL esetén: bérleti díj / időszak
  deposit       bigint NOT NULL DEFAULT 0 CHECK (deposit >= 0),
  period_days   int CHECK (period_days IS NULL OR period_days BETWEEN 1 AND 90),
  title         text NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  description   text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SOLD','CANCELLED')),
  buyer_character_id uuid REFERENCES characters(id),
  entry_id      uuid REFERENCES journal_entries(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  closed_at     timestamptz
);
-- ugyanaz a vagyontárgy egyszerre csak egy aktív hirdetésben szerepelhet
CREATE UNIQUE INDEX market_one_active ON market_listings(asset_type, asset_id) WHERE status = 'ACTIVE';
CREATE INDEX ON market_listings(status, asset_type, created_at DESC);
CREATE INDEX ON market_listings(seller_character_id);
CREATE TRIGGER market_ids BEFORE UPDATE ON market_listings FOR EACH ROW EXECUTE FUNCTION public_id_immutable();

CREATE TABLE market_offers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id    uuid NOT NULL REFERENCES market_listings(id),
  buyer_character_id uuid NOT NULL REFERENCES characters(id),
  amount        bigint NOT NULL CHECK (amount > 0),
  message       text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REJECTED','WITHDRAWN','EXPIRED')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  decided_at    timestamptz
);
CREATE INDEX ON market_offers(listing_id);
CREATE INDEX ON market_offers(buyer_character_id);
CREATE UNIQUE INDEX market_offer_one_pending ON market_offers(listing_id, buyer_character_id) WHERE status = 'PENDING';

-- ===================== KATALÓGUSOK (konfiguráció, nem játékosadat) =====================
INSERT INTO vehicle_models (code, make, model, class, price, seats, trunk_capacity_g) VALUES
  ('PANNON_CITY',   'Pannon',   'City',        'KOMPAKT',   3200000, 4,  40000),
  ('PANNON_SEDAN',  'Pannon',   'Sedan 1.6',   'SZEDAN',    6500000, 5,  60000),
  ('DUNA_KOMBI',    'Duna',     'Kombi TDI',   'SZEDAN',    8900000, 5,  90000),
  ('TISZA_SUV',     'Tisza',    'Terra 4x4',   'SUV',      14500000, 5, 110000),
  ('MATRA_GT',      'Mátra',    'GT Coupé',    'SPORT',    28500000, 2,  25000),
  ('BALATON_RS',    'Balaton',  'RS Turbo',    'SPORT',    41000000, 2,  20000),
  ('HUNNIA_V12',    'Hunnia',   'V12 Corsa',   'SZUPER',   98000000, 2,  15000),
  ('CSEPEL_250',    'Csepel',   '250 Street',  'MOTOR',     2400000, 2,   5000),
  ('RABA_VAN',      'Rába',     'Cargo Van',   'KISTEHER',  9800000, 3, 600000),
  ('RABA_TRUCK',    'Rába',     'H18 Pótkocsis','TEHER',   36000000, 2, 4000000),
  ('ZEMPLEN_CLASSIC','Zemplén', '1972 Klasszik','KLASSZIKUS',12500000, 4,  45000);

INSERT INTO item_catalog (code, name, category, weight_g, stackable, max_stack, base_price, sold_in_shops) VALUES
  ('TELEFON',        'Okostelefon',            'Elektronika',  200, false, 1,   180000, true),
  ('LAPTOP',         'Laptop',                 'Elektronika', 2100, false, 1,   420000, true),
  ('RADIO',          'Rádió adóvevő',          'Elektronika',  400, false, 1,    65000, true),
  ('KENYER',         'Kenyér',                 'Élelmiszer',   500, true, 20,      650, true),
  ('LANGOS',         'Lángos',                 'Élelmiszer',   300, true, 10,     1200, true),
  ('VIZ',            'Ásványvíz 0,5 l',        'Ital',         520, true, 24,      300, true),
  ('KAVE',           'Kávé',                   'Ital',         250, true, 10,      700, true),
  ('ELSOSEGELY',     'Elsősegélycsomag',       'Egészség',     800, true,  5,     9500, true),
  ('KOTSZER',        'Kötszer',                'Egészség',     100, true, 20,     1500, true),
  ('SZERSZAM',       'Szerszámkészlet',        'Eszköz',      3500, false, 1,    45000, true),
  ('JAVITOKESZLET',  'Járműjavító készlet',    'Eszköz',      2500, true,  5,    25000, true),
  ('BENZINKANNA',    'Benzinkanna (5 l)',      'Eszköz',      4200, true,  3,     5500, true),
  ('ZSEBLAMPA',      'Zseblámpa',              'Eszköz',       300, false, 1,     4500, true),
  ('HATIZSAK',       'Hátizsák',               'Ruházat',      900, false, 1,    18000, true),
  ('KABAT',          'Téli kabát',             'Ruházat',     1500, false, 1,    35000, true),
  ('NAPSZEMUVEG',    'Napszemüveg',            'Ruházat',      100, false, 1,    12000, true),
  ('KARORA',         'Karóra',                 'Értéktárgy',   150, false, 1,   250000, true),
  ('ARANYLANC',      'Aranylánc',              'Értéktárgy',    40, false, 1,   480000, false),
  ('CIGARETTA',      'Cigaretta',              'Egyéb',         25, true, 20,     2200, true),
  ('HORGASZBOT',     'Horgászbot',             'Hobbi',       1200, false, 1,    22000, true),
  ('HAL',            'Ponty',                  'Élelmiszer',  2500, true, 10,     3500, false),
  ('KULCS',          'Kulcscsomó',             'Egyéb',         80, false, 1,     2000, false);
