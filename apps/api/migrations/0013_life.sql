-- CORE ENGINE 6.0 – NEMESIS LIFE
-- A meglévő karakter-, inventory-, bolt-, főkönyv-, ingatlan-, okmány- és egészségügyi rendszerre épül.
-- Nincs párhuzamos karakter- vagy gazdasági rendszer: minden tárgy item_catalog/item_instances, minden pénzmozgás a főkönyvön.
-- Visszafelé kompatibilis: csak új táblák, új oszlopok alapértékkel és bővített CHECK-listák.

-- =====================================================================
-- 0. Meglévő korlátok bővítése
-- =====================================================================
ALTER TABLE containers DROP CONSTRAINT IF EXISTS containers_kind_check;
ALTER TABLE containers ADD CONSTRAINT containers_kind_check CHECK (kind IN ('CHARACTER','PROPERTY','VEHICLE','FURNITURE'));
ALTER TABLE item_events DROP CONSTRAINT IF EXISTS item_events_kind_check;
ALTER TABLE item_events ADD CONSTRAINT item_events_kind_check CHECK (kind IN ('SHOP_PURCHASE','MOVE','GIVE','MARKET_SALE','ADMIN_GRANT','ADMIN_REMOVE','CONSUME',
  'COOK_IN','COOK_OUT','PLACE','UNPLACE','EQUIP','UNEQUIP','SIM_ISSUE','MODULE_GIVE','MODULE_TAKE','PICKUP','SPOIL'));
ALTER TABLE character_licenses DROP CONSTRAINT IF EXISTS character_licenses_type_check;
ALTER TABLE character_licenses ADD CONSTRAINT character_licenses_type_check CHECK (type IN ('SZEMELYI','JOGOSITVANY_A','JOGOSITVANY_B','JOGOSITVANY_C','FEGYVER','PILOTA','HAJO','VALLALKOZOI','VADASZ','HORGASZ',
  'GEPKEZELO','TARGONCA','MENTOS_KEPESITES','ORVOSI_ENGEDELY','RENDOR_VIZSGA','AUTOSZERELO_KEPESITES','VENDEGLATO','SZAKACS'));
ALTER TABLE ownership_history DROP CONSTRAINT IF EXISTS ownership_history_kind_check;
ALTER TABLE ownership_history ADD CONSTRAINT ownership_history_kind_check CHECK (kind IN ('STATE_PURCHASE','MARKET_SALE','GIFT','ADMIN','REGISTRY_TRANSFER','ENFORCEMENT','INHERITANCE','CO_OWNERSHIP'));
ALTER TABLE properties ADD COLUMN IF NOT EXISTS condition_pct int NOT NULL DEFAULT 100 CHECK (condition_pct BETWEEN 0 AND 100);

