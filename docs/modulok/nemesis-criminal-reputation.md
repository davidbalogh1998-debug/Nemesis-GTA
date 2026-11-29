# nemesis-criminal-reputation – Bűnözői hírnév

> SDK-azonosító: `crime.reputation` · Verzió: `7.1.0-dev` · Függőségek: crime.core ^7
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
Egyéni alvilági ismertség (szintnévvel), kategóriánkénti küldetéstapasztalat, szervezeti hírnév és szint, tagi megbízhatóság. Csak a saját karakter látja; a tulajdonos indoklással.

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- `GET /api/uw/reputation`

## Adatok
`criminal_reputation`, `criminal_reputation_events`, `criminal_experience`, `crime_group_rep_events`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
A hírnév nem változik (a lezárás kihagyja), a meglévő érték olvasható.

## Állapot
IMPLEMENTED + TESTED.

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/underworld/…`), a modul kapuzása `LifeCore.requireModule('crime.reputation', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
