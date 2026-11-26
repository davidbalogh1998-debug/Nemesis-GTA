-- NEMESIS CORE ENGINE 4.0 – GOVERNMENT & PUBLIC SERVICES
-- Intézmények, Ügyfélkapu (dokumentumok, kérelmek, bírságok, adó), rendőrség (MDT), diszpécser, egészségügy,
-- igazságszolgáltatás, büntetés-végrehajtás, közlekedési hatóság. Minden pénzmozgás a meglévő NFt-főkönyvön.
-- Minden adat IC (karakter-) adat; OOC (felhasználói) adat ezekben a táblákban nem tárolódik.

-- ===================== FŐKÖNYV-BŐVÍTÉS =====================
ALTER TABLE ledger_accounts DROP CONSTRAINT ledger_accounts_kind_check;
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_accounts_kind_check CHECK (kind IN ('CASH','CHECKING','SAVINGS','BUSINESS','TREASURY','ISSUANCE','TAX_REVENUE','INTEREST_EXPENSE','ESCROW','BANK_RESERVE','BANK_INCOME','INSTITUTION'));
ALTER TABLE ledger_accounts DROP CONSTRAINT ledger_accounts_owner_type_check;
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_accounts_owner_type_check CHECK (owner_type IN ('CHARACTER','BUSINESS','STATE','SYSTEM','BANK','INSTITUTION'));
ALTER TABLE journal_entries DROP CONSTRAINT journal_entries_type_check;
ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_type_check CHECK (type IN ('MINT','TRANSFER','CASH_DEPOSIT','CASH_WITHDRAW','SAVINGS_DEPOSIT','SAVINGS_WITHDRAW','STARTER_GRANT','INTEREST','TAX','GRANT','CHARGE','ADJUSTMENT','PURCHASE','SALE','RENT','UTILITY','FEE','INSURANCE','DEPOSIT_REFUND','CAPITAL','BUSINESS_TRANSFER','PAYROLL','STATE_SALARY','IMPORT','PRODUCTION','WHOLESALE','RETAIL','SHIPPING_ESCROW','SHIPPING_PAYOUT','SHIPPING_REFUND','LOAN_DISBURSE','LOAN_REPAY','LATE_FEE','BANK_CAPITAL','CREDIT_CREATION','WRITE_OFF','SUBSIDY','PROCUREMENT','FINE','BUSINESS_SALE','DISSOLUTION',
  'GOV_BUDGET','GOV_FEE','BAIL','BAIL_REFUND','DAMAGES','MEDICAL_BILL','HEALTH_INSURANCE','ENFORCEMENT','TAX_PAYMENT'));

-- ===================== AZONOSÍTÓK =====================
CREATE TABLE gov_counters (prefix text PRIMARY KEY, n bigint NOT NULL DEFAULT 0);
CREATE OR REPLACE FUNCTION gov_next_id(p text, pad int DEFAULT 6) RETURNS text AS $$
DECLARE v bigint;
BEGIN
  INSERT INTO gov_counters(prefix, n) VALUES (p, 1) ON CONFLICT (prefix) DO UPDATE SET n = gov_counters.n + 1 RETURNING n INTO v;
  RETURN p || '-' || lpad(v::text, pad, '0');
END $$ LANGUAGE plpgsql;

-- ===================== TÉRKÉP: új helyszíntípusok =====================
ALTER TABLE map_locations DROP CONSTRAINT map_locations_type_check;
ALTER TABLE map_locations ADD CONSTRAINT map_locations_type_check CHECK (type IN ('PROPERTY','APARTMENT','GARAGE','SHOP','BANK','ATM','POLICE','HOSPITAL','FUEL','DEALERSHIP','WAREHOUSE','FACTORY','WORKPLACE','ADMIN_AREA',
  'FIRE_STATION','COURT','PRISON','GOV_OFFICE'));

-- ===================== INTÉZMÉNYEK =====================
CREATE TABLE institutions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                 -- INT-0001
  code          text NOT NULL UNIQUE,                 -- RENDORSEG, OMSZ …
  type          text NOT NULL CHECK (type IN ('GOVERNMENT','MUNICIPALITY','TAX','POLICE','EMS','FIRE','COURT','PROSECUTION','PRISON','TRANSPORT','CENTRAL_BANK','GOV_WINDOW')),
  name          text NOT NULL,
  short_name    text NOT NULL,
  location_id   uuid REFERENCES map_locations(id),
  account_id    uuid NOT NULL UNIQUE REFERENCES ledger_accounts(id),
  monthly_budget bigint NOT NULL DEFAULT 0 CHECK (monthly_budget >= 0),
  rules         text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE institution_ranks (
  id            bigserial PRIMARY KEY,
  institution_id uuid NOT NULL REFERENCES institutions(id),
  code          text NOT NULL,
  name          text NOT NULL,
  level         int NOT NULL CHECK (level BETWEEN 1 AND 20),
  salary_hourly bigint NOT NULL CHECK (salary_hourly >= 0),
  permissions   text[] NOT NULL DEFAULT '{}',
  active        boolean NOT NULL DEFAULT true,
  UNIQUE (institution_id, code)
);
CREATE TABLE institution_members (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id),
  character_id  uuid NOT NULL REFERENCES characters(id),
  rank_id       bigint NOT NULL REFERENCES institution_ranks(id),
  badge_no      text NOT NULL,
  is_leader     boolean NOT NULL DEFAULT false,
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','ENDED')),
  contract_id   uuid REFERENCES employment_contracts(id),
  joined_at     timestamptz NOT NULL DEFAULT now(),
  ended_at      timestamptz,
  end_reason    text
);
CREATE UNIQUE INDEX institution_members_one ON institution_members(institution_id, character_id) WHERE status <> 'ENDED';
CREATE UNIQUE INDEX institution_members_badge ON institution_members(institution_id, badge_no) WHERE status <> 'ENDED';
CREATE INDEX ON institution_members(character_id) WHERE status = 'ACTIVE';
ALTER TABLE employment_contracts ADD COLUMN IF NOT EXISTS institution_id uuid REFERENCES institutions(id);

