-- =====================================================================
-- NEMESIS CORE ENGINE 3.0 – Living Economy & Business Engine
-- Vállalkozások, munkaerőpiac, termelés, logisztika, kiskereskedelem, bank 2.0,
-- állami gazdaság, gazdasági statisztikák, World Time (ütemezett események), Game Bridge.
-- Minden pénzmozgás a meglévő kettős könyvelésű főkönyvön megy át; az NFt kizárólag játékpénz.
-- =====================================================================

-- ---------- Főkönyv bővítése ----------
ALTER TABLE ledger_accounts DROP CONSTRAINT IF EXISTS ledger_accounts_owner_type_check;
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_accounts_owner_type_check CHECK (owner_type IN ('CHARACTER','BUSINESS','STATE','SYSTEM','BANK'));
ALTER TABLE ledger_accounts DROP CONSTRAINT IF EXISTS ledger_accounts_kind_check;
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_accounts_kind_check CHECK (kind IN
  ('CASH','CHECKING','SAVINGS','BUSINESS','TREASURY','ISSUANCE','TAX_REVENUE','INTEREST_EXPENSE','ESCROW','BANK_RESERVE','BANK_INCOME'));
ALTER TABLE journal_entries DROP CONSTRAINT IF EXISTS journal_entries_type_check;
ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_type_check CHECK (type IN (
  'MINT','TRANSFER','CASH_DEPOSIT','CASH_WITHDRAW','SAVINGS_DEPOSIT','SAVINGS_WITHDRAW','STARTER_GRANT','INTEREST','TAX','GRANT','CHARGE','ADJUSTMENT',
  'PURCHASE','SALE','RENT','UTILITY','FEE','INSURANCE','DEPOSIT_REFUND',
  'CAPITAL','BUSINESS_TRANSFER','PAYROLL','STATE_SALARY','IMPORT','PRODUCTION','WHOLESALE','RETAIL','SHIPPING_ESCROW','SHIPPING_PAYOUT','SHIPPING_REFUND',
  'LOAN_DISBURSE','LOAN_REPAY','LATE_FEE','BANK_CAPITAL','CREDIT_CREATION','WRITE_OFF','SUBSIDY','PROCUREMENT','FINE','BUSINESS_SALE','DISSOLUTION'));

INSERT INTO ledger_accounts (number, owner_type, kind, name, allow_negative)
  VALUES ('NFT-0000-0000-0004','SYSTEM','ESCROW','Fuvar- és ügyletletét (escrow)', false) ON CONFLICT DO NOTHING;

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;   -- Mock Game Adapter csak ilyen fiókokra hat

-- ---------- Tárgykatalógus bővítése nyersanyagokkal és termékekkel ----------
ALTER TABLE item_catalog ADD COLUMN IF NOT EXISTS production_category text;
ALTER TABLE item_catalog ADD COLUMN IF NOT EXISTS is_raw boolean NOT NULL DEFAULT false;
ALTER TABLE item_catalog ADD COLUMN IF NOT EXISTS storage_class text NOT NULL DEFAULT 'SZARAZ' CHECK (storage_class IN ('SZARAZ','HUTOTT','FOLYEKONY','VESZELYES','OMLESZTETT'));
ALTER TABLE item_catalog ADD COLUMN IF NOT EXISTS unit text NOT NULL DEFAULT 'db';
INSERT INTO item_catalog (code, name, category, weight_g, stackable, max_stack, base_price, sold_in_shops, production_category, is_raw, storage_class, unit) VALUES
  ('BUZA','Búza','Nyersanyag',1000,true,1000,90,false,'Mezőgazdaság',true,'OMLESZTETT','kg'),
  ('PAMUT','Pamut','Nyersanyag',1000,true,1000,400,false,'Mezőgazdaság',true,'SZARAZ','kg'),
  ('FA_RONK','Faanyag (rönk)','Nyersanyag',10000,true,500,1800,false,'Faipar',true,'OMLESZTETT','db'),
  ('VASERC','Vasérc','Nyersanyag',1000,true,1000,120,false,'Fémipar',true,'OMLESZTETT','kg'),
  ('KOOLAJ','Kőolaj','Nyersanyag',1000,true,1000,160,false,'Üzemanyag',true,'FOLYEKONY','l'),
  ('HOMOK','Homok','Nyersanyag',1000,true,1000,25,false,'Építőanyagok',true,'OMLESZTETT','kg'),
  ('MESZKO','Mészkő','Nyersanyag',1000,true,1000,40,false,'Építőanyagok',true,'OMLESZTETT','kg'),
  ('REZ','Réz','Nyersanyag',1000,true,1000,2600,false,'Elektronikai termékek',true,'SZARAZ','kg'),
  ('MUANYAG','Műanyag granulátum','Nyersanyag',1000,true,1000,520,false,'Elektronikai termékek',true,'SZARAZ','kg'),
  ('SZILICIUM','Szilícium','Nyersanyag',1000,true,1000,3200,false,'Elektronikai termékek',true,'SZARAZ','kg'),
  ('VEGYI_ALAP','Gyógyszer-alapanyag','Nyersanyag',1000,true,1000,4800,false,'Gyógyszerek',true,'VESZELYES','kg'),
  ('LISZT','Liszt','Élelmiszer',1000,true,50,260,true,'Élelmiszeripar',false,'SZARAZ','kg'),
  ('DESZKA','Fűrészáru (deszka)','Építőanyag',5000,true,200,2400,true,'Faipar',false,'SZARAZ','db'),
  ('ACEL','Acéllemez','Ipari termék',10000,true,200,3900,false,'Fémipar',false,'SZARAZ','db'),
  ('BENZIN','Benzin (liter)','Üzemanyag',750,true,500,620,true,'Üzemanyag',false,'FOLYEKONY','l'),
  ('CEMENT','Cement (25 kg)','Építőanyag',25000,true,100,1900,true,'Építőanyagok',false,'SZARAZ','zsák'),
  ('AUTOALKATRESZ','Autóalkatrész-készlet','Eszköz',4000,true,20,38000,true,'Autóalkatrészek',false,'SZARAZ','db'),
  ('GYOGYSZER','Fájdalomcsillapító','Egészség',50,true,20,2400,true,'Gyógyszerek',false,'SZARAZ','doboz'),
  ('POLO','Pamutpóló','Ruházat',200,false,1,5900,true,'Ruházat',false,'SZARAZ','db')