-- =====================================================================
-- 1. NEMESIS GAMEPLAY MODULE SDK – modul-nyilvántartás
-- =====================================================================
CREATE TABLE sdk_modules (
  id            text PRIMARY KEY CHECK (id ~ '^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$'),
  name          text NOT NULL,
  version       text NOT NULL CHECK (version ~ '^\d+\.\d+\.\d+(-[a-z0-9.]+)?$'),
  dependencies  jsonb NOT NULL DEFAULT '{}',
  config_schema jsonb NOT NULL DEFAULT '{}',
  config        jsonb NOT NULL DEFAULT '{}',
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISABLED','PLANNED')),
  builtin       boolean NOT NULL DEFAULT true,
  registered_at timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sdk_module_history (
  id bigserial PRIMARY KEY, module_id text NOT NULL REFERENCES sdk_modules(id), change text NOT NULL, old_value jsonb, new_value jsonb,
  reason text NOT NULL, actor_user_id uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sdk_events (
  id bigserial PRIMARY KEY, module_id text NOT NULL, type text NOT NULL, character_id uuid, payload jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON sdk_events(type, created_at);

-- =====================================================================
-- 2. CHARACTER LIFE ENGINE – életállapotok
-- =====================================================================
-- Skálák: 0–100. hunger/thirst/energy/hygiene/stamina: 100 = teljesen rendben; fatigue/stress: 0 = rendben.
CREATE TABLE character_vitals (
  character_id uuid PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  health     numeric(5,2) NOT NULL DEFAULT 100 CHECK (health BETWEEN 0 AND 100),
  hunger     numeric(5,2) NOT NULL DEFAULT 80  CHECK (hunger BETWEEN 0 AND 100),
  thirst     numeric(5,2) NOT NULL DEFAULT 80  CHECK (thirst BETWEEN 0 AND 100),
  energy     numeric(5,2) NOT NULL DEFAULT 90  CHECK (energy BETWEEN 0 AND 100),
  fatigue    numeric(5,2) NOT NULL DEFAULT 10  CHECK (fatigue BETWEEN 0 AND 100),
  hygiene    numeric(5,2) NOT NULL DEFAULT 90  CHECK (hygiene BETWEEN 0 AND 100),
  stress     numeric(5,2) NOT NULL DEFAULT 10  CHECK (stress BETWEEN 0 AND 100),
  stamina    numeric(5,2) NOT NULL DEFAULT 100 CHECK (stamina BETWEEN 0 AND 100),
  body_temp  numeric(4,1) NOT NULL DEFAULT 36.6 CHECK (body_temp BETWEEN 25 AND 43),
  bac        numeric(4,2) NOT NULL DEFAULT 0 CHECK (bac BETWEEN 0 AND 6),   -- virtuális véralkoholszint (ezrelék)
  life_state text NOT NULL DEFAULT 'ALIVE' CHECK (life_state IN ('ALIVE','UNCONSCIOUS','DOWNED','DEAD','PERMADEAD')),
  downed_at  timestamptz,
  last_calc_at timestamptz NOT NULL DEFAULT now(),
  version    int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE vitals_events (
  id bigserial PRIMARY KEY,
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  source text NOT NULL,     -- DECAY / CONSUME / INTERACTION / BRIDGE / TREATMENT / ADMIN / REST / MODULE
  ref    text,              -- idempotencia: (karakter, forrás, hivatkozás) egyszer
  delta  jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX vitals_events_once ON vitals_events(character_id, source, ref) WHERE ref IS NOT NULL;
CREATE INDEX ON vitals_events(character_id, created_at DESC);

-- =====================================================================
-- 3. FOOD & DRINK ENGINE
-- =====================================================================
CREATE TABLE consumables (
  item_code   text PRIMARY KEY REFERENCES item_catalog(code),
  kind        text NOT NULL CHECK (kind IN ('FOOD','DRINK','ALCOHOL','MEDICINE','INGREDIENT')),
  kcal        int NOT NULL DEFAULT 0 CHECK (kcal >= 0),
  hunger      int NOT NULL DEFAULT 0,     -- + jóllakottság
  thirst      int NOT NULL DEFAULT 0,     -- + hidratáltság
  energy      int NOT NULL DEFAULT 0,
  stress      int NOT NULL DEFAULT 0,     -- negatív = csökkenti
  alcohol_g   numeric(5,1) NOT NULL DEFAULT 0 CHECK (alcohol_g >= 0),
  effects     jsonb NOT NULL DEFAULT '{}',    -- gyógyszer: {"stopsBleeding":true,"painRelief":20,"curesIllness":"FERTOZES"}
  spoil_hours int CHECK (spoil_hours IS NULL OR spoil_hours > 0),  -- NULL = nem romlik
  fridge_factor numeric(4,2) NOT NULL DEFAULT 3 CHECK (fridge_factor >= 1),
  edible      boolean NOT NULL DEFAULT true,   -- alapanyag (pl. liszt) nyersen nem fogyasztható
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE cooking_recipes (
  code        text PRIMARY KEY,
  name        text NOT NULL,
  output_item text NOT NULL REFERENCES item_catalog(code),
  output_qty  int NOT NULL DEFAULT 1 CHECK (output_qty > 0),
  inputs      jsonb NOT NULL,                  -- [{"item":"LISZT","qty":1}, …]
  duration_s  int NOT NULL DEFAULT 60 CHECK (duration_s >= 0),
  skill_min   int NOT NULL DEFAULT 0 CHECK (skill_min BETWEEN 0 AND 10),
  needs_kitchen boolean NOT NULL DEFAULT true,
  active      boolean NOT NULL DEFAULT true
);
CREATE TABLE consumption_log (
  id bigserial PRIMARY KEY,
  character_id uuid NOT NULL REFERENCES characters(id),
  item_code text NOT NULL REFERENCES item_catalog(code),
  instance_serial text,
  quality int, spoiled boolean NOT NULL DEFAULT false,
  idempotency_key text NOT NULL UNIQUE,
  effects jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- =====================================================================
-- 4. HEALTH 2.0 – sérülések, betegségek, munkaképtelenség, halál
-- =====================================================================
CREATE TABLE character_injuries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id   text NOT NULL UNIQUE,
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('WOUND','BLEEDING','FRACTURE','BURN','CONCUSSION','ILLNESS','POISONING')),
  body_part   text NOT NULL DEFAULT 'TORZS' CHECK (body_part IN ('FEJ','TORZS','BAL_KAR','JOBB_KAR','BAL_LAB','JOBB_LAB','BELSO')),
  severity    int NOT NULL CHECK (severity BETWEEN 1 AND 5),
  bleeding    boolean NOT NULL DEFAULT false,
  status      text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','STABILIZED','TREATED','HEALED')),
  source      text NOT NULL,                       -- BRIDGE / MOCK_ADAPTER / SPOILED_FOOD / ADMIN / …
  source_ref  text,
  medical_event_id uuid REFERENCES medical_events(id),
  treated_by_character_id uuid REFERENCES characters(id),
  rehab_sessions int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  treated_at  timestamptz,
  heals_at    timestamptz,
  healed_at   timestamptz
);
CREATE UNIQUE INDEX character_injuries_once ON character_injuries(character_id, source, source_ref) WHERE source_ref IS NOT NULL;
CREATE INDEX ON character_injuries(character_id) WHERE status <> 'HEALED';
CREATE TABLE incapacities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  reason text NOT NULL, injury_id uuid REFERENCES character_injuries(id),
  starts_at timestamptz NOT NULL DEFAULT now(), ends_at timestamptz NOT NULL,
  issued_by_character_id uuid REFERENCES characters(id), revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX ON incapacities(character_id, ends_at);
-- Karakterhalál: az RP-halál (DOWNED → kórház) automatikus és vagyonvesztés nélküli; a VÉGLEGES karakterhalál
-- külön kérelem → MÁSIK vezető jóváhagyása → végrehajtás (hagyaték). Semmi nem törlődik automatikusan.
CREATE TABLE death_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE,
  character_id uuid NOT NULL REFERENCES characters(id),
  kind text NOT NULL CHECK (kind IN ('PERMADEATH')),
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED','APPROVED','REJECTED','EXECUTED','CANCELLED')),
  reason text NOT NULL CHECK (length(reason) >= 20),
  player_consent boolean NOT NULL DEFAULT false,
  requested_by uuid NOT NULL REFERENCES users(id),
  decided_by uuid REFERENCES users(id),
  decision_note text,
  estate jsonb,
  created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz, executed_at timestamptz,
  CHECK (decided_by IS NULL OR decided_by <> requested_by)
);
CREATE UNIQUE INDEX death_records_open ON death_records(character_id) WHERE status IN ('REQUESTED','APPROVED');

-- =====================================================================
-- 5. SKILL ENGINE
-- =====================================================================
CREATE TABLE skill_defs (
  code text PRIMARY KEY, name text NOT NULL, category text NOT NULL, description text NOT NULL DEFAULT '',
  daily_xp_cap int NOT NULL DEFAULT 300 CHECK (daily_xp_cap > 0), active boolean NOT NULL DEFAULT true
);
CREATE TABLE character_skills (
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  skill_code text NOT NULL REFERENCES skill_defs(code),
  xp int NOT NULL DEFAULT 0 CHECK (xp >= 0),
  level int NOT NULL DEFAULT 0 CHECK (level BETWEEN 0 AND 10),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (character_id, skill_code)
);
CREATE TABLE skill_xp_events (
  id bigserial PRIMARY KEY,
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  skill_code text NOT NULL REFERENCES skill_defs(code),
  source text NOT NULL, ref text NOT NULL,
  base_xp int NOT NULL, granted_xp int NOT NULL CHECK (granted_xp >= 0), note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (character_id, skill_code, source, ref)
);
CREATE INDEX ON skill_xp_events(character_id, skill_code, created_at DESC);

-- =====================================================================
-- 6. EDUCATION ENGINE
-- =====================================================================
CREATE TABLE courses (
  code text PRIMARY KEY, name text NOT NULL,
  category text NOT NULL CHECK (category IN ('AUTOSISKOLA','SZAKMAI','RENDOR','MENTOS','ORVOSI','AUTOSZERELO','VALLALKOZOI','GEPKEZELO')),
  provider text NOT NULL,                         -- képzőhely megnevezése (IC)
  institution_code text,                          -- díj címzettje: intézmény (NULL = állami kincstár)
  fee bigint NOT NULL DEFAULT 0 CHECK (fee >= 0), exam_fee bigint NOT NULL DEFAULT 0 CHECK (exam_fee >= 0),
  lessons int NOT NULL DEFAULT 3 CHECK (lessons BETWEEN 1 AND 50),
  lesson_gap_min int NOT NULL DEFAULT 10 CHECK (lesson_gap_min >= 0),   -- két óra közti minimum idő (gyorsítás ellen)
  required_skills jsonb NOT NULL DEFAULT '{}', required_courses text[] NOT NULL DEFAULT '{}', required_licenses text[] NOT NULL DEFAULT '{}',
  required_education text,
  exam_questions int NOT NULL DEFAULT 5 CHECK (exam_questions BETWEEN 1 AND 50), exam_pass_pct int NOT NULL DEFAULT 80 CHECK (exam_pass_pct BETWEEN 1 AND 100),
  retry_wait_min int NOT NULL DEFAULT 60 CHECK (retry_wait_min >= 0),
  grants_license text, grants_skill_xp jsonb NOT NULL DEFAULT '{}', validity_days int,
  active boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE course_questions (
  id serial PRIMARY KEY, course_code text NOT NULL REFERENCES courses(code), question text NOT NULL, options jsonb NOT NULL, correct int NOT NULL, active boolean NOT NULL DEFAULT true
);
CREATE TABLE course_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), public_id text NOT NULL UNIQUE,
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  course_code text NOT NULL REFERENCES courses(code),
  status text NOT NULL DEFAULT 'ENROLLED' CHECK (status IN ('ENROLLED','EXAM_READY','PASSED','FAILED','CANCELLED')),
  lessons_done int NOT NULL DEFAULT 0, attempts int NOT NULL DEFAULT 0,
  fee_entry_id uuid, last_lesson_at timestamptz, last_attempt_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz
);
CREATE UNIQUE INDEX course_enrollments_open ON course_enrollments(character_id, course_code) WHERE status IN ('ENROLLED','EXAM_READY');
CREATE TABLE course_exam_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), enrollment_id uuid NOT NULL REFERENCES course_enrollments(id) ON DELETE CASCADE,
  question_ids int[] NOT NULL, answers jsonb, score_pct int, passed boolean,
  fee_entry_id uuid, started_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, submitted_at timestamptz
);
CREATE TABLE certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), public_id text NOT NULL UNIQUE,
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  course_code text NOT NULL REFERENCES courses(code), enrollment_id uuid REFERENCES course_enrollments(id),
  document_id uuid REFERENCES documents(id), score_pct int,
  status text NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID','REVOKED','EXPIRED')),
  issued_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz
);
CREATE UNIQUE INDEX certificates_valid ON certificates(character_id, course_code) WHERE status = 'VALID';

