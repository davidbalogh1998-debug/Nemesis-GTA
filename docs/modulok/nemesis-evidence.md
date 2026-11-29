# nemesis-evidence – Bizonyítékok

> SDK-azonosító: `crime.evidence` · Verzió: `7.1.0-dev` · Függőségek: crime.core ^7
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
Nyomok rejtett tényekkel (szintenkénti felfedés az adott esetben), helyszínelés és laborvizsgálat az Interakciós keretrendszeren, hozzáférés-kezelés (begyűjtő / eset-résztvevő / vezető / kifejezett jog), hash-láncolt kezelési napló, CORE 4.0 esetbizonyíték → bíróság.

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- rendőr: GET /api/uw/police/evidence, POST /api/uw/police/evidence/grant
- interakciók: HELYSZINELES, LABORVIZSGALAT
- tulajdonos: POST /api/uw/owner/evidence/audit, GET /api/uw/owner/evidence/:id/verify

## Adatok
`crime_evidence`, `crime_evidence_facts`, `crime_evidence_reveals`, `crime_evidence_access`, `crime_evidence_log`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
Helyszínelés / laborvizsgálat nem indítható; új akció nem hagy nyomot; a meglévő nyomok olvashatók.

## Állapot
IMPLEMENTED + TESTED; a játékbeli helyszíni jelenlét BLOCKED_BY_GAME_ADAPTER.

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/underworld/…`), a modul kapuzása `LifeCore.requireModule('crime.evidence', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
