# nemesis-police-cameras – Rendőrségi kamerák

> SDK-azonosító: `police.cameras` · Verzió: `8.0.0-dev` · Függőségek: police.org ^8.0.0-dev
> Élő manifest (események, jogosultságok, játékadapter): Adminisztráció → Állam / SDK modulok, vagy a modulnyilvántartás API-ja.

## Mit csinál
Térfigyelő kamerák katalógusa térképi hellyel (telepítés tulajdonosi joggal, indoklással), testkamera (kivett eszközzel) és autókamera események, rendszámolvasó események, bizonyítékhoz rendelés, beállítható megőrzés (a bizonyítékhoz rendelt felvétel nem törlődik). Csak eseménymetaadat: valódi kamerakép, játékos-számítógép megfigyelése vagy hamis élő videó nincs; a metaadatban személyazonosság nem tárolódik. Minden megtekintés naplózott.

Minden mechanika **fiktív, absztrakt videojáték-mechanika**. Valós rendőrségi, taktikai vagy biometrikus eljárást nem modellez, valós személyes adatot nem kezel.

## API
- `GET /api/police/cameras`
- `GET /api/police/recordings`
- `POST /api/police/recordings/:id/attach`
- `POST /api/police/bodycam`
- tulajdonos: POST /api/owner/police/cameras
- Game Bridge: CAMERA_EVENT

## Adatok
cctv_cameras, camera_recordings, camera_access_log

## Jogosultság és szolgálat
- Minden IC művelet a `PoliceCore.officer()` kapun megy át: rendőrségi tagság + rangjog ∪ egységjog; az egységjogok és (a `police_offduty_access = 0` alapbeállítással) minden rendőrségi jog **csak szolgálatban** él.
- Aktív fegyelmi felfüggesztés alatt: `SUSPENDED`. Nem rendőr / OOC admin: 403 – a tulajdonosi szerepkör konfigurációs, nem IC jogosultság.
- Saját maga, illetve ugyanazon felhasználó másik karaktere elleni intézkedés: `SELF` / `SAME_USER`.

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interaction Engine), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens, hash-láncolt tétel), a közös inventoryt (`item_events`) és a CORE 4.0 állami nyilvántartásokat használja. Moduláris monolit: ugyanabban a NestJS-folyamatban fut.

## Kikapcsolás
A modul végpontjai `MODULE_DISABLED` hibával utasulnak el; az adatok megmaradnak. (A kikapcsolás kapuja a közös `requireModule`; a rendőrségi modulok kikapcsolását külön e2e teszt nem ellenőrzi.)

## Állapot
IMPLEMENTED + TESTED; a kameraesemények MOCK_ONLY.

## Fejlesztői megjegyzések
- Kód: `apps/api/src/police/`; tesztek: `apps/api/test/core80.e2e.spec.ts`.
- Pénzmozgás csak `LifeCore.charge` / `ledger.post` idempotenciakulccsal; tárgymozgás csak konténercserével (másolat nélkül) és `item_events` naplóval.
- Fizikai játékműveletet igénylő lépést csak hiteles Game Bridge-esemény igazolhat; a Mock adapter csak `is_test` fiókon működik és élesben tiltott. Amíg nincs hiteles adapter, a fizikai rész **nem működő GTA VI script**.
