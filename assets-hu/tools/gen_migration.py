"""Generálja az API 0042-es migrációját a Hungarian Assets adatforrásból (márkák, katalógus, szolgálati járművek,
rendszám 2.0, egyenruhák/munkaruhák, eszköznyilvántartás). Futtatás: python3 tools/gen_migration.py > ../apps/api/migrations/0042_core110_hungarian_assets.sql"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from vehicle_data import build, INSTITUTIONS
from uniform_data import UNIFORMS

ROOT = os.path.join(os.path.dirname(__file__), '..')
def q(v):
    if v is None: return 'NULL'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return str(v)
    return "'" + str(v).replace("'", "''") + "'"
def j(v): return q(json.dumps(v, ensure_ascii=False)) + '::jsonb'

brands = json.load(open(os.path.join(ROOT, 'data', 'brands.json')))
civil, svc = build()
INST_MAP = {'NRSZ': 'RENDORSEG', 'NMSZ': 'MENTOK', 'NKSZ': 'TUZOLTOSAG', 'NKV': 'ONKORMANYZAT', 'NKK': 'ONKORMANYZAT', 'NBV': 'BV', 'TAXI': None}
TIER_BY_PRICE = [(250000, 'REGI_HASZNALT'), (500000, 'HASZNALT'), (900000, 'BELEPO'), (2000000, 'KOZEP'), (5000000, 'PREMIUM'), (15000000, 'SPORT'), (10**12, 'SZUPER')]
out = []
P = out.append
P("""-- CORE 11.0 – HUNGARIAN ASSETS: fiktív magyar járműmárkák, magyar civil és szolgálati járműcsomag, Rendszám 2.0,
-- egyenruhák és munkaruhák jogosultsággal, központi eszköznyilvántartás (Asset Engine).
-- GENERÁLT FÁJL: assets-hu/tools/gen_migration.py (forrás: assets-hu/tools/vehicle_data.py, uniform_data.py, data/brands.json).
-- A meglévő járműazonosítók (vehicle_models.code, vehicles.id), tulajdonjogok, vételárak és szerződések NEM változnak;
-- a márka- és típusnév változik, a régi márkanév a legacy_make oszlopba kerül (régi adatok kompatibilitása).
""")
P("""-- ===================== 1. MÁRKÁK =====================
CREATE TABLE vehicle_brands (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z][A-Z0-9_]{1,19}$'),
  name text NOT NULL,
  segment text NOT NULL,
  tier text NOT NULL,
  colors jsonb NOT NULL DEFAULT '[]'::jsonb,
  tagline text,
  description text,
  dealer_look text,
  logo_asset text,                       -- asset_registry.id
  trademark_status text NOT NULL DEFAULT 'MUNKANEV_NEM_ELLENORZOTT' CHECK (trademark_status IN ('MUNKANEV_NEM_ELLENORZOTT','UTKOZES_GYANU','ELLENORIZVE_SZABAD','ELUTASITVA')),
  trademark_note text,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);""")
NOTES = {'IKARON': ('UTKOZES_GYANU', 'Hangzásban közel áll egy valós magyar buszgyártó nevéhez – végleges használat előtt jogi ellenőrzés javasolt.'),
         'CSEPRA': ('UTKOZES_GYANU', 'A „Csep-” előtag egy valós magyar márkanevet idézhet – végleges használat előtt jogi ellenőrzés javasolt.'),
         'RADON': ('UTKOZES_GYANU', 'Egy valós magyar járműgyártó nevére emlékeztethet; a „radon” köznév is – jogi ellenőrzés javasolt.')}
for b in brands:
    st, note = NOTES.get(b['code'], ('MUNKANEV_NEM_ELLENORZOTT', 'Munkanév – védjegy-adatbázisban nem ellenőrzött.'))
    P(f"INSERT INTO vehicle_brands (code, name, segment, tier, colors, tagline, description, dealer_look, logo_asset, trademark_status, trademark_note) VALUES ({q(b['code'])}, {q(b['name'])}, {q(b['segment'])}, {q(b['tier'])}, {j(b['colors'])}, {q(b['tagline'])}, {q(b['desc'])}, {q(b['dealer'])}, {q('HU-BRAND-' + b['code'])}, {q(st)}, {q(note)});")
P("""
-- ===================== 2. KATALÓGUS-BŐVÍTÉS =====================
ALTER TABLE vehicle_models
  ADD COLUMN brand_code text REFERENCES vehicle_brands(code),
  ADD COLUMN segment text CHECK (segment IN ('OLCSO_HASZNALT','KISAUTO','CSALADI','KOMBI','SUV','PREMIUM','SPORT','FURGON','MOTOR','ELEKTROMOS','TEHER','SZOLGALATI')),
  ADD COLUMN legacy_make text,
  ADD COLUMN institution_code text,          -- intézményi (szolgálati) jármű: csak az intézmény szolgálatban lévő tagja használhatja
  ADD COLUMN unit_prefix text,               -- egységazonosító előtag (pl. NRSZ-J)
  ADD COLUMN livery_asset text,              -- asset_registry.id
  ADD COLUMN description text,
  ADD COLUMN is_new_3d_model boolean NOT NULL DEFAULT false;   -- MINDIG false: átnevezett eredeti GTA V jármű, nem új 3D modell
