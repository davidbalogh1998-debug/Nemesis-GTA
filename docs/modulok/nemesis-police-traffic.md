# nemesis-police-traffic – Közlekedésrendészet

> SDK-azonosító: `police.traffic` · Verzió: `8.0.0-dev` · Függőségek: police.org ^8.0.0-dev
> Élő manifest (események, jogosultságok, játékadapter): Adminisztráció → Állam / SDK modulok, vagy a modulnyilvántartás API-ja.

## Mit csinál
Igazoltatás jogalappal; személyazonosság, jogosítvány, forgalmi, biztosítás és körözés ellenőrzése a meglévő nyilvántartásból (naplózva); közlekedési bírság a 4.0 bírságrendszerrel (törvénytartomány, büntetőpont, jogosítvány-visszavonás a ponthatárnál) indexelt idempotenciakulccsal; fix és mobil traffipax-nyilvántartás; sebességmérési és rendszámfelismerési esemény CSAK játékadapter-eseményként; körözött járművek (csak bejelentett / körözött – a be nem jelentett lopás nem találat); baleseti jegyzőkönyv; lefoglalás, autómentő-értesítés, telephely, ellenőrzött kiadás (csak tulajdonosnak, érvényes forgalmival és biztosítással, díj a főkönyvön).

Minden mechanika **fiktív, absztrakt videojáték-mechanika**. Valós rendőrségi, taktikai vagy biometrikus eljárást nem modellez, valós személyes adatot nem kezel.

## API
- `POST /api/police/traffic/stops`
- `POST /api/police/traffic/stops/:id/check`
- `POST /api/police/traffic/stops/:id/close`
- `POST /api/police/traffic/fines`
- `GET/POST /api/police/traffic/cameras`
- `GET /api/police/traffic/speed`
- `POST /api/police/traffic/speed/:id`
- `GET /api/police/traffic/anpr`
- `GET /api/police/traffic/wanted`
- `POST /api/police/traffic/accidents`
- `POST/GET /api/police/traffic/impounds`
- `GET /api/police/traffic/impounds/mine`
- `POST /api/police/traffic/impounds/:id/release`
- `POST /api/police/traffic/impounds/:id/lift`
- Game Bridge: SPEED_EVENT, PLATE_READ

## Adatok
traffic_stops, traffic_cameras, traffic_speed_events, anpr_events, accident_reports, vehicle_impounds; 4.0: fines (idempotency_key), license_points, character_licenses (suspended_until), vehicles

## Jogosultság és szolgálat
- Minden IC művelet a `PoliceCore.officer()` kapun megy át: rendőrségi tagság + rangjog ∪ egységjog; az egységjogok és (a `police_offduty_access = 0` alapbeállítással) minden rendőrségi jog **csak szolgálatban** él.
- Aktív fegyelmi felfüggesztés alatt: `SUSPENDED`. Nem rendőr / OOC admin: 403 – a tulajdonosi szerepkör konfigurációs, nem IC jogosultság.
- Saját maga, illetve ugyanazon felhasználó másik karaktere elleni intézkedés: `SELF` / `SAME_USER`.

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interaction Engine), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens, hash-láncolt tétel), a közös inventoryt (`item_events`) és a CORE 4.0 állami nyilvántartásokat használja. Moduláris monolit: ugyanabban a NestJS-folyamatban fut.

## Kikapcsolás
A modul végpontjai `MODULE_DISABLED` hibával utasulnak el; az adatok megmaradnak. (A kikapcsolás kapuja a közös `requireModule`; a rendőrségi modulok kikapcsolását külön e2e teszt nem ellenőrzi.)

## Állapot
IMPLEMENTED + TESTED; sebességmérés és rendszámolvasás MOCK_ONLY.

## Fejlesztői megjegyzések
- Kód: `apps/api/src/police/`; tesztek: `apps/api/test/core80.e2e.spec.ts`.
- Pénzmozgás csak `LifeCore.charge` / `ledger.post` idempotenciakulccsal; tárgymozgás csak konténercserével (másolat nélkül) és `item_events` naplóval.
- Fizikai játékműveletet igénylő lépést csak hiteles Game Bridge-esemény igazolhat; a Mock adapter csak `is_test` fiókon működik és élesben tiltott. Amíg nincs hiteles adapter, a fizikai rész **nem működő GTA VI script**.
