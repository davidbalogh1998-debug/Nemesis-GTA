# nemesis-blackmarket – Feketepiac

> SDK-azonosító: `crime.blackmarket` · Verzió: `7.1.0-dev` · Függőségek: crime.core ^7
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
Zárt piac (csoporttag / ismertség / titkosított telefon, egyébként 404): ritkaság, korlátozott készlet, napi pótlás, kereslet- és készletfüggő NFt-ár, csoportos kereskedés, kockázati esemény (névtelen bejelentés). A felvásárlás 7.1 óta a globális és a karakterenkénti kibocsátási kereten belül.

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- `GET /api/uw/market`
- `POST /api/uw/market/trade`
- `GET /api/uw/market/history`
- tulajdonos: PATCH /api/uw/owner/market/:code

## Adatok
`blackmarket_items`, `blackmarket_trades`, `uw_emissions (MARKET_BUYBACK)`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
Lista és kereskedés `MODULE_DISABLED`; az előzmények olvashatók.

## Állapot
IMPLEMENTED + TESTED.

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/underworld/…`), a modul kapuzása `LifeCore.requireModule('crime.blackmarket', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