ON CONFLICT (code) DO NOTHING;
UPDATE item_catalog SET production_category='Élelmiszeripar' WHERE code IN ('KENYER','LANGOS','KAVE','VIZ');
UPDATE item_catalog SET production_category='Elektronikai termékek' WHERE code IN ('TELEFON','LAPTOP','RADIO');
UPDATE item_catalog SET production_category='Ruházat' WHERE code IN ('KABAT','HATIZSAK');
UPDATE item_catalog SET production_category='Gyógyszerek' WHERE code IN ('ELSOSEGELY','KOTSZER');
UPDATE item_catalog SET production_category='Autóalkatrészek' WHERE code IN ('JAVITOKESZLET');

-- ===================== VÁLLALKOZÁSOK =====================
CREATE SEQUENCE business_seq START 1;
CREATE TABLE businesses (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                 -- CEG-000001 (cégazonosító)
  name          text NOT NULL CHECK (length(name) BETWEEN 3 AND 80),
  legal_form    text NOT NULL CHECK (legal_form IN ('EV','KFT','BT','ZRT')),
  tax_number    text NOT NULL UNIQUE,                 -- 12345678-2-41
  hq_location_id uuid REFERENCES map_locations(id),
  capital       bigint NOT NULL DEFAULT 0 CHECK (capital >= 0),
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','DISSOLVED')),
  activities    text[] NOT NULL DEFAULT '{}',
  founded_by    uuid NOT NULL REFERENCES characters(id),
  account_id    uuid NOT NULL UNIQUE REFERENCES ledger_accounts(id),
  sale_price    bigint CHECK (sale_price IS NULL OR sale_price > 0),   -- eladásra kínálva (teljes cég)
  version       int NOT NULL DEFAULT 1,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  dissolved_at  timestamptz
);
CREATE UNIQUE INDEX businesses_name_uq ON businesses (lower(name)) WHERE status <> 'DISSOLVED';
CREATE TRIGGER businesses_ids BEFORE UPDATE ON businesses FOR EACH ROW EXECUTE FUNCTION public_id_immutable();

CREATE TABLE business_members (
  business_id   uuid NOT NULL REFERENCES businesses(id),
  character_id  uuid NOT NULL REFERENCES characters(id),
  share_bps     int NOT NULL CHECK (share_bps BETWEEN 0 AND 10000),   -- 10000 = 100%
  is_manager    boolean NOT NULL DEFAULT false,
  joined_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, character_id)
);
CREATE INDEX ON business_members(character_id);