-- =====================================================================
-- 7. HOUSING 2.0 – bútorok, kulcsok, fogyasztás, karbantartás
-- =====================================================================
CREATE TABLE furniture_defs (
  item_code text PRIMARY KEY REFERENCES item_catalog(code),
  function text NOT NULL CHECK (function IN ('BED','SHOWER','KITCHEN','FRIDGE','STORAGE','WARDROBE','SAFE','LIGHT','APPLIANCE','DECOR','SEATING','TABLE')),
  capacity_g bigint NOT NULL DEFAULT 0 CHECK (capacity_g >= 0),
  power_w int NOT NULL DEFAULT 0 CHECK (power_w >= 0),       -- állandó (készenléti / működési) teljesítmény
  water_l_per_use int NOT NULL DEFAULT 0 CHECK (water_l_per_use >= 0),
  kwh_per_use numeric(6,2) NOT NULL DEFAULT 0 CHECK (kwh_per_use >= 0),
  comfort int NOT NULL DEFAULT 0 CHECK (comfort BETWEEN 0 AND 10),
  wear_per_use int NOT NULL DEFAULT 1 CHECK (wear_per_use BETWEEN 0 AND 20)
);
CREATE TABLE property_furniture (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), public_id text NOT NULL UNIQUE,
  item_instance_id uuid NOT NULL UNIQUE REFERENCES item_instances(id) ON DELETE RESTRICT,
  property_id uuid NOT NULL REFERENCES properties(id),
  owner_character_id uuid NOT NULL REFERENCES characters(id),
  room text NOT NULL DEFAULT 'Nappali',
  -- platformfüggetlen elhelyezés: helyi koordináták az ingatlan saját origójához (méter, fok); a játékbeli objektum később kapcsolható
  pos_x numeric(8,3) NOT NULL DEFAULT 0, pos_y numeric(8,3) NOT NULL DEFAULT 0, pos_z numeric(8,3) NOT NULL DEFAULT 0, rot_deg numeric(6,2) NOT NULL DEFAULT 0,
  game_object_ref text,                   -- NULL, amíg nincs ellenőrzött játékbeli objektum (nincs kitalált azonosító)
  container_id uuid REFERENCES containers(id),
  placed_at timestamptz NOT NULL DEFAULT now(), last_used_at timestamptz,
  uses int NOT NULL DEFAULT 0
);
CREATE INDEX ON property_furniture(property_id);
CREATE TABLE property_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id),
  character_id uuid NOT NULL REFERENCES characters(id),
  role text NOT NULL CHECK (role IN ('CO_OWNER','RESIDENT','GUEST')),
  can_storage boolean NOT NULL DEFAULT false, can_safe boolean NOT NULL DEFAULT false, can_furnish boolean NOT NULL DEFAULT false,
  granted_by_character_id uuid NOT NULL REFERENCES characters(id),
  expires_at timestamptz, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX property_keys_active ON property_keys(property_id, character_id) WHERE revoked_at IS NULL;
