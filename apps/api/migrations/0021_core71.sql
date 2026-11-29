-- CORE 7.1 – NEMESIS PRISON LIFE, gazdasági egyensúly, modularchitektúra (additív)
-- Minden mechanika fiktív, absztrakt játékmenet. A meglévő 4.0-s börtön (inmates) bővül, nem cserélődik.

-- ===================== kiterjesztett CHECK-ek =====================
ALTER TABLE journal_entries DROP CONSTRAINT journal_entries_type_check;
ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_type_check CHECK (type IN ('MINT','TRANSFER','CASH_DEPOSIT','CASH_WITHDRAW','SAVINGS_DEPOSIT','SAVINGS_WITHDRAW',
  'STARTER_GRANT','INTEREST','TAX','GRANT','CHARGE','ADJUSTMENT','PURCHASE','SALE','RENT','UTILITY','FEE','INSURANCE','DEPOSIT_REFUND','CAPITAL','BUSINESS_TRANSFER',
  'PAYROLL','STATE_SALARY','IMPORT','PRODUCTION','WHOLESALE','RETAIL','SHIPPING_ESCROW','SHIPPING_PAYOUT','SHIPPING_REFUND','LOAN_DISBURSE','LOAN_REPAY','LATE_FEE',
  'BANK_CAPITAL','CREDIT_CREATION','WRITE_OFF','SUBSIDY','PROCUREMENT','FINE','BUSINESS_SALE','DISSOLUTION','GOV_BUDGET','GOV_FEE','BAIL','BAIL_REFUND','DAMAGES',
  'MEDICAL_BILL','HEALTH_INSURANCE','ENFORCEMENT','TAX_PAYMENT','CRIME_PAYOUT','ILLEGAL_PURCHASE','ILLEGAL_SALE','CONFISCATION','LAUNDERING','GROUP_DEPOSIT',
  'GROUP_WITHDRAW','GROUP_PAYOUT','GROUP_DISSOLUTION','TERRITORY_REWARD','RACE_ENTRY','RACE_PRIZE','RACE_REFUND','INSURANCE_CLAIM',
  'PRISON_WAGE','PRISON_COMMISSARY'));
ALTER TABLE containers DROP CONSTRAINT containers_kind_check;
ALTER TABLE containers ADD CONSTRAINT containers_kind_check CHECK (kind IN ('CHARACTER','PROPERTY','VEHICLE','FURNITURE','CRIME_GROUP','LAB','EVIDENCE','PRISON_PROPERTY'));
ALTER TABLE item_events DROP CONSTRAINT item_events_kind_check;
ALTER TABLE item_events ADD CONSTRAINT item_events_kind_check CHECK (kind IN ('SHOP_PURCHASE','MOVE','GIVE','MARKET_SALE','ADMIN_GRANT','ADMIN_REMOVE','CONSUME','COOK_IN','COOK_OUT',
  'PLACE','UNPLACE','EQUIP','UNEQUIP','SIM_ISSUE','MODULE_GIVE','MODULE_TAKE','PICKUP','SPOIL','LOOT','CONFISCATE','BM_PURCHASE','BM_SALE','LAB_IN','LAB_OUT','GROUP_IN',
  'GROUP_OUT','CRIME_USE','PRISON_STORE','PRISON_RETURN','PRISON_SHOP'));
ALTER TABLE interaction_defs DROP CONSTRAINT interaction_defs_type_check;
ALTER TABLE interaction_defs ADD CONSTRAINT interaction_defs_type_check CHECK (type IN ('TARGY_HASZNALAT','TARGY_FELVETEL','TARGY_ATADAS','ETKEZES','IVAS','PIHENES','AJTO',
  'JARMU','VASARLAS','MUNKAVEGZES','SZOLGALTATAS','KARAKTER','BUNOZES','RENDOR','BORTON'));

-- ===================== PRISON LIFE =====================
-- a meglévő fogvatartotti rekord bővítése: munkakör, magaviselet, kiváltságok, jóváírások/meghosszabbítás külön oszlopban (auditálható)
ALTER TABLE inmates ADD COLUMN job_code text,
  ADD COLUMN conduct int NOT NULL DEFAULT 70 CHECK (conduct BETWEEN 0 AND 100),
  ADD COLUMN privileges_suspended_until timestamptz,
  ADD COLUMN good_conduct_minutes int NOT NULL DEFAULT 0 CHECK (good_conduct_minutes >= 0),
  ADD COLUMN rehab_credit_minutes int NOT NULL DEFAULT 0 CHECK (rehab_credit_minutes >= 0),
  ADD COLUMN discipline_minutes int NOT NULL DEFAULT 0 CHECK (discipline_minutes >= 0),
  ADD COLUMN last_conduct_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN conduct_eligible_minutes int NOT NULL DEFAULT 0 CHECK (conduct_eligible_minutes >= 0),
  ADD COLUMN property_container_id uuid REFERENCES containers(id),
  ADD COLUMN parole_until timestamptz,
  ADD COLUMN parole_revoked_at timestamptz;