CREATE TABLE business_sites (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id   uuid NOT NULL REFERENCES businesses(id),
  location_id   uuid NOT NULL UNIQUE REFERENCES map_locations(id),
  kind          text NOT NULL CHECK (kind IN ('HQ','WAREHOUSE','FACTORY','SHOP','OFFICE','FARM')),
  name          text NOT NULL,
  capacity_kg   bigint NOT NULL DEFAULT 50000 CHECK (capacity_kg >= 0),
  monthly_rent  bigint NOT NULL DEFAULT 0 CHECK (monthly_rent >= 0),
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON business_sites(business_id);

CREATE TABLE business_licenses (
  id            bigserial PRIMARY KEY,
  business_id   uuid NOT NULL REFERENCES businesses(id),
  type          text NOT NULL CHECK (type IN ('KERESKEDELMI','ELELMISZER','GYOGYSZER','UZEMANYAG','SZALLITMANYOZAS','GYARTAS','VENDEGLATAS','PENZUGYI')),
  issued_at     date NOT NULL DEFAULT CURRENT_DATE,
  expires_at    date,
  status        text NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID','SUSPENDED','REVOKED','EXPIRED')),
  fee_entry_id  uuid REFERENCES journal_entries(id),
  UNIQUE (business_id, type)
);

-- ---------- Készletek ----------
CREATE TABLE stock (
  site_id       uuid NOT NULL REFERENCES business_sites(id),
  item_code     text NOT NULL REFERENCES item_catalog(code),
  quantity      bigint NOT NULL CHECK (quantity >= 0),
  quality       int NOT NULL DEFAULT 80 CHECK (quality BETWEEN 1 AND 100),
  avg_cost      bigint NOT NULL DEFAULT 0 CHECK (avg_cost >= 0),       -- átlagos beszerzési / előállítási egységköltség
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (site_id, item_code)
);
CREATE TABLE stock_movements (
  id            bigserial PRIMARY KEY,
  site_id       uuid NOT NULL REFERENCES business_sites(id),
  item_code     text NOT NULL,
  delta         bigint NOT NULL CHECK (delta <> 0),
  balance_after bigint NOT NULL CHECK (balance_after >= 0),
  reason        text NOT NULL CHECK (reason IN ('IMPORT','PRODUCTION_IN','PRODUCTION_OUT','SHIPMENT_OUT','SHIPMENT_IN','SHIPMENT_RETURN','SHIPMENT_LOSS','RETAIL_SALE','TRANSFER_IN','TRANSFER_OUT','ADJUSTMENT')),
  ref_type      text, ref_id text,
  unit_cost     bigint,
  actor_user_id uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON stock_movements(site_id, id DESC);
CREATE TRIGGER stock_mov_no_update BEFORE UPDATE OR DELETE ON stock_movements FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

-- ===================== TERMELÉS =====================
CREATE TABLE recipes (
  code          text PRIMARY KEY,
  name          text NOT NULL,
  category      text NOT NULL,
  output_item   text NOT NULL REFERENCES item_catalog(code),
  output_qty    int NOT NULL CHECK (output_qty > 0),
  inputs        jsonb NOT NULL DEFAULT '[]',          -- [{"item":"BUZA","qty":100}]
  duration_min  int NOT NULL CHECK (duration_min BETWEEN 1 AND 10080),   -- valós perc / adag
  labor_hours   numeric(6,2) NOT NULL DEFAULT 1,
  energy_kwh    int NOT NULL DEFAULT 0 CHECK (energy_kwh >= 0),
  extra_cost    bigint NOT NULL DEFAULT 0 CHECK (extra_cost >= 0),
  site_kind     text NOT NULL DEFAULT 'FACTORY' CHECK (site_kind IN ('FACTORY','FARM','SHOP','WAREHOUSE')),
  quality       int NOT NULL DEFAULT 80 CHECK (quality BETWEEN 1 AND 100),
  active        boolean NOT NULL DEFAULT true,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE SEQUENCE production_seq START 1;
CREATE TABLE production_orders (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                 -- GYT-000001
  business_id   uuid NOT NULL REFERENCES businesses(id),
  site_id       uuid NOT NULL REFERENCES business_sites(id),
  recipe_code   text NOT NULL REFERENCES recipes(code),
  batches       int NOT NULL CHECK (batches BETWEEN 1 AND 1000),
  output_item   text NOT NULL, output_qty bigint NOT NULL, quality int NOT NULL,
  inputs_used   jsonb NOT NULL,
  cost          bigint NOT NULL DEFAULT 0,            -- energia + egyéb költség (NFt), a cég számlájáról
  status        text NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING','COMPLETED','CANCELLED')),
  started_at    timestamptz NOT NULL DEFAULT now(),
  completes_at  timestamptz NOT NULL,
  completed_at  timestamptz,
  entry_id      uuid REFERENCES journal_entries(id),
  idempotency_key text NOT NULL UNIQUE,
  actor_user_id uuid REFERENCES users(id)
);
CREATE INDEX ON production_orders(business_id, started_at DESC);

CREATE TABLE npc_sources (
  code          text PRIMARY KEY,
  name          text NOT NULL,                        -- pl. "Állami Gabonaimport"
  item_code     text NOT NULL REFERENCES item_catalog(code),
  unit_price    bigint NOT NULL CHECK (unit_price > 0),
  base_price    bigint NOT NULL CHECK (base_price > 0),
  min_price     bigint NOT NULL CHECK (min_price > 0),
  max_price     bigint NOT NULL CHECK (max_price >= min_price),
  daily_limit   bigint NOT NULL CHECK (daily_limit >= 0),
  available     bigint NOT NULL CHECK (available >= 0),
  sold_today    bigint NOT NULL DEFAULT 0,
  last_reset    date NOT NULL DEFAULT CURRENT_DATE,
  active        boolean NOT NULL DEFAULT true,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- ===================== LOGISZTIKA =====================
CREATE SEQUENCE shipment_seq START 1;
CREATE TABLE shipments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                 -- FUV-000001
  waybill_no    text NOT NULL UNIQUE,                 -- SZL-2026-000001 (szállítólevél)
  shipper_business_id  uuid NOT NULL REFERENCES businesses(id),
  receiver_business_id uuid NOT NULL REFERENCES businesses(id),
  carrier_business_id  uuid REFERENCES businesses(id), -- NULL = nyitott fuvarbörze
  from_site_id  uuid NOT NULL REFERENCES business_sites(id),
  to_site_id    uuid NOT NULL REFERENCES business_sites(id),
  items         jsonb NOT NULL,                       -- [{"item":"KENYER","qty":100}]
  weight_g      bigint NOT NULL CHECK (weight_g > 0),
  goods_value   bigint NOT NULL DEFAULT 0 CHECK (goods_value >= 0),   -- a címzett által fizetendő áruérték (eltérő cég esetén)
  fee           bigint NOT NULL CHECK (fee >= 0),      -- fuvardíj, letétbe helyezve
  deadline_at   timestamptz NOT NULL,
  status        text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACCEPTED','IN_TRANSIT','DELIVERED','RECEIVED','FAILED','CANCELLED')),
  vehicle_id    uuid REFERENCES vehicles(id),
  driver_character_id uuid REFERENCES characters(id),
  damage_pct    int NOT NULL DEFAULT 0 CHECK (damage_pct BETWEEN 0 AND 100),
  delivered_items jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz, picked_up_at timestamptz, delivered_at timestamptz, received_at timestamptz, closed_at timestamptz,
  escrow_entry_id uuid REFERENCES journal_entries(id),
  CHECK (from_site_id <> to_site_id)
);
CREATE INDEX ON shipments(status, created_at DESC);
CREATE INDEX ON shipments(carrier_business_id);
CREATE TABLE shipment_events (
  id bigserial PRIMARY KEY, shipment_id uuid NOT NULL REFERENCES shipments(id), status text NOT NULL, note text, actor_user_id uuid REFERENCES users(id), source text NOT NULL DEFAULT 'WEB', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER shipment_ev_no_update BEFORE UPDATE OR DELETE ON shipment_events FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

-- ===================== KISKERESKEDELEM =====================
CREATE SEQUENCE shop_seq START 1;
CREATE TABLE shops (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                 -- BOL-000001
  business_id   uuid NOT NULL REFERENCES businesses(id),
  site_id       uuid NOT NULL UNIQUE REFERENCES business_sites(id),
  shop_type     text NOT NULL CHECK (shop_type IN ('ELELMISZER','BENZINKUT','AUTOKERESKEDES','AUTOSZERVIZ','RUHAZAT','ELEKTRONIKA','ETTEREM','SZORAKOZOHELY','GYOGYSZERTAR','EPITOANYAG')),
  name          text NOT NULL,
  status        text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE shop_prices (
  shop_id uuid NOT NULL REFERENCES shops(id), item_code text NOT NULL REFERENCES item_catalog(code),
  price bigint NOT NULL CHECK (price > 0), active boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, item_code)
);
CREATE SEQUENCE receipt_seq START 1;
CREATE TABLE sales_receipts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                 -- NYU-000001 (nyugta / számla)
  shop_id       uuid NOT NULL REFERENCES shops(id),
  buyer_character_id uuid NOT NULL REFERENCES characters(id),
  lines         jsonb NOT NULL,
  net           bigint NOT NULL, vat bigint NOT NULL, total bigint NOT NULL,
  pay_method    text NOT NULL CHECK (pay_method IN ('CASH','CARD')),
  entry_id      uuid NOT NULL REFERENCES journal_entries(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON sales_receipts(shop_id, created_at DESC);
CREATE INDEX ON sales_receipts(buyer_character_id);

-- Teljesült kereskedelmi ügyletek (árindexek alapja)
CREATE TABLE trade_events (
  id            bigserial PRIMARY KEY,
  kind          text NOT NULL CHECK (kind IN ('RETAIL','WHOLESALE','NPC_IMPORT','MARKET_ITEM','MARKET_VEHICLE','MARKET_PROPERTY','STATE_VEHICLE','STATE_PROPERTY')),
  item_code     text, category text,
  quantity      bigint NOT NULL CHECK (quantity > 0),
  unit_price    bigint NOT NULL CHECK (unit_price >= 0),
  total         bigint NOT NULL,
  ref_key       text, buyer_ref text, seller_ref text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON trade_events(kind, created_at);
CREATE INDEX ON trade_events(item_code, created_at);

-- ===================== MUNKAERŐPIAC =====================
CREATE TABLE job_types (
  code          text PRIMARY KEY,
  name          text NOT NULL,
  category      text NOT NULL,
  employer_kind text NOT NULL CHECK (employer_kind IN ('STATE','BUSINESS','ANY')),
  pay_type      text NOT NULL CHECK (pay_type IN ('HOURLY','PIECE')),
  default_rate  bigint NOT NULL CHECK (default_rate > 0),     -- NFt / óra vagy NFt / teljesítményegység
  unit_name     text,                                          -- teljesítményalapúnál: pl. "kézbesítés"
  work_hours    text NOT NULL DEFAULT '8:00–16:00',
  requirements  jsonb NOT NULL DEFAULT '{}',                   -- {"licenses":["JOGOSITVANY_B"],"education":"Érettségi"}
  tools         text[] NOT NULL DEFAULT '{}',
  permissions   text[] NOT NULL DEFAULT '{}',
  levels        jsonb NOT NULL,                                -- [{"level":1,"title":"Gyakornok","mult":100}]
  active        boolean NOT NULL DEFAULT true,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE SEQUENCE job_posting_seq START 1;
CREATE TABLE job_postings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                 -- ALL-000001
  job_code      text NOT NULL REFERENCES job_types(code),
  business_id   uuid REFERENCES businesses(id),       -- NULL = állami munkáltató
  location_id   uuid REFERENCES map_locations(id),
  title         text NOT NULL,
  description   text NOT NULL DEFAULT '',
  pay_type      text NOT NULL CHECK (pay_type IN ('HOURLY','PIECE')),
  rate          bigint NOT NULL CHECK (rate > 0),
  work_hours    text NOT NULL,
  slots         int NOT NULL DEFAULT 1 CHECK (slots BETWEEN 1 AND 500),
  status        text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')),
  created_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE job_applications (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  posting_id    uuid NOT NULL REFERENCES job_postings(id),
  character_id  uuid NOT NULL REFERENCES characters(id),
  message       text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REJECTED','WITHDRAWN')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  decided_at    timestamptz
);
CREATE UNIQUE INDEX job_app_one_pending ON job_applications(posting_id, character_id) WHERE status = 'PENDING';
CREATE SEQUENCE contract_seq START 1;
CREATE TABLE employment_contracts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                 -- MSZ-000001 (munkaszerződés)
  posting_id    uuid REFERENCES job_postings(id),
  job_code      text NOT NULL REFERENCES job_types(code),
  business_id   uuid REFERENCES businesses(id),       -- NULL = állam
  character_id  uuid NOT NULL REFERENCES characters(id),
  level         int NOT NULL DEFAULT 1,
  pay_type      text NOT NULL CHECK (pay_type IN ('HOURLY','PIECE')),
  rate          bigint NOT NULL CHECK (rate > 0),
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ENDED')),
  started_at    timestamptz NOT NULL DEFAULT now(),
  ended_at      timestamptz,
  end_reason    text
);
CREATE INDEX ON employment_contracts(character_id) WHERE status = 'ACTIVE';
CREATE INDEX ON employment_contracts(business_id) WHERE status = 'ACTIVE';
CREATE TABLE work_shifts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id   uuid NOT NULL REFERENCES employment_contracts(id),
  started_at    timestamptz NOT NULL,
  ended_at      timestamptz,
  minutes       int CHECK (minutes IS NULL OR minutes BETWEEN 0 AND 960),
  units         int NOT NULL DEFAULT 0 CHECK (units >= 0),
  source        text NOT NULL CHECK (source IN ('MOCK_ADAPTER','GAME_BRIDGE')),
  external_event_id text,
  payslip_id    uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE UNIQUE INDEX work_shift_one_open ON work_shifts(contract_id) WHERE ended_at IS NULL;
CREATE SEQUENCE payroll_seq START 1;
CREATE TABLE payroll_runs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                 -- BSZ-000001 (bérszámfejtés)
  business_id   uuid REFERENCES businesses(id),       -- NULL = állami bérfizetés
  idempotency_key text NOT NULL UNIQUE,
  gross bigint NOT NULL, income_tax bigint NOT NULL, employee_contrib bigint NOT NULL, employer_contrib bigint NOT NULL, net bigint NOT NULL,
  payslip_count int NOT NULL,
  entry_id      uuid REFERENCES journal_entries(id),
  created_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE payslips (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_id    uuid NOT NULL REFERENCES payroll_runs(id),
  contract_id   uuid NOT NULL REFERENCES employment_contracts(id),
  character_id  uuid NOT NULL REFERENCES characters(id),
  minutes int NOT NULL, units int NOT NULL,
  gross bigint NOT NULL, income_tax bigint NOT NULL, employee_contrib bigint NOT NULL, employer_contrib bigint NOT NULL, net bigint NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON payslips(character_id, created_at DESC);

-- ===================== BANK 2.0 =====================
CREATE TABLE banks (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code          text NOT NULL UNIQUE,
  name          text NOT NULL,
  reserve_account_id uuid NOT NULL REFERENCES ledger_accounts(id),
  income_account_id  uuid NOT NULL REFERENCES ledger_accounts(id),
  min_reserve   bigint NOT NULL DEFAULT 0 CHECK (min_reserve >= 0),        -- likviditási szabály: ennyi tartaléknak mindig maradnia kell
  max_exposure_bps int NOT NULL DEFAULT 8000 CHECK (max_exposure_bps BETWEEN 0 AND 100000), -- kintlévőség / (tartalék+kintlévőség)
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE loan_products (
  code          text PRIMARY KEY,
  bank_id       uuid NOT NULL REFERENCES banks(id),
  name          text NOT NULL,
  type          text NOT NULL CHECK (type IN ('PERSONAL','AUTO','MORTGAGE','BUSINESS')),
  rate_bps      int NOT NULL CHECK (rate_bps BETWEEN 0 AND 10000),          -- éves kamat
  min_amount    bigint NOT NULL CHECK (min_amount > 0),
  max_amount    bigint NOT NULL CHECK (max_amount >= min_amount),
  max_term_months int NOT NULL CHECK (max_term_months BETWEEN 1 AND 360),
  min_score     int NOT NULL DEFAULT 500 CHECK (min_score BETWEEN 0 AND 1000),
  collateral    text NOT NULL DEFAULT 'NONE' CHECK (collateral IN ('NONE','VEHICLE','PROPERTY')),
  max_ltv_bps   int NOT NULL DEFAULT 8000 CHECK (max_ltv_bps BETWEEN 0 AND 10000),
  late_fee_bps  int NOT NULL DEFAULT 200 CHECK (late_fee_bps BETWEEN 0 AND 5000),
  active        boolean NOT NULL DEFAULT true,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE SEQUENCE loan_seq START 1;
CREATE TABLE loans (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                 -- HIT-000001
  product_code  text NOT NULL REFERENCES loan_products(code),
  bank_id       uuid NOT NULL REFERENCES banks(id),
  borrower_character_id uuid REFERENCES characters(id),
  borrower_business_id  uuid REFERENCES businesses(id),
  principal     bigint NOT NULL CHECK (principal > 0),
  rate_bps      int NOT NULL,
  term_months   int NOT NULL,
  installment   bigint NOT NULL CHECK (installment > 0),
  outstanding   bigint NOT NULL CHECK (outstanding >= 0),
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAID','DEFAULTED','WRITTEN_OFF')),
  collateral_type text CHECK (collateral_type IN ('VEHICLE','PROPERTY')),
  collateral_id uuid,
  score         int NOT NULL,
  missed_count  int NOT NULL DEFAULT 0,
  disburse_entry_id uuid REFERENCES journal_entries(id),
  idempotency_key text NOT NULL UNIQUE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  closed_at     timestamptz,
  CHECK ((borrower_character_id IS NULL) <> (borrower_business_id IS NULL))
);
CREATE UNIQUE INDEX loans_collateral_uq ON loans(collateral_type, collateral_id) WHERE status = 'ACTIVE' AND collateral_id IS NOT NULL;
CREATE TABLE loan_installments (
  id            bigserial PRIMARY KEY,
  loan_id       uuid NOT NULL REFERENCES loans(id),
  seq           int NOT NULL,
  due_at        timestamptz NOT NULL,
  principal     bigint NOT NULL, interest bigint NOT NULL,
  late_fee      bigint NOT NULL DEFAULT 0,
  status        text NOT NULL DEFAULT 'DUE' CHECK (status IN ('DUE','PAID','LATE','WRITTEN_OFF')),
  paid_at       timestamptz,
  entry_id      uuid REFERENCES journal_entries(id),
  UNIQUE (loan_id, seq)
);
CREATE INDEX ON loan_installments(status, due_at);
CREATE TABLE loan_applications (
  id bigserial PRIMARY KEY, product_code text NOT NULL, character_id uuid REFERENCES characters(id), business_id uuid REFERENCES businesses(id),
  amount bigint NOT NULL, term_months int NOT NULL, score int NOT NULL, decision text NOT NULL CHECK (decision IN ('APPROVED','REJECTED')), reasons jsonb NOT NULL DEFAULT '[]',
  loan_id uuid REFERENCES loans(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE bank_cards (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id  uuid NOT NULL REFERENCES characters(id),
  bank_id       uuid NOT NULL REFERENCES banks(id),
  last4         text NOT NULL,
  masked        text NOT NULL,
  daily_limit   bigint NOT NULL DEFAULT 500000 CHECK (daily_limit > 0),
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','BLOCKED','CANCELLED')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX bank_cards_one_active ON bank_cards(character_id) WHERE status <> 'CANCELLED';
CREATE TABLE bank_card_usage (card_id uuid NOT NULL REFERENCES bank_cards(id), day date NOT NULL, spent bigint NOT NULL DEFAULT 0, PRIMARY KEY (card_id, day));

-- ===================== ÁLLAM =====================
CREATE TABLE state_budget (
  period        text NOT NULL CHECK (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  category      text NOT NULL,
  direction     text NOT NULL CHECK (direction IN ('IN','OUT')),
  planned       bigint NOT NULL CHECK (planned >= 0),
  updated_by    uuid REFERENCES users(id),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (period, category)
);
CREATE SEQUENCE procurement_seq START 1;
CREATE TABLE state_procurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), public_id text NOT NULL UNIQUE,        -- ALB-000001 (állami beszerzés)
  business_id uuid NOT NULL REFERENCES businesses(id), description text NOT NULL, amount bigint NOT NULL CHECK (amount > 0),
  kind text NOT NULL CHECK (kind IN ('PROCUREMENT','SUBSIDY')), entry_id uuid REFERENCES journal_entries(id), reason text NOT NULL,
  created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now()
);

-- ===================== WORLD TIME – ütemezett események =====================
CREATE TABLE scheduled_events (
  id            bigserial PRIMARY KEY,
  kind          text NOT NULL,
  run_at        timestamptz NOT NULL,
  payload       jsonb NOT NULL DEFAULT '{}',
  idem_key      text NOT NULL UNIQUE,                 -- tartósan tárolt kulcs: ugyanaz az esemény soha nem jön létre kétszer
  status        text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RUNNING','DONE','FAILED')),
  attempts      int NOT NULL DEFAULT 0,
  last_error    text,
  locked_at     timestamptz,
  done_at       timestamptz,
  result        jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON scheduled_events(status, run_at);

-- ===================== GAME BRIDGE =====================
CREATE TABLE bridge_clients (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  mode          text NOT NULL CHECK (mode IN ('MOCK','LIVE')),
  key_id        text NOT NULL UNIQUE,
  secret_hash   text NOT NULL,
  active        boolean NOT NULL DEFAULT true,
  created_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE bridge_events (
  id            bigserial PRIMARY KEY,
  client_id     uuid NOT NULL REFERENCES bridge_clients(id),
  event_id      text NOT NULL,
  api_version   text NOT NULL,
  type          text NOT NULL,
  payload       jsonb NOT NULL,
  status        text NOT NULL CHECK (status IN ('ACCEPTED','REJECTED')),
  result        jsonb,
  error         text,
  received_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, event_id)
);
CREATE INDEX ON bridge_events(received_at DESC);

-- ===================== KATALÓGUS-ADATOK (konfiguráció) =====================
INSERT INTO recipes (code, name, category, output_item, output_qty, inputs, duration_min, labor_hours, energy_kwh, extra_cost, site_kind, quality) VALUES
  ('BUZA_TERMESZTES','Búzatermesztés','Mezőgazdaság','BUZA',500,'[]',30,6,40,15000,'FARM',75),
  ('PAMUT_TERMESZTES','Pamuttermesztés','Mezőgazdaság','PAMUT',200,'[]',30,6,30,20000,'FARM',75),
  ('ORLES','Lisztőrlés','Élelmiszeripar','LISZT',80,'[{"item":"BUZA","qty":100}]',10,2,60,2000,'FACTORY',85),
  ('KENYERSUTES','Kenyérsütés','Élelmiszeripar','KENYER',100,'[{"item":"LISZT","qty":50},{"item":"VIZ","qty":10}]',10,4,120,3000,'FACTORY',85),
  ('FURESZELES','Fűrészelés','Faipar','DESZKA',8,'[{"item":"FA_RONK","qty":4}]',10,2,50,1500,'FACTORY',80),
  ('ACELGYARTAS','Acélgyártás','Fémipar','ACEL',5,'[{"item":"VASERC","qty":80}]',15,3,400,8000,'FACTORY',80),
  ('FINOMITAS','Kőolaj-finomítás','Üzemanyag','BENZIN',80,'[{"item":"KOOLAJ","qty":100}]',15,2,300,5000,'FACTORY',90),
  ('CEMENTGYARTAS','Cementgyártás','Építőanyagok','CEMENT',10,'[{"item":"MESZKO","qty":200},{"item":"HOMOK","qty":50}]',15,3,500,4000,'FACTORY',80),
  ('ALKATRESZGYARTAS','Autóalkatrész-gyártás','Autóalkatrészek','AUTOALKATRESZ',2,'[{"item":"ACEL","qty":3},{"item":"MUANYAG","qty":5}]',20,5,200,6000,'FACTORY',85),
  ('TELEFONGYARTAS','Okostelefon-összeszerelés','Elektronikai termékek','TELEFON',5,'[{"item":"REZ","qty":2},{"item":"MUANYAG","qty":3},{"item":"SZILICIUM","qty":1}]',20,6,150,40000,'FACTORY',85),
  ('POLOGYARTAS','Pólóvarrás','Ruházat','POLO',20,'[{"item":"PAMUT","qty":5}]',10,4,40,3000,'FACTORY',80),
  ('GYOGYSZERGYARTAS','Gyógyszergyártás','Gyógyszerek','GYOGYSZER',100,'[{"item":"VEGYI_ALAP","qty":2}]',20,4,100,12000,'FACTORY',90);

INSERT INTO npc_sources (code, name, item_code, unit_price, base_price, min_price, max_price, daily_limit, available) VALUES
  ('IMP_BUZA','Alföldi Gabonaimport','BUZA',90,90,60,180,20000,20000),
  ('IMP_PAMUT','Déli Textilalapanyag Import','PAMUT',400,400,250,800,5000,5000),
  ('IMP_FA','Bakonyi Állami Erdészet','FA_RONK',1800,1800,1200,3600,1000,1000),
  ('IMP_VASERC','Rudabányai Ércimport','VASERC',120,120,80,240,20000,20000),
  ('IMP_KOOLAJ','Algyői Olajmező','KOOLAJ',160,160,100,320,30000,30000),
  ('IMP_HOMOK','Dunai Homokbánya','HOMOK',25,25,15,50,50000,50000),
  ('IMP_MESZKO','Gerecsei Kőbánya','MESZKO',40,40,25,80,50000,50000),
  ('IMP_REZ','Recski Rézimport','REZ',2600,2600,1800,5200,2000,2000),
  ('IMP_MUANYAG','Tiszai Vegyi Import','MUANYAG',520,520,350,1040,10000,10000),
  ('IMP_SZILICIUM','Elektronikai Alapanyag Import','SZILICIUM',3200,3200,2200,6400,1000,1000),
  ('IMP_VEGYI','Gyógyszeripari Alapanyag Import','VEGYI_ALAP',4800,4800,3200,9600,500,500),
  ('IMP_VIZ','Ásványvíz-nagykereskedés','VIZ',150,150,100,300,20000,20000);

INSERT INTO job_types (code, name, category, employer_kind, pay_type, default_rate, unit_name, work_hours, requirements, tools, permissions, levels) VALUES
  ('FUTAR','Futár','Szállítás','BUSINESS','PIECE',900,'kézbesítés','rugalmas','{"licenses":["JOGOSITVANY_B"]}','{"Csomagszkenner"}','{}','[{"level":1,"title":"Futár","mult":100},{"level":2,"title":"Tapasztalt futár","mult":115},{"level":3,"title":"Körzetvezető","mult":135}]'),
  ('TAXIS','Taxis','Szállítás','BUSINESS','PIECE',2500,'fuvar','rugalmas','{"licenses":["JOGOSITVANY_B"]}','{"Taxióra"}','{}','[{"level":1,"title":"Taxis","mult":100},{"level":2,"title":"Rangidős taxis","mult":120}]'),
  ('KAMIONSOFOR','Kamionsofőr','Szállítás','BUSINESS','HOURLY',3200,null,'6:00–14:00','{"licenses":["JOGOSITVANY_C"]}','{"Tachográf"}','{"logistics.drive"}','[{"level":1,"title":"Sofőr","mult":100},{"level":2,"title":"Nemzetközi sofőr","mult":125}]'),
  ('BUSZSOFOR','Buszsofőr','Szállítás','STATE','HOURLY',2900,null,'5:00–13:00','{"licenses":["JOGOSITVANY_C"]}','{}','{}','[{"level":1,"title":"Buszvezető","mult":100},{"level":2,"title":"Forgalmi szolgálattevő","mult":120}]'),
  ('AUTOSZERELO','Autószerelő','Ipar','BUSINESS','HOURLY',2700,null,'8:00–16:00','{}','{"Szerszámkészlet"}','{}','[{"level":1,"title":"Szerelő","mult":100},{"level":2,"title":"Mesterszerelő","mult":130}]'),
  ('EPITOIPARI','Építőipari munkás','Ipar','BUSINESS','HOURLY',2400,null,'7:00–15:00','{}','{"Védősisak"}','{}','[{"level":1,"title":"Segédmunkás","mult":100},{"level":2,"title":"Szakmunkás","mult":125},{"level":3,"title":"Művezető","mult":150}]'),
  ('GYARI','Gyári munkás','Ipar','BUSINESS','HOURLY',2200,null,'6:00–14:00','{}','{}','{"production.operate"}','[{"level":1,"title":"Betanított munkás","mult":100},{"level":2,"title":"Gépkezelő","mult":120}]'),
  ('RAKTAROS','Raktáros','Logisztika','BUSINESS','HOURLY',2100,null,'8:00–16:00','{}','{"Targonca"}','{"stock.handle"}','[{"level":1,"title":"Raktáros","mult":100},{"level":2,"title":"Raktárvezető","mult":135}]'),
  ('ELADO','Eladó','Kereskedelem','BUSINESS','HOURLY',1900,null,'9:00–17:00','{}','{"Pénztárgép"}','{"retail.sell"}','[{"level":1,"title":"Eladó","mult":100},{"level":2,"title":"Üzletvezető","mult":140}]'),
  ('MEZOGAZDASAGI','Mezőgazdasági munkás','Mezőgazdaság','BUSINESS','HOURLY',2000,null,'6:00–14:00','{}','{}','{"production.operate"}','[{"level":1,"title":"Mezőgazdasági munkás","mult":100},{"level":2,"title":"Gépkezelő","mult":120}]'),
  ('BANKI','Banki alkalmazott','Pénzügy','BUSINESS','HOURLY',3000,null,'8:00–16:00','{"education":"Érettségi"}','{}','{}','[{"level":1,"title":"Ügyintéző","mult":100},{"level":2,"title":"Hitelreferens","mult":130}]'),
  ('RENDOR','Rendőr','Közszolgálat','STATE','HOURLY',3200,null,'váltott műszak','{"licenses":["JOGOSITVANY_B"]}','{"Rádió","Bilincs"}','{"faction.police"}','[{"level":1,"title":"Járőr","mult":100},{"level":2,"title":"Törzsőrmester","mult":120},{"level":3,"title":"Hadnagy","mult":150}]'),
  ('MENTOS','Mentős','Közszolgálat','STATE','HOURLY',3100,null,'váltott műszak','{"licenses":["JOGOSITVANY_B"]}','{"Elsősegélycsomag"}','{"faction.ems"}','[{"level":1,"title":"Mentőápoló","mult":100},{"level":2,"title":"Mentőtiszt","mult":130}]'),
  ('ORVOS','Orvos','Közszolgálat','STATE','HOURLY',5200,null,'8:00–16:00','{"education":"Egyetem"}','{}','{"faction.ems"}','[{"level":1,"title":"Rezidens","mult":100},{"level":2,"title":"Szakorvos","mult":140},{"level":3,"title":"Főorvos","mult":180}]'),
  ('UGYVED','Ügyvéd','Jog','BUSINESS','HOURLY',4800,null,'9:00–17:00','{"education":"Egyetem"}','{}','{}','[{"level":1,"title":"Ügyvédjelölt","mult":100},{"level":2,"title":"Ügyvéd","mult":140}]');

-- Nemesis Nemzeti Bank (állami kereskedelmi bank): saját tartalék- és bevételi számla. Induló tartalékot a tulajdonos ad (tőkeemelés), rejtett pénzteremtés nincs.
DO $$
DECLARE bid uuid := gen_random_uuid(); r uuid; i uuid;
BEGIN
  INSERT INTO ledger_accounts (number, owner_type, owner_id, kind, name) VALUES ('NFT-0000-0001-0001','BANK',bid,'BANK_RESERVE','Nemesis Nemzeti Bank – hiteltartalék') RETURNING id INTO r;
  INSERT INTO ledger_accounts (number, owner_type, owner_id, kind, name) VALUES ('NFT-0000-0001-0002','BANK',bid,'BANK_INCOME','Nemesis Nemzeti Bank – kamat- és díjbevétel') RETURNING id INTO i;
  INSERT INTO banks (id, code, name, reserve_account_id, income_account_id, min_reserve, max_exposure_bps) VALUES (bid,'NNB','Nemesis Nemzeti Bank', r, i, 10000000, 8000);
  INSERT INTO loan_products (code, bank_id, name, type, rate_bps, min_amount, max_amount, max_term_months, min_score, collateral, max_ltv_bps, late_fee_bps) VALUES
    ('SZEMELYI',bid,'Személyi kölcsön','PERSONAL',1490,100000,10000000,60,550,'NONE',0,300),
    ('AUTOHITEL',bid,'Autóhitel','AUTO',990,500000,60000000,84,500,'VEHICLE',8000,200),
    ('LAKASHITEL',bid,'Lakáshitel','MORTGAGE',690,2000000,300000000,240,600,'PROPERTY',8000,200),
    ('VALLALKOZASI',bid,'Vállalkozási forgóeszközhitel','BUSINESS',1190,500000,100000000,60,550,'NONE',0,300);
END $$;

CREATE TABLE business_share_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses(id),
  from_character_id uuid NOT NULL REFERENCES characters(id), to_character_id uuid NOT NULL REFERENCES characters(id),
  share_bps int NOT NULL CHECK (share_bps BETWEEN 1 AND 10000), price bigint NOT NULL CHECK (price >= 0),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REJECTED','CANCELLED')),
  entry_id uuid REFERENCES journal_entries(id), created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz,
  CHECK (from_character_id <> to_character_id)
);
CREATE SEQUENCE business_account_seq START 2001;

CREATE TABLE economy_stats (
  day date PRIMARY KEY,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