CREATE TABLE property_coowners (
  property_id uuid NOT NULL REFERENCES properties(id), character_id uuid NOT NULL REFERENCES characters(id),
  share_bps int NOT NULL CHECK (share_bps BETWEEN 1 AND 9999), since timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (property_id, character_id)
);
CREATE TABLE utility_meters (
  property_id uuid PRIMARY KEY REFERENCES properties(id),
  kwh numeric(12,3) NOT NULL DEFAULT 0, water_l numeric(14,1) NOT NULL DEFAULT 0,
  billed_kwh numeric(12,3) NOT NULL DEFAULT 0, billed_water_l numeric(14,1) NOT NULL DEFAULT 0,
  last_calc_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE maintenance_log (
  id bigserial PRIMARY KEY, property_id uuid NOT NULL REFERENCES properties(id), furniture_id uuid REFERENCES property_furniture(id),
  kind text NOT NULL CHECK (kind IN ('REPAIR','CLEAN','INSPECTION','UTILITY_BILL')), cost bigint NOT NULL DEFAULT 0, entry_id uuid,
  by_character_id uuid REFERENCES characters(id), note text, created_at timestamptz NOT NULL DEFAULT now()
);

-- =====================================================================
-- 8. CLOTHING ENGINE
-- =====================================================================
CREATE TABLE clothing_defs (
  item_code text PRIMARY KEY REFERENCES item_catalog(code),
  nemesis_code text NOT NULL UNIQUE CHECK (nemesis_code ~ '^NMS-CL-\d{5}$'),   -- belső NEMESIS azonosító
  slot text NOT NULL CHECK (slot IN ('FELSO','NADRAG','CIPO','KABAT','SAPKA','KIEGESZITO','EKSZER','EGYENRUHA','MUNKARUHA','SZEMUVEG','TASKA')),
  gender text NOT NULL DEFAULT 'U' CHECK (gender IN ('F','N','U')),
  style text NOT NULL DEFAULT 'Hétköznapi', color text NOT NULL DEFAULT 'Fekete',
  warmth int NOT NULL DEFAULT 0 CHECK (warmth BETWEEN -2 AND 5),
  uniform_institution_code text,           -- egyenruha: csak az intézmény tagja viselheti
  uniform_min_rank int,
  -- a későbbi GTA VI modellhez kötés: csak ELLENŐRZÖTT forrással tölthető ki (lásd hu_assets) – most mind NULL
  game_model_ref text, game_model_verified boolean NOT NULL DEFAULT false,
  CHECK (game_model_ref IS NULL OR game_model_verified)
);
CREATE TABLE character_outfit (
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE, slot text NOT NULL,
  item_instance_id uuid NOT NULL UNIQUE REFERENCES item_instances(id) ON DELETE CASCADE,
  equipped_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (character_id, slot)
);
CREATE TABLE outfits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  name text NOT NULL, items uuid[] NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (character_id, name)
);

