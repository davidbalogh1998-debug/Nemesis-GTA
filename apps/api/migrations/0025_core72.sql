-- CORE 7.2: pénzügyi minijáték a tisztázáshoz, fizikai bűnözési lépés az Interaction Engine-ben
ALTER TABLE laundering_jobs ADD COLUMN IF NOT EXISTS minigame_status text CHECK (minigame_status IN ('SUCCESS','FAILED'));
ALTER TABLE laundering_jobs ADD COLUMN IF NOT EXISTS minigame_type text;
INSERT INTO interaction_defs(code, name, type, duration_ms, cooldown_s, module_id, config, interruptible)
SELECT 'PENZUGYI_MINIJATEK', 'Pénzügyi minijáték (fiktív)', 'BUNOZES', 4000, 0, 'crime.economy', '{}', true
WHERE NOT EXISTS (SELECT 1 FROM interaction_defs WHERE code = 'PENZUGYI_MINIJATEK');
INSERT INTO interaction_defs(code, name, type, duration_ms, cooldown_s, module_id, config, interruptible)
SELECT 'BUNOZES_FIZIKAI', 'Bűnözési fizikai lépés (Game Bridge)', 'BUNOZES', 0, 0, 'crime.core', '{"adapterOnly": true}', false
WHERE NOT EXISTS (SELECT 1 FROM interaction_defs WHERE code = 'BUNOZES_FIZIKAI');
