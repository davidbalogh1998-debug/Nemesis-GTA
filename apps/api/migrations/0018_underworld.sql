-- CORE 7.0 – NEMESIS UNDERWORLD: fiktív, absztrakt bűnözői játékmechanikák.
-- Minden a meglévő rendszerekre épül: karakterek, inventory (item_*, containers), NFt főkönyv (új JOGCÍMEK és számlafajták, nem új
-- pénzrendszer), rendőrségi esetek és bizonyítékok (CORE 4.0), Connect-csatornák, térkép (map_locations), Interaction Engine, SDK.

-- ===================== bővített kényszerek =====================
ALTER TABLE journal_entries DROP CONSTRAINT journal_entries_type_check;
ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_type_check CHECK (type IN ('MINT','TRANSFER','CASH_DEPOSIT','CASH_WITHDRAW','SAVINGS_DEPOSIT','SAVINGS_WITHDRAW',
  'STARTER_GRANT','INTEREST','TAX','GRANT','CHARGE','ADJUSTMENT','PURCHASE','SALE','RENT','UTILITY','FEE','INSURANCE','DEPOSIT_REFUND','CAPITAL','BUSINESS_TRANSFER',
  'PAYROLL','STATE_SALARY','IMPORT','PRODUCTION','WHOLESALE','RETAIL','SHIPPING_ESCROW','SHIPPING_PAYOUT','SHIPPING_REFUND','LOAN_DISBURSE','LOAN_REPAY','LATE_FEE',
  'BANK_CAPITAL','CREDIT_CREATION','WRITE_OFF','SUBSIDY','PROCUREMENT','FINE','BUSINESS_SALE','DISSOLUTION','GOV_BUDGET','GOV_FEE','BAIL','BAIL_REFUND','DAMAGES',
  'MEDICAL_BILL','HEALTH_INSURANCE','ENFORCEMENT','TAX_PAYMENT',
  -- CORE 7.0: illegális RP-gazdaság külön jogcímei (ugyanazon a főkönyvön)
  'CRIME_PAYOUT','ILLEGAL_PURCHASE','ILLEGAL_SALE','CONFISCATION','LAUNDERING','GROUP_DEPOSIT','GROUP_WITHDRAW','GROUP_PAYOUT','GROUP_DISSOLUTION',
  'TERRITORY_REWARD','RACE_ENTRY','RACE_PRIZE','RACE_REFUND','INSURANCE_CLAIM'));

ALTER TABLE ledger_accounts DROP CONSTRAINT ledger_accounts_owner_type_check;
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_accounts_owner_type_check CHECK (owner_type IN ('CHARACTER','BUSINESS','STATE','SYSTEM','BANK','INSTITUTION','CRIME_GROUP','RACE'));
ALTER TABLE ledger_accounts DROP CONSTRAINT ledger_accounts_kind_check;
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_accounts_kind_check CHECK (kind IN ('CASH','CHECKING','SAVINGS','BUSINESS','TREASURY','ISSUANCE','TAX_REVENUE',
  'INTEREST_EXPENSE','ESCROW','BANK_RESERVE','BANK_INCOME','INSTITUTION',
  'DIRTY_CASH',   -- „tisztázatlan” készpénz: illegális bevétel jogcíme; elkobozható; csak absztrakt tisztázással lesz legális
  'GROUP_FUND')); -- bűnözői csoport (banda / szervezet) kasszája

ALTER TABLE containers DROP CONSTRAINT containers_kind_check;
ALTER TABLE containers ADD CONSTRAINT containers_kind_check CHECK (kind IN ('CHARACTER','PROPERTY','VEHICLE','FURNITURE','CRIME_GROUP','LAB','EVIDENCE'));

ALTER TABLE item_events DROP CONSTRAINT item_events_kind_check;
ALTER TABLE item_events ADD CONSTRAINT item_events_kind_check CHECK (kind IN ('SHOP_PURCHASE','MOVE','GIVE','MARKET_SALE','ADMIN_GRANT','ADMIN_REMOVE','CONSUME',
  'COOK_IN','COOK_OUT','PLACE','UNPLACE','EQUIP','UNEQUIP','SIM_ISSUE','MODULE_GIVE','MODULE_TAKE','PICKUP','SPOIL',
  'LOOT','CONFISCATE','BM_PURCHASE','BM_SALE','LAB_IN','LAB_OUT','GROUP_IN','GROUP_OUT','CRIME_USE'));