ALTER TABLE vehicle_models DROP CONSTRAINT IF EXISTS vehicle_models_integration_status_check;
ALTER TABLE vehicle_models ADD CONSTRAINT vehicle_models_integration_status_check CHECK (integration_status IN ('CSAK_WEB','FIVEM_ELONEZET','GTA6_ADAPTERRE_VAR','NEM_ELERHETO_MODELL'));
UPDATE vehicle_models SET legacy_make = make;""")
B = {b['code']: b['name'] for b in brands}
def tier(p): return next(t for lim, t in TIER_BY_PRICE if p < lim)
for v in civil:
    pm = {'fivem': v['fivem'], 'gta6': None}
    common = dict(make=B[v['brand']], model=v['model'], hu_name=v['hu_name'], brand_code=v['brand'], segment=v['segment'], description=v['desc'], platform_map=pm, integration_status='FIVEM_ELONEZET', license_status='SAJAT_FIKTIV')
    if v['existing']:
        sets = ', '.join(f"{k} = {j(val) if k == 'platform_map' else q(val)}" for k, val in common.items())
        P(f"UPDATE vehicle_models SET {sets}, updated_at = now() WHERE code = {q(v['code'])};")
    else:
        spec = {'leiras': v['desc']}
        P(f"""INSERT INTO vehicle_models (code, make, model, class, price, seats, trunk_capacity_g, category, hu_name, price_tier, fuel_type, tank_l, battery_kwh, cons_l100, cons_kwh100, power_kw, top_speed, weight_kg, year_from, license_class, license_status, platform_map, integration_status, spec, plate_template, dealer_sold, brand_code, segment, description)
  VALUES ({q(v['code'])}, {q(B[v['brand']])}, {q(v['model'])}, {q(v['class'])}, {v['price']}, {v['seats']}, {300000 if v['category'] != 'MOTOR' else 20000}, {q(v['category'])}, {q(v['hu_name'])}, {q(v['tier'])}, {q(v['fuel'])}, {v['tank_l']}, {v['battery_kwh']}, {v['cons_l100']}, {v['cons_kwh100']}, {v['power_kw']}, {v['top_speed']}, {v['weight_kg']}, {v['year']}, {q(v['license'])}, 'SAJAT_FIKTIV', {j(pm)}, 'FIVEM_ELONEZET', {j(spec)}, {q(v['plate_template'])}, true, {q(v['brand'])}, {q(v['segment'])}, {q(v['desc'])});""")
for v in svc:
    pm = {'fivem': v['fivem'], 'gta6': None}
    inst = INST_MAP.get(v['institution']) if v['institution'] else None
    integ = 'FIVEM_ELONEZET' if v['fivem'] else 'NEM_ELERHETO_MODELL'
    livery = f"HU-LIVERY-{v['code']}"
    common = dict(make=B[v['brand']], model=v['model'], hu_name=v['hu_name'], brand_code=v['brand'], segment='SZOLGALATI', description=v['desc'], platform_map=pm, integration_status=integ, institution_code=inst, unit_prefix=v['unit_prefix'], livery_asset=livery, license_status='SAJAT_FIKTIV')
    if v['existing']:
        sets = ', '.join(f"{k} = {j(val) if k == 'platform_map' else q(val)}" for k, val in common.items())
        P(f"UPDATE vehicle_models SET {sets}, updated_at = now() WHERE code = {q(v['code'])};")
    else:
        spec = {'leiras': v['desc'], 'csak_intezmeny': bool(inst)}
        P(f"""INSERT INTO vehicle_models (code, make, model, class, price, seats, trunk_capacity_g, category, hu_name, price_tier, fuel_type, tank_l, cons_l100, power_kw, top_speed, weight_kg, license_class, license_status, platform_map, integration_status, spec, plate_template, dealer_sold, brand_code, segment, description, institution_code, unit_prefix, livery_asset)
  VALUES ({q(v['code'])}, {q(B[v['brand']])}, {q(v['model'])}, {q(v['class'])}, {v['price']}, 4, 400000, {q(v['category'])}, {q(v['hu_name'])}, 'SZOLGALATI', {q(v['fuel'])}, 80, 12, 150, 160, 2500, {q('C' if v['class'] in ('TEHER','EPITOIPARI','TUZOLTO') else ('D' if v['class'] == 'BUSZ' else ('A' if v['class'] == 'MOTOR' else 'B')))}, 'SAJAT_FIKTIV', {j(pm)}, {q(integ)}, {j(spec)}, {q(v['plate_template'])}, {q(not inst)}, {q(v['brand'])}, 'SZOLGALATI', {q(v['desc'])}, {q(inst)}, {q(v['unit_prefix'])}, {q(livery)});""")
P("""UPDATE vehicle_models SET is_new_3d_model = false;
-- a márka nélkül maradt régi típusok (ha lennének) a legközelebbi márkához – biztonsági háló
UPDATE vehicle_models SET brand_code = 'DUNARA', segment = COALESCE(segment, 'CSALADI') WHERE brand_code IS NULL;
ALTER TABLE vehicle_models ALTER COLUMN brand_code SET NOT NULL;
-- egy FiveM-modellnév a katalógusban többször is szerepelhet (pl. két típus ugyanazon alapjárművön) – ez szándékos, de a kódok egyediek
""")
P("""
-- CORE 10.1 pontosítás: a 0040-ben felvett oszlop jelentése „a teljes hozamhoz szükséges telítettség (%)” – a neve ezt tükrözze
ALTER TABLE resource_nodes RENAME COLUMN min_yield_pct TO full_yield_fill_pct;""")
P("""
-- ===================== 3. INTÉZMÉNYI ARCULATOK (fiktív) =====================
CREATE TABLE institution_identities (
  code text PRIMARY KEY,
  name text NOT NULL,
  short_name text NOT NULL,
  vehicle_text text NOT NULL,
  colors jsonb NOT NULL,
  description text,
  institution_code text,             -- a meglévő institutions.code (jogosultság), ha van
  emblem_asset text
);""")
for i in INSTITUTIONS:
    P(f"INSERT INTO institution_identities VALUES ({q(i['code'])}, {q(i['name'])}, {q(i['short'])}, {q(i['text'])}, {j(i['colors'])}, {q(i['desc'])}, {q(INST_MAP.get(i['code']))}, {q('HU-EMBLEM-' + i['code'])});")
P("""
-- ===================== 4. RENDSZÁM 2.0 =====================
ALTER TABLE plate_templates ADD COLUMN IF NOT EXISTS kind text, ADD COLUMN IF NOT EXISTS graphic_asset text, ADD COLUMN IF NOT EXISTS vanity boolean NOT NULL DEFAULT false;
INSERT INTO plate_templates (code, name, pattern, gta_text, note) VALUES
  ('REGI', 'Régi formátumú (3 betű + 3 szám)', 'LLL-DDD', 'LLL DDD', 'Hagyományos fiktív formátum, veterán és régi járművekre'),
  ('EGYEDI', 'Egyedi (vanity) rendszám', 'EGYEDI', 'EGYEDI', '4–7 karakter, betű és szám, tiltólistával; díjköteles hatósági ügy'),
  ('CEGES', 'Céges jármű', 'C LL-DDD', 'C LLDDD', 'Cég tulajdonában lévő járművekre (C előtag)')
