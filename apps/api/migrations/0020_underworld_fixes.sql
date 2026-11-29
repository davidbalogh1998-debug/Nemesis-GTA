-- CORE 7.0 javítások (a tesztek alapján)
-- 1) egy helyszínen egyszerre egy aktív esemény: a NULL célpont is ütközzön (NULL ≠ NULL a sima egyedi indexben)
DROP INDEX IF EXISTS crime_runs_one_active_per_location;
CREATE UNIQUE INDEX crime_runs_one_active_per_location ON crime_runs (location_id, COALESCE(target_ref, '')) WHERE state IN ('PLANNING','ACTIVE') AND location_id IS NOT NULL;