-- =====================================================================
-- 9. RELATIONSHIP ENGINE (kizárólag IC – karakterek között)
-- =====================================================================
CREATE TABLE ic_relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), public_id text NOT NULL UNIQUE,
  a_character_id uuid NOT NULL REFERENCES characters(id), b_character_id uuid NOT NULL REFERENCES characters(id),
  kind text NOT NULL CHECK (kind IN ('IC_BARAT','CSALAD','PARKAPCSOLAT','HAZASTARS','LAKOTARS','VESZHELYZETI')),
  subtype text,                     -- család: testvér, szülő, gyermek, unokatestvér…
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACTIVE','ENDING','ENDED','REJECTED')),
  requested_by uuid NOT NULL REFERENCES characters(id),
  document_id uuid REFERENCES documents(id),
  end_requested_by uuid REFERENCES characters(id), end_effective_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), accepted_at timestamptz, ended_at timestamptz, end_reason text,
  CHECK (a_character_id <> b_character_id)
);
CREATE UNIQUE INDEX ic_relationships_pair ON ic_relationships(LEAST(a_character_id, b_character_id), GREATEST(a_character_id, b_character_id), kind) WHERE status IN ('PENDING','ACTIVE','ENDING');
CREATE TABLE character_wills (
  character_id uuid PRIMARY KEY REFERENCES characters(id), heirs jsonb NOT NULL, -- [{"characterId":"…","shareBps":5000}]
  note text, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE co_ownership_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL REFERENCES properties(id),
  from_character_id uuid NOT NULL REFERENCES characters(id), to_character_id uuid NOT NULL REFERENCES characters(id),
  share_bps int NOT NULL CHECK (share_bps BETWEEN 1 AND 5000), status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REJECTED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz
);

