# nemesis-illegal-economy – Illegális gazdaság

> SDK-azonosító: `crime.economy` · Verzió: `7.1.0-dev` · Függőségek: crime.core ^7
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
Tisztázatlan pénz (DIRTY_CASH számla ugyanazon a főkönyvön, külön jogcímekkel), absztrakt tisztázás (díj, napi keret, átfutás), rendőrségi elkobzás, eredménykimutatás, valamint 7.1: auditált kibocsátási napló, legális–illegális összehasonlítás, inflációs pillanatképek, visszaélés-jelentés. Fiktív pénzügyi minijáték NINCS (lásd megfelelőségi táblázat).

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- `GET|POST /api/uw/launder`
- `GET /api/uw/report`
- rendőr: POST /api/uw/police/confiscate
- tulajdonos: GET /api/uw/owner/economy/{emissions,compare,inflation}, POST /api/uw/owner/economy/{snapshot,abuse,audit}

## Adatok
`laundering_jobs`, `uw_emissions`, `uw_emission_days`, `economy_daily_snapshots`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
Új tisztázás `MODULE_DISABLED`; a már elindítottak lezárulnak (a pénz nem ragad be); az elkobzás (rendőrség) és a jelentések elérhetők.

## Állapot
IMPLEMENTED + TESTED; pénzügyi minijáték NOT_IMPLEMENTED.

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/underworld/…`), a modul kapuzása `LifeCore.requireModule('crime.economy', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
