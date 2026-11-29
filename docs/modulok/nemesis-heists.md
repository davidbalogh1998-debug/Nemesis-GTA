# nemesis-heists – Nagy akciók (heist)

> SDK-azonosító: `crime.heist` · Verzió: `7.1.0-dev` · Függőségek: crime.core ^7, crime.groups ^7
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
Többszereplős, szerepalapú akciók: bank, ékszerbolt, kaszinó, raktár, pénzszállító + tulajdonosi másolattal létrehozott típusok. Szerepek min/max létszámmal, csoportszint, fogyó felszerelés, szerephez kötött lépések.

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- a Crime Engine végpontjai

## Adatok
`crime_defs (category = HEIST)`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
Új heist nem tervezhető / indítható; a futó heist lejáratkor visszatérítéssel zárul.

## Állapot
IMPLEMENTED + TESTED; fizikai lépések BLOCKED_BY_GAME_ADAPTER.

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/underworld/…`), a modul kapuzása `LifeCore.requireModule('crime.heist', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