-- =====================================================================
-- 10. REPUTATION ENGINE
-- =====================================================================
CREATE TABLE reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reviewer_character_id uuid NOT NULL REFERENCES characters(id),
  subject_type text NOT NULL CHECK (subject_type IN ('CHARACTER','BUSINESS')), subject_id uuid NOT NULL,
  dimension text NOT NULL CHECK (dimension IN ('SZAKMAI','VALLALKOZOI','MUNKALTATOI','UGYFEL')),
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5), comment text,
  context_type text NOT NULL CHECK (context_type IN ('VASARLAS','MUNKAVISZONY','FUVAR','SZOLGALTATAS')), context_ref text NOT NULL,
  weight numeric(4,2) NOT NULL DEFAULT 1, flagged boolean NOT NULL DEFAULT false, flag_reason text, hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reviewer_character_id, context_type, context_ref, dimension)
);
CREATE INDEX ON reviews(subject_type, subject_id);
-- BIZALMAS bűnözői hírnév – a CORE 7.0 számára előkészítve. Nincs játékos-végpont, nincs profilban, nincs rendőrségi lekérdezésben.
-- Csak a tulajdonos olvashatja auditált módon, és belső modulok írhatják az SDK-n keresztül.
CREATE TABLE criminal_reputation (
  character_id uuid PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  score int NOT NULL DEFAULT 0, tier text NOT NULL DEFAULT 'ISMERETLEN', updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE criminal_reputation_events (
  id bigserial PRIMARY KEY, character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  module_id text NOT NULL, delta int NOT NULL, ref text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (character_id, module_id, ref)
);

-- =====================================================================
-- 11. PHONE ENGINE (IC – szigorúan elkülönítve az OOC Connecttől)
-- =====================================================================
CREATE TABLE phone_models (
  item_code text PRIMARY KEY REFERENCES item_catalog(code), name text NOT NULL,
  battery_hours numeric(5,1) NOT NULL DEFAULT 24 CHECK (battery_hours > 0),   -- online idő teljes merülésig
  charge_pct_per_min numeric(4,1) NOT NULL DEFAULT 2 CHECK (charge_pct_per_min > 0),
  features jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE phone_numbers (
  number text PRIMARY KEY CHECK (number ~ '^\+36 \d{2} \d{3} \d{4}$'),
  subscriber_character_id uuid NOT NULL REFERENCES characters(id),
  sim_id uuid, status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','TERMINATED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sim_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_instance_id uuid UNIQUE REFERENCES item_instances(id) ON DELETE SET NULL,
  number text NOT NULL REFERENCES phone_numbers(number),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','BLOCKED','REPLACED')),
  created_at timestamptz NOT NULL DEFAULT now(), blocked_at timestamptz
);
ALTER TABLE phone_numbers ADD CONSTRAINT phone_numbers_sim_fk FOREIGN KEY (sim_id) REFERENCES sim_cards(id);
CREATE TABLE phones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_instance_id uuid NOT NULL UNIQUE REFERENCES item_instances(id) ON DELETE CASCADE,
  imei text NOT NULL UNIQUE,
  sim_id uuid UNIQUE REFERENCES sim_cards(id),
  battery_pct numeric(5,2) NOT NULL DEFAULT 100 CHECK (battery_pct BETWEEN 0 AND 100),
  battery_at timestamptz NOT NULL DEFAULT now(), charging_since timestamptz,
  wallpaper text NOT NULL DEFAULT 'budapest-ej', settings jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','LOST','BROKEN')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE phone_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), phone_id uuid NOT NULL REFERENCES phones(id) ON DELETE CASCADE,
  name text NOT NULL, number text NOT NULL, favorite boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (phone_id, number)
);
CREATE TABLE phone_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), public_id text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('DIRECT','GROUP')), name text, direct_key text UNIQUE,
  created_by_number text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE phone_thread_members (
  thread_id uuid NOT NULL REFERENCES phone_threads(id) ON DELETE CASCADE, number text NOT NULL REFERENCES phone_numbers(number),
  last_read_id bigint NOT NULL DEFAULT 0, joined_at timestamptz NOT NULL DEFAULT now(), left_at timestamptz, PRIMARY KEY (thread_id, number)
);
CREATE TABLE phone_messages (
  id bigserial PRIMARY KEY, thread_id uuid NOT NULL REFERENCES phone_threads(id) ON DELETE CASCADE,
  from_number text NOT NULL REFERENCES phone_numbers(number), body text NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  client_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (from_number, client_id)
);
CREATE INDEX ON phone_messages(thread_id, id);
CREATE TABLE phone_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), from_number text NOT NULL, to_number text NOT NULL,
  status text NOT NULL CHECK (status IN ('RINGING','ANSWERED','MISSED','REJECTED','UNAVAILABLE','ENDED')),
  voice_room text, started_at timestamptz NOT NULL DEFAULT now(), answered_at timestamptz, ended_at timestamptz
);
CREATE INDEX ON phone_calls(from_number, started_at DESC); CREATE INDEX ON phone_calls(to_number, started_at DESC);
CREATE TABLE phone_notifications (
  id bigserial PRIMARY KEY, number text NOT NULL REFERENCES phone_numbers(number), kind text NOT NULL, title text NOT NULL, body text,
  created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz
);
CREATE INDEX ON phone_notifications(number, id DESC);
CREATE TABLE taxi_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), public_id text NOT NULL UNIQUE,
  character_id uuid NOT NULL REFERENCES characters(id), from_text text NOT NULL, to_text text NOT NULL, from_number text,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACCEPTED','DONE','CANCELLED')),
  driver_character_id uuid REFERENCES characters(id), created_at timestamptz NOT NULL DEFAULT now(), accepted_at timestamptz, closed_at timestamptz
);