ALTER TABLE chat_categories DROP CONSTRAINT chat_categories_owner_type_check;
ALTER TABLE chat_categories ADD CONSTRAINT chat_categories_owner_type_check CHECK (owner_type IN ('COMMUNITY','INSTITUTION','BUSINESS','GROUP','CRIME_GROUP'));
ALTER TABLE chat_channels DROP CONSTRAINT chat_channels_owner_type_check;
ALTER TABLE chat_channels ADD CONSTRAINT chat_channels_owner_type_check CHECK (owner_type IN ('COMMUNITY','INSTITUTION','BUSINESS','GROUP','DIRECT','CRIME_GROUP'));

ALTER TABLE map_locations DROP CONSTRAINT map_locations_type_check;
ALTER TABLE map_locations ADD CONSTRAINT map_locations_type_check CHECK (type IN ('PROPERTY','APARTMENT','GARAGE','SHOP','BANK','ATM','POLICE','HOSPITAL','FUEL','DEALERSHIP',
  'WAREHOUSE','FACTORY','WORKPLACE','ADMIN_AREA','FIRE_STATION','COURT','PRISON','GOV_OFFICE','TERRITORY','JEWELRY','CASINO'));
-- a terület SOHA nem nyilvános térképelem (csak stáb látja a térképszerkesztőben)
ALTER TABLE map_locations ADD CONSTRAINT map_locations_territory_staff CHECK (type <> 'TERRITORY' OR visibility = 'STAFF');

ALTER TABLE dispatch_calls DROP CONSTRAINT dispatch_calls_source_check;
ALTER TABLE dispatch_calls ADD CONSTRAINT dispatch_calls_source_check CHECK (source IN ('CITIZEN','SIMULATION','GAME_BRIDGE','OFFICER','CRIME_ENGINE'));

ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS holder_character_id uuid REFERENCES characters(id);  -- tényleges birtokos (lopásnál ≠ tulajdonos)

-- ===================== közös: bűnözői csoportok (banda ÉS szervezet – elkülönített fajta és jogkör) =====================
CREATE TABLE crime_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE,                       -- BND-000001 / SZV-000001
  kind text NOT NULL CHECK (kind IN ('GANG','ORG')),
  name text NOT NULL CHECK (length(name) BETWEEN 3 AND 40),
  tag text NOT NULL CHECK (tag ~ '^[A-ZÁÉÍÓÖŐÚÜŰ0-9]{2,5}$'),
  logo_file_id uuid REFERENCES files(id),
  color text NOT NULL DEFAULT '#d8ad56' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  motto text, rules text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISSOLVED','SUSPENDED')),
  level int NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 10), xp bigint NOT NULL DEFAULT 0,
  reputation int NOT NULL DEFAULT 0,
  founder_character_id uuid NOT NULL REFERENCES characters(id),
  max_members int NOT NULL DEFAULT 25 CHECK (max_members BETWEEN 3 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(), dissolved_at timestamptz
);
CREATE UNIQUE INDEX crime_groups_name_active ON crime_groups (lower(name)) WHERE status <> 'DISSOLVED';
CREATE UNIQUE INDEX crime_groups_tag_active ON crime_groups (tag) WHERE status <> 'DISSOLVED';

