-- NEMESIS Core Engine 1.0 – alapséma
-- Fiókok (OOC), karakterek (IC), whitelist, moderáció, NFt főkönyv, audit.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ===================== FELHASZNÁLÓK (OOC) =====================
CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email           text NOT NULL,
  email_lower     text GENERATED ALWAYS AS (lower(email)) STORED UNIQUE,
  username        text NOT NULL,
  username_lower  text GENERATED ALWAYS AS (lower(username)) STORED UNIQUE,
  password_hash   text NOT NULL,
  role            text NOT NULL DEFAULT 'APPLICANT'
                  CHECK (role IN ('OWNER','DEVELOPER','SUPER_ADMIN','ADMIN','MODERATOR','SUPPORT','WHITELIST_MANAGER','PLAYER','APPLICANT')),
  email_verified_at timestamptz,
  totp_secret     text,
  totp_enabled    boolean NOT NULL DEFAULT false,
  birth_year      int CHECK (birth_year BETWEEN 1900 AND 2100),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  last_login_at   timestamptz
);

CREATE TABLE recovery_codes (
  id        bigserial PRIMARY KEY,
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  used_at   timestamptz
);
CREATE INDEX ON recovery_codes(user_id);

CREATE TABLE sessions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_hash    text NOT NULL UNIQUE,
  prev_refresh_hash text,
  user_agent      text,
  ip              text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_used_at    timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  revoked_at      timestamptz,
  revoke_reason   text
);
CREATE INDEX ON sessions(user_id);
CREATE INDEX ON sessions(prev_refresh_hash);

CREATE TABLE user_tokens (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     text NOT NULL CHECK (purpose IN ('EMAIL_VERIFY','PASSWORD_RESET','MFA_LOGIN')),
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON user_tokens(user_id, purpose);

CREATE TABLE mail_outbox (
  id          bigserial PRIMARY KEY,
  to_address  text NOT NULL,
  subject     text NOT NULL,
  body_text   text NOT NULL,
  status      text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SENT','LOGGED','FAILED')),
  error       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  sent_at     timestamptz
);

-- ===================== MODERÁCIÓ =====================
CREATE TABLE warnings (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  issued_by   uuid NOT NULL REFERENCES users(id),
  reason      text NOT NULL,
  points      int NOT NULL DEFAULT 1 CHECK (points BETWEEN 1 AND 10),
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz
);
CREATE INDEX ON warnings(user_id);

CREATE TABLE bans (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  issued_by   uuid NOT NULL REFERENCES users(id),
  reason      text NOT NULL,
  expires_at  timestamptz,           -- NULL = végleges
  created_at  timestamptz NOT NULL DEFAULT now(),
  lifted_at   timestamptz,
  lifted_by   uuid REFERENCES users(id)
);
CREATE INDEX ON bans(user_id);

-- ===================== WHITELIST =====================
CREATE TABLE whitelist_applications (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'DRAFT'
                CHECK (status IN ('DRAFT','EXAM_PASSED','SUBMITTED','INTERVIEW','APPROVED','REJECTED')),
  rp_experience text NOT NULL,
  character_concept text NOT NULL,
  motivation    text NOT NULL,
  discord_tag   text,
  exam_score    int,
  reviewed_by   uuid REFERENCES users(id),
  review_note   text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  decided_at    timestamptz
);
CREATE INDEX ON whitelist_applications(user_id);
CREATE INDEX ON whitelist_applications(status);

CREATE TABLE exam_questions (
  id          serial PRIMARY KEY,
  question    text NOT NULL,
  options     jsonb NOT NULL,        -- ["a","b","c","d"]
  correct     int NOT NULL,
  active      boolean NOT NULL DEFAULT true
);

CREATE TABLE exam_attempts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES whitelist_applications(id) ON DELETE CASCADE,
  question_ids  int[] NOT NULL,
  answers       int[],
  score_percent int,
  passed        boolean,
  started_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  submitted_at  timestamptz
);

