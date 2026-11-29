# nemesis-police-radio – Szolgálati rádió (Connect)

> SDK-azonosító: `police.radio` · Verzió: `8.0.0-dev` · Függőségek: police.org ^8.0.0-dev
> Élő manifest (események, jogosultságok, játékadapter): Adminisztráció → Állam / SDK modulok, vagy a modulnyilvántartás API-ja.

## Mit csinál
Öt rendőrségi Connect-csatorna (központi, járőr, közlekedés, bűnügy, különleges). Hozzáférés: intézményi tagság + `dispatch.radio` írási jog + aktív szolgálat ugyanabban az intézményben + (egységcsatornánál) a megfelelő egységtípusú beosztás. A szolgálatkötött csatornáknál a hozzáférési gyorsítótár kikerülve – szolgálat végén azonnal megszűnik.

Minden mechanika **fiktív, absztrakt videojáték-mechanika**. Valós rendőrségi, taktikai vagy biometrikus eljárást nem modellez, valós személyes adatot nem kezel.

## API
- `GET /api/connect/channels`
- `GET/POST /api/connect/channels/:id/messages (a meglévő Connect API)`

## Adatok
chat_channels (required_duty, required_unit_kinds oszlopokkal), chat_messages

## Jogosultság és szolgálat
- Minden IC művelet a `PoliceCore.officer()` kapun megy át: rendőrségi tagság + rangjog ∪ egységjog; az egységjogok és (a `police_offduty_access = 0` alapbeállítással) minden rendőrségi jog **csak szolgálatban** él.
- Aktív fegyelmi felfüggesztés alatt: `SUSPENDED`. Nem rendőr / OOC admin: 403 – a tulajdonosi szerepkör konfigurációs, nem IC jogosultság.
- Saját maga, illetve ugyanazon felhasználó másik karaktere elleni intézkedés: `SELF` / `SAME_USER`.

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interaction Engine), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens, hash-láncolt tétel), a közös inventoryt (`item_events`) és a CORE 4.0 állami nyilvántartásokat használja. Moduláris monolit: ugyanabban a NestJS-folyamatban fut.

## Kikapcsolás
Nem modulkapcsolós: a csatornák hozzáférését a Connect jogosultság-ellenőrzése adja.

## Állapot
Szöveges rádió: IMPLEMENTED + TESTED. Hangalapú rádió (LiveKit): NEM TESZTELT – nem jelölhető működőnek, amíg valódi LiveKit-teszt nem történt. A modul nem modulkapcsolós (a Connect-hozzáférés része).

## Fejlesztői megjegyzések
- Kód: `apps/api/src/police/`; tesztek: `apps/api/test/core80.e2e.spec.ts`.
- Pénzmozgás csak `LifeCore.charge` / `ledger.post` idempotenciakulccsal; tárgymozgás csak konténercserével (másolat nélkül) és `item_events` naplóval.
- Fizikai játékműveletet igénylő lépést csak hiteles Game Bridge-esemény igazolhat; a Mock adapter csak `is_test` fiókon működik és élesben tiltott. Amíg nincs hiteles adapter, a fizikai rész **nem működő GTA VI script**.