-- =====================================================================
-- 12. INTERACTION ENGINE
-- =====================================================================
CREATE TABLE interaction_defs (
  code text PRIMARY KEY, name text NOT NULL,
  type text NOT NULL CHECK (type IN ('TARGY_HASZNALAT','TARGY_FELVETEL','TARGY_ATADAS','ETKEZES','IVAS','PIHENES','AJTO','JARMU','VASARLAS','MUNKAVEGZES','SZOLGALTATAS','KARAKTER')),
  module_id text NOT NULL REFERENCES sdk_modules(id),
  duration_ms int NOT NULL DEFAULT 0 CHECK (duration_ms BETWEEN 0 AND 3600000),
  cooldown_s int NOT NULL DEFAULT 0 CHECK (cooldown_s >= 0),
  interruptible boolean NOT NULL DEFAULT true,
  required_perm text, required_item text REFERENCES item_catalog(code),
  required_state jsonb NOT NULL DEFAULT '{}',          -- {"alive":true,"maxFatigue":95,"notIncapacitated":true}
  config jsonb NOT NULL DEFAULT '{}', active boolean NOT NULL DEFAULT true
);
CREATE TABLE interaction_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), public_id text NOT NULL UNIQUE,
  def_code text NOT NULL REFERENCES interaction_defs(code),
  character_id uuid NOT NULL REFERENCES characters(id),
  target jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'STARTED' CHECK (status IN ('STARTED','COMPLETED','CANCELLED','FAILED','EXPIRED')),
  source text NOT NULL CHECK (source IN ('WEB','MOCK_ADAPTER','GAME_BRIDGE','MODULE')),
  physical_verified boolean NOT NULL DEFAULT false,      -- játékbeli fizikai ellenőrzés (távolság, animáció) – a szimulált adapterrel SOHA nem igaz
  idempotency_key text NOT NULL UNIQUE,
  started_at timestamptz NOT NULL DEFAULT now(), completes_at timestamptz NOT NULL, finished_at timestamptz,
  result jsonb, error text
);
CREATE UNIQUE INDEX interaction_one_active ON interaction_runs(character_id) WHERE status = 'STARTED';
CREATE INDEX ON interaction_runs(character_id, def_code, finished_at DESC);

