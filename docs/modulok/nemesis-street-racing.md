# nemesis-street-racing – Utcai versenyek

> SDK-azonosító: `crime.racing` · Verzió: `7.1.0-dev` · Függőségek: crime.core ^7
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
Legális és illegális versenyek: útvonal ellenőrzőpontokkal, nevezési díj letétszámlára, díjazás és jutalék a letétből, visszalépés / elmaradás visszatérítéssel, versenyzői statisztika. Időmérés kizárólag Game Bridge-ről.

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- `GET|POST /api/uw/races`
- `POST /api/uw/races/{enter,withdraw,start,finish}`

## Adatok
`races`, `race_entries`, `race_checkpoint_events`, `racer_stats`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
Szervezés, nevezés, rajt `MODULE_DISABLED`; visszalépés, lezárás, lefújás (visszatérítés) működik.

## Állapot
IMPLEMENTED + TESTED (Mock időméréssel); valódi járműmozgás BLOCKED_BY_GAME_ADAPTER.

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/underworld/…`), a modul kapuzása `LifeCore.requireModule('crime.racing', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
