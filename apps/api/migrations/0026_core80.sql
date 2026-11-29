-- CORE 8.0 – LAW ENFORCEMENT. A meglévő 4.0-s MDT-re (police_cases, evidence, warrants, bolos, arrests, statements, case_participants),
-- a diszpécserre (dispatch_units / dispatch_calls / dispatch_assignments), az intézményi rangokra, a szolgálati időre (duty_sessions),
-- a járművekre, okmányokra, jogosítványokra (character_licenses, license_points), a bírságokra és a 7.x bizonyítékrendszerre épül.
-- Párhuzamos rendőrségi, karakter- vagy járműnyilvántartás NINCS. Minden mechanika fiktív videojáték-mechanika.

-- ========== 1. Szervezet és karrier ==========
CREATE TABLE police_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('KAPITANYSAG','JAROR','KOZLEKEDES','BUNUGYI','NYOMOZO','KULONLEGES','BELSO_ELLENORZES','AKADEMIA')),
  parent_id uuid REFERENCES police_units(id),
  institution_id uuid NOT NULL REFERENCES institutions(id),
  district text,
  permissions text[] NOT NULL DEFAULT '{}',          -- szolgálatban, beosztással együtt aktiválódó egységjogok
  max_members int CHECK (max_members IS NULL OR max_members > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE police_assignments (
  id bigserial PRIMARY KEY,
  unit_id uuid NOT NULL REFERENCES police_units(id),
  character_id uuid NOT NULL REFERENCES characters(id),
  position text NOT NULL,
  is_commander boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ENDED')),
  assigned_by_character_id uuid REFERENCES characters(id),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE UNIQUE INDEX police_assignments_active_uq ON police_assignments (unit_id, character_id) WHERE status = 'ACTIVE';
CREATE INDEX police_assignments_char_idx ON police_assignments (character_id) WHERE status = 'ACTIVE';

CREATE TABLE police_trainings (
  code text PRIMARY KEY,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('ALAP','KOZLEKEDES','NYOMOZAS','KULONLEGES','VEZETES','DISZPECSER','JARMU')),
  unit_kind text,
  min_rank_level int NOT NULL DEFAULT 1,
  questions int NOT NULL DEFAULT 5 CHECK (questions BETWEEN 1 AND 20),
  pass_pct int NOT NULL DEFAULT 80 CHECK (pass_pct BETWEEN 1 AND 100),
  validity_days int CHECK (validity_days IS NULL OR validity_days > 0),
  description text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE police_training_records (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  character_id uuid NOT NULL REFERENCES characters(id),
  training_code text NOT NULL REFERENCES police_trainings(code),
  status text NOT NULL DEFAULT 'ENROLLED' CHECK (status IN ('ENROLLED','EXAM','PASSED','FAILED','REVOKED')),
  exam_seed text,
  score int,
  attempt int NOT NULL DEFAULT 1,
  instructor_character_id uuid REFERENCES characters(id),
  passed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX police_training_records_char_idx ON police_training_records (character_id, training_code);
CREATE TABLE police_rank_requirements (
  rank_code text PRIMARY KEY,
  required_trainings text[] NOT NULL DEFAULT '{}',
  min_days_in_rank int NOT NULL DEFAULT 0,
  min_avg_review numeric(3,2) NOT NULL DEFAULT 0
);
CREATE TABLE police_promotions (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  character_id uuid NOT NULL REFERENCES characters(id),
  from_rank text NOT NULL,
  to_rank text NOT NULL,
  requested_by_character_id uuid NOT NULL REFERENCES characters(id),
  decided_by_character_id uuid REFERENCES characters(id),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  reason text NOT NULL,
  decision_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE UNIQUE INDEX police_promotions_pending_uq ON police_promotions (character_id) WHERE status = 'PENDING';
CREATE TABLE police_reviews (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  character_id uuid NOT NULL REFERENCES characters(id),
  reviewer_character_id uuid NOT NULL REFERENCES characters(id),
  period text NOT NULL,
  score int NOT NULL CHECK (score BETWEEN 1 AND 5),
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (character_id, reviewer_character_id, period)
);
CREATE TABLE police_discipline (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  character_id uuid NOT NULL REFERENCES characters(id),
  kind text NOT NULL CHECK (kind IN ('SZABALYSERTES','HATALOMMAL_VISSZAELES','ADATVISSZAELES','SZOLGALATI_MULASZTAS','EGYEB')),
  sanction text NOT NULL CHECK (sanction IN ('FIGYELMEZTETES','RASZTALAS','FELFUGGESZTES','LEFOKOZAS_JAVASLAT')),
  description text NOT NULL,
  suspended_until timestamptz,
  ia_case_id bigint,
  created_by_character_id uuid NOT NULL REFERENCES characters(id),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ANNULLED')),
  annul_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX police_discipline_char_idx ON police_discipline (character_id, status);

-- ========== 2. Eszközkatalógus és szolgálati felszerelés ==========
CREATE TABLE police_assets (
  code text PRIMARY KEY,                         -- belső NEMESIS azonosító (NMS-RND-…)
  name_hu text NOT NULL,
  category text NOT NULL CHECK (category IN ('JAROR_AUTO','TEREPJARO','MOTOR','KULONLEGES_JARMU','RENDSZAM','EGYENRUHA','MELLENY','RADIO','BILINCS',
    'BIZONYITEK_KESZLET','FELIRAT','EPULET','FOGDA','AKADEMIA','KULONLEGES_FELSZERELES','KAMERA')),
  checkout boolean NOT NULL DEFAULT false,       -- szolgálatra kivehető-e
  required_perm text,
  required_training text REFERENCES police_trainings(code),
  required_unit_kind text,
  license_status text NOT NULL CHECK (license_status IN ('SAJAT_TERVEZES','LICENCELENDO','NINCS_ELKESZITVE')),
  integration_status text NOT NULL CHECK (integration_status IN ('NINCS_INTEGRALVA','CSAK_ADATMODELL','MOCK_ADAPTER','HITELES_ADAPTER')),
  stock int CHECK (stock IS NULL OR stock >= 0),
  notes text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE police_equipment_checkouts (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  asset_code text NOT NULL REFERENCES police_assets(code),
  character_id uuid NOT NULL REFERENCES characters(id),
  duty_session_id bigint NOT NULL,
  vehicle_id uuid REFERENCES vehicles(id),
  checked_out_at timestamptz NOT NULL DEFAULT now(),
  returned_at timestamptz,
  return_reason text
);
CREATE UNIQUE INDEX police_checkouts_open_uq ON police_equipment_checkouts (character_id, asset_code) WHERE returned_at IS NULL;
CREATE UNIQUE INDEX police_checkouts_vehicle_uq ON police_equipment_checkouts (vehicle_id) WHERE returned_at IS NULL AND vehicle_id IS NOT NULL;

-- ========== 3. Járőr, diszpécser, rádió (a meglévő dispatch_units bővítése) ==========
ALTER TABLE dispatch_units ADD COLUMN unit_kind text, ADD COLUMN area text, ADD COLUMN police_unit_id uuid REFERENCES police_units(id),
  ADD COLUMN leader_character_id uuid REFERENCES characters(id), ADD COLUMN disbanded_at timestamptz, ADD COLUMN status_changed_at timestamptz;
ALTER TABLE dispatch_units DROP CONSTRAINT dispatch_units_status_check;
ALTER TABLE dispatch_units ADD CONSTRAINT dispatch_units_status_check CHECK (status IN ('AVAILABLE','ASSIGNED','EN_ROUTE','ON_SCENE','OFFLINE','BUSY','BREAK','TRANSPORT'));
CREATE UNIQUE INDEX dispatch_units_active_callsign_uq ON dispatch_units (institution_id, callsign) WHERE disbanded_at IS NULL AND status <> 'OFFLINE';
CREATE TABLE dispatch_unit_members (
  id bigserial PRIMARY KEY,
  unit_id uuid NOT NULL REFERENCES dispatch_units(id),
  character_id uuid NOT NULL REFERENCES characters(id),
  duty_session_id bigint NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz
);
CREATE UNIQUE INDEX dispatch_unit_members_open_uq ON dispatch_unit_members (character_id) WHERE left_at IS NULL;
CREATE TABLE dispatch_unit_status_log (id bigserial PRIMARY KEY, unit_id uuid NOT NULL REFERENCES dispatch_units(id), status text NOT NULL, actor_character_id uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE dispatch_backup_requests (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  call_id uuid REFERENCES dispatch_calls(id),
  unit_id uuid NOT NULL REFERENCES dispatch_units(id),
  requested_by_character_id uuid NOT NULL REFERENCES characters(id),
  priority int NOT NULL CHECK (priority BETWEEN 1 AND 4),
  kind text NOT NULL CHECK (kind IN ('JAROR','KOZLEKEDES','KULONLEGES','MENTO','SURGOS')),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ANSWERED','CANCELLED')),
  answered_by_unit_id uuid REFERENCES dispatch_units(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz
);
CREATE TABLE police_shift_reports (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  duty_session_id bigint NOT NULL,
  character_id uuid NOT NULL REFERENCES characters(id),
  unit_id uuid REFERENCES dispatch_units(id),
  text text NOT NULL,
  stats jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (duty_session_id, character_id)
);
CREATE TABLE police_alert_rules (
  category text PRIMARY KEY,                    -- bűncselekmény-kategória (crime_defs.category) vagy '*'
  enabled boolean NOT NULL DEFAULT true,
  priority int NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 4),
  extra_delay_s int NOT NULL DEFAULT 0 CHECK (extra_delay_s BETWEEN 0 AND 3600),
  detail_level text NOT NULL DEFAULT 'HELYSZIN_ES_TIPUS' CHECK (detail_level IN ('HELYSZIN','HELYSZIN_ES_TIPUS')),
  notify_unit_kinds text[] NOT NULL DEFAULT '{JAROR}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- szolgálati rádiócsatorna: csak szolgálatban (és opcionálisan adott egységtípusban) érhető el
ALTER TABLE chat_channels ADD COLUMN required_duty boolean NOT NULL DEFAULT false, ADD COLUMN required_unit_kinds text[];
ALTER TABLE dispatch_calls DROP CONSTRAINT dispatch_calls_source_check;
ALTER TABLE dispatch_calls ADD CONSTRAINT dispatch_calls_source_check CHECK (source IN ('CITIZEN','SIMULATION','GAME_BRIDGE','OFFICER','CRIME_ENGINE','TRAFFIC','CAMERA'));

-- ========== 4. Közlekedésrendészet ==========
CREATE TABLE traffic_stops (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  officer_character_id uuid NOT NULL REFERENCES characters(id),
  unit_id uuid REFERENCES dispatch_units(id),
  subject_character_id uuid NOT NULL REFERENCES characters(id),
  vehicle_id uuid REFERENCES vehicles(id),
  reason text NOT NULL,
  legal_basis text NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')),
  checks jsonb NOT NULL DEFAULT '{}',
  outcome text,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE UNIQUE INDEX traffic_stops_open_subject_uq ON traffic_stops (subject_character_id) WHERE status = 'OPEN';
CREATE TABLE traffic_cameras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  kind text NOT NULL CHECK (kind IN ('FIX','MOBIL')),
  name text NOT NULL,
  location_id uuid REFERENCES map_locations(id),
  x double precision, y double precision,
  speed_limit int NOT NULL CHECK (speed_limit BETWEEN 10 AND 250),
  active boolean NOT NULL DEFAULT true,
  deployed_by_character_id uuid REFERENCES characters(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE traffic_speed_events (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  external_event_id text NOT NULL,
  camera_id uuid NOT NULL REFERENCES traffic_cameras(id),
  plate text NOT NULL,
  vehicle_id uuid REFERENCES vehicles(id),
  speed int NOT NULL, speed_limit int NOT NULL,
  source text NOT NULL CHECK (source IN ('MOCK_ADAPTER','GAME_BRIDGE')),
  status text NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','FINED','DISMISSED','NO_VEHICLE')),
  fine_id uuid,
  processed_by_character_id uuid REFERENCES characters(id),
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (external_event_id)
);
CREATE TABLE anpr_events (
  id bigserial PRIMARY KEY,
  external_event_id text UNIQUE NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('KAMERA','EGYSEG')),
  traffic_camera_id uuid REFERENCES traffic_cameras(id),
  cctv_camera_id uuid,
  unit_id uuid REFERENCES dispatch_units(id),
  plate text NOT NULL,
  vehicle_id uuid REFERENCES vehicles(id),
  hit boolean NOT NULL DEFAULT false,
  hit_reason text,
  source text NOT NULL CHECK (source IN ('MOCK_ADAPTER','GAME_BRIDGE')),
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX anpr_events_plate_idx ON anpr_events (plate, occurred_at DESC);
ALTER TABLE character_licenses ADD COLUMN suspended_until timestamptz, ADD COLUMN suspension_reason text;
CREATE TABLE accident_reports (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  officer_character_id uuid NOT NULL REFERENCES characters(id),
  case_id uuid REFERENCES police_cases(id),
  location text NOT NULL,
  x double precision, y double precision,
  description text NOT NULL,
  involved jsonb NOT NULL DEFAULT '[]',
  injuries boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE vehicle_impounds (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  officer_character_id uuid NOT NULL REFERENCES characters(id),
  reason text NOT NULL,
  legal_basis text NOT NULL,
  lot_location_id uuid REFERENCES map_locations(id),
  tow_requested boolean NOT NULL DEFAULT false,
  tow_call_id uuid,
  case_id uuid REFERENCES police_cases(id),
  hold_until timestamptz,
  fee bigint NOT NULL CHECK (fee >= 0),
  status text NOT NULL DEFAULT 'IMPOUNDED' CHECK (status IN ('IMPOUNDED','RELEASED')),
  prev_vehicle_status text NOT NULL,
  released_to_character_id uuid REFERENCES characters(id),
  release_entry_id uuid,
  released_by_character_id uuid REFERENCES characters(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);
CREATE UNIQUE INDEX vehicle_impounds_active_uq ON vehicle_impounds (vehicle_id) WHERE status = 'IMPOUNDED';

-- ========== 5. Rendőri intézkedés (állapotgép) ==========
CREATE TABLE police_actions (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  subject_character_id uuid NOT NULL REFERENCES characters(id),
  officer_character_id uuid NOT NULL REFERENCES characters(id),
  institution_id uuid NOT NULL REFERENCES institutions(id),
  unit_id uuid REFERENCES dispatch_units(id),
  legal_basis_kind text NOT NULL CHECK (legal_basis_kind IN ('TORVENY','ELFOGATOPARANCS','TETTENERES','KOZLEKEDESI','IGAZOLTATAS')),
  legal_basis text NOT NULL,
  warrant_id uuid,
  case_id uuid REFERENCES police_cases(id),
  arrest_id uuid,
  state text NOT NULL DEFAULT 'NYITOTT' CHECK (state IN ('NYITOTT','IGAZOLTATVA','ELFOGVA','BILINCSBEN','MOTOZVA','ELOALLITVA','ORIZETBEN','KIHALLGATVA',
    'SZABADON_ENGEDVE','BIROSAGNAK_ATADVA','BV_BE_SZALLITVA','LEZARVA')),
  cuffed boolean NOT NULL DEFAULT false,
  custody_started_at timestamptz,
  custody_until timestamptz,
  lawyer_requested_at timestamptz,
  lawyer_character_id uuid REFERENCES characters(id),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE UNIQUE INDEX police_actions_open_subject_uq ON police_actions (subject_character_id) WHERE closed_at IS NULL;
CREATE TABLE police_action_events (
  id bigserial PRIMARY KEY,
  action_id bigint NOT NULL REFERENCES police_actions(id),
  from_state text, to_state text NOT NULL,
  actor_character_id uuid REFERENCES characters(id),
  reason text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}',
  physical_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER police_action_events_no_change BEFORE UPDATE OR DELETE ON police_action_events FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE TABLE police_seizures (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  action_id bigint REFERENCES police_actions(id),
  stop_id bigint REFERENCES traffic_stops(id),
  item_instance_id uuid NOT NULL,
  item_code text NOT NULL,
  quantity int NOT NULL CHECK (quantity > 0),
  from_container_id uuid NOT NULL,
  evidence_container_id uuid NOT NULL,
  evidence_id uuid,
  officer_character_id uuid NOT NULL REFERENCES characters(id),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'LEFOGLALVA' CHECK (status IN ('LEFOGLALVA','VISSZAADVA','ELKOBOZVA')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX police_seizures_instance_active_uq ON police_seizures (item_instance_id) WHERE status = 'LEFOGLALVA';
CREATE TABLE police_interrogations (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  action_id bigint NOT NULL REFERENCES police_actions(id),
  case_id uuid REFERENCES police_cases(id),
  officer_character_id uuid NOT NULL REFERENCES characters(id),
  lawyer_present boolean NOT NULL DEFAULT false,
  waived_lawyer boolean NOT NULL DEFAULT false,
  statement_id uuid,
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ========== 6. Nyomozás ==========
CREATE TABLE case_assignments (
  id bigserial PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES police_cases(id),
  character_id uuid NOT NULL REFERENCES characters(id),
  role text NOT NULL CHECK (role IN ('VEZETO_NYOMOZO','NYOMOZO','HELYSZINELO','ELEMZO')),
  assigned_by_character_id uuid NOT NULL REFERENCES characters(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE UNIQUE INDEX case_assignments_active_uq ON case_assignments (case_id, character_id) WHERE ended_at IS NULL;
ALTER TABLE police_cases ADD COLUMN closure_reason text, ADD COLUMN closed_at timestamptz, ADD COLUMN court_case_ref text, ADD COLUMN forwarded_at timestamptz;
-- fiktív biometrikus azonosítók: játékon belül generált véletlen kódok, valós adat nem
CREATE TABLE character_bio_ids (
  character_id uuid PRIMARY KEY REFERENCES characters(id),
  fingerprint_id text UNIQUE NOT NULL,
  dna_id text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- a rendőrségi nyilvántartásba SZABÁLYOSAN (előállításkor) felvett minták – csak ezekkel lehet egyezést keresni
CREATE TABLE police_bio_records (
  id bigserial PRIMARY KEY,
  character_id uuid NOT NULL REFERENCES characters(id),
  kind text NOT NULL CHECK (kind IN ('UJJLENYOMAT','DNS')),
  action_id bigint NOT NULL REFERENCES police_actions(id),
  recorded_by_character_id uuid NOT NULL REFERENCES characters(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (character_id, kind)
);
CREATE TABLE case_timeline (
  id bigserial PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES police_cases(id),
  kind text NOT NULL,
  text text NOT NULL,
  ref text,
  actor_character_id uuid REFERENCES characters(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX case_timeline_case_idx ON case_timeline (case_id, id);
CREATE TRIGGER case_timeline_no_change BEFORE UPDATE OR DELETE ON case_timeline FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
CREATE TABLE evidence_photos (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  case_id uuid NOT NULL REFERENCES police_cases(id),
  evidence_id uuid,
  upload_ref text NOT NULL,                       -- a Connectbe feltöltött, víruskereséssel ellenőrzött játékbeli kép azonosítója
  caption text NOT NULL,
  taken_by_character_id uuid NOT NULL REFERENCES characters(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- 4.0-s esetbizonyíték: módosítás / törlés nem történhet észrevétlenül – minden változás hash-láncolt naplóba, törlés tiltva
CREATE TABLE evidence_audit (
  id bigserial PRIMARY KEY,
  evidence_id uuid NOT NULL,
  op text NOT NULL,
  old_row jsonb, new_row jsonb,
  db_user text NOT NULL DEFAULT current_user,
  prev_hash text NOT NULL,
  hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE OR REPLACE FUNCTION evidence_audit_fn() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prev text; h text; o jsonb; n jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'EVIDENCE_IMMUTABLE: bizonyíték nem törölhető (állapotváltás: DESTROYED / RETURNED)'; END IF;
  PERFORM pg_advisory_xact_lock(727080);
  SELECT hash INTO prev FROM evidence_audit ORDER BY id DESC LIMIT 1; prev := coalesce(prev, 'GENESIS');
  o := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END; n := to_jsonb(NEW);
  h := encode(sha256(convert_to(prev || '|' || NEW.id::text || '|' || TG_OP || '|' || coalesce(o::text, '') || '|' || n::text, 'UTF8')), 'hex');
  INSERT INTO evidence_audit(evidence_id, op, old_row, new_row, prev_hash, hash) VALUES (NEW.id, TG_OP, o, n, prev, h);
  RETURN NEW;
END $$;
CREATE TRIGGER evidence_audit_trg BEFORE INSERT OR UPDATE OR DELETE ON evidence FOR EACH ROW EXECUTE FUNCTION evidence_audit_fn();
CREATE TRIGGER evidence_audit_no_change BEFORE UPDATE OR DELETE ON evidence_audit FOR EACH ROW EXECUTE FUNCTION ledger_append_only();
-- a 7.0-s nyom (crime_evidence) sem törölhető
CREATE OR REPLACE FUNCTION crime_evidence_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'EVIDENCE_IMMUTABLE: nyom nem törölhető'; END $$;
CREATE TRIGGER crime_evidence_no_delete_trg BEFORE DELETE ON crime_evidence FOR EACH ROW EXECUTE FUNCTION crime_evidence_no_delete();

-- ========== 7. Kamerák (virtuális megfigyelés – csak játékbeli eseménymetaadat, valós kép / megfigyelés NINCS) ==========
CREATE TABLE cctv_cameras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('TERFIGYELO','RENDSZAMOLVASO')),
  location_id uuid REFERENCES map_locations(id),
  x double precision, y double precision,
  district text,
  retention_days int NOT NULL DEFAULT 7 CHECK (retention_days BETWEEN 1 AND 365),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE camera_recordings (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  external_event_id text UNIQUE,
  source_kind text NOT NULL CHECK (source_kind IN ('TERFIGYELO','TESTKAMERA','AUTOKAMERA','RENDSZAMOLVASO')),
  cctv_camera_id uuid REFERENCES cctv_cameras(id),
  unit_id uuid REFERENCES dispatch_units(id),
  officer_character_id uuid REFERENCES characters(id),
  event_kind text NOT NULL,
  occurred_at timestamptz NOT NULL,
  meta jsonb NOT NULL DEFAULT '{}',
  source text NOT NULL CHECK (source IN ('MOCK_ADAPTER','GAME_BRIDGE','WEB')),
  retain_until timestamptz NOT NULL,
  case_id uuid REFERENCES police_cases(id),
  evidence_id uuid,
  purged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX camera_recordings_retain_idx ON camera_recordings (retain_until) WHERE purged_at IS NULL AND evidence_id IS NULL;
CREATE TABLE camera_access_log (id bigserial PRIMARY KEY, character_id uuid NOT NULL, recording_id bigint, camera_id uuid, action text NOT NULL, reason text, created_at timestamptz NOT NULL DEFAULT now());

-- ========== 8. Különleges egység (TEK jellegű, fiktív RP) ==========
CREATE TABLE special_incidents (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  kind text NOT NULL CHECK (kind IN ('TUSZHELYZET','BARRIKAD','MAGAS_KOCKAZATU_ELFOGAS','KULONLEGES_BIZTOSITAS')),
  call_id uuid REFERENCES dispatch_calls(id),
  case_id uuid REFERENCES police_cases(id),
  commander_character_id uuid NOT NULL REFERENCES characters(id),
  phase text NOT NULL DEFAULT 'RIASZTAS' CHECK (phase IN ('RIASZTAS','KORULZARAS','TARGYALAS','MEGOLDAS','LEZARVA')),
  units uuid[] NOT NULL DEFAULT '{}',
  title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE TABLE special_incident_log (
  id bigserial PRIMARY KEY,
  incident_id bigint NOT NULL REFERENCES special_incidents(id),
  kind text NOT NULL CHECK (kind IN ('FAZIS','TARGYALAS','PARANCS','MEGJEGYZES','JELENTES')),
  text text NOT NULL,
  actor_character_id uuid NOT NULL REFERENCES characters(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER special_incident_log_no_change BEFORE UPDATE OR DELETE ON special_incident_log FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

-- ========== 9. Belső ellenőrzés ==========
CREATE TABLE ia_cases (
  id bigserial PRIMARY KEY,
  public_id text UNIQUE NOT NULL,
  officer_character_id uuid NOT NULL REFERENCES characters(id),
  complainant_character_id uuid REFERENCES characters(id),
  source text NOT NULL CHECK (source IN ('PANASZ','AUTOMATIKUS','VEZETOI','TULAJDONOSI_JELZES')),
  description text NOT NULL,
  status text NOT NULL DEFAULT 'BEJELENTVE' CHECK (status IN ('BEJELENTVE','VIZSGALAT','MEGALAPOZOTT','ALAPTALAN','LEZARVA')),
  investigator_character_id uuid REFERENCES characters(id),
  finding text,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE TABLE ia_case_log (id bigserial PRIMARY KEY, ia_case_id bigint NOT NULL REFERENCES ia_cases(id), kind text NOT NULL, text text NOT NULL, actor_character_id uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE TRIGGER ia_case_log_no_change BEFORE UPDATE OR DELETE ON ia_case_log FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

-- ========== 10. kiterjesztett CHECK-ek ==========
ALTER TABLE item_events DROP CONSTRAINT item_events_kind_check;
ALTER TABLE item_events ADD CONSTRAINT item_events_kind_check CHECK (kind IN ('SHOP_PURCHASE','MOVE','GIVE','MARKET_SALE','ADMIN_GRANT','ADMIN_REMOVE','CONSUME','COOK_IN','COOK_OUT','PLACE','UNPLACE',
  'EQUIP','UNEQUIP','SIM_ISSUE','MODULE_GIVE','MODULE_TAKE','PICKUP','SPOIL','LOOT','CONFISCATE','BM_PURCHASE','BM_SALE','LAB_IN','LAB_OUT','GROUP_IN','GROUP_OUT','CRIME_USE',
  'PRISON_STORE','PRISON_RETURN','PRISON_SHOP','POLICE_SEIZE','POLICE_RETURN'));
-- azonosító-szekvenciák (a forró számlálótábla helyett)
DO $$ DECLARE p text; BEGIN
  FOREACH p IN ARRAY ARRAY['rkp','elo','ert','rfe','fsz','ero','szj','igz','seb','bal','lef','int','lfg','kih','fot','fel','tek','bel','hjl'] LOOP
    EXECUTE format('CREATE SEQUENCE IF NOT EXISTS life_seq_%s', p);
  END LOOP; END $$;