CREATE TABLE institution_assets (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                 -- ESZ-000001
  institution_id uuid NOT NULL REFERENCES institutions(id),
  kind          text NOT NULL CHECK (kind IN ('EQUIPMENT','WEAPON','RADIO','MEDICAL','VEHICLE')),
  name          text NOT NULL,
  serial        text,
  vehicle_id    uuid,
  assigned_to   uuid REFERENCES characters(id),
  status        text NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE','ASSIGNED','MAINTENANCE','RETIRED')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE institution_stock (
  institution_id uuid NOT NULL REFERENCES institutions(id),
  item_code     text NOT NULL REFERENCES item_catalog(code),
  quantity      bigint NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  PRIMARY KEY (institution_id, item_code)
);
CREATE TABLE institution_stock_movements (
  id            bigserial PRIMARY KEY,
  institution_id uuid NOT NULL REFERENCES institutions(id),
  item_code     text NOT NULL,
  delta         bigint NOT NULL,
  balance_after bigint NOT NULL,
  reason        text NOT NULL,
  ref           text,
  actor_character_id uuid REFERENCES characters(id),
  entry_id      uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER inst_stock_mov_no_update BEFORE UPDATE OR DELETE ON institution_stock_movements FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

-- Állami (intézményi) járművek: a meglévő járműnyilvántartásban, intézményi tulajdonossal – nincs párhuzamos adatbázis
ALTER TABLE vehicles ALTER COLUMN owner_character_id DROP NOT NULL;
ALTER TABLE vehicles ADD COLUMN owner_institution_id uuid REFERENCES institutions(id);
ALTER TABLE vehicles ADD CONSTRAINT vehicles_one_owner CHECK (num_nonnulls(owner_character_id, owner_institution_id) = 1);
ALTER TABLE vehicles ADD COLUMN registration_status text NOT NULL DEFAULT 'ACTIVE' CHECK (registration_status IN ('ACTIVE','SUSPENDED','DEREGISTERED'));
ALTER TABLE vehicles ADD COLUMN inspection_valid_until date;
ALTER TABLE institution_assets ADD CONSTRAINT institution_assets_vehicle_fk FOREIGN KEY (vehicle_id) REFERENCES vehicles(id);
ALTER TABLE ownership_history DROP CONSTRAINT IF EXISTS ownership_history_kind_check;
ALTER TABLE ownership_history ADD CONSTRAINT ownership_history_kind_check CHECK (kind IN ('STATE_PURCHASE','MARKET_SALE','GIFT','ADMIN','REGISTRY_TRANSFER','ENFORCEMENT'));

CREATE TABLE duty_sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id),
  member_id     uuid NOT NULL REFERENCES institution_members(id),
  character_id  uuid NOT NULL REFERENCES characters(id),
  callsign      text,
  unit_id       uuid,
  source        text NOT NULL CHECK (source IN ('WEB','GAME_BRIDGE','MOCK_ADAPTER')),
  started_at    timestamptz NOT NULL DEFAULT now(),
  ended_at      timestamptz,
  minutes       int,
  shift_id      uuid
);
CREATE UNIQUE INDEX duty_sessions_open ON duty_sessions(character_id) WHERE ended_at IS NULL;

-- ===================== TÖRVÉNYKÖNYV (verziózott) =====================
CREATE TABLE laws (
  id            bigserial PRIMARY KEY,
  code          text NOT NULL,                         -- NBTK-12, NSZS-3, NKRESZ-7, NPTK-2
  version       int NOT NULL,
  category      text NOT NULL CHECK (category IN ('CRIMINAL','MISDEMEANOR','TRAFFIC','CIVIL')),
  title         text NOT NULL,
  description   text NOT NULL DEFAULT '',
  fine_min      bigint NOT NULL DEFAULT 0 CHECK (fine_min >= 0),
  fine_max      bigint NOT NULL DEFAULT 0,
  jail_min_minutes int NOT NULL DEFAULT 0 CHECK (jail_min_minutes >= 0),
  jail_max_minutes int NOT NULL DEFAULT 0,
  license_points int NOT NULL DEFAULT 0 CHECK (license_points BETWEEN 0 AND 12),
  valid_from    timestamptz NOT NULL DEFAULT now(),
  valid_to      timestamptz,
  created_by    uuid REFERENCES users(id),
  change_reason text NOT NULL DEFAULT 'Alapállapot',
  CHECK (fine_max >= fine_min), CHECK (jail_max_minutes >= jail_min_minutes),
  UNIQUE (code, version)
);
CREATE UNIQUE INDEX laws_current ON laws(code) WHERE valid_to IS NULL;
CREATE OR REPLACE FUNCTION laws_immutable() RETURNS trigger AS $$
BEGIN
  -- egy kihirdetett törvényverzió tartalma nem módosítható, csak a hatálya zárható le (valid_to)
  IF NEW.code <> OLD.code OR NEW.version <> OLD.version OR NEW.title <> OLD.title OR NEW.fine_min <> OLD.fine_min OR NEW.fine_max <> OLD.fine_max
     OR NEW.jail_min_minutes <> OLD.jail_min_minutes OR NEW.jail_max_minutes <> OLD.jail_max_minutes OR NEW.license_points <> OLD.license_points
     OR NEW.valid_from <> OLD.valid_from OR NEW.category <> OLD.category OR NEW.description <> OLD.description OR (OLD.valid_to IS NOT NULL) THEN
    RAISE EXCEPTION 'Kihirdetett törvényverzió nem módosítható – új verziót kell kiadni.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER laws_no_edit BEFORE UPDATE ON laws FOR EACH ROW EXECUTE FUNCTION laws_immutable();
CREATE TRIGGER laws_no_delete BEFORE DELETE ON laws FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