-- =====================================================================
-- 13. MAGYAR VILÁG – ESZKÖZKATALÓGUS
-- =====================================================================
CREATE TABLE hu_assets (
  id text PRIMARY KEY CHECK (id ~ '^NMS-AS-\d{6}$'),
  category text NOT NULL CHECK (category IN ('CIVIL_JARMU','RENDORAUTO','MENTOAUTO','TUZOLTOAUTO','BUSZ','TAXI','CEGES_JARMU','RENDSZAM','KOZLEKEDESI_TABLA',
    'EPULETFELIRAT','UZLETFELIRAT','REKLAMTABLA','EGYENRUHA','UTCANEV','INTEZMENYI_FELIRAT')),
  name_hu text NOT NULL,
  original_ref text,                       -- eredeti modell/objektum neve – CSAK igazolt forrással
  original_ref_source text,
  original_ref_verified boolean NOT NULL DEFAULT false,
  map_location_id uuid REFERENCES map_locations(id),
  planned_asset text,                      -- tervezett textúra / modell leírása
  license_status text NOT NULL DEFAULT 'ISMERETLEN' CHECK (license_status IN ('ISMERETLEN','SAJAT_MUNKA','LICENCELT','ENGEDELYRE_VAR','NEM_HASZNALHATO')),
  license_note text,
  dev_status text NOT NULL DEFAULT 'OTLET' CHECK (dev_status IN ('OTLET','TERVEZETT','TERVEZES_ALATT','KESZ')),
  integration_status text NOT NULL DEFAULT 'MODDING_NEM_ELERHETO' CHECK (integration_status IN ('NINCS_ELKEZDVE','MODDING_NEM_ELERHETO','PROTOTIPUS','INTEGRALVA')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid REFERENCES users(id),
  CHECK (original_ref IS NULL OR (original_ref_verified AND original_ref_source IS NOT NULL AND length(original_ref_source) >= 10)),
  CHECK (integration_status <> 'INTEGRALVA' OR original_ref_verified)
);
CREATE TABLE hu_asset_history (
  id bigserial PRIMARY KEY, asset_id text NOT NULL REFERENCES hu_assets(id), old_value jsonb, new_value jsonb NOT NULL,
  reason text NOT NULL, actor_user_id uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now()
);

-- Azonosító-sorozatok
CREATE TABLE life_counters (prefix text PRIMARY KEY, n bigint NOT NULL DEFAULT 0);
CREATE FUNCTION life_next_id(p text, pad int DEFAULT 6) RETURNS text LANGUAGE sql AS $$
  INSERT INTO life_counters(prefix, n) VALUES (p, 1) ON CONFLICT (prefix) DO UPDATE SET n = life_counters.n + 1 RETURNING p || '-' || lpad(n::text, pad, '0');
$$;
