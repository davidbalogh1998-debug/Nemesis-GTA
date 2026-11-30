-- CORE 9.0 – WORKFORCE: közös Job Engine, szakmamodulok, Business 2.0, keresletvezérelt NPC-megrendelések.
-- Nincs párhuzamos munkaügyi, vállalkozási, karakter- vagy inventory-rendszer: a meglévő employment_contracts, work_shifts,
-- payroll_runs, businesses, business_sites, stock, shipments, vehicles, properties, item_instances, dispatch_calls táblákat
-- bővíti. Minden pénzmozgás a közös főkönyvön (ledger_post), minden tárgymozgás a közös készleten / inventoryn.

-- ============ 1. JOB ENGINE ============
CREATE TABLE wf_professions (
  code text PRIMARY KEY,
  module_id text UNIQUE NOT NULL,                  -- önálló NEMESIS modulazonosító (wf.*)
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('TRANSPORT', 'TECHNICAL', 'CONSTRUCTION', 'RESOURCE', 'COMMERCIAL', 'PUBLIC')),
  job_code text NOT NULL REFERENCES job_types(code),
  required_licenses text[] NOT NULL DEFAULT '{}',  -- szakmai bizonyítvány (character_licenses; a képzés grants_license-e adja)
  uniform_item text,
  tools text[] NOT NULL DEFAULT '{}',
  vehicle_class text,
  task_kinds jsonb NOT NULL DEFAULT '{}',          -- feladattípusonként saját állapotgép (states, adapterStates, minSeconds, reward)
  adapter_events text[] NOT NULL DEFAULT '{}',
  daily_task_cap int NOT NULL DEFAULT 40 CHECK (daily_task_cap BETWEEN 0 AND 1000),
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE employment_contracts
  ADD COLUMN employment_type text NOT NULL DEFAULT 'FULL' CHECK (employment_type IN ('FULL', 'PART', 'CASUAL')),
  ADD COLUMN weekly_hours int CHECK (weekly_hours BETWEEN 1 AND 60),
  ADD COLUMN trial_until timestamptz,
  ADD COLUMN commission_bps int NOT NULL DEFAULT 0 CHECK (commission_bps BETWEEN 0 AND 5000),
  ADD COLUMN notice_days int NOT NULL DEFAULT 0 CHECK (notice_days BETWEEN 0 AND 60),
  ADD COLUMN notice_until timestamptz,
  ADD COLUMN position text,
  ADD COLUMN profession_code text REFERENCES wf_professions(code),
  ADD COLUMN end_kind text CHECK (end_kind IN ('RESIGNATION', 'DISMISSAL', 'TRIAL_END', 'EXPIRED', 'INSOLVENCY', 'MUTUAL')),
  ADD COLUMN leave_days_year int NOT NULL DEFAULT 20 CHECK (leave_days_year BETWEEN 0 AND 60);

ALTER TABLE job_postings
  ADD COLUMN employment_type text NOT NULL DEFAULT 'FULL' CHECK (employment_type IN ('FULL', 'PART', 'CASUAL')),
  ADD COLUMN weekly_hours int CHECK (weekly_hours BETWEEN 1 AND 60),
  ADD COLUMN trial_days int NOT NULL DEFAULT 0 CHECK (trial_days BETWEEN 0 AND 90),
  ADD COLUMN commission_bps int NOT NULL DEFAULT 0 CHECK (commission_bps BETWEEN 0 AND 5000),
  ADD COLUMN profession_code text REFERENCES wf_professions(code);

-- műszak-állapotgép: PENDING_PRESENCE (webes kezdés, adapter-jelenlétre vár) → ACTIVE → ENDED → (payslip)
ALTER TABLE work_shifts
  ADD COLUMN status text NOT NULL DEFAULT 'ENDED' CHECK (status IN ('PENDING_PRESENCE', 'ACTIVE', 'ENDED', 'VOID')),
  ADD COLUMN active_minutes int NOT NULL DEFAULT 0 CHECK (active_minutes >= 0),
  ADD COLUMN presence_verified_at timestamptz,
  ADD COLUMN last_activity_at timestamptz,
  ADD COLUMN requested_via text;
ALTER TABLE work_shifts DROP CONSTRAINT work_shifts_source_check;
ALTER TABLE work_shifts ADD CONSTRAINT work_shifts_source_check CHECK (source IN ('MOCK_ADAPTER', 'GAME_BRIDGE', 'WEB'));   -- WEB: csak kérés; bért csak az adapter-igazolt aktív perc ad
UPDATE work_shifts SET status = CASE WHEN ended_at IS NULL THEN 'ACTIVE' ELSE 'ENDED' END, active_minutes = COALESCE(minutes, 0);

