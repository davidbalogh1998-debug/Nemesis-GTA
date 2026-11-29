-- CORE 6.1 – teljesítmény (a főkönyv integritásvédelme VÁLTOZATLAN; ez a migráció csak indexeket és azonosító-kiosztást érint)

-- 1) „public_id = $1 OR id::text = $2” keresések: az id::text kifejezésre nem volt index, ezért a lekérdezés minden hívásnál
--    teljes táblaolvasást végzett (karakterkeresés: 13 841 hívás / perc terhelés alatt). Kifejezés-indexszel BitmapOr index-keresés lesz.
CREATE INDEX IF NOT EXISTS characters_id_text ON characters ((id::text));
CREATE INDEX IF NOT EXISTS users_id_text ON users ((id::text));
CREATE INDEX IF NOT EXISTS map_locations_id_text ON map_locations ((id::text));
CREATE INDEX IF NOT EXISTS properties_id_text ON properties ((id::text));
CREATE INDEX IF NOT EXISTS businesses_id_text ON businesses ((id::text));
CREATE INDEX IF NOT EXISTS employment_contracts_id_text ON employment_contracts ((id::text));
CREATE INDEX IF NOT EXISTS market_listings_id_text ON market_listings ((id::text));
CREATE INDEX IF NOT EXISTS chat_channels_id_text ON chat_channels ((id::text));
CREATE INDEX IF NOT EXISTS voice_rooms_id_text ON voice_rooms ((id::text));
CREATE INDEX IF NOT EXISTS shops_id_text ON shops ((id::text));
CREATE INDEX IF NOT EXISTS shipments_id_text ON shipments ((id::text));
CREATE INDEX IF NOT EXISTS property_furniture_id_text ON property_furniture ((id::text));

-- 2) számla keresése tulajdonos + fajta szerint (owner_type nélkül) – átutalás címzettje, egyenleg
CREATE INDEX IF NOT EXISTS ledger_accounts_owner_id_kind ON ledger_accounts (owner_id, kind) WHERE owner_id IS NOT NULL;

-- 3) LIFE nyilvános azonosítók: a közös számlálósor (life_counters) forró sor volt – az UPDATE a sort a tranzakció végéig zárolta,
--    így pl. minden SMS és interakció sorban állt (átlag 52 ms várakozás). Helyette előtagonkénti SZEKVENCIA (nem tranzakciós, nincs zár).
--    Következmény: visszagörgetett tranzakció „elhasznált” azonosítót hagyhat (hézag a számozásban) – ez a nyilvános azonosítóknál megengedett.
DO $$
DECLARE r record; seqname text;
BEGIN
  FOR r IN SELECT x.p, COALESCE(c.n, 0) AS n FROM unnest(ARRAY['BIZ','BTR','HAL','IX','KAP','KEP','SMS','SRL','TAXI','NMS-AS']) AS x(p)
           LEFT JOIN life_counters c ON c.prefix = x.p LOOP
    seqname := 'life_seq_' || lower(regexp_replace(r.p, '[^A-Za-z0-9]', '_', 'g'));
    EXECUTE format('CREATE SEQUENCE IF NOT EXISTS %I START 1', seqname);
    IF r.n > 0 THEN EXECUTE format('SELECT setval(%L, %s, true)', seqname, r.n); END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION life_next_id(p text, pad int DEFAULT 6) RETURNS text LANGUAGE plpgsql AS $$
DECLARE s regclass := to_regclass('life_seq_' || lower(regexp_replace(p, '[^A-Za-z0-9]', '_', 'g'))); n bigint;
BEGIN
  IF s IS NOT NULL THEN n := nextval(s);
  ELSE -- ismeretlen (új) előtag: a korábbi számlálótábla (ritka, nem forró)
    INSERT INTO life_counters(prefix, n) VALUES (p, 1) ON CONFLICT (prefix) DO UPDATE SET n = life_counters.n + 1 RETURNING life_counters.n INTO n;
  END IF;
  RETURN p || '-' || lpad(n::text, pad, '0');
END $$;
