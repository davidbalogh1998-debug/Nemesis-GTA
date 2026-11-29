# nemesis-vehicle-crime – Járműbűnözés

> SDK-azonosító: `crime.vehicle` · Verzió: `7.1.0-dev` · Függőségek: crime.core ^7
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
Lopás (a bűnügyi állapot külön a tulajdonjogtól, csak a birtokos változik), bontó, tulajdonosi bejelentés, körözés, rendőri visszaszerzés, biztosítás (egyszer, naplózott kibocsátás), előzmények.

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- `GET /api/uw/vehicles`
- `POST /api/uw/vehicles/{report,claim}`
- rendőr: GET /api/uw/police/wanted, POST /api/uw/police/recover, GET /api/uw/police/vehicle-history

## Adatok
`vehicle_crime_status`, `vehicle_crime_events`, `vehicles.holder_character_id`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
Lopás / bontó nem tervezhető; bejelentés, kárigény, visszaszerzés továbbra is működik (az áldozat jogai nem függnek a modultól).

## Állapot
IMPLEMENTED + TESTED; a valódi járműbirtoklás BLOCKED_BY_GAME_ADAPTER.

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/underworld/…`), a modul kapuzása `LifeCore.requireModule('crime.vehicle', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