-- ===================== ÜGYFÉLKAPU: DOKUMENTUMOK =====================
CREATE TABLE document_types (
  code          text PRIMARY KEY,
  name          text NOT NULL,
  prefix        text NOT NULL,                         -- NRP-SZ, NRP-JOG … (fiktív, nem valódi okmányformátum)
  issuer_type   text NOT NULL,
  fee           bigint NOT NULL DEFAULT 0 CHECK (fee >= 0),
  validity_days int,                                   -- NULL = határozatlan
  requires_review boolean NOT NULL DEFAULT true,
  license_type  text,                                  -- character_licenses.type, ha az okmány engedélyt ad
  prerequisites jsonb NOT NULL DEFAULT '{}',           -- {"documents":["SZEMELYI"],"exam":"KRESZ","noActiveWarrant":true,"cleanRecord":true}
  per_vehicle   boolean NOT NULL DEFAULT false,
  active        boolean NOT NULL DEFAULT true,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE gov_applications (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- KRL-000001
  type_code     text NOT NULL REFERENCES document_types(code),
  character_id  uuid NOT NULL REFERENCES characters(id),
  institution_id uuid NOT NULL REFERENCES institutions(id),
  vehicle_id    uuid REFERENCES vehicles(id),
  payload       jsonb NOT NULL DEFAULT '{}',
  status        text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','APPROVED','REJECTED','CANCELLED')),
  fee           bigint NOT NULL DEFAULT 0,
  fee_entry_id  uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  refund_entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  reviewer_character_id uuid REFERENCES characters(id),
  decision_note text,
  decided_at    timestamptz,
  document_id   uuid,
  idempotency_key text NOT NULL UNIQUE,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX gov_applications_open ON gov_applications(character_id, type_code, coalesce(vehicle_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE status = 'SUBMITTED';
CREATE TABLE documents (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- NRP-SZ-000001
  type_code     text NOT NULL REFERENCES document_types(code),
  character_id  uuid NOT NULL REFERENCES characters(id),
  issuer_institution_id uuid NOT NULL REFERENCES institutions(id),
  issued_by_character_id uuid REFERENCES characters(id),
  vehicle_id    uuid REFERENCES vehicles(id),
  application_id uuid REFERENCES gov_applications(id),
  data          jsonb NOT NULL,
  issued_at     timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz,
  status        text NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID','SUSPENDED','REVOKED','EXPIRED','REPLACED')),
  signature     text NOT NULL                          -- HMAC: a szerver titkos kulcsával aláírt tartalom (hamisítás ellen)
);
CREATE INDEX ON documents(character_id);
CREATE UNIQUE INDEX documents_one_valid ON documents(character_id, type_code, coalesce(vehicle_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE status IN ('VALID','SUSPENDED');
CREATE OR REPLACE FUNCTION documents_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.public_id <> OLD.public_id OR NEW.data <> OLD.data OR NEW.signature <> OLD.signature OR NEW.character_id <> OLD.character_id
     OR NEW.type_code <> OLD.type_code OR NEW.issued_at <> OLD.issued_at OR NEW.issuer_institution_id <> OLD.issuer_institution_id THEN
    RAISE EXCEPTION 'Kiállított okmány tartalma nem módosítható – csak állapota változhat.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER documents_no_edit BEFORE UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION documents_immutable();
CREATE TABLE document_events (
  id            bigserial PRIMARY KEY,
  document_id   uuid NOT NULL REFERENCES documents(id),
  status        text NOT NULL,
  note          text,
  actor_character_id uuid REFERENCES characters(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER document_events_no_update BEFORE UPDATE OR DELETE ON document_events FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

CREATE TABLE appointments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- IDP-000001
  institution_id uuid NOT NULL REFERENCES institutions(id),
  character_id  uuid NOT NULL REFERENCES characters(id),
  purpose       text NOT NULL,
  slot_at       timestamptz NOT NULL,
  status        text NOT NULL DEFAULT 'BOOKED' CHECK (status IN ('BOOKED','CANCELLED','DONE','MISSED')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX appointments_slot ON appointments(institution_id, slot_at) WHERE status = 'BOOKED';
CREATE TABLE complaints (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- PAN-000001
  kind          text NOT NULL CHECK (kind IN ('COMPLAINT','APPEAL')),
  character_id  uuid NOT NULL REFERENCES characters(id),
  institution_id uuid NOT NULL REFERENCES institutions(id),
  target_type   text,                                   -- FINE, APPLICATION, DOCUMENT, OFFICER …
  target_id     text,
  text          text NOT NULL,
  status        text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','ACCEPTED','REJECTED')),
  response      text,
  decided_by_character_id uuid REFERENCES characters(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  decided_at    timestamptz
);

-- ===================== BÍRSÁGOK, ADÓ =====================
CREATE TABLE fines (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- BIR-000001
  character_id  uuid REFERENCES characters(id),
  business_id   uuid REFERENCES businesses(id),
  institution_id uuid NOT NULL REFERENCES institutions(id),
  officer_character_id uuid REFERENCES characters(id),
  law_id        bigint NOT NULL REFERENCES laws(id),   -- az elkövetéskor hatályos verzió
  offense_at    timestamptz NOT NULL,
  amount        bigint NOT NULL CHECK (amount > 0),
  license_points int NOT NULL DEFAULT 0,
  reason        text NOT NULL,
  case_id       uuid,
  verdict_id    uuid,
  vehicle_id    uuid REFERENCES vehicles(id),
  status        text NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID','PAID','CANCELLED','APPEALED','ENFORCED')),
  due_at        timestamptz NOT NULL,
  paid_at       timestamptz,
  paid_entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(character_id, business_id) = 1)
);
CREATE INDEX ON fines(character_id);
CREATE TABLE tax_declarations (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- BEV-000001
  character_id  uuid NOT NULL REFERENCES characters(id),
  period        text NOT NULL CHECK (period ~ '^\d{4}$'),
  gross_wage    bigint NOT NULL,
  tax_withheld  bigint NOT NULL,
  other_income  bigint NOT NULL DEFAULT 0 CHECK (other_income >= 0),
  tax_due       bigint NOT NULL,
  status        text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','ASSESSED')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (character_id, period)
);
CREATE TABLE tax_debts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- ADO-000001
  character_id  uuid REFERENCES characters(id),
  business_id   uuid REFERENCES businesses(id),
  kind          text NOT NULL,
  period        text NOT NULL,
  amount        bigint NOT NULL CHECK (amount > 0),
  ref_key       text NOT NULL UNIQUE,
  status        text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','PAID','WRITTEN_OFF')),
  paid_entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(character_id, business_id) = 1)
);

-- ===================== RENDŐRSÉG =====================
CREATE TABLE police_cases (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- ESET-000001
  institution_id uuid NOT NULL REFERENCES institutions(id),
  title         text NOT NULL,
  description   text NOT NULL DEFAULT '',
  category      text NOT NULL DEFAULT 'EGYEB',
  priority      int NOT NULL DEFAULT 3 CHECK (priority BETWEEN 1 AND 4),
  status        text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','INVESTIGATING','SUBMITTED','CLOSED')),
  x             numeric(9,3), y numeric(9,3), address text,
  lead_character_id uuid REFERENCES characters(id),
  created_by_character_id uuid NOT NULL REFERENCES characters(id),
  call_id       uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE case_participants (
  id            bigserial PRIMARY KEY,
  case_id       uuid NOT NULL REFERENCES police_cases(id),
  character_id  uuid REFERENCES characters(id),
  name          text NOT NULL,
  role          text NOT NULL CHECK (role IN ('SUSPECT','VICTIM','WITNESS','OFFICER','REPORTER')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE case_notes (
  id            bigserial PRIMARY KEY,
  case_id       uuid NOT NULL REFERENCES police_cases(id),
  author_character_id uuid NOT NULL REFERENCES characters(id),
  text          text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER case_notes_no_update BEFORE UPDATE OR DELETE ON case_notes FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE TABLE evidence (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- BIZ-000001
  case_id       uuid NOT NULL REFERENCES police_cases(id),
  kind          text NOT NULL,
  description   text NOT NULL,
  location      text,
  collected_by_character_id uuid NOT NULL REFERENCES characters(id),
  status        text NOT NULL DEFAULT 'IN_STORAGE' CHECK (status IN ('IN_STORAGE','IN_COURT','RETURNED','DESTROYED')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE evidence_custody (
  id            bigserial PRIMARY KEY,
  evidence_id   uuid NOT NULL REFERENCES evidence(id),
  action        text NOT NULL,
  actor_character_id uuid NOT NULL REFERENCES characters(id),
  note          text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER evidence_custody_no_update BEFORE UPDATE OR DELETE ON evidence_custody FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE TABLE statements (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- TAN-000001
  case_id       uuid NOT NULL REFERENCES police_cases(id),
  witness_character_id uuid REFERENCES characters(id),
  witness_name  text NOT NULL,
  text          text NOT NULL,
  taken_by_character_id uuid NOT NULL REFERENCES characters(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER statements_no_update BEFORE UPDATE OR DELETE ON statements FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE TABLE police_reports (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- FEL-000001
  reporter_character_id uuid NOT NULL REFERENCES characters(id),
  institution_id uuid NOT NULL REFERENCES institutions(id),
  subject       text NOT NULL,
  text          text NOT NULL,
  address       text,
  status        text NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','ACCEPTED','REJECTED')),
  case_id       uuid REFERENCES police_cases(id),
  handled_by_character_id uuid REFERENCES characters(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE warrants (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- EP-000001
  kind          text NOT NULL CHECK (kind IN ('ARREST','SEARCH')),
  subject_character_id uuid NOT NULL REFERENCES characters(id),
  case_id       uuid REFERENCES police_cases(id),
  reason        text NOT NULL,
  requested_by_character_id uuid NOT NULL REFERENCES characters(id),
  judge_character_id uuid REFERENCES characters(id),
  status        text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED','ACTIVE','EXECUTED','REVOKED','REJECTED')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  decided_at    timestamptz
);
CREATE TABLE bolos (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- KOR-000001
  kind          text NOT NULL CHECK (kind IN ('WANTED_PERSON','MISSING_PERSON','STOLEN_VEHICLE')),
  character_id  uuid REFERENCES characters(id),
  vehicle_id    uuid REFERENCES vehicles(id),
  description   text NOT NULL,
  case_id       uuid REFERENCES police_cases(id),
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','CLEARED')),
  created_by_character_id uuid NOT NULL REFERENCES characters(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  cleared_at    timestamptz,
  CHECK (num_nonnulls(character_id, vehicle_id) = 1)
);
CREATE TABLE arrests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- LET-000001
  character_id  uuid NOT NULL REFERENCES characters(id),
  officer_character_id uuid NOT NULL REFERENCES characters(id),
  case_id       uuid REFERENCES police_cases(id),
  warrant_id    uuid REFERENCES warrants(id),
  charges       jsonb NOT NULL DEFAULT '[]',          -- [lawId…] – az elkövetéskor hatályos verziók
  location      text,
  status        text NOT NULL DEFAULT 'IN_CUSTODY' CHECK (status IN ('IN_CUSTODY','RELEASED','CHARGED','TRANSFERRED')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  released_at   timestamptz,
  release_note  text
);
CREATE UNIQUE INDEX arrests_one_active ON arrests(character_id) WHERE status = 'IN_CUSTODY';
CREATE TABLE police_query_log (
  id            bigserial PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES users(id),
  character_id  uuid NOT NULL REFERENCES characters(id),
  institution_id uuid NOT NULL REFERENCES institutions(id),
  kind          text NOT NULL,
  query         text NOT NULL,
  result_count  int NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER police_query_log_no_update BEFORE UPDATE OR DELETE ON police_query_log FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
ALTER TABLE criminal_records ADD COLUMN law_id bigint REFERENCES laws(id);
ALTER TABLE criminal_records ADD COLUMN verdict_id uuid;
ALTER TABLE criminal_records ADD COLUMN kind text NOT NULL DEFAULT 'CONVICTION';

-- ===================== DISZPÉCSER =====================
CREATE TABLE dispatch_units (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- EGY-0001
  institution_id uuid NOT NULL REFERENCES institutions(id),
  callsign      text NOT NULL UNIQUE,
  kind          text NOT NULL CHECK (kind IN ('PATROL','AMBULANCE','FIRE_ENGINE','COMMAND')),
  vehicle_id    uuid REFERENCES vehicles(id),
  status        text NOT NULL DEFAULT 'OFFLINE' CHECK (status IN ('AVAILABLE','ASSIGNED','EN_ROUTE','ON_SCENE','OFFLINE')),
  x             numeric(9,3), y numeric(9,3),
  position_source text CHECK (position_source IN ('SIMULATION','GAME_BRIDGE','MANUAL')),
  position_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE duty_sessions ADD CONSTRAINT duty_sessions_unit_fk FOREIGN KEY (unit_id) REFERENCES dispatch_units(id);
CREATE TABLE dispatch_calls (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- HIV-000001
  service       text NOT NULL CHECK (service IN ('POLICE','EMS','FIRE')),
  priority      int NOT NULL DEFAULT 3 CHECK (priority BETWEEN 1 AND 4),
  source        text NOT NULL CHECK (source IN ('CITIZEN','SIMULATION','GAME_BRIDGE','OFFICER')),
  caller_character_id uuid REFERENCES characters(id),
  description   text NOT NULL,
  x             numeric(9,3) NOT NULL, y numeric(9,3) NOT NULL,
  address       text,
  status        text NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','ASSIGNED','EN_ROUTE','ON_SCENE','CLOSED','CANCELLED')),
  outcome       text,
  case_id       uuid REFERENCES police_cases(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  assigned_at   timestamptz, on_scene_at timestamptz, closed_at timestamptz
);
CREATE INDEX ON dispatch_calls(status) WHERE status NOT IN ('CLOSED','CANCELLED');
CREATE TABLE dispatch_assignments (
  id            bigserial PRIMARY KEY,
  call_id       uuid NOT NULL REFERENCES dispatch_calls(id),
  unit_id       uuid NOT NULL REFERENCES dispatch_units(id),
  assigned_by_character_id uuid REFERENCES characters(id),
  assigned_at   timestamptz NOT NULL DEFAULT now(),
  released_at   timestamptz
);
CREATE UNIQUE INDEX dispatch_assign_open ON dispatch_assignments(call_id, unit_id) WHERE released_at IS NULL;
CREATE TABLE dispatch_events (
  id            bigserial PRIMARY KEY,
  call_id       uuid NOT NULL REFERENCES dispatch_calls(id),
  kind          text NOT NULL,                         -- CREATED, ASSIGNED, STATUS, MESSAGE, CLOSED
  text          text NOT NULL,
  actor_character_id uuid REFERENCES characters(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER dispatch_events_no_update BEFORE UPDATE OR DELETE ON dispatch_events FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

-- ===================== EGÉSZSÉGÜGY (kizárólag virtuális IC adat) =====================
CREATE TABLE medical_records (
  character_id  uuid PRIMARY KEY REFERENCES characters(id),
  blood_type    text,
  ic_allergies  text NOT NULL DEFAULT '',
  ic_notes      text NOT NULL DEFAULT '',
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE medical_events (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- EGS-000001
  character_id  uuid NOT NULL REFERENCES characters(id),
  institution_id uuid NOT NULL REFERENCES institutions(id),
  provider_character_id uuid REFERENCES characters(id),
  kind          text NOT NULL CHECK (kind IN ('INJURY','EXAM','TREATMENT','SURGERY')),
  title         text NOT NULL,
  description   text NOT NULL DEFAULT '',
  severity      int NOT NULL DEFAULT 1 CHECK (severity BETWEEN 1 AND 5),
  call_id       uuid REFERENCES dispatch_calls(id),
  supplies      jsonb NOT NULL DEFAULT '[]',
  source        text NOT NULL DEFAULT 'WEB' CHECK (source IN ('WEB','GAME_BRIDGE','MOCK_ADAPTER')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON medical_events(character_id);
CREATE TRIGGER medical_events_no_update BEFORE UPDATE OR DELETE ON medical_events FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE TABLE prescriptions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- REC-000001
  character_id  uuid NOT NULL REFERENCES characters(id),
  doctor_character_id uuid NOT NULL REFERENCES characters(id),
  institution_id uuid NOT NULL REFERENCES institutions(id),
  item_code     text NOT NULL REFERENCES item_catalog(code),
  quantity      int NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  instructions  text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('ISSUED','DISPENSED','EXPIRED','CANCELLED')),
  valid_until   timestamptz NOT NULL,
  dispensed_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE health_insurance (
  character_id  uuid PRIMARY KEY REFERENCES characters(id),
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','LAPSED')),
  valid_until   date NOT NULL,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE medical_bills (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- SZA-000001
  character_id  uuid NOT NULL REFERENCES characters(id),
  institution_id uuid NOT NULL REFERENCES institutions(id),
  event_id      uuid REFERENCES medical_events(id),
  gross         bigint NOT NULL CHECK (gross >= 0),
  insurance_covered bigint NOT NULL DEFAULT 0,
  patient_due   bigint NOT NULL CHECK (patient_due >= 0),
  status        text NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID','PAID','CANCELLED')),
  paid_entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ===================== IGAZSÁGSZOLGÁLTATÁS =====================
CREATE TABLE court_cases (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- UGY-000001
  kind          text NOT NULL CHECK (kind IN ('CRIMINAL','MISDEMEANOR','CIVIL')),
  court_institution_id uuid NOT NULL REFERENCES institutions(id),
  title         text NOT NULL,
  description   text NOT NULL DEFAULT '',
  plaintiff_character_id uuid REFERENCES characters(id),
  defendant_character_id uuid NOT NULL REFERENCES characters(id),
  prosecutor_character_id uuid REFERENCES characters(id),
  defense_character_id uuid REFERENCES characters(id),
  judge_character_id uuid REFERENCES characters(id),
  police_case_id uuid REFERENCES police_cases(id),
  arrest_id     uuid REFERENCES arrests(id),
  charges       jsonb NOT NULL DEFAULT '[]',          -- [lawId…] – az elkövetéskor hatályos verziók
  claim_amount  bigint NOT NULL DEFAULT 0 CHECK (claim_amount >= 0),
  offense_at    timestamptz,
  status        text NOT NULL DEFAULT 'FILED' CHECK (status IN ('FILED','SCHEDULED','JUDGED','APPEALED','FINAL','DISMISSED')),
  created_by_character_id uuid NOT NULL REFERENCES characters(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE hearings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id       uuid NOT NULL REFERENCES court_cases(id),
  scheduled_at  timestamptz NOT NULL,
  status        text NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED','HELD','POSTPONED')),
  minutes       text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE court_evidence (case_id uuid NOT NULL REFERENCES court_cases(id), evidence_id uuid NOT NULL REFERENCES evidence(id), PRIMARY KEY (case_id, evidence_id));
CREATE TABLE verdicts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- ITE-000001
  case_id       uuid NOT NULL REFERENCES court_cases(id),
  judge_character_id uuid NOT NULL REFERENCES characters(id),
  outcome       text NOT NULL CHECK (outcome IN ('GUILTY','NOT_GUILTY','LIABLE','NOT_LIABLE','DISMISSED')),
  fine_amount   bigint NOT NULL DEFAULT 0 CHECK (fine_amount >= 0),
  jail_minutes  int NOT NULL DEFAULT 0 CHECK (jail_minutes >= 0),
  damages_amount bigint NOT NULL DEFAULT 0 CHECK (damages_amount >= 0),
  parole_after_minutes int,
  reasoning     text NOT NULL,
  laws          jsonb NOT NULL DEFAULT '[]',
  status        text NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('ISSUED','APPEALED','FINAL','OVERTURNED')),
  appeal_deadline timestamptz NOT NULL,
  issued_at     timestamptz NOT NULL DEFAULT now(),
  final_at      timestamptz
);
CREATE UNIQUE INDEX verdicts_one_active ON verdicts(case_id) WHERE status <> 'OVERTURNED';
CREATE OR REPLACE FUNCTION verdicts_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW.outcome <> OLD.outcome OR NEW.fine_amount <> OLD.fine_amount OR NEW.jail_minutes <> OLD.jail_minutes OR NEW.damages_amount <> OLD.damages_amount
     OR NEW.judge_character_id <> OLD.judge_character_id OR NEW.reasoning <> OLD.reasoning OR NEW.case_id <> OLD.case_id OR NEW.issued_at <> OLD.issued_at THEN
    RAISE EXCEPTION 'Meghozott ítélet tartalma nem módosítható – csak fellebbezéssel vagy új ítélettel.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER verdicts_no_edit BEFORE UPDATE ON verdicts FOR EACH ROW EXECUTE FUNCTION verdicts_immutable();
CREATE TRIGGER verdicts_no_delete BEFORE DELETE ON verdicts FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE TABLE appeals (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- FLB-000001
  verdict_id    uuid NOT NULL REFERENCES verdicts(id),
  appellant_character_id uuid NOT NULL REFERENCES characters(id),
  reason        text NOT NULL,
  status        text NOT NULL DEFAULT 'FILED' CHECK (status IN ('FILED','ACCEPTED','REJECTED')),
  decided_by_character_id uuid REFERENCES characters(id),
  decision_note text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  decided_at    timestamptz
);
CREATE TABLE bails (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- OVA-000001
  case_id       uuid NOT NULL REFERENCES court_cases(id),
  character_id  uuid NOT NULL REFERENCES characters(id),
  amount        bigint NOT NULL CHECK (amount > 0),
  status        text NOT NULL DEFAULT 'SET' CHECK (status IN ('SET','PAID','RETURNED','FORFEITED')),
  paid_entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  closed_entry_id uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE enforcements (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- VEG-000001
  verdict_id    uuid NOT NULL REFERENCES verdicts(id),
  kind          text NOT NULL CHECK (kind IN ('FINE','DAMAGES','JAIL')),
  amount        bigint NOT NULL DEFAULT 0,
  status        text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','IN_PROGRESS','COMPLETED','FAILED','CANCELLED')),
  fine_id       uuid REFERENCES fines(id),
  inmate_id     uuid,
  entry_id      uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  note          text,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (verdict_id, kind)
);

-- ===================== BÜNTETÉS-VÉGREHAJTÁS =====================
CREATE TABLE inmates (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- FOG-000001
  character_id  uuid NOT NULL REFERENCES characters(id),
  prison_institution_id uuid NOT NULL REFERENCES institutions(id),
  verdict_id    uuid REFERENCES verdicts(id),
  arrest_id     uuid REFERENCES arrests(id),
  sentence_minutes int NOT NULL CHECK (sentence_minutes > 0),
  served_minutes int NOT NULL DEFAULT 0 CHECK (served_minutes >= 0),
  work_credit_minutes int NOT NULL DEFAULT 0 CHECK (work_credit_minutes >= 0),
  parole_after_minutes int,
  time_mode     text NOT NULL CHECK (time_mode IN ('REAL','ONLINE')),
  last_tick_at  timestamptz NOT NULL DEFAULT now(),
  status        text NOT NULL DEFAULT 'IN_CUSTODY' CHECK (status IN ('IN_CUSTODY','PAROLED','RELEASED')),
  admitted_at   timestamptz NOT NULL DEFAULT now(),
  released_at   timestamptz,
  release_note  text
);
CREATE UNIQUE INDEX inmates_one_active ON inmates(character_id) WHERE status = 'IN_CUSTODY';
ALTER TABLE enforcements ADD CONSTRAINT enforcements_inmate_fk FOREIGN KEY (inmate_id) REFERENCES inmates(id);
CREATE TABLE prison_work (
  id            bigserial PRIMARY KEY,
  inmate_id     uuid NOT NULL REFERENCES inmates(id),
  task          text NOT NULL,
  minutes       int NOT NULL CHECK (minutes > 0),
  credit_minutes int NOT NULL CHECK (credit_minutes >= 0),
  supervisor_character_id uuid REFERENCES characters(id),
  source        text NOT NULL DEFAULT 'WEB',
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE prison_visits (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- LAT-000001
  inmate_id     uuid NOT NULL REFERENCES inmates(id),
  visitor_character_id uuid NOT NULL REFERENCES characters(id),
  kind          text NOT NULL CHECK (kind IN ('FAMILY','LAWYER')),
  scheduled_at  timestamptz NOT NULL,
  status        text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED','APPROVED','REJECTED','DONE')),
  decided_by_character_id uuid REFERENCES characters(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
-- jelenlét (a játékszervertől / Mock Adaptertől): az ONLINE időszámítási módhoz
CREATE TABLE character_presence (
  character_id  uuid PRIMARY KEY REFERENCES characters(id),
  online        boolean NOT NULL DEFAULT false,
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  source        text NOT NULL DEFAULT 'GAME_BRIDGE'
);

-- ===================== KÖZLEKEDÉS =====================
CREATE TABLE kresz_questions (
  id            serial PRIMARY KEY,
  question      text NOT NULL,
  options       jsonb NOT NULL,
  answer        int NOT NULL,
  active        boolean NOT NULL DEFAULT true
);
CREATE TABLE kresz_attempts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id  uuid NOT NULL REFERENCES characters(id),
  category      text NOT NULL,
  question_ids  int[] NOT NULL,
  answers       jsonb,
  score         int, total int NOT NULL,
  passed        boolean,
  status        text NOT NULL DEFAULT 'STARTED' CHECK (status IN ('STARTED','FINISHED','EXPIRED')),
  fee_entry_id  uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  started_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz
);
CREATE TABLE driving_tests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id  uuid NOT NULL REFERENCES characters(id),
  category      text NOT NULL,
  examiner_character_id uuid NOT NULL REFERENCES characters(id),
  passed        boolean NOT NULL,
  notes         text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE license_points (
  id            bigserial PRIMARY KEY,
  character_id  uuid NOT NULL REFERENCES characters(id),
  points        int NOT NULL CHECK (points > 0),
  law_id        bigint REFERENCES laws(id),
  fine_id       uuid REFERENCES fines(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL
);
CREATE TABLE parking_permits (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- PRK-000001
  character_id  uuid NOT NULL REFERENCES characters(id),
  vehicle_id    uuid NOT NULL REFERENCES vehicles(id),
  zone          text NOT NULL,
  valid_until   timestamptz NOT NULL,
  status        text NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID','REVOKED','EXPIRED')),
  fee_entry_id  uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE vehicle_transfers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id     text NOT NULL UNIQUE,                  -- ATI-000001
  vehicle_id    uuid NOT NULL REFERENCES vehicles(id),
  from_character_id uuid NOT NULL REFERENCES characters(id),
  to_character_id uuid NOT NULL REFERENCES characters(id),
  status        text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','COMPLETED','CANCELLED','REJECTED')),
  fee_entry_id  uuid REFERENCES journal_entries(id) DEFERRABLE INITIALLY DEFERRED,
  created_at    timestamptz NOT NULL DEFAULT now(),
  decided_at    timestamptz
);
CREATE UNIQUE INDEX vehicle_transfers_open ON vehicle_transfers(vehicle_id) WHERE status = 'PENDING';

-- ===================== ALAPADATOK =====================
-- intézmények + székhely a térképen + intézményi főkönyvi számla (0 egyenleggel; költségvetés csak auditált tétellel)
DO $$
DECLARE r record; loc uuid; acc uuid; inst uuid; n int := 0;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('KORMANY','GOVERNMENT','Nemesis Kormány – Miniszterelnökség','Kormány','GOV_OFFICE','Kossuth tér 1.','V.',494.5,506.0, 5000000),
    ('ONKORMANYZAT','MUNICIPALITY','Fővárosi Önkormányzat (Nemesis)','Önkormányzat','GOV_OFFICE','Városház utca 9.','V.',499.0,512.0, 3000000),
    ('NAV','TAX','Nemesis Adó- és Pénzügyi Hivatal','NAH','GOV_OFFICE','Széchenyi utca 2.','V.',496.0,508.5, 2000000),
    ('RENDORSEG','POLICE','Nemesis Rendőr-főkapitányság','NRFK','POLICE','Teve utca 4.','XIII.',503.0,478.0, 8000000),
    ('MENTOK','EMS','Nemesis Mentőszolgálat','NMSZ','HOSPITAL','Markó utca 22.','V.',492.0,498.5, 6000000),
    ('TUZOLTOSAG','FIRE','Nemesis Tűzoltó-parancsnokság','NTP','FIRE_STATION','Dologház utca 1.','VIII.',505.0,521.0, 4000000),
    ('BIROSAG','COURT','Nemesis Törvényszék','Törvényszék','COURT','Fő utca 2.','I.',487.0,509.0, 3000000),
    ('UGYESZSEG','PROSECUTION','Nemesis Főügyészség','Főügyészség','GOV_OFFICE','Markó utca 16.','V.',493.0,500.0, 2000000),
    ('BV','PRISON','Nemesis Büntetés-végrehajtási Intézet','NBVI','PRISON','Kozma utca 13.','X.',575.0,512.0, 3000000),
    ('KOZLEKEDES','TRANSPORT','Nemesis Közlekedési Hatóság','NKH','GOV_OFFICE','Lomb utca 1.','XIII.',507.0,470.0, 1500000),
    ('KOZPONTI_BANK','CENTRAL_BANK','Nemesis Központi Bank','NKB','BANK','Szabadság tér 9.','V.',495.5,503.0, 1000000),
    ('KORMANYABLAK','GOV_WINDOW','Nemesis Kormányablak','Kormányablak','GOV_OFFICE','Váci út 62.','XIII.',500.0,470.5, 2000000)
  ) AS t(code, type, name, short, ltype, addr, dist, x, y, budget) LOOP
    n := n + 1;
    INSERT INTO map_locations(public_id, type, name, address, district, x, y, metadata)
      VALUES ('HLY-' || lpad(nextval('map_location_seq')::text, 6, '0'), r.ltype, r.name, r.dist || ' kerület, ' || r.addr, r.dist, r.x, r.y, jsonb_build_object('institution', r.code))
      RETURNING id INTO loc;
    inst := gen_random_uuid();
    INSERT INTO ledger_accounts(number, owner_type, owner_id, kind, name)
      VALUES ('NFT-0000-0002-' || lpad(n::text, 4, '0'), 'INSTITUTION', inst, 'INSTITUTION', r.short || ' – intézményi számla') RETURNING id INTO acc;
    INSERT INTO institutions(id, public_id, code, type, name, short_name, location_id, account_id, monthly_budget, rules)
      VALUES (inst, 'INT-' || lpad(n::text, 4, '0'), r.code, r.type, r.name, r.short, loc, acc, r.budget,
        'Az intézmény a NEMESIS RP fiktív állami szerve. Működését a Nemesis alaptörvény és a vezetőség szabályzata határozza meg.');
  END LOOP;
END $$;

-- beosztások és IC jogosultságok intézménytípusonként
INSERT INTO institution_ranks(institution_id, code, name, level, salary_hourly, permissions)
SELECT i.id, r.code, r.name, r.level, r.salary, r.perms FROM institutions i JOIN (VALUES
  ('POLICE','JARORI','Járőr',1,3200,ARRAY['police.mdt','police.case','police.fine','police.arrest','police.evidence','police.bolo','dispatch.view']),
  ('POLICE','ORMESTER','Őrmester',2,3800,ARRAY['police.mdt','police.case','police.fine','police.arrest','police.evidence','police.bolo','police.warrant','dispatch.view','dispatch.manage']),
  ('POLICE','HADNAGY','Hadnagy',3,4800,ARRAY['police.mdt','police.case','police.fine','police.arrest','police.evidence','police.bolo','police.warrant','police.reports','dispatch.view','dispatch.manage','faction.manage']),
  ('POLICE','KAPITANY','Kapitány',4,6200,ARRAY['police.mdt','police.case','police.fine','police.arrest','police.evidence','police.bolo','police.warrant','police.reports','police.audit','dispatch.view','dispatch.manage','faction.manage']),
  ('EMS','MENTOS','Mentőtiszt',1,3100,ARRAY['ems.view','ems.treat','dispatch.view']),
  ('EMS','ORVOS','Orvos',2,5200,ARRAY['ems.view','ems.treat','ems.prescribe','ems.surgery','ems.records','ems.bill','dispatch.view']),
  ('EMS','FOORVOS','Főorvos',3,6800,ARRAY['ems.view','ems.treat','ems.prescribe','ems.surgery','ems.records','ems.bill','ems.stock','dispatch.view','dispatch.manage','faction.manage']),
  ('FIRE','TUZOLTO','Tűzoltó',1,3000,ARRAY['dispatch.view']),
  ('FIRE','PARANCSNOK','Parancsnok',2,4500,ARRAY['dispatch.view','dispatch.manage','faction.manage']),
  ('COURT','IRNOK','Bírósági írnok',1,2800,ARRAY['court.clerk']),
  ('COURT','BIRO','Bíró',2,7500,ARRAY['court.clerk','court.judge','police.warrant.approve']),
  ('COURT','ELNOK','Törvényszéki elnök',3,9000,ARRAY['court.clerk','court.judge','police.warrant.approve','court.appeal','faction.manage']),
  ('PROSECUTION','UGYESZ','Ügyész',1,6500,ARRAY['court.prosecute']),
  ('PROSECUTION','FOUGYESZ','Főügyész',2,8000,ARRAY['court.prosecute','faction.manage']),
  ('PRISON','OR','Börtönőr',1,2900,ARRAY['prison.guard']),
  ('PRISON','PARANCSNOK','Intézetparancsnok',2,4800,ARRAY['prison.guard','prison.manage','faction.manage']),
  ('TRANSPORT','UGYINTEZO','Közlekedési ügyintéző',1,2800,ARRAY['docs.review','transport.registry']),
  ('TRANSPORT','VIZSGABIZTOS','Vizsgabiztos',2,3600,ARRAY['docs.review','transport.registry','transport.exam','faction.manage']),
  ('GOV_WINDOW','UGYINTEZO','Kormányablak-ügyintéző',1,2600,ARRAY['docs.review']),
  ('GOV_WINDOW','VEZETO','Hivatalvezető',2,3800,ARRAY['docs.review','docs.revoke','complaints.handle','faction.manage']),
  ('TAX','ELLENOR','Adóellenőr',1,3200,ARRAY['tax.manage','docs.review']),
  ('TAX','VEZETO','Igazgató',2,5000,ARRAY['tax.manage','docs.review','complaints.handle','faction.manage']),
  ('MUNICIPALITY','UGYINTEZO','Önkormányzati ügyintéző',1,2600,ARRAY['docs.review']),
  ('MUNICIPALITY','POLGARMESTER','Polgármester',2,6000,ARRAY['docs.review','complaints.handle','faction.manage']),
  ('GOVERNMENT','MUNKATARS','Kormánytisztviselő',1,3000,ARRAY['complaints.handle']),
  ('GOVERNMENT','MINISZTER','Miniszter',2,8000,ARRAY['complaints.handle','faction.manage']),
  ('CENTRAL_BANK','ELEMZO','Elemző',1,3500,ARRAY[]::text[]),
  ('CENTRAL_BANK','ELNOK','Jegybankelnök',2,8000,ARRAY['faction.manage'])
) AS r(itype, code, name, level, salary, perms) ON r.itype = i.type;

-- okmánytípusok (fiktív NEMESIS RP okmányok, nem valódi magyar formátumok)
INSERT INTO document_types(code, name, prefix, issuer_type, fee, validity_days, requires_review, license_type, prerequisites, per_vehicle) VALUES
  ('SZEMELYI','NEMESIS személyazonosító kártya','NRP-SZ','GOV_WINDOW',5000,1825,true,'SZEMELYI','{}',false),
  ('LAKCIM','NEMESIS lakcímigazolvány','NRP-LC','GOV_WINDOW',2000,NULL,true,NULL,'{"documents":["SZEMELYI"]}',false),
  ('JOGOSITVANY_B','NEMESIS vezetői engedély – B','NRP-VE','TRANSPORT',15000,3650,true,'JOGOSITVANY_B','{"documents":["SZEMELYI"],"exam":"KRESZ","drivingTest":"B"}',false),
  ('JOGOSITVANY_A','NEMESIS vezetői engedély – A','NRP-VE','TRANSPORT',15000,3650,true,'JOGOSITVANY_A','{"documents":["SZEMELYI"],"exam":"KRESZ","drivingTest":"A"}',false),
  ('JOGOSITVANY_C','NEMESIS vezetői engedély – C','NRP-VE','TRANSPORT',25000,1825,true,'JOGOSITVANY_C','{"documents":["SZEMELYI","JOGOSITVANY_B"],"exam":"KRESZ","drivingTest":"C"}',false),
  ('FORGALMI','NEMESIS forgalmi engedély','NRP-FE','TRANSPORT',8000,NULL,true,NULL,'{"documents":["SZEMELYI"],"ownVehicle":true}',true),
  ('VALLALKOZOI','NEMESIS vállalkozói engedély','NRP-VI','GOV_WINDOW',10000,1825,true,'VALLALKOZOI','{"documents":["SZEMELYI"],"noActiveWarrant":true}',false),
  ('FEGYVER','NEMESIS fegyvertartási engedély','NRP-FT','POLICE',50000,1825,true,'FEGYVER','{"documents":["SZEMELYI"],"cleanRecord":true,"noActiveWarrant":true}',false),
  ('HATOSAGI_BIZONYITVANY','NEMESIS hatósági erkölcsi bizonyítvány','NRP-HB','GOV_WINDOW',3000,90,false,NULL,'{"documents":["SZEMELYI"]}',false),
  ('PARKOLASI','NEMESIS lakossági parkolási engedély','NRP-PE','MUNICIPALITY',6000,365,false,NULL,'{"documents":["SZEMELYI"],"ownVehicle":true}',true);

-- NEMESIS virtuális törvénykönyv (fiktív; nem a valódi magyar jogszabályok)
-- a kiinduló NEMESIS törvénykönyv a szerver indulásától (2026-01-01) hatályos, nem a migráció pillanatától
ALTER TABLE laws ALTER COLUMN valid_from SET DEFAULT '2026-01-01T00:00:00Z';
INSERT INTO laws(code, version, category, title, description, fine_min, fine_max, jail_min_minutes, jail_max_minutes, license_points) VALUES
  ('NKRESZ-1',1,'TRAFFIC','Gyorshajtás (lakott területen)','A megengedett sebesség túllépése lakott területen.',15000,60000,0,0,2),
  ('NKRESZ-2',1,'TRAFFIC','Piros jelzésen áthaladás','Tilos jelzésen történő áthaladás.',30000,80000,0,0,3),
  ('NKRESZ-3',1,'TRAFFIC','Vezetői engedély nélküli vezetés','Gépjármű vezetése érvényes vezetői engedély nélkül.',100000,250000,0,30,0),
  ('NKRESZ-4',1,'TRAFFIC','Tilosban parkolás','Megállni vagy várakozni tilos helyen.',5000,20000,0,0,0),
  ('NKRESZ-5',1,'TRAFFIC','Ittas vezetés','Gépjármű vezetése befolyásoltság alatt.',150000,400000,0,60,6),
  ('NKRESZ-6',1,'TRAFFIC','Érvénytelen műszaki vizsga / forgalmi','Forgalomba nem helyezett vagy lejárt műszakijú jármű vezetése.',20000,80000,0,0,1),
  ('NSZS-1',1,'MISDEMEANOR','Rendzavarás','Közterületi rendzavarás, botrányokozás.',10000,50000,0,15,0),
  ('NSZS-2',1,'MISDEMEANOR','Tulajdon elleni szabálysértés','Kisebb értékre elkövetett lopás, rongálás.',20000,100000,0,30,0),
  ('NSZS-3',1,'MISDEMEANOR','Hatósági felszólítás figyelmen kívül hagyása','Rendőri intézkedés akadályozása.',25000,100000,0,30,0),
  ('NBTK-1',1,'CRIMINAL','Lopás','Idegen dolog jogtalan eltulajdonítása.',50000,500000,30,240,0),
  ('NBTK-2',1,'CRIMINAL','Rablás','Erőszakkal vagy fenyegetéssel elkövetett eltulajdonítás.',200000,1500000,120,720,0),
  ('NBTK-3',1,'CRIMINAL','Testi sértés','Más testi épségének megsértése.',100000,800000,60,480,0),
  ('NBTK-4',1,'CRIMINAL','Hivatalos személy elleni erőszak','Intézkedő hivatalos személy elleni erőszak.',200000,1000000,120,600,0),
  ('NBTK-5',1,'CRIMINAL','Okirat-hamisítás','Hatósági okmány hamisítása vagy felhasználása.',150000,1000000,60,480,0),
  ('NBTK-6',1,'CRIMINAL','Kábítószerrel visszaélés (RP)','Tiltott szer birtoklása, forgalmazása (IC).',100000,1500000,60,720,0),
  ('NBTK-7',1,'CRIMINAL','Fegyverrel visszaélés','Engedély nélküli lőfegyvertartás.',200000,1200000,120,600,0),
  ('NBTK-8',1,'CRIMINAL','Emberölés','Más ember szándékos megölése (IC).',1000000,5000000,600,2880,0),
  ('NPTK-1',1,'CIVIL','Kártérítés (szerződésszegés)','Polgári jogi kártérítési igény.',0,0,0,0,0),
  ('NPTK-2',1,'CIVIL','Kártérítés (vagyoni kár)','Okozott vagyoni kár megtérítése.',0,0,0,0,0);
ALTER TABLE laws ALTER COLUMN valid_from SET DEFAULT now();

-- KRESZ-vizsga kérdései (fiktív, NEMESIS RP)
INSERT INTO kresz_questions(question, options, answer) VALUES
  ('Mekkora a megengedett legnagyobb sebesség lakott területen személygépkocsival (NEMESIS KRESZ)?','["30 km/h","50 km/h","70 km/h","90 km/h"]',1),
  ('Mit jelent a folyamatosan villogó sárga jelzés?','["Állj!","Szabad az út","Fokozott óvatosság, kereszteződés jelzőlámpa nélkül","Csak villamosnak szabad"]',2),
  ('Kinek kell elsőbbséget adni egyenrangú kereszteződésben?','["A balról érkezőnek","A jobbról érkezőnek","A nagyobb járműnek","Senkinek"]',1),
  ('Mikor kötelező a biztonsági öv használata?','["Csak autópályán","Csak éjszaka","Menet közben mindig","Soha"]',2),
  ('Mit kell tenni, ha megkülönböztető jelzést használó mentőautó közeledik?','["Gyorsítani","Félrehúzódni és utat engedni","Megállni a sáv közepén","Dudálni"]',1),
  ('Szabad-e vezetni ittasan a NEMESIS KRESZ szerint?','["Igen, kis mennyiség után","Csak hétvégén","Nem, zéró tolerancia","Csak rövid távon"]',2),
  ('Mi a teendő baleset esetén?','["Továbbhajtani","Megállni, segíteni, értesíteni a 112-t","Csak a biztosítót hívni","Fényképezni és elhajtani"]',1),
  ('Mekkora a megengedett legnagyobb sebesség autópályán személygépkocsival?','["90 km/h","110 km/h","130 km/h","160 km/h"]',2),
  ('Mit jelent a STOP tábla?','["Elsőbbségadás megállással","Behajtani tilos","Parkolóhely","Lassíts"]',0),
  ('Mikor kell a tompított fényszórót használni lakott területen kívül?','["Csak éjjel","Nappal és éjjel is","Csak esőben","Soha"]',1),
  ('Előzhet-e gyalogátkelőhely előtt?','["Igen, ha üres","Nem, ott tilos előzni","Csak motorral","Csak jobbról"]',1),
  ('Mi a teendő, ha a forgalmi engedély lejárt?','["Semmi","A járművel tilos közlekedni, meg kell újítani","Elég a jogosítvány","Elég a biztosítás"]',1);

-- beállítások: lásd settings.service (prison_time_mode, license_points_limit, fine_due_days, appeal_days, …)

-- intézményi bérfizetés a meglévő bérszámfejtésben
ALTER TABLE payroll_runs ADD COLUMN institution_id uuid REFERENCES institutions(id);

-- intézményi készleteladás a vállalkozás készletéből (a stock_movements okai közé)
DO $$ DECLARE cn text; BEGIN
  SELECT conname INTO cn FROM pg_constraint WHERE conrelid = 'stock_movements'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%RETAIL_SALE%';
  EXECUTE format('ALTER TABLE stock_movements DROP CONSTRAINT %I', cn);
END $$;
ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_reason_check CHECK (reason IN ('IMPORT','PRODUCTION_IN','PRODUCTION_OUT','SHIPMENT_OUT','SHIPMENT_IN','SHIPMENT_RETURN','SHIPMENT_LOSS','RETAIL_SALE','TRANSFER_IN','TRANSFER_OUT','ADJUSTMENT','INSTITUTION_SALE'));

-- közszolgálati munkakörök (a közalkalmazotti bér a meglévő munkarendszerben számolódik)
INSERT INTO job_types (code, name, category, employer_kind, pay_type, default_rate, unit_name, work_hours, requirements, tools, permissions, levels) VALUES
  ('TUZOLTO','Tűzoltó','Közszolgálat','STATE','HOURLY',3000,null,'24/48 óra','{}','{"Védőruha","Légzőkészülék"}','{}','[{"level":1,"title":"Tűzoltó","mult":100}]'),
  ('KOZSZOLGALAT','Közszolgálati alkalmazott','Közszolgálat','STATE','HOURLY',2600,null,'8:00–16:00','{}','{}','{}','[{"level":1,"title":"Köztisztviselő","mult":100}]')
ON CONFLICT (code) DO NOTHING;
