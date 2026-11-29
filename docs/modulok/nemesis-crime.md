# nemesis-crime – Crime Engine (bűnözési keretrendszer)

> SDK-azonosító: `crime.core` · Verzió: `7.1.0-dev` · Függőségek: core.sdk ^6, life.interactions ^6
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
Bűncselekmény-típusok katalógusa (`crime_defs`), a futások szerveroldali állapotgépe (PLANNING → ACTIVE → SUCCEEDED / FAILED / ABORTED / EXPIRED), résztvevők és szerepek, fejtörős lépések az Interakciós keretrendszeren (`BUNOZES_LEPES`), fizikai lépések a Game Bridge-ről, lezárás (jutalom, zsákmány, hírnév, tapasztalat, várakozás, nyom), késleltetett rendőrségi riasztás.

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- `GET /api/uw/crimes`
- `GET /api/uw/crimes/targets`
- `GET|POST /api/uw/runs`
- `POST /api/uw/runs/{join,leave,start,stage,guess,submit,abort}`
- tulajdonos: GET /api/uw/owner/{runs,stats}, POST /api/uw/owner/runs/:id/resolve, PATCH /api/uw/owner/defs/:code, POST /api/uw/owner/defs/:code/clone

## Adatok
`crime_defs`, `crime_runs`, `crime_run_participants`, `crime_run_stages`, `crime_cooldowns`, `crime_events`, `uw_emissions`, `uw_emission_days`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
Új tervezés, csatlakozás, indítás `MODULE_DISABLED`; a már futó akció lejáratkor jutalom nélkül, a felhasznált felszerelés visszaadásával zárul; a tulajdonos indoklással kézzel is lezárhatja (`ABORT_REFUND`). Mivel ez az alapmodul, a ráépülő modulokat előbb ki kell kapcsolni.

## Állapot
IMPLEMENTED + TESTED (szerveroldali logika); a fizikai lépések BLOCKED_BY_GAME_ADAPTER (csak Mock).

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/underworld/…`), a modul kapuzása `LifeCore.requireModule('crime.core', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