CREATE TABLE interviews (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES whitelist_applications(id) ON DELETE CASCADE,
  interviewer_id uuid NOT NULL REFERENCES users(id),
  scheduled_at  timestamptz NOT NULL,
  result        text CHECK (result IN ('PASSED','FAILED','NO_SHOW')),
  notes         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  completed_at  timestamptz
);

-- ===================== KARAKTEREK (IC) =====================
CREATE SEQUENCE character_public_seq START 10000;
CREATE TABLE characters (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id       text NOT NULL UNIQUE,              -- pl. NB-48219 (megváltoztathatatlan)
  personal_id     text NOT NULL UNIQUE,              -- személyi azonosító (megváltoztathatatlan)
  user_id         uuid NOT NULL REFERENCES users(id),
  first_name      text NOT NULL,
  last_name       text NOT NULL,
  birth_date      date NOT NULL,
  gender          text NOT NULL CHECK (gender IN ('FERFI','NO','EGYEB')),
  nationality     text NOT NULL DEFAULT 'magyar',
  address         text NOT NULL,
  phone           text NOT NULL UNIQUE,
  photo_url       text,
  backstory       text NOT NULL DEFAULT '',
  job             text NOT NULL DEFAULT 'Munkanélküli',
  education       text NOT NULL DEFAULT 'Érettségi',
  health          jsonb NOT NULL DEFAULT '{"health":100,"armor":0,"hunger":100,"thirst":100,"stamina":100}',
  status          text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','LOCKED','DECEASED','ARCHIVED')),
  playtime_minutes int NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON characters(user_id);

CREATE OR REPLACE FUNCTION characters_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.public_id <> OLD.public_id OR NEW.personal_id <> OLD.personal_id OR NEW.user_id <> OLD.user_id THEN
    RAISE EXCEPTION 'A karakter azonosítói és tulajdonosa nem módosíthatók' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER characters_immutable_trg BEFORE UPDATE ON characters FOR EACH ROW EXECUTE FUNCTION characters_immutable();

CREATE TABLE character_licenses (
  id            bigserial PRIMARY KEY,
  character_id  uuid NOT NULL REFERENCES characters(id),
  type          text NOT NULL CHECK (type IN ('SZEMELYI','JOGOSITVANY_A','JOGOSITVANY_B','JOGOSITVANY_C','FEGYVER','PILOTA','HAJO','VALLALKOZOI','VADASZ','HORGASZ')),
  issued_at     date NOT NULL DEFAULT CURRENT_DATE,
  expires_at    date,
  status        text NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID','SUSPENDED','REVOKED','EXPIRED')),
  UNIQUE (character_id, type)
);

CREATE TABLE criminal_records (
  id            bigserial PRIMARY KEY,
  character_id  uuid NOT NULL REFERENCES characters(id),
  offense       text NOT NULL,
  sentence      text,
  fine_nft      bigint NOT NULL DEFAULT 0 CHECK (fine_nft >= 0),
  issued_by_character uuid REFERENCES characters(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON criminal_records(character_id);

-- ===================== NFt FŐKÖNYV (kettős könyvelés) =====================
CREATE TABLE ledger_accounts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number        text NOT NULL UNIQUE,                 -- pl. NFT-1001-4821-0001
  owner_type    text NOT NULL CHECK (owner_type IN ('CHARACTER','BUSINESS','STATE','SYSTEM')),
  owner_id      uuid,
  kind          text NOT NULL CHECK (kind IN ('CASH','CHECKING','SAVINGS','BUSINESS','TREASURY','ISSUANCE','TAX_REVENUE','INTEREST_EXPENSE')),
  name          text NOT NULL,
  balance       bigint NOT NULL DEFAULT 0,
  allow_negative boolean NOT NULL DEFAULT false,
  frozen        boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT balance_non_negative CHECK (allow_negative OR balance >= 0)
);
CREATE UNIQUE INDEX ledger_accounts_owner_kind ON ledger_accounts(owner_type, owner_id, kind) WHERE owner_id IS NOT NULL;
CREATE UNIQUE INDEX ledger_accounts_system_kind ON ledger_accounts(owner_type, kind) WHERE owner_id IS NULL;
CREATE SEQUENCE ledger_account_seq START 1001;

CREATE TABLE journal_entries (
  id              uuid PRIMARY KEY,
  seq             bigserial NOT NULL UNIQUE,
  idempotency_key text NOT NULL UNIQUE,
  request_hash    text NOT NULL,
  type            text NOT NULL CHECK (type IN ('MINT','TRANSFER','CASH_DEPOSIT','CASH_WITHDRAW','SAVINGS_DEPOSIT','SAVINGS_WITHDRAW','STARTER_GRANT','INTEREST','TAX','GRANT','CHARGE','ADJUSTMENT')),
  reason          text NOT NULL CHECK (length(reason) BETWEEN 2 AND 200),   -- jogcím
  actor_user_id   uuid REFERENCES users(id),
  actor_character_id uuid REFERENCES characters(id),
  metadata        jsonb NOT NULL DEFAULT '{}',
  prev_hash       text NOT NULL,
  hash            text NOT NULL UNIQUE,
  created_at      timestamptz NOT NULL
);
CREATE INDEX ON journal_entries(created_at);

CREATE TABLE postings (
  id            bigserial PRIMARY KEY,
  entry_id      uuid NOT NULL REFERENCES journal_entries(id),
  account_id    uuid NOT NULL REFERENCES ledger_accounts(id),
  amount        bigint NOT NULL CHECK (amount <> 0),   -- + jóváírás a számlán, − terhelés
  balance_after bigint NOT NULL
);
CREATE INDEX ON postings(account_id, id DESC);
CREATE INDEX ON postings(entry_id);

-- A főkönyv csak bővíthető: módosítás és törlés tilos.
CREATE OR REPLACE FUNCTION ledger_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'A főkönyv bejegyzései nem módosíthatók és nem törölhetők (%).', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$ LANGUAGE plpgsql;
CREATE TRIGGER journal_no_update BEFORE UPDATE OR DELETE ON journal_entries FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE TRIGGER postings_no_update BEFORE UPDATE OR DELETE ON postings FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE TRIGGER journal_no_truncate BEFORE TRUNCATE ON journal_entries EXECUTE FUNCTION ledger_append_only();
CREATE TRIGGER postings_no_truncate BEFORE TRUNCATE ON postings EXECUTE FUNCTION ledger_append_only();

-- Minden könyvelési tétel egyenlege nulla legyen (tranzakció végén ellenőrizve).
CREATE OR REPLACE FUNCTION ledger_entry_balanced() RETURNS trigger AS $$
DECLARE s bigint; n int;
BEGIN
  SELECT COALESCE(SUM(amount),0), COUNT(*) INTO s, n FROM postings WHERE entry_id = NEW.entry_id;
  IF s <> 0 OR n < 2 THEN
    RAISE EXCEPTION 'Kiegyensúlyozatlan könyvelési tétel % (összeg: %, sorok: %)', NEW.entry_id, s, n USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER postings_balanced AFTER INSERT ON postings DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ledger_entry_balanced();

-- Pénzforgalmi pillanatképek (inflációkövetés)
CREATE TABLE economy_snapshots (
  day             date PRIMARY KEY,
  money_supply    bigint NOT NULL,
  circulation     bigint NOT NULL,
  treasury        bigint NOT NULL,
  tx_count        bigint NOT NULL,
  tx_volume       bigint NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Rendszerszámlák
INSERT INTO ledger_accounts (number, owner_type, kind, name, allow_negative) VALUES
  ('NFT-0000-0000-0001','SYSTEM','ISSUANCE','Nemesis Központi Bank – pénzkibocsátás', true),
  ('NFT-0000-0000-0002','STATE','TREASURY','Magyar Államkincstár', false),
  ('NFT-0000-0000-0003','STATE','TAX_REVENUE','NAV – adóbevételek', false);

-- ===================== AUDIT =====================
CREATE TABLE audit_log (
  id            bigserial PRIMARY KEY,
  actor_user_id uuid REFERENCES users(id),
  action        text NOT NULL,
  target_type   text,
  target_id     text,
  data          jsonb NOT NULL DEFAULT '{}',
  ip            text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON audit_log(created_at);
CREATE TRIGGER audit_no_update BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