ON CONFLICT (code) DO NOTHING;
UPDATE plate_templates SET kind = code, graphic_asset = 'HU-PLATE-' || code;
-- hatósági ügyek: rendszámcsere, elveszett rendszám pótlása, új (egyedi) rendszám
CREATE TABLE plate_requests (
  id bigserial PRIMARY KEY,
  public_id text NOT NULL UNIQUE,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  character_id uuid NOT NULL REFERENCES characters(id),
  kind text NOT NULL CHECK (kind IN ('CSERE','ELVESZETT','EGYEDI')),
  old_plate text NOT NULL,
  new_plate text,
  requested_text text,
  fee bigint NOT NULL DEFAULT 0,
  entry_id uuid,
  status text NOT NULL CHECK (status IN ('KIADVA','ELUTASITVA')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX plate_requests_vehicle ON plate_requests(vehicle_id);
-- központi rendszám-nyilvántartás: minden valaha kiadott rendszám (a visszavont sem adható ki újra 30 napig)
CREATE TABLE plate_registry (
  plate text PRIMARY KEY,
  vehicle_id uuid REFERENCES vehicles(id),
  template text,
  status text NOT NULL CHECK (status IN ('AKTIV','VISSZAVONT','ELVESZETT')),
  issued_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
INSERT INTO plate_registry (plate, vehicle_id, template, status) SELECT plate, id, plate_template, 'AKTIV' FROM vehicles WHERE plate IS NOT NULL ON CONFLICT DO NOTHING;
-- szerveroldali őr: minden rendszám-beállítás/változás a központi nyilvántartáson megy át; másik járműnél aktív vagy
-- 30 napon belül visszavont/elveszett rendszám nem adható ki (pl. elveszett tábla visszaélésszerű újrafelhasználása ellen)
CREATE OR REPLACE FUNCTION plate_registry_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r plate_registry%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.plate IS NOT DISTINCT FROM OLD.plate THEN RETURN NEW; END IF;
  SELECT * INTO r FROM plate_registry WHERE plate = NEW.plate FOR UPDATE;
  IF FOUND AND r.vehicle_id IS DISTINCT FROM NEW.id AND (r.status = 'AKTIV' OR r.revoked_at > now() - interval '30 days') THEN
    RAISE EXCEPTION 'PLATE_TAKEN: % (%)', NEW.plate, r.status USING ERRCODE = '23505';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    UPDATE plate_registry SET status = CASE WHEN current_setting('nemesis.plate_lost', true) = 'on' THEN 'ELVESZETT' ELSE 'VISSZAVONT' END, revoked_at = now()
      WHERE plate = OLD.plate AND vehicle_id = NEW.id AND status = 'AKTIV';
  END IF;
  INSERT INTO plate_registry (plate, vehicle_id, template, status) VALUES (NEW.plate, NEW.id, NEW.plate_template, 'AKTIV')
    ON CONFLICT (plate) DO UPDATE SET vehicle_id = EXCLUDED.vehicle_id, template = EXCLUDED.template, status = 'AKTIV', issued_at = now(), revoked_at = NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER vehicles_plate_registry AFTER INSERT OR UPDATE OF plate ON vehicles FOR EACH ROW EXECUTE FUNCTION plate_registry_guard();
CREATE TABLE plate_blocklist (word text PRIMARY KEY);
INSERT INTO plate_blocklist VALUES ('RENDOR'),('POLICE'),('MENTO'),('TUZOLTO'),('TAXI'),('NAV'),('KORMANY'),('ADMIN'),('NEMESIS'),('NRSZ'),('NMSZ'),('NKSZ');
""")
P("""
-- ===================== 5. EGYENRUHÁK ÉS MUNKARUHÁK =====================
ALTER TABLE clothing_defs ADD COLUMN workwear_professions text[], ADD COLUMN inmate_only boolean NOT NULL DEFAULT false, ADD COLUMN asset_code text, ADD COLUMN role_hu text;""")
for u in UNIFORMS:
    P(f"""INSERT INTO item_catalog (code, name, category, weight_g, base_price, sold_in_shops) VALUES ({q(u['code'])}, {q(u['name'])}, 'Ruházat', {u.get('weight', 1100)}, 0, false) ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name;""")
    P(f"""INSERT INTO clothing_defs (item_code, nemesis_code, slot, gender, style, color, warmth, uniform_institution_code, uniform_min_rank, workwear_professions, inmate_only, asset_code, role_hu)
  VALUES ({q(u['code'])}, {q(u['nemesis_code'])}, {q(u['slot'])}, 'U', {q(u['style'])}, {q(u['color'])}, {u.get('warmth', 1)}, {q(u.get('institution'))}, {q(u.get('min_rank'))}, {('ARRAY[' + ','.join(q(p) for p in u['professions']) + ']') if u.get('professions') else 'NULL'}, {q(bool(u.get('inmate')))}, {q('HU-UNIFORM-' + u['code'])}, {q(u['role'])})
  ON CONFLICT (item_code) DO UPDATE SET uniform_institution_code = EXCLUDED.uniform_institution_code, uniform_min_rank = EXCLUDED.uniform_min_rank, workwear_professions = EXCLUDED.workwear_professions, inmate_only = EXCLUDED.inmate_only, asset_code = EXCLUDED.asset_code, role_hu = EXCLUDED.role_hu, slot = EXCLUDED.slot;""")
P("""
-- ===================== 6. ASSET ENGINE – központi eszköznyilvántartás =====================
CREATE TABLE asset_registry (
  id text PRIMARY KEY CHECK (id ~ '^HU-[A-Z0-9_-]{3,60}$'),
  category text NOT NULL CHECK (category IN ('BRAND_LOGO','EMBLEM','LIVERY','PLATE','UNIFORM','WORKWEAR','VEHICLE_LOCALIZATION','FIVEM_RESOURCE','DOCUMENT')),
  name_hu text NOT NULL,
  version text NOT NULL CHECK (version ~ '^[0-9]+\\.[0-9]+\\.[0-9]+$'),
  files jsonb NOT NULL DEFAULT '[]'::jsonb,       -- [{path, bytes, sha256, role}]
  total_bytes bigint NOT NULL DEFAULT 0,
  checksum text NOT NULL,                          -- a fájlok sha256-jainak sha256-ja (eszközszintű ellenőrzőösszeg)
  source text NOT NULL,                            -- pl. „saját, generált SVG (assets-hu/tools/build_assets.py)”
  license text NOT NULL CHECK (license IN ('SAJAT_CC0','SAJAT_PROJEKT','LICENCELT','ISMERETLEN','TILTOTT')),
  license_note text,
  platforms text[] NOT NULL DEFAULT '{}',          -- WEB, FIVEM, GTA6
  dependencies text[] NOT NULL DEFAULT '{}',       -- más asset_registry.id-k
  model_id text,                                   -- FiveM: eredeti GTA V modellnév; GTA VI: csak hivatalos azonosító
  texture_id text,                                 -- ellenőrzött textúra-azonosító (pl. vehshare/plate01), ha van
  min_engine_version text NOT NULL DEFAULT '11.0.0',
  status_flags text[] NOT NULL DEFAULT '{}' CHECK (status_flags <@ ARRAY['CONCEPT_ONLY','SOURCE_READY','GAME_ASSET_READY','STATICALLY_VALIDATED','FIVEM_CLIENT_TESTED','BLOCKED_BY_TOOLS','BLOCKED_BY_GTA_VI']::text[]),
  integration_status text NOT NULL DEFAULT 'CSAK_WEB',
  enabled boolean NOT NULL DEFAULT true,
  last_check jsonb,                                -- az utolsó szerveroldali ellenőrzés eredménye
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX asset_registry_category ON asset_registry(category);
""")
print('\n'.join(out))
