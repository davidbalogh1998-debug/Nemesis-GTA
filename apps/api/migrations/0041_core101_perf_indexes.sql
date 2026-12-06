-- CORE 10.1 – teljesítmény: a rendőrségi névkereső (MDT) `LIKE '%…%'` keresése trigram-indexet kap (korábban teljes táblabejárás).
-- A főkönyv indexeit, triggereit és védelmeit ez a migráció nem érinti.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS characters_name_lf_trgm ON characters USING gin (lower(last_name || ' ' || first_name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS characters_name_fl_trgm ON characters USING gin (lower(first_name || ' ' || last_name) gin_trgm_ops);