-- jelenlét: adapter-aktivitás percvödrönként (egy percre egyszer számol → ismételt esemény nem ad több időt)
CREATE TABLE wf_shift_activity (
  shift_id uuid NOT NULL REFERENCES work_shifts(id),
  minute_bucket timestamptz NOT NULL,
  minutes int NOT NULL CHECK (minutes BETWEEN 1 AND 15),
  source text NOT NULL CHECK (source IN ('GAME_BRIDGE', 'MOCK_ADAPTER')),
  activity text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shift_id, minute_bucket)
);

CREATE TABLE wf_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  profession_code text NOT NULL REFERENCES wf_professions(code),
  kind text NOT NULL,
  state text NOT NULL,
  business_id uuid REFERENCES businesses(id),
  institution_id uuid REFERENCES institutions(id),
  contract_id uuid REFERENCES employment_contracts(id),
  assignee_character_id uuid REFERENCES characters(id),
  customer_character_id uuid REFERENCES characters(id),
  order_ref text,                                   -- szakmai rekord (pl. TAXI:TX-000012, SHIP:SZL-…, SRV:SZM-…)
  payload jsonb NOT NULL DEFAULT '{}',
  units int NOT NULL DEFAULT 1 CHECK (units BETWEEN 0 AND 10000),
  value bigint NOT NULL DEFAULT 0 CHECK (value >= 0),     -- jutalék alapja (pl. eladási érték)
  quality int CHECK (quality BETWEEN 0 AND 100),
  min_seconds int NOT NULL DEFAULT 0,
  deadline_at timestamptz,
  state_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz,
  verified_at timestamptz,
  verified_by text CHECK (verified_by IN ('ADAPTER', 'MOCK_ADAPTER', 'SERVER', 'CUSTOMER', 'SUPERVISOR')),
  payslip_id uuid REFERENCES payslips(id),
  idempotency_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wf_tasks_assignee ON wf_tasks (assignee_character_id, state);
CREATE INDEX wf_tasks_unpaid ON wf_tasks (contract_id) WHERE verified_at IS NOT NULL AND payslip_id IS NULL;
CREATE INDEX wf_tasks_open ON wf_tasks (profession_code, state) WHERE completed_at IS NULL;
CREATE INDEX wf_tasks_order ON wf_tasks (order_ref);

