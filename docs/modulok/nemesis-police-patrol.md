# nemesis-police-patrol – Járőrözés és diszpécser

> SDK-azonosító: `police.patrol` · Verzió: `8.0.0-dev` · Függőségek: police.org ^8.0.0-dev
> Élő manifest (események, jogosultságok, játékadapter): Adminisztráció → Állam / SDK modulok, vagy a modulnyilvántartás API-ja.

## Mit csinál
Járőregység (típus szerinti hívójel J-/K-/T-/B-/N-, kivett szolgálati jármű, terület, legénység), státuszok (szabad, úton, helyszínen, foglalt, szünet, szállítás), eseményhez rendelés (4.0 diszpécser), erősítéskérés és vállalás, szolgálati jelentés szerver által számolt statisztikával, műszaknapló, élő tábla. A 7.1 bűnözési események konfigurálható riasztást adnak (kategória, prioritás, késleltetés, részletesség) – az elkövető személyazonossága soha nem kerül a riasztásba. Élesben egységpozíció csak hiteles játékadapterből (GAME_BRIDGE) jelenik meg.

Minden mechanika **fiktív, absztrakt videojáték-mechanika**. Valós rendőrségi, taktikai vagy biometrikus eljárást nem modellez, valós személyes adatot nem kezel.

## API
- `GET /api/police/patrol/board`
- `POST /api/police/patrol/units`
- `POST /api/police/patrol/units/:id/join`
- `POST /api/police/patrol/units/leave`
- `POST /api/police/patrol/status`
- `POST /api/police/patrol/backup`
- `POST /api/police/patrol/backup/:id/answer`
- `POST /api/police/patrol/reports`
- `GET /api/police/patrol/shifts`
- tulajdonos: PATCH /api/owner/police/alert-rules/:cat
- Game Bridge: UNIT_POSITION

## Adatok
dispatch_units (4.0, bővítve), dispatch_unit_members, dispatch_unit_status_log, dispatch_backup_requests, police_shift_reports, police_alert_rules

## Jogosultság és szolgálat
- Minden IC művelet a `PoliceCore.officer()` kapun megy át: rendőrségi tagság + rangjog ∪ egységjog; az egységjogok és (a `police_offduty_access = 0` alapbeállítással) minden rendőrségi jog **csak szolgálatban** él.
- Aktív fegyelmi felfüggesztés alatt: `SUSPENDED`. Nem rendőr / OOC admin: 403 – a tulajdonosi szerepkör konfigurációs, nem IC jogosultság.
- Saját maga, illetve ugyanazon felhasználó másik karaktere elleni intézkedés: `SELF` / `SAME_USER`.

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interaction Engine), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens, hash-láncolt tétel), a közös inventoryt (`item_events`) és a CORE 4.0 állami nyilvántartásokat használja. Moduláris monolit: ugyanabban a NestJS-folyamatban fut.

## Kikapcsolás
A modul végpontjai `MODULE_DISABLED` hibával utasulnak el; az adatok megmaradnak. (A kikapcsolás kapuja a közös `requireModule`; a rendőrségi modulok kikapcsolását külön e2e teszt nem ellenőrzi.)

## Állapot
IMPLEMENTED + TESTED; az egységpozíció MOCK_ONLY (hiteles GTA VI adapter nélkül nem működő játékfunkció).

## Fejlesztői megjegyzések
- Kód: `apps/api/src/police/`; tesztek: `apps/api/test/core80.e2e.spec.ts`.
- Pénzmozgás csak `LifeCore.charge` / `ledger.post` idempotenciakulccsal; tárgymozgás csak konténercserével (másolat nélkül) és `item_events` naplóval.
- Fizikai játékműveletet igénylő lépést csak hiteles Game Bridge-esemény igazolhat; a Mock adapter csak `is_test` fiókon működik és élesben tiltott. Amíg nincs hiteles adapter, a fizikai rész **nem működő GTA VI script**.