CREATE TABLE crime_group_roles (
  id bigserial PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES crime_groups(id),
  code text NOT NULL, name text NOT NULL, level int NOT NULL CHECK (level BETWEEN 1 AND 100),
  parent_role_id bigint REFERENCES crime_group_roles(id),       -- szervezeti hierarchia (ORG)
  permissions text[] NOT NULL DEFAULT '{}',                     -- INVITE, KICK, PROMOTE, TREASURY, INVENTORY, MISSIONS, TERRITORY, DIPLOMACY, MANAGE, LAUNDER, LAB
  payout_share_bps int NOT NULL DEFAULT 0 CHECK (payout_share_bps BETWEEN 0 AND 10000),
  UNIQUE (group_id, code)
);
CREATE TABLE crime_group_members (
  id bigserial PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES crime_groups(id),
  character_id uuid NOT NULL REFERENCES characters(id),
  role_id bigint NOT NULL REFERENCES crime_group_roles(id),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','LEFT','KICKED')),
  trust int NOT NULL DEFAULT 50 CHECK (trust BETWEEN 0 AND 100),  -- szervezeti megbízhatóság (bizalmas)
  joined_at timestamptz NOT NULL DEFAULT now(), left_at timestamptz
);
CREATE UNIQUE INDEX crime_group_members_active ON crime_group_members (group_id, character_id) WHERE status = 'ACTIVE';
-- egy karakter egyszerre legfeljebb egy bandának és egy szervezetnek lehet tagja (alkalmazásszinten ellenőrizve a fajtára)
CREATE TABLE crime_group_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES crime_groups(id),
  character_id uuid NOT NULL REFERENCES characters(id),
  invited_by uuid NOT NULL REFERENCES characters(id),
  role_id bigint NOT NULL REFERENCES crime_group_roles(id),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','DECLINED','REVOKED','EXPIRED')),
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX crime_group_invites_open ON crime_group_invites (group_id, character_id) WHERE status = 'PENDING';
CREATE TABLE crime_group_relations (                  -- szövetség / rivalizálás (irányítatlan pár, a kisebb azonosító elöl)
  id bigserial PRIMARY KEY,
  a_group_id uuid NOT NULL REFERENCES crime_groups(id), b_group_id uuid NOT NULL REFERENCES crime_groups(id),
  kind text NOT NULL CHECK (kind IN ('ALLIANCE','RIVALRY','TRUCE')),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACTIVE','ENDED','DECLINED')),
  proposed_by uuid NOT NULL REFERENCES crime_groups(id),
  created_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz,
  CHECK (a_group_id < b_group_id)
);
CREATE UNIQUE INDEX crime_group_relations_open ON crime_group_relations (a_group_id, b_group_id) WHERE status IN ('PENDING','ACTIVE');
CREATE TABLE crime_group_assets (                     -- a bandához rendelt ingatlan / jármű (a HIVATALOS tulajdonjog a tagé marad)
  id bigserial PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES crime_groups(id),
  asset_type text NOT NULL CHECK (asset_type IN ('PROPERTY','VEHICLE')),
  asset_id uuid NOT NULL, contributed_by uuid NOT NULL REFERENCES characters(id),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REMOVED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX crime_group_assets_active ON crime_group_assets (asset_type, asset_id) WHERE status = 'ACTIVE';
CREATE TABLE crime_group_history (                    -- szervezeti történet / napló (bizalmas, a tagok és a tulajdonos látja)
  id bigserial PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES crime_groups(id),
  kind text NOT NULL, text text NOT NULL, actor_character_id uuid REFERENCES characters(id), data jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crime_group_history_g ON crime_group_history (group_id, id DESC);
CREATE TABLE crime_npc_contacts (                     -- fiktív NPC-kapcsolatok (a kapcsolati háló csomópontjai)
  code text PRIMARY KEY, name text NOT NULL, specialty text NOT NULL, description text NOT NULL,
  min_group_level int NOT NULL DEFAULT 1, unlock_cost bigint NOT NULL DEFAULT 0 CHECK (unlock_cost >= 0), active boolean NOT NULL DEFAULT true
);
CREATE TABLE crime_org_contacts (
  id bigserial PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES crime_groups(id),
  contact_code text NOT NULL REFERENCES crime_npc_contacts(code),
  trust int NOT NULL DEFAULT 10 CHECK (trust BETWEEN 0 AND 100),
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, contact_code)
);

-- ===================== Crime Engine: definíciók és futások =====================
CREATE TABLE crime_defs (
  code text PRIMARY KEY,                               -- egyedi azonosító, pl. BOLTRABLAS
  module_id text NOT NULL,                             -- az SDK-modul, amelyhez tartozik
  category text NOT NULL CHECK (category IN ('ROBBERY','BURGLARY','HEIST','VEHICLE','CONTRABAND','DELIVERY','MISSION','RACE','ECONOMY')),
  name text NOT NULL, description text NOT NULL,
  difficulty int NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
  risk int NOT NULL CHECK (risk BETWEEN 1 AND 5),
  min_participants int NOT NULL DEFAULT 1 CHECK (min_participants BETWEEN 1 AND 12),
  max_participants int NOT NULL DEFAULT 1 CHECK (max_participants BETWEEN 1 AND 12),
  roles jsonb NOT NULL DEFAULT '[]',                   -- [{code,name,min,max}] – játékbeli szerepek (heist)
  stages jsonb NOT NULL DEFAULT '[]',                  -- [{code,name,durationS,minigame:{type,difficulty},role?,failOk?}] – szerveroldali állapotgép lépései
  prerequisites jsonb NOT NULL DEFAULT '{}',           -- {minRep, items:[{code,qty,consume}], groupKind, groupMinLevel, minPoliceOnDuty, locationTypes:[]}
  interruptible boolean NOT NULL DEFAULT true,
  time_limit_s int NOT NULL DEFAULT 900 CHECK (time_limit_s BETWEEN 30 AND 7200),
  cooldown_s int NOT NULL DEFAULT 1800 CHECK (cooldown_s >= 0),           -- karakterenként
  location_cooldown_s int NOT NULL DEFAULT 3600 CHECK (location_cooldown_s >= 0), -- helyszínenként (farmolás ellen)
  daily_location_cap int NOT NULL DEFAULT 3 CHECK (daily_location_cap BETWEEN 1 AND 100),
  reward jsonb NOT NULL DEFAULT '{}',                  -- {cashMin,cashMax,items:[{code,min,max,chance}],rep,groupXp} – CSAK szerveroldali
  evidence jsonb NOT NULL DEFAULT '[]',                -- [{kind,chance,retentionH,facts:[...]}]
  police_alert jsonb NOT NULL DEFAULT '{"chance":100,"delayS":30,"priority":2}',
  illegal boolean NOT NULL DEFAULT true,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (max_participants >= min_participants)
);
CREATE TABLE crime_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE,                       -- AKC-000001
  def_code text NOT NULL REFERENCES crime_defs(code),
  leader_character_id uuid NOT NULL REFERENCES characters(id),
  group_id uuid REFERENCES crime_groups(id),
  location_id uuid REFERENCES map_locations(id),
  target_ref text,                                      -- pl. ingatlan / jármű / verseny azonosítója
  state text NOT NULL DEFAULT 'PLANNING' CHECK (state IN ('PLANNING','ACTIVE','SUCCEEDED','FAILED','ABORTED','EXPIRED')),
  stage_index int NOT NULL DEFAULT 0,
  seed text NOT NULL,                                   -- a szerveroldali véletlenhez (a kliens nem látja)
  started_at timestamptz, deadline_at timestamptz, finished_at timestamptz,
  outcome jsonb, payout_entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  alert_call_id uuid, alert_due_at timestamptz,          -- késleltetett rendőrségi riasztás (a bűnözési ütem dolgozza fel, idempotensen)
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- ugyanazon a helyszínen egyszerre csak egy aktív esemény (visszajátszás / párhuzamos farmolás ellen)
CREATE UNIQUE INDEX crime_runs_one_active_per_location ON crime_runs (location_id, target_ref) WHERE state IN ('PLANNING','ACTIVE') AND location_id IS NOT NULL;
CREATE INDEX crime_runs_def_loc ON crime_runs (def_code, location_id, created_at DESC);
CREATE INDEX crime_runs_alert_due ON crime_runs (alert_due_at) WHERE alert_call_id IS NULL AND alert_due_at IS NOT NULL;
CREATE TABLE crime_run_participants (
  id bigserial PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES crime_runs(id),
  character_id uuid NOT NULL REFERENCES characters(id),
  role_code text,
  status text NOT NULL DEFAULT 'JOINED' CHECK (status IN ('INVITED','JOINED','LEFT','REMOVED')),
  share_bps int NOT NULL DEFAULT 0 CHECK (share_bps BETWEEN 0 AND 10000),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, character_id)
);
-- egy karakter egyszerre csak egy aktív bűnözési eseményben vehet részt (alkalmazásszinten + idempotens zár)
CREATE TABLE crime_run_stages (                         -- minden lépés egy Interaction Engine-futás + egy szerveroldali minijáték
  id bigserial PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES crime_runs(id),
  stage_index int NOT NULL, stage_code text NOT NULL,
  character_id uuid NOT NULL REFERENCES characters(id),
  interaction_run_id uuid REFERENCES interaction_runs(id),
  puzzle jsonb NOT NULL,                                -- a kliensnek kiadott (megoldás NÉLKÜLI) feladvány
  solution_hash text NOT NULL,                          -- HMAC(seed, helyes megoldás) – a megoldás nem tárolódik nyíltan
  attempts int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','PASSED','FAILED','EXPIRED')),
  created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz,
  UNIQUE (run_id, stage_index)
);
CREATE TABLE crime_cooldowns (                          -- karakter- és helyszínszintű újrapróbálkozási idők
  scope text NOT NULL CHECK (scope IN ('CHARACTER','LOCATION','TARGET')),
  ref text NOT NULL, def_code text NOT NULL, until timestamptz NOT NULL,
  PRIMARY KEY (scope, ref, def_code)
);
CREATE TABLE crime_events (                             -- a futások teljes eseménynaplója (visszajátszás és audit)
  id bigserial PRIMARY KEY,
  run_id uuid REFERENCES crime_runs(id),
  kind text NOT NULL, data jsonb NOT NULL DEFAULT '{}', actor_character_id uuid REFERENCES characters(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crime_events_run ON crime_events (run_id, id);

-- ===================== járműbűnözés (a hivatalos tulajdonjogtól KÜLÖN állapot) =====================
CREATE TABLE vehicle_crime_status (
  vehicle_id uuid PRIMARY KEY REFERENCES vehicles(id),
  status text NOT NULL CHECK (status IN ('CLEAR','STOLEN','WANTED','RECOVERED','CHOPPED')),
  reported_stolen_at timestamptz, reported_by_character_id uuid REFERENCES characters(id),
  stolen_run_id uuid REFERENCES crime_runs(id),
  wanted_case_id uuid REFERENCES police_cases(id),
  insurance_claim_entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE vehicle_crime_events (
  id bigserial PRIMARY KEY, vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  kind text NOT NULL, actor_character_id uuid REFERENCES characters(id), data jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ===================== feketepiac =====================
CREATE TABLE blackmarket_items (
  item_code text PRIMARY KEY REFERENCES item_catalog(code),
  rarity text NOT NULL CHECK (rarity IN ('KOZONSEGES','RITKA','NAGYON_RITKA','LEGENDAS')),
  base_price bigint NOT NULL CHECK (base_price > 0),
  min_price bigint NOT NULL CHECK (min_price > 0), max_price bigint NOT NULL,
  stock int NOT NULL DEFAULT 0 CHECK (stock >= 0), max_stock int NOT NULL CHECK (max_stock >= 0),
  restock_per_day int NOT NULL DEFAULT 1 CHECK (restock_per_day >= 0),
  demand numeric(10,3) NOT NULL DEFAULT 0,             -- csúszó kereslet (eladott / órás bomlás)
  min_rep int NOT NULL DEFAULT 0, group_only boolean NOT NULL DEFAULT false, buyback_pct int NOT NULL DEFAULT 40 CHECK (buyback_pct BETWEEN 0 AND 100),
  risk_pct int NOT NULL DEFAULT 5 CHECK (risk_pct BETWEEN 0 AND 100),   -- játékbeli kockázati esemény esélye tranzakciónként
  active boolean NOT NULL DEFAULT true, restocked_at timestamptz NOT NULL DEFAULT now(),
  CHECK (max_price >= min_price)
);
CREATE TABLE blackmarket_trades (
  id bigserial PRIMARY KEY, public_id text NOT NULL UNIQUE,
  character_id uuid NOT NULL REFERENCES characters(id), group_id uuid REFERENCES crime_groups(id),
  item_code text NOT NULL REFERENCES item_catalog(code), side text NOT NULL CHECK (side IN ('BUY','SELL')),
  quantity int NOT NULL CHECK (quantity > 0), unit_price bigint NOT NULL, total bigint NOT NULL,
  entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED, risk_event text,
  idempotency_key text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now()
);

-- ===================== csempészáru (absztrakt termelés) =====================
CREATE TABLE contraband_recipes (
  code text PRIMARY KEY, name text NOT NULL, description text NOT NULL,
  inputs jsonb NOT NULL, output_item text NOT NULL REFERENCES item_catalog(code), output_qty int NOT NULL CHECK (output_qty > 0),
  cycle_s int NOT NULL CHECK (cycle_s BETWEEN 60 AND 86400), min_group_level int NOT NULL DEFAULT 1, active boolean NOT NULL DEFAULT true
);
CREATE TABLE contraband_labs (                           -- csoporthoz kötött, ingatlanban működő absztrakt „műhely”
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), public_id text NOT NULL UNIQUE,
  group_id uuid NOT NULL REFERENCES crime_groups(id), property_id uuid NOT NULL REFERENCES properties(id),
  container_id uuid NOT NULL REFERENCES containers(id), capacity int NOT NULL DEFAULT 2 CHECK (capacity BETWEEN 1 AND 10),
  heat int NOT NULL DEFAULT 0 CHECK (heat BETWEEN 0 AND 100),    -- „feltűnés”: magas érték → razzia esélye
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','RAIDED','CLOSED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX contraband_labs_property ON contraband_labs (property_id) WHERE status = 'ACTIVE';
CREATE TABLE contraband_batches (
  id bigserial PRIMARY KEY, lab_id uuid NOT NULL REFERENCES contraband_labs(id), recipe_code text NOT NULL REFERENCES contraband_recipes(code),
  started_by uuid NOT NULL REFERENCES characters(id), started_at timestamptz NOT NULL DEFAULT now(), ready_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING','COLLECTED','SEIZED')), idempotency_key text NOT NULL UNIQUE
);

-- ===================== tisztázás (absztrakt pénzmosás) =====================
CREATE TABLE laundering_jobs (
  id bigserial PRIMARY KEY, public_id text NOT NULL UNIQUE,
  group_id uuid REFERENCES crime_groups(id), character_id uuid NOT NULL REFERENCES characters(id),
  amount bigint NOT NULL CHECK (amount > 0), fee bigint NOT NULL CHECK (fee >= 0),
  ready_at timestamptz NOT NULL, status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','DONE','SEIZED','CANCELLED')),
  hold_entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED, done_entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  idempotency_key text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now()
);

-- ===================== utcai versenyek =====================
CREATE TABLE races (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), public_id text NOT NULL UNIQUE,
  name text NOT NULL CHECK (length(name) BETWEEN 3 AND 60),
  legal boolean NOT NULL,                                  -- legális (engedélyezett) / illegális RP-verseny
  category text NOT NULL CHECK (category IN ('UTCAI','SPORT','SZUPERSPORT','TEREPJARO','MOTOR','BARMI')),
  checkpoints jsonb NOT NULL,                              -- [[x,y],...] a térkép koordinátarendszerében
  laps int NOT NULL DEFAULT 1 CHECK (laps BETWEEN 1 AND 20),
  entry_fee bigint NOT NULL DEFAULT 0 CHECK (entry_fee >= 0), house_cut_bps int NOT NULL DEFAULT 1000 CHECK (house_cut_bps BETWEEN 0 AND 5000),
  prize_split jsonb NOT NULL DEFAULT '[6000,3000,1000]',   -- helyezésenkénti bázispont
  max_entrants int NOT NULL DEFAULT 8 CHECK (max_entrants BETWEEN 2 AND 32),
  organizer_character_id uuid NOT NULL REFERENCES characters(id),
  escrow_account_id uuid REFERENCES ledger_accounts(id),
  starts_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RUNNING','FINISHED','CANCELLED')),
  verification text NOT NULL DEFAULT 'MOCK_ONLY' CHECK (verification IN ('MOCK_ONLY','GAME_ADAPTER')), -- valós ellenőrzés csak hiteles játékadapterrel
  crime_run_id uuid REFERENCES crime_runs(id),
  created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
CREATE TABLE race_entries (
  id bigserial PRIMARY KEY, race_id uuid NOT NULL REFERENCES races(id), character_id uuid NOT NULL REFERENCES characters(id),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  status text NOT NULL DEFAULT 'ENTERED' CHECK (status IN ('ENTERED','WITHDRAWN','FINISHED','DNF','DISQUALIFIED')),
  checkpoints_passed int NOT NULL DEFAULT 0, finish_ms bigint, position int,
  fee_entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED, prize_entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (race_id, character_id), UNIQUE (race_id, vehicle_id)
);
CREATE TABLE race_checkpoint_events (                    -- csak a Game Bridge (jelenleg Mock Adapter) írhat ide
  id bigserial PRIMARY KEY, race_id uuid NOT NULL REFERENCES races(id), entry_id bigint NOT NULL REFERENCES race_entries(id),
  checkpoint int NOT NULL, at_ms bigint NOT NULL, source text NOT NULL, bridge_event_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE racer_stats (
  character_id uuid PRIMARY KEY REFERENCES characters(id),
  races int NOT NULL DEFAULT 0, wins int NOT NULL DEFAULT 0, podiums int NOT NULL DEFAULT 0, rating int NOT NULL DEFAULT 1000
);

-- ===================== területek =====================
CREATE TABLE territories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL UNIQUE REFERENCES map_locations(id),   -- határ: a térképszerkesztőben (area sokszög)
  kind text NOT NULL DEFAULT 'NORMAL' CHECK (kind IN ('NORMAL','NEUTRAL','PROTECTED')), -- semleges: nincs befolyásszerzés; védett RP-zóna: bűnözés tiltott
  reward_per_cycle bigint NOT NULL DEFAULT 0 CHECK (reward_per_cycle >= 0),
  controller_group_id uuid REFERENCES crime_groups(id), controlled_since timestamptz,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE territory_influence (
  territory_id uuid NOT NULL REFERENCES territories(id), group_id uuid NOT NULL REFERENCES crime_groups(id),
  points int NOT NULL DEFAULT 0 CHECK (points >= 0), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (territory_id, group_id)
);
CREATE TABLE territory_events (
  id bigserial PRIMARY KEY, territory_id uuid NOT NULL REFERENCES territories(id), group_id uuid REFERENCES crime_groups(id),
  kind text NOT NULL, delta int NOT NULL DEFAULT 0, ref text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE territory_reward_cycles (                   -- időszakos jutalom: ciklusonként egyszer (idempotens)
  territory_id uuid NOT NULL REFERENCES territories(id), cycle text NOT NULL, group_id uuid REFERENCES crime_groups(id),
  entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (territory_id, cycle)
);

-- ===================== Evidence Engine (a CORE 4.0 evidence táblához kapcsolva) =====================
CREATE TABLE crime_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE,                       -- NYOM-000001
  run_id uuid REFERENCES crime_runs(id),
  source text NOT NULL DEFAULT 'CRIME_RUN' CHECK (source IN ('CRIME_RUN','LAB_RAID','RACE','MARKET')),
  kind text NOT NULL CHECK (kind IN ('UJJLENYOMAT','KAMERAFELVETEL','TANUVALLOMAS','HUVELY','JARMUNYOM','DIGITALIS_NYOM','ELHAGYOTT_TARGY','DNS_MINTA','FESTEKNYOM')),
  location_id uuid REFERENCES map_locations(id), district text, x numeric(9,3), y numeric(9,3),
  created_at timestamptz NOT NULL DEFAULT now(),
  retention_until timestamptz NOT NULL,                 -- megőrzési idő: ennyi ideig gyűjthető be / őrzendő
  status text NOT NULL DEFAULT 'UNCOLLECTED' CHECK (status IN ('UNCOLLECTED','COLLECTED','ANALYZED','IN_COURT','DESTROYED','EXPIRED')),
  quality int NOT NULL DEFAULT 60 CHECK (quality BETWEEN 0 AND 100),
  case_evidence_id uuid REFERENCES evidence(id),        -- begyűjtés után a CORE 4.0 eset-bizonyíték (tárolás, őrzési lánc, bíróság)
  storage text,                                          -- tárolási hely (bizonyítéktár)
  collected_by_character_id uuid REFERENCES characters(id), collected_at timestamptz
);
CREATE INDEX crime_evidence_loc ON crime_evidence (location_id, status);
CREATE TABLE crime_evidence_facts (                      -- REJTETT tények: csak vizsgálat után, esetenként fedhetők fel
  id bigserial PRIMARY KEY, evidence_id uuid NOT NULL REFERENCES crime_evidence(id),
  fact_kind text NOT NULL CHECK (fact_kind IN ('NEM','MAGASSAG','JARMU_SZIN','JARMU_TIPUS','RENDSZAM_RESZLET','CSOPORT_JEL','SZEMELY')),
  value text NOT NULL,                                   -- a felfedett érték (pl. „férfi”, „piros”, „…-482”)
  subject_character_id uuid REFERENCES characters(id),   -- belső kapcsolás – SOHA nem kerül ki felfedés nélkül
  reveal_level int NOT NULL CHECK (reveal_level BETWEEN 1 AND 3)   -- 1: alap, 2: labor, 3: összevetés (csak legjobb minőségnél)
);
CREATE TABLE crime_evidence_reveals (                    -- mely tényt melyik esetben fedték fel (a nyomozó csak ezt láthatja)
  case_id uuid NOT NULL REFERENCES police_cases(id), fact_id bigint NOT NULL REFERENCES crime_evidence_facts(id),
  revealed_by uuid NOT NULL REFERENCES characters(id), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (case_id, fact_id)
);
CREATE TABLE crime_evidence_access (                     -- kifejezett hozzáférés (nem minden rendőr látja automatikusan)
  evidence_id uuid NOT NULL REFERENCES crime_evidence(id), character_id uuid NOT NULL REFERENCES characters(id),
  granted_by uuid NOT NULL REFERENCES characters(id), reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (evidence_id, character_id)
);
CREATE TABLE crime_evidence_log (                        -- bizonyítékkezelési előzmények, hash-láncolva bizonyítékonként
  id bigserial PRIMARY KEY, evidence_id uuid NOT NULL REFERENCES crime_evidence(id),
  action text NOT NULL, actor_character_id uuid REFERENCES characters(id), note text,
  prev_hash text NOT NULL, hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crime_evidence_log_e ON crime_evidence_log (evidence_id, id);

-- ===================== bizalmas bűnözői hírnév (a 6.0 criminal_reputation bővítése) =====================
CREATE TABLE criminal_experience (                       -- küldetéstapasztalat kategóriánként
  character_id uuid NOT NULL REFERENCES characters(id), category text NOT NULL,
  missions int NOT NULL DEFAULT 0, successes int NOT NULL DEFAULT 0, xp int NOT NULL DEFAULT 0,
  PRIMARY KEY (character_id, category)
);
CREATE TABLE crime_group_rep_events (
  id bigserial PRIMARY KEY, group_id uuid NOT NULL REFERENCES crime_groups(id), delta int NOT NULL, reason text NOT NULL, ref text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (group_id, ref)
);

-- azonosító-szekvenciák (CORE 6.1 minta: nincs forró számlálósor)
CREATE SEQUENCE IF NOT EXISTS life_seq_bnd; CREATE SEQUENCE IF NOT EXISTS life_seq_szv; CREATE SEQUENCE IF NOT EXISTS life_seq_akc;
CREATE SEQUENCE IF NOT EXISTS life_seq_nyom; CREATE SEQUENCE IF NOT EXISTS life_seq_fpi; CREATE SEQUENCE IF NOT EXISTS life_seq_mhl;
CREATE SEQUENCE IF NOT EXISTS life_seq_tisz; CREATE SEQUENCE IF NOT EXISTS life_seq_vrs;
