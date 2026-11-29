# nemesis-burglary – Betörés

> SDK-azonosító: `crime.burglary` · Verzió: `7.1.0-dev` · Függőségek: crime.core ^7
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
Lakás-, ingatlan- és üzleti betörés (7.1-ben különvált a rablástól): saját, kulccsal használt, saját alt- vagy kezdővédelem alatti karakter ingatlana nem célpont; tulajdonosi értesítés tettes nélkül.

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- a Crime Engine végpontjai

## Adatok
`crime_defs (category = BURGLARY)`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
Új betörés `MODULE_DISABLED`; a futó visszatérítéssel zárul.

## Állapot
IMPLEMENTED + TESTED; fizikai lépések BLOCKED_BY_GAME_ADAPTER.

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/underworld/…`), a modul kapuzása `LifeCore.requireModule('crime.burglary', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