CREATE TABLE wf_task_events (
  id bigserial PRIMARY KEY,
  task_id uuid NOT NULL REFERENCES wf_tasks(id),
  from_state text, to_state text NOT NULL,
  actor_character_id uuid REFERENCES characters(id),
  source text NOT NULL CHECK (source IN ('WEB', 'PHONE', 'GAME_BRIDGE', 'MOCK_ADAPTER', 'SYSTEM', 'OWNER')),
  data jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wf_task_events_task ON wf_task_events (task_id, id);

CREATE TABLE wf_bonuses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  contract_id uuid NOT NULL REFERENCES employment_contracts(id),
  kind text NOT NULL DEFAULT 'PREMIUM' CHECK (kind IN ('PREMIUM', 'COMMISSION_ADJ')),
  amount bigint NOT NULL CHECK (amount > 0),
  reason text NOT NULL,
  created_by_character_id uuid REFERENCES characters(id),
  payslip_id uuid REFERENCES payslips(id),
  idempotency_key text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE wf_leave (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  contract_id uuid NOT NULL REFERENCES employment_contracts(id),
  from_date date NOT NULL, to_date date NOT NULL CHECK (to_date >= from_date),
  days int NOT NULL CHECK (days BETWEEN 1 AND 60),
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED')),
  decided_by_character_id uuid REFERENCES characters(id),
  paid boolean NOT NULL DEFAULT false,
  payslip_id uuid REFERENCES payslips(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE wf_reviews (
  id bigserial PRIMARY KEY,
  contract_id uuid NOT NULL REFERENCES employment_contracts(id),
  reviewer_character_id uuid NOT NULL REFERENCES characters(id),
  period text NOT NULL,
  score int NOT NULL CHECK (score BETWEEN 1 AND 5),
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contract_id, period)
);
-- ügyfélértékelés (taxi, futár, szerelő, …) – feladatonként egyszer
CREATE TABLE wf_ratings (
  task_id uuid PRIMARY KEY REFERENCES wf_tasks(id),
  rater_character_id uuid NOT NULL REFERENCES characters(id),
  score int NOT NULL CHECK (score BETWEEN 1 AND 5),
  text text,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- munkaruha, munkaeszköz, szolgálati jármű kiadása (visszavétel a szerződés végén)
CREATE TABLE wf_equipment (
  id bigserial PRIMARY KEY,
  contract_id uuid NOT NULL REFERENCES employment_contracts(id),
  kind text NOT NULL CHECK (kind IN ('UNIFORM', 'TOOL', 'VEHICLE')),
  item_instance_id uuid REFERENCES item_instances(id),
  vehicle_id uuid REFERENCES vehicles(id),
  issued_at timestamptz NOT NULL DEFAULT now(),
  returned_at timestamptz,
  CHECK ((item_instance_id IS NULL) <> (vehicle_id IS NULL))
);
CREATE UNIQUE INDEX wf_equipment_vehicle_open ON wf_equipment (vehicle_id) WHERE returned_at IS NULL AND vehicle_id IS NOT NULL;
-- elérhetőség (taxis, futár, autómentő, szerelő): a hívásra kiosztható dolgozók
CREATE TABLE wf_availability (
  character_id uuid NOT NULL REFERENCES characters(id),
  profession_code text NOT NULL REFERENCES wf_professions(code),
  status text NOT NULL CHECK (status IN ('AVAILABLE', 'BUSY', 'OFFLINE')),
  shift_id uuid REFERENCES work_shifts(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (character_id, profession_code)
);

-- ============ 2. TRANSPORT & LOGISTICS ============
-- kamion: a meglévő shipments (szállítólevél, letét, határidő, sérülés) – kiegészítés: rakodási állapot, raktári kapuk
ALTER TABLE shipments ADD COLUMN load_state text NOT NULL DEFAULT 'NONE' CHECK (load_state IN ('NONE', 'LOADING', 'LOADED', 'UNLOADING', 'UNLOADED')),
  ADD COLUMN npc_order_id uuid, ADD COLUMN cargo_condition int NOT NULL DEFAULT 100 CHECK (cargo_condition BETWEEN 0 AND 100);
ALTER TABLE vehicles ADD COLUMN owner_business_id uuid REFERENCES businesses(id);

CREATE TABLE taxi_rides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  company_business_id uuid REFERENCES businesses(id),
  customer_character_id uuid REFERENCES characters(id),
  npc_order_id uuid,
  driver_character_id uuid REFERENCES characters(id),
  vehicle_id uuid REFERENCES vehicles(id),
  status text NOT NULL CHECK (status IN ('REQUESTED', 'ASSIGNED', 'PICKED_UP', 'COMPLETED', 'PAID', 'CANCELLED', 'NO_DRIVER')),
  requested_via text NOT NULL CHECK (requested_via IN ('PHONE', 'WEB', 'NPC_TEST')),
  from_text text NOT NULL, to_text text NOT NULL,
  from_x numeric, from_y numeric, to_x numeric, to_y numeric,
  meter_started_at timestamptz, meter_stopped_at timestamptz,
  distance_m int, duration_s int,                   -- a játékadapter jelenti; a kliens nem
  fare bigint, tip bigint NOT NULL DEFAULT 0,
  entry_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX taxi_rides_one_open_customer ON taxi_rides (customer_character_id) WHERE status IN ('REQUESTED', 'ASSIGNED', 'PICKED_UP');

CREATE TABLE bus_lines (
  code text PRIMARY KEY,
  name text NOT NULL,
  operator_business_id uuid REFERENCES businesses(id),
  institution_id uuid REFERENCES institutions(id),
  stops jsonb NOT NULL,                              -- [{code, name, x, y}]
  ticket_price bigint NOT NULL CHECK (ticket_price >= 0),
  departures text[] NOT NULL DEFAULT '{}',          -- menetrend ('06:00', …)
  vehicle_class text NOT NULL DEFAULT 'BUSZ',
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE bus_trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  line_code text NOT NULL REFERENCES bus_lines(code),
  departure text NOT NULL,
  service_day date NOT NULL,
  driver_character_id uuid REFERENCES characters(id),
  vehicle_id uuid REFERENCES vehicles(id),
  status text NOT NULL CHECK (status IN ('SCHEDULED', 'VEHICLE_ISSUED', 'IN_SERVICE', 'COMPLETED', 'CANCELLED')),
  stop_index int NOT NULL DEFAULT 0,
  stops_served jsonb NOT NULL DEFAULT '[]',
  passengers int NOT NULL DEFAULT 0, tickets_sold int NOT NULL DEFAULT 0,
  task_id uuid REFERENCES wf_tasks(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (line_code, departure, service_day)
);
CREATE TABLE bus_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  line_code text NOT NULL REFERENCES bus_lines(code),
  character_id uuid REFERENCES characters(id),
  trip_id uuid REFERENCES bus_trips(id),
  price bigint NOT NULL,
  entry_id uuid,
  validated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE courier_parcels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  company_business_id uuid REFERENCES businesses(id),
  sender_character_id uuid REFERENCES characters(id),
  sender_business_id uuid REFERENCES businesses(id),
  npc_order_id uuid,
  recipient_character_id uuid REFERENCES characters(id),
  address text NOT NULL,
  item_instance_id uuid REFERENCES item_instances(id),     -- a csomag tartalma (valódi tárgy, nem másolat)
  weight_g int NOT NULL DEFAULT 1000,
  kind text NOT NULL DEFAULT 'PRIVATE' CHECK (kind IN ('PRIVATE', 'BUSINESS')),
  status text NOT NULL CHECK (status IN ('CREATED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'FAILED', 'RETURNED', 'CANCELLED')),
  courier_character_id uuid REFERENCES characters(id),
  attempts int NOT NULL DEFAULT 0,
  proof jsonb,                                       -- átvételi igazolás (címzett megerősítése / adapter)
  fee bigint NOT NULL CHECK (fee >= 0),
  entry_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tow_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  kind text NOT NULL CHECK (kind IN ('PHONE', 'POLICE', 'SERVICE')),
  company_business_id uuid REFERENCES businesses(id),
  requester_character_id uuid REFERENCES characters(id),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  impound_id bigint REFERENCES vehicle_impounds(id),
  destination text NOT NULL CHECK (destination IN ('IMPOUND', 'SERVICE', 'ADDRESS')),
  destination_text text,
  driver_character_id uuid REFERENCES characters(id),
  status text NOT NULL CHECK (status IN ('REQUESTED', 'ASSIGNED', 'HOOKED', 'DELIVERED', 'PAID', 'CANCELLED')),
  fee bigint NOT NULL DEFAULT 0, entry_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX tow_requests_open_vehicle ON tow_requests (vehicle_id) WHERE status IN ('REQUESTED', 'ASSIGNED', 'HOOKED');

-- ============ 3. TECHNICAL ============
CREATE TABLE service_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  workshop_business_id uuid NOT NULL REFERENCES businesses(id),
  customer_character_id uuid REFERENCES characters(id),
  npc_order_id uuid,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  kind text NOT NULL DEFAULT 'REPAIR' CHECK (kind IN ('REPAIR', 'MAINTENANCE', 'TUNING')),
  status text NOT NULL CHECK (status IN ('REQUESTED', 'DIAGNOSED', 'QUOTED', 'APPROVED', 'REJECTED', 'IN_REPAIR', 'DONE', 'PAID', 'CANCELLED')),
  mechanic_character_id uuid REFERENCES characters(id),
  complaint text NOT NULL,
  diagnosis jsonb,                                   -- virtuális diagnosztika (hibakódok, absztrakt)
  parts jsonb NOT NULL DEFAULT '[]',                 -- [{item, qty, unitPrice}] a műhely készletéből
  labor_minutes int NOT NULL DEFAULT 0 CHECK (labor_minutes BETWEEN 0 AND 2880),
  labor_rate bigint NOT NULL DEFAULT 0,
  total bigint NOT NULL DEFAULT 0,
  approved_at timestamptz, done_at timestamptz,
  warranty_until date,
  entry_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_orders_vehicle ON service_orders (vehicle_id, created_at DESC);

CREATE TABLE construction_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  contractor_business_id uuid NOT NULL REFERENCES businesses(id),
  client_character_id uuid REFERENCES characters(id),
  client_business_id uuid REFERENCES businesses(id),
  npc_order_id uuid,
  property_id uuid REFERENCES properties(id),
  site_text text NOT NULL,
  title text NOT NULL,
  status text NOT NULL CHECK (status IN ('QUOTED', 'ACCEPTED', 'IN_PROGRESS', 'HANDOVER', 'CLOSED', 'REJECTED', 'CANCELLED')),
  quote_total bigint NOT NULL CHECK (quote_total >= 0),
  invoiced_total bigint NOT NULL DEFAULT 0, paid_total bigint NOT NULL DEFAULT 0,
  handover_at timestamptz, handover_note text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE construction_phases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES construction_projects(id),
  seq int NOT NULL,
  trade text NOT NULL CHECK (trade IN ('KOMUVES', 'FESTO', 'BURKOLO', 'VILLANYSZERELO', 'VIZSZERELO', 'ASZTALOS', 'KARBANTARTO')),
  name text NOT NULL,
  materials jsonb NOT NULL DEFAULT '[]',            -- anyaglista [{item, qty}] a kivitelező készletéből
  labor_minutes int NOT NULL CHECK (labor_minutes BETWEEN 1 AND 2880),
  price bigint NOT NULL CHECK (price >= 0),
  subcontractor_business_id uuid REFERENCES businesses(id),
  status text NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'MATERIALS_RESERVED', 'IN_PROGRESS', 'COMPLETED', 'CERTIFIED', 'INVOICED')),
  task_id uuid REFERENCES wf_tasks(id),
  certified_by_character_id uuid REFERENCES characters(id), certified_at timestamptz,
  UNIQUE (project_id, seq)
);

-- ============ 4. RESOURCE & PRODUCTION ============
CREATE TABLE land_parcels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  name text NOT NULL,
  location_id uuid REFERENCES map_locations(id),
  area_ha numeric(8,2) NOT NULL CHECK (area_ha > 0),
  soil_quality int NOT NULL DEFAULT 70 CHECK (soil_quality BETWEEN 10 AND 100),
  owner_business_id uuid REFERENCES businesses(id),
  owner_character_id uuid REFERENCES characters(id),
  tenant_business_id uuid REFERENCES businesses(id),
  lease_rent bigint, lease_until date,
  list_price bigint, lease_price bigint,
  status text NOT NULL DEFAULT 'STATE' CHECK (status IN ('STATE', 'OWNED', 'LEASED'))
);
CREATE TABLE crop_types (
  code text PRIMARY KEY,
  name text NOT NULL,
  seed_item text NOT NULL, seed_per_ha int NOT NULL,
  output_item text NOT NULL, yield_per_ha int NOT NULL,
  grow_hours int NOT NULL CHECK (grow_hours BETWEEN 1 AND 720),
  machine_class text,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE crop_cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  parcel_id uuid NOT NULL REFERENCES land_parcels(id),
  business_id uuid NOT NULL REFERENCES businesses(id),
  crop_code text NOT NULL REFERENCES crop_types(code),
  state text NOT NULL CHECK (state IN ('SOWN', 'GROWING', 'READY', 'HARVESTED', 'FAILED')),
  sown_at timestamptz NOT NULL DEFAULT now(), ready_at timestamptz NOT NULL,
  harvested_at timestamptz, harvested_qty int, storage_site_id uuid,
  task_id uuid REFERENCES wf_tasks(id)
);
CREATE UNIQUE INDEX crop_cycles_one_active ON crop_cycles (parcel_id) WHERE state IN ('SOWN', 'GROWING', 'READY');
-- véges, regenerálódó lelőhelyek (halászat, bányászat, erdő, hulladék, újrahasznosítás) – nincs végtelen nyersanyag
CREATE TABLE resource_nodes (
  code text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('FISHING', 'MINING', 'FORESTRY', 'WASTE', 'RECYCLING')),
  name text NOT NULL,
  location_id uuid REFERENCES map_locations(id),
  item_code text NOT NULL,
  capacity int NOT NULL CHECK (capacity > 0),
  available int NOT NULL CHECK (available >= 0),
  regen_per_day int NOT NULL CHECK (regen_per_day >= 0),
  per_task_max int NOT NULL CHECK (per_task_max > 0),
  operating_cost bigint NOT NULL DEFAULT 0,        -- teljesítésenként (üzemanyag, engedély) – a cég fizeti
  required_tool text,
  last_regen date NOT NULL DEFAULT CURRENT_DATE,
  active boolean NOT NULL DEFAULT true,
  CHECK (available <= capacity)
);

-- ============ 5. COMMERCIAL ============
CREATE TABLE news_outlets (
  business_id uuid PRIMARY KEY REFERENCES businesses(id),
  name text NOT NULL, slug text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE news_roles (
  business_id uuid NOT NULL REFERENCES news_outlets(business_id),
  character_id uuid NOT NULL REFERENCES characters(id),
  role text NOT NULL CHECK (role IN ('REPORTER', 'EDITOR', 'CHIEF')),
  PRIMARY KEY (business_id, character_id)
);
CREATE TABLE news_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  business_id uuid NOT NULL REFERENCES news_outlets(business_id),
  author_character_id uuid NOT NULL REFERENCES characters(id),
  title text NOT NULL CHECK (length(title) BETWEEN 5 AND 160),
  lead text, body text NOT NULL CHECK (length(body) BETWEEN 20 AND 20000),
  category text NOT NULL DEFAULT 'KOZELET',
  status text NOT NULL CHECK (status IN ('DRAFT', 'REVIEW', 'PUBLISHED', 'REJECTED', 'RETRACTED')),
  editor_character_id uuid REFERENCES characters(id),
  published_at timestamptz, retracted_reason text,
  task_id uuid REFERENCES wf_tasks(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX news_articles_pub ON news_articles (status, published_at DESC);
-- ingatlanközvetítés: megbízás → eladás a meglévő ingatlanpiacon, dokumentált közvetítői díjjal
CREATE TABLE broker_mandates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  agency_business_id uuid NOT NULL REFERENCES businesses(id),
  agent_character_id uuid REFERENCES characters(id),
  property_id uuid NOT NULL REFERENCES properties(id),
  seller_character_id uuid NOT NULL REFERENCES characters(id),
  price bigint NOT NULL CHECK (price > 0),
  fee_bps int NOT NULL CHECK (fee_bps BETWEEN 0 AND 1000),
  status text NOT NULL CHECK (status IN ('ACTIVE', 'SOLD', 'WITHDRAWN', 'EXPIRED')),
  buyer_character_id uuid REFERENCES characters(id),
  entry_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz
);
CREATE UNIQUE INDEX broker_mandates_active_property ON broker_mandates (property_id) WHERE status = 'ACTIVE';
-- étterem: valódi alapanyagokból (cég készlete) valódi, LIFE-ban elfogyasztható ételek
CREATE TABLE restaurant_menu (
  business_id uuid NOT NULL REFERENCES businesses(id),
  recipe_code text NOT NULL REFERENCES cooking_recipes(code),
  site_id uuid NOT NULL REFERENCES business_sites(id),
  price bigint NOT NULL CHECK (price > 0),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (business_id, recipe_code)
);
-- biztonsági őr: őrzési szerződés – rendőrségi hatáskör NINCS (csak jelentés / riasztás a 112-re)
CREATE TABLE security_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  security_business_id uuid NOT NULL REFERENCES businesses(id),
  client_business_id uuid REFERENCES businesses(id),
  client_character_id uuid REFERENCES characters(id),
  site_text text NOT NULL,
  daily_fee bigint NOT NULL CHECK (daily_fee >= 0),
  status text NOT NULL CHECK (status IN ('ACTIVE', 'ENDED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============ 6. PUBLIC SERVICES (a 4.0 diszpécser és egészségügy bővítése) ============
CREATE TABLE ems_transports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  call_id uuid REFERENCES dispatch_calls(id),
  unit_id uuid REFERENCES dispatch_units(id),
  patient_character_id uuid REFERENCES characters(id),
  npc_patient text,
  status text NOT NULL CHECK (status IN ('DISPATCHED', 'ON_SCENE', 'TREATING', 'TRANSPORTING', 'HANDED_OVER', 'CANCELLED')),
  treatments jsonb NOT NULL DEFAULT '[]',
  hospital text,
  lead_character_id uuid REFERENCES characters(id),
  task_id uuid REFERENCES wf_tasks(id),
  created_at timestamptz NOT NULL DEFAULT now(), handed_over_at timestamptz
);
CREATE TABLE fire_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  call_id uuid REFERENCES dispatch_calls(id),
  kind text NOT NULL CHECK (kind IN ('LAKASTUZ', 'JARMUTUZ', 'IPARI_TUZ', 'MUSZAKI_MENTES', 'VIZI_MENTES', 'EGYEB')),
  severity int NOT NULL CHECK (severity BETWEEN 1 AND 5),
  status text NOT NULL CHECK (status IN ('ALARM', 'EN_ROUTE', 'ON_SCENE', 'CONTAINED', 'EXTINGUISHED', 'CLOSED')),
  units uuid[] NOT NULL DEFAULT '{}',
  rescued int NOT NULL DEFAULT 0,
  equipment_used text[] NOT NULL DEFAULT '{}',
  commander_character_id uuid REFERENCES characters(id),
  report text,
  task_id uuid REFERENCES wf_tasks(id),
  created_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz
);
CREATE TABLE public_service_events (            -- mentési / kezelési események naplója (append-only)
  id bigserial PRIMARY KEY,
  ref text NOT NULL,                             -- EMS:… vagy FIRE:…
  kind text NOT NULL,
  text text NOT NULL,
  actor_character_id uuid REFERENCES characters(id),
  source text NOT NULL DEFAULT 'WEB',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============ 7. BUSINESS 2.0 ============
CREATE TABLE business_positions (
  business_id uuid NOT NULL REFERENCES businesses(id),
  character_id uuid NOT NULL REFERENCES characters(id),
  role text NOT NULL CHECK (role IN ('CEO', 'MANAGER', 'HR', 'FINANCE', 'OPERATIONS', 'SALES', 'STAFF')),
  title text,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, character_id)
);
CREATE TABLE business_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  business_id uuid NOT NULL REFERENCES businesses(id),
  kind text NOT NULL CHECK (kind IN ('VEHICLE', 'MACHINE', 'TOOL', 'EQUIPMENT', 'LAND')),
  name text NOT NULL,
  vehicle_id uuid REFERENCES vehicles(id),
  parcel_id uuid REFERENCES land_parcels(id),
  value bigint NOT NULL DEFAULT 0,
  acquired_at timestamptz NOT NULL DEFAULT now(), disposed_at timestamptz
);
CREATE TABLE business_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  character_id uuid REFERENCES characters(id),
  customer_business_id uuid REFERENCES businesses(id),
  name text NOT NULL, note text,
  orders int NOT NULL DEFAULT 0, revenue bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (business_id, character_id, customer_business_id)
);
CREATE TABLE business_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  business_id uuid NOT NULL REFERENCES businesses(id),
  customer_character_id uuid REFERENCES characters(id),
  customer_business_id uuid REFERENCES businesses(id),
  subject text NOT NULL, lines jsonb NOT NULL, total bigint NOT NULL CHECK (total >= 0),
  ref text, valid_until timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED')),
  created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz
);
CREATE TABLE business_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,                -- virtuális számla (NEMESIS-SZ-…)
  business_id uuid NOT NULL REFERENCES businesses(id),
  customer_character_id uuid REFERENCES characters(id),
  customer_business_id uuid REFERENCES businesses(id),
  npc_order_id uuid,
  subject text NOT NULL, lines jsonb NOT NULL,
  net bigint NOT NULL CHECK (net >= 0), vat bigint NOT NULL CHECK (vat >= 0), gross bigint NOT NULL CHECK (gross >= 0),
  ref text, due_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('ISSUED', 'PAID', 'OVERDUE', 'CANCELLED', 'WRITTEN_OFF')),
  paid_entry_id uuid, paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX business_invoices_open ON business_invoices (business_id, status);
