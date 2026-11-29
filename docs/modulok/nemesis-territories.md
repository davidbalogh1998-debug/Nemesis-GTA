# nemesis-territories – Területek és befolyás

> SDK-azonosító: `crime.territory` · Verzió: `7.1.0-dev` · Függőségek: crime.groups ^7
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
A határ a Térképszerkesztőben (TERRITORY típus, mindig STAFF láthatóság), típus: NORMAL / NEUTRAL / PROTECTED. Befolyás a felderítő küldetésből, rivális pontvesztés, irányítás küszöbbel, ciklusjutalom (területenként és ciklusonként egyszer, a kibocsátási kereten belül), befolyáscsökkenés, rangsor.

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- `GET /api/uw/territories`
- tulajdonos: POST /api/uw/owner/territories/list, PATCH /api/uw/owner/territories/:id

## Adatok
`territories`, `territory_influence`, `territory_events`, `territory_reward_cycles`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
A ciklus nem fut (nincs jutalom, nincs csökkenés), a felderítés nem tervezhető; az adatok megmaradnak.

## Állapot
IMPLEMENTED + TESTED; a játékbeli jelenlét a területen BLOCKED_BY_GAME_ADAPTER.

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/underworld/…`), a modul kapuzása `LifeCore.requireModule('crime.territory', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
