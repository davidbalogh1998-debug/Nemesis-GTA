-- CORE 11.1 / 12.0 – teljesítmény: a nagy (760 ezer főkönyvi tételes) teszt-DB lekérdezésterv-vizsgálata alapján (docs/TELJESITMENY_12.0.md)
-- 1) Rendőrségi személykeresés: sok találat esetén (pl. gyakori névrész) a rendezés miatt a teljes táblát végigolvasta (12 ms / hívás, terhelés alatt 32 ms).
--    A rendezett részindexszel a tervező az első 10 találatnál megáll (0,1 ms). Kevés találatnál a meglévő trigram-indexek maradnak (változatlan).
CREATE INDEX IF NOT EXISTS characters_active_name_order ON characters (last_name, first_name) WHERE status <> 'ARCHIVED';
-- 2) Rendőrségi parancsnoki bírságlista (intézményenként a legutóbbi 200): eddig teljes táblaolvasás + rendezés (14,5 ms), indexszel 1,0 ms.
CREATE INDEX IF NOT EXISTS fines_institution_created ON fines (institution_id, created_at DESC);