CREATE TABLE purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  buyer_business_id uuid NOT NULL REFERENCES businesses(id),
  supplier_business_id uuid REFERENCES businesses(id),
  npc_source text,                               -- vagy NPC-beszerzési forrás (npc_sources, napi korláttal)
  item_code text NOT NULL, quantity int NOT NULL CHECK (quantity > 0), unit_price bigint NOT NULL CHECK (unit_price >= 0),
  site_id uuid NOT NULL REFERENCES business_sites(id),
  status text NOT NULL CHECK (status IN ('SENT', 'CONFIRMED', 'SHIPPED', 'RECEIVED', 'CANCELLED', 'REJECTED')),
  shipment_id uuid REFERENCES shipments(id), invoice_id uuid REFERENCES business_invoices(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sales_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  seller_business_id uuid NOT NULL REFERENCES businesses(id),
  buyer_business_id uuid REFERENCES businesses(id),
  npc_buyer text,                                -- NPC-vevő (keresletprofil) – a fizetés a keresleti alapból
  item_code text NOT NULL, quantity_per_delivery int NOT NULL CHECK (quantity_per_delivery > 0), unit_price bigint NOT NULL CHECK (unit_price > 0),
  deliveries_total int NOT NULL CHECK (deliveries_total BETWEEN 1 AND 365), deliveries_done int NOT NULL DEFAULT 0,
  status text NOT NULL CHECK (status IN ('PROPOSED', 'ACTIVE', 'COMPLETED', 'CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE businesses ADD COLUMN reputation numeric(4,2) NOT NULL DEFAULT 3.00 CHECK (reputation BETWEEN 1 AND 5),
  ADD COLUMN insolvency_status text NOT NULL DEFAULT 'NONE' CHECK (insolvency_status IN ('NONE', 'WARNING', 'PROCEEDING', 'LIQUIDATED')),
  ADD COLUMN insolvency_since timestamptz;
CREATE TABLE insolvency_proceedings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  business_id uuid NOT NULL REFERENCES businesses(id),
  reason text NOT NULL,
  debts jsonb NOT NULL,                          -- tartozások: bérek, adók, számlák
  status text NOT NULL CHECK (status IN ('OPEN', 'SETTLED', 'LIQUIDATED')),
  distributed jsonb, entry_id uuid,
  opened_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz
);
CREATE UNIQUE INDEX insolvency_one_open ON insolvency_proceedings (business_id) WHERE status = 'OPEN';

-- ============ 8. KERESLETVEZÉRELT NPC-MEGRENDELÉSEK ============
-- Minden NPC-bevétel az NPC_DEMAND_FUND főkönyvi számláról jön; ezt csak dokumentált forrás tölti
-- (tulajdonosi, auditált kincstári átcsoportosítás vagy az adóbevétel konfigurált hányadának visszaforgatása).
CREATE TABLE demand_profiles (
  code text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('TAXI', 'COURIER', 'FREIGHT', 'SERVICE', 'CONSTRUCTION', 'RETAIL', 'TOW', 'ROADWORK', 'SECURITY', 'NEWS')),
  name text NOT NULL,
  base_per_day int NOT NULL CHECK (base_per_day BETWEEN 0 AND 10000),
  price_min bigint NOT NULL, price_max bigint NOT NULL CHECK (price_max >= price_min),
  price_elasticity_pct int NOT NULL DEFAULT 50 CHECK (price_elasticity_pct BETWEEN 0 AND 300),
  params jsonb NOT NULL DEFAULT '{}',
  test_only boolean NOT NULL DEFAULT false,       -- pl. NPC taxiutas: csak tesztkörnyezetben
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE npc_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text UNIQUE NOT NULL,
  profile_code text NOT NULL REFERENCES demand_profiles(code),
  day date NOT NULL,
  business_id uuid REFERENCES businesses(id),     -- kinek szól (piaci kiosztás)
  ref text,                                        -- létrejött szakmai rekord
  budget bigint NOT NULL CHECK (budget >= 0),      -- a keresleti alapból lefoglalt összeg (letét)
  paid bigint NOT NULL DEFAULT 0,
  status text NOT NULL CHECK (status IN ('OPEN', 'ACCEPTED', 'FULFILLED', 'EXPIRED', 'CANCELLED')),
  reserve_entry_id uuid, pay_entry_id uuid, release_entry_id uuid,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX npc_orders_open ON npc_orders (status, profile_code);
CREATE TABLE demand_days (
  day date PRIMARY KEY,
  budget bigint NOT NULL, reserved bigint NOT NULL DEFAULT 0, generated int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- szekvenciák (life_next_id)
DO $$ DECLARE p text; BEGIN
  FOREACH p IN ARRAY ARRAY['fel','tx','bj','bjt','cs','vont','szm','epi','fold','vet','hir','meg','orz','ment','tuz','esz','aaj','nsz','bes','ert','csod','npc','pre','szab','gyf'] LOOP
    EXECUTE format('CREATE SEQUENCE IF NOT EXISTS life_seq_%s', p);
  END LOOP;
END $$;

-- kiterjesztett CHECK-ek: tárgyesemények, főkönyvi jogcímek, számlatípusok
ALTER TABLE item_events DROP CONSTRAINT item_events_kind_check;
ALTER TABLE item_events ADD CONSTRAINT item_events_kind_check CHECK (kind = ANY (ARRAY['SHOP_PURCHASE','MOVE','GIVE','MARKET_SALE','ADMIN_GRANT','ADMIN_REMOVE','CONSUME','COOK_IN','COOK_OUT','PLACE','UNPLACE','EQUIP','UNEQUIP','SIM_ISSUE','MODULE_GIVE','MODULE_TAKE','PICKUP','SPOIL','LOOT','CONFISCATE','BM_PURCHASE','BM_SALE','LAB_IN','LAB_OUT','GROUP_IN','GROUP_OUT','CRIME_USE','PRISON_STORE','PRISON_RETURN','PRISON_SHOP','POLICE_SEIZE','POLICE_RETURN',
  'WORK_ISSUE','WORK_RETURN','PARCEL_IN','PARCEL_OUT','RESTAURANT_SALE','STOCK_OUT']::text[]));
ALTER TABLE journal_entries DROP CONSTRAINT journal_entries_type_check;
ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_type_check CHECK (type = ANY (ARRAY['MINT','TRANSFER','CASH_DEPOSIT','CASH_WITHDRAW','SAVINGS_DEPOSIT','SAVINGS_WITHDRAW','STARTER_GRANT','INTEREST','TAX','GRANT','CHARGE','ADJUSTMENT','PURCHASE','SALE','RENT','UTILITY','FEE','INSURANCE','DEPOSIT_REFUND','CAPITAL','BUSINESS_TRANSFER','PAYROLL','STATE_SALARY','IMPORT','PRODUCTION','WHOLESALE','RETAIL','SHIPPING_ESCROW','SHIPPING_PAYOUT','SHIPPING_REFUND','LOAN_DISBURSE','LOAN_REPAY','LATE_FEE','BANK_CAPITAL','CREDIT_CREATION','WRITE_OFF','SUBSIDY','PROCUREMENT','FINE','BUSINESS_SALE','DISSOLUTION','GOV_BUDGET','GOV_FEE','BAIL','BAIL_REFUND','DAMAGES','MEDICAL_BILL','HEALTH_INSURANCE','ENFORCEMENT','TAX_PAYMENT','CRIME_PAYOUT','ILLEGAL_PURCHASE','ILLEGAL_SALE','CONFISCATION','LAUNDERING','GROUP_DEPOSIT','GROUP_WITHDRAW','GROUP_PAYOUT','GROUP_DISSOLUTION','TERRITORY_REWARD','RACE_ENTRY','RACE_PRIZE','RACE_REFUND','INSURANCE_CLAIM','PRISON_WAGE','PRISON_COMMISSARY',
  'SERVICE_FEE','INVOICE_PAYMENT','BROKER_FEE','PROPERTY_SALE','LAND_PURCHASE','LAND_LEASE','RESOURCE_COST','DEMAND_FUNDING','DEMAND_RESERVE','DEMAND_PAYOUT','DEMAND_RELEASE','INSOLVENCY_DISTRIBUTION','TICKET']::text[]));
ALTER TABLE containers DROP CONSTRAINT containers_kind_check;
ALTER TABLE containers ADD CONSTRAINT containers_kind_check CHECK (kind = ANY (ARRAY['CHARACTER','PROPERTY','VEHICLE','FURNITURE','CRIME_GROUP','LAB','EVIDENCE','PRISON_PROPERTY','PARCEL']::text[]));
ALTER TABLE ledger_accounts DROP CONSTRAINT ledger_accounts_kind_check;
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_accounts_kind_check CHECK (kind = ANY (ARRAY['CASH','CHECKING','SAVINGS','BUSINESS','TREASURY','ISSUANCE','TAX_REVENUE','INTEREST_EXPENSE','ESCROW','BANK_RESERVE','BANK_INCOME','INSTITUTION','DIRTY_CASH','GROUP_FUND','NPC_DEMAND','NPC_DEMAND_ESCROW']::text[]));
-- keresleti alap (csak dokumentált forrásból töltődik) és az NPC-megrendelések letétje
INSERT INTO ledger_accounts(number, owner_type, kind, name) VALUES
  ('NFT-0000-0000-0005', 'SYSTEM', 'NPC_DEMAND', 'NPC keresleti alap (fedezett virtuális kereslet)'),
  ('NFT-0000-0000-0006', 'SYSTEM', 'NPC_DEMAND_ESCROW', 'NPC-megrendelések letétje')
ON CONFLICT (number) DO NOTHING;
