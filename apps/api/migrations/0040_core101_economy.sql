-- CORE 10.1 – gazdasági és teljesítményjavítás: értékarányos biztosítás (casco-csomag), bányászat (változó kapacitás,
-- új lelőhelyek, keresletalapú nyersanyag-felvásárlás), indexek a lassú, nem pénzügyi végpontokhoz.

-- biztosítás: a megkötéskori casco-csomag és önrésze a járművön (a kárrendezés ezt használja)
ALTER TABLE vehicles ADD COLUMN casco_package text, ADD COLUMN casco_deductible_bps int CHECK (casco_deductible_bps BETWEEN 0 AND 10000);

-- bányászat: változó kitermelési kapacitás – a feladatonkénti hozam a lelőhely telítettségével arányosan csökken (min_yield_pct-ig)
ALTER TABLE resource_nodes ADD COLUMN min_yield_pct int NOT NULL DEFAULT 40 CHECK (min_yield_pct BETWEEN 1 AND 100);
INSERT INTO item_catalog (code, name, category, weight_g, base_price, sold_in_shops, is_raw, storage_class, production_category, unit) VALUES
  ('KAVICS', 'Kavics', 'Nyersanyag', 1000, 18, false, true, 'OMLESZTETT', 'Építőanyagok', 'kg'),
  ('AGYAG', 'Agyag', 'Nyersanyag', 1000, 30, false, true, 'OMLESZTETT', 'Építőanyagok', 'kg')
ON CONFLICT (code) DO NOTHING;
INSERT INTO resource_nodes (code, kind, name, item_code, capacity, available, regen_per_day, per_task_max, operating_cost, required_tool) VALUES
  ('BANYA_KAVICS', 'MINING', 'Dunamenti kavicsbánya', 'KAVICS', 9000, 9000, 900, 500, 2000, NULL),
  ('BANYA_AGYAG', 'MINING', 'Alföldi agyagbánya', 'AGYAG', 6000, 6000, 600, 400, 2500, NULL),
  ('BANYA_MESZKO2', 'MINING', 'Bükki mészkőfejtő', 'MESZKO', 5000, 5000, 450, 300, 4000, 'CSAKANY')
ON CONFLICT (code) DO NOTHING;

-- keresletalapú termelés: NPC nyersanyag-felvásárlás (fedezett keresleti keretből; a cég a saját telephelyi készletéből teljesít)
ALTER TABLE demand_profiles DROP CONSTRAINT IF EXISTS demand_profiles_kind_check;
ALTER TABLE demand_profiles ADD CONSTRAINT demand_profiles_kind_check CHECK (kind IN ('TAXI', 'COURIER', 'FREIGHT', 'SERVICE', 'CONSTRUCTION', 'RETAIL', 'TOW', 'ROADWORK', 'SECURITY', 'NEWS', 'RAW_SUPPLY'));
INSERT INTO demand_profiles (code, kind, name, base_per_day, price_min, price_max, price_elasticity_pct, params, test_only, active) VALUES
  ('NPC_NYERSANYAG', 'RAW_SUPPLY', 'Építőipari nyersanyag-felvásárlás (NPC)', 12, 20000, 150000, 40, '{"items": ["HOMOK", "KAVICS", "AGYAG", "MESZKO", "VASERC"], "maxQty": 6000}', false, true)
ON CONFLICT (code) DO NOTHING;