ALTER TABLE inmates DROP CONSTRAINT IF EXISTS inmates_status_check;
ALTER TABLE inmates ADD CONSTRAINT inmates_status_check CHECK (status IN ('IN_CUSTODY','PAROLED','RELEASED','PAROLE_REVOKED'));

CREATE TABLE prison_jobs (                                -- börtönön belüli munkakörök (fiktív)
  code text PRIMARY KEY, name text NOT NULL, description text NOT NULL,
  credit_bonus_pct int NOT NULL DEFAULT 0 CHECK (credit_bonus_pct BETWEEN -50 AND 100),   -- a beállított alap-beszámításhoz képest
  wage_per_hour bigint NOT NULL DEFAULT 0 CHECK (wage_per_hour >= 0),                      -- az intézmény költségvetéséből
  skill text, skill_xp_per_session int NOT NULL DEFAULT 0 CHECK (skill_xp_per_session >= 0),
  min_conduct int NOT NULL DEFAULT 0 CHECK (min_conduct BETWEEN 0 AND 100),
  fatigue_per_session numeric(6,2) NOT NULL DEFAULT 4, active boolean NOT NULL DEFAULT true
);
CREATE TABLE prison_routine (                             -- napi rutin (Budapest helyi idő szerint)
  code text PRIMARY KEY, name text NOT NULL, start_hour int NOT NULL CHECK (start_hour BETWEEN 0 AND 23), end_hour int NOT NULL CHECK (end_hour BETWEEN 1 AND 24),
  activities text[] NOT NULL, position int NOT NULL DEFAULT 0, CHECK (end_hour > start_hour)
);
CREATE TABLE prison_activity_log (                        -- idempotens napi tevékenységek (étkezés blokkonként, edzés napi kerettel …)
  id bigserial PRIMARY KEY, inmate_id uuid NOT NULL REFERENCES inmates(id), kind text NOT NULL, ref text NOT NULL, day date NOT NULL,
  data jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (inmate_id, kind, ref)
);
CREATE INDEX prison_activity_day ON prison_activity_log (inmate_id, kind, day);
CREATE TABLE prison_time_events (                         -- a büntetési idő minden változása (auditálható idővonal)
  id bigserial PRIMARY KEY, inmate_id uuid NOT NULL REFERENCES inmates(id),
  kind text NOT NULL CHECK (kind IN ('ADMIT','SERVED','WORK','GOOD_CONDUCT','REHAB','DISCIPLINE','DISCIPLINE_ANNULLED','PAROLE','PAROLE_REVOKED','RELEASE','ADDED_SENTENCE')),
  minutes int NOT NULL DEFAULT 0, note text, actor_character_id uuid REFERENCES characters(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON prison_time_events (inmate_id, id);
CREATE TABLE prison_discipline (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), public_id text NOT NULL UNIQUE,      -- FEF-000001
  inmate_id uuid NOT NULL REFERENCES inmates(id),
  kind text NOT NULL CHECK (kind IN ('ENGEDETLENSEG','RENDBONTAS','TILTOTT_TARGY','VEREKEDES','MUNKAMEGTAGADAS','SZOKESI_KISERLET','EGYEB')),
  severity int NOT NULL CHECK (severity BETWEEN 1 AND 3), description text NOT NULL,
  added_minutes int NOT NULL DEFAULT 0 CHECK (added_minutes >= 0), privileges_days int NOT NULL DEFAULT 0 CHECK (privileges_days >= 0), conduct_delta int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ANNULLED')), annul_reason text,
  recorded_by uuid NOT NULL REFERENCES characters(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE prison_shop_items (                          -- börtönbolt (meglévő tárgyakból)
  item_code text PRIMARY KEY REFERENCES item_catalog(code), price bigint NOT NULL CHECK (price > 0), daily_limit int NOT NULL DEFAULT 3 CHECK (daily_limit BETWEEN 1 AND 50), active boolean NOT NULL DEFAULT true
);
CREATE TABLE prison_programs (                            -- rehabilitációs és oktatási programok (fiktív)
  code text PRIMARY KEY, name text NOT NULL, description text NOT NULL, kind text NOT NULL CHECK (kind IN ('REHAB','OKTATAS','SZAKMA')),
  sessions_required int NOT NULL CHECK (sessions_required BETWEEN 1 AND 50), credit_minutes int NOT NULL DEFAULT 0 CHECK (credit_minutes >= 0),
  skill text, skill_xp_per_session int NOT NULL DEFAULT 0, conduct_bonus int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true
);
CREATE TABLE prison_program_enrollments (
  id bigserial PRIMARY KEY, inmate_id uuid NOT NULL REFERENCES inmates(id), program_code text NOT NULL REFERENCES prison_programs(code),
  sessions_done int NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','COMPLETED','DROPPED')),
  last_session_day date, created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz, UNIQUE (inmate_id, program_code)
);
CREATE TABLE prison_lawyer_messages (                     -- privilegizált ügyvédi kapcsolattartás – az őrök NEM olvashatják
  id bigserial PRIMARY KEY, inmate_id uuid NOT NULL REFERENCES inmates(id), lawyer_character_id uuid NOT NULL REFERENCES characters(id),
  from_inmate boolean NOT NULL, body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON prison_lawyer_messages (inmate_id, lawyer_character_id, id);
ALTER TABLE prison_visits DROP CONSTRAINT IF EXISTS prison_visits_status_check;
ALTER TABLE prison_visits ADD CONSTRAINT prison_visits_status_check CHECK (status IN ('REQUESTED','APPROVED','REJECTED','DONE','MISSED'));
ALTER TABLE prison_visits ADD COLUMN conducted_at timestamptz;
CREATE TABLE reintegration_programs (                     -- visszailleszkedési program szabadulás után
  id bigserial PRIMARY KEY, character_id uuid NOT NULL REFERENCES characters(id), inmate_id uuid NOT NULL REFERENCES inmates(id),
  started_at timestamptz NOT NULL DEFAULT now(), ends_at timestamptz NOT NULL, status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','COMPLETED','FAILED')),
  checklist jsonb NOT NULL DEFAULT '{}', completed_at timestamptz, UNIQUE (inmate_id)
);
ALTER TABLE criminal_records ADD COLUMN expunged_at timestamptz, ADD COLUMN expunge_reason text;

-- ===================== GAZDASÁGI EGYENSÚLY: auditált kibocsátás =====================
-- minden NPC-/állami forrásból játékoshoz kerülő NFt és tárgy (bűnözési jutalom, felvásárlás, területi jutalom, biztosítás, börtönbér …)
CREATE TABLE uw_emissions (
  id bigserial PRIMARY KEY,
  day date NOT NULL,                                       -- játéknap (Europe/Budapest)
  source text NOT NULL CHECK (source IN ('CRIME_PAYOUT','CRIME_LOOT','MARKET_BUYBACK','TERRITORY_REWARD','INSURANCE_CLAIM','PRISON_WAGE','LAB_OUTPUT')),
  module_id text NOT NULL, character_id uuid REFERENCES characters(id), group_id uuid REFERENCES crime_groups(id),
  amount bigint NOT NULL DEFAULT 0 CHECK (amount >= 0), item_code text REFERENCES item_catalog(code), item_qty int NOT NULL DEFAULT 0 CHECK (item_qty >= 0),
  ref text NOT NULL, entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX uw_emissions_day ON uw_emissions (day, source);
CREATE INDEX uw_emissions_char ON uw_emissions (character_id, day);
CREATE TRIGGER uw_emissions_no_delete BEFORE DELETE ON uw_emissions FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE TABLE uw_emission_days (                            -- napi globális kibocsátási számláló (atomi keretkezelés)
  day date PRIMARY KEY, total bigint NOT NULL DEFAULT 0 CHECK (total >= 0)
);
CREATE TABLE economy_daily_snapshots (                     -- inflációs hatásvizsgálathoz: napi pénzmennyiség és árindex
  day date PRIMARY KEY, money_players bigint NOT NULL, money_businesses bigint NOT NULL, money_groups bigint NOT NULL, dirty_money bigint NOT NULL,
  emitted bigint NOT NULL, sunk bigint NOT NULL, shop_price_index numeric(10,4) NOT NULL, bm_price_index numeric(10,4) NOT NULL, data jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ===================== MODULARCHITEKTÚRA =====================
-- a manifest kiegészítő adatai (események, jogosultságok, játékadapter-interfész) – dokumentációs és tulajdonosi nézethez
ALTER TABLE sdk_modules ADD COLUMN meta jsonb NOT NULL DEFAULT '{}';

-- azonosító-szekvenciák
CREATE SEQUENCE IF NOT EXISTS life_seq_fef;
