-- CORE 8.1 – kétszintű illegális kibocsátási keret: a nagy kockázatú események (kockázat >= crime_highrisk_min_risk) külön heti
-- karakterkeretből fizetnek, így egyszeri jutalmuk lehet magasabb, de hosszú távon ezek is korlátosak. A meglévő sorok: ROUTINE.
ALTER TABLE uw_emissions ADD COLUMN tier text NOT NULL DEFAULT 'ROUTINE' CHECK (tier IN ('ROUTINE', 'HIGH'));
CREATE INDEX uw_emissions_char_tier ON uw_emissions (character_id, tier, day) WHERE character_id IS NOT NULL;
