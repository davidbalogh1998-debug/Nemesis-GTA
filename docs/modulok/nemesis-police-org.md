# nemesis-police-org – Rendőrségi szervezet és karrier

> SDK-azonosító: `police.org` · Verzió: `8.0.0-dev` · Függőségek: core.sdk ^6.0.0-dev
> Élő manifest (események, jogosultságok, játékadapter): Adminisztráció → Állam / SDK modulok, vagy a modulnyilvántartás API-ja.

## Mit csinál
Szervezeti egységek (kapitányságok, járőr, közlekedésrendészet, bűnügy, nyomozók, különleges műveleti, belső ellenőrzés, rendőrakadémia), beosztás létszámkorláttal, konfigurálható rendfokozat / jog / órabér, képzés és szerveroldali virtuális vizsga, előléptetés feltételekkel és négy szem elvével, teljesítményértékelés, fegyelmi (figyelmeztetés, megrovás, felfüggesztés). A rang- és egységjogok csak szolgálatban élnek; felfüggesztés alatt szolgálatba lépni és a rendőrségi adatbázist használni nem lehet.

Minden mechanika **fiktív, absztrakt videojáték-mechanika**. Valós rendőrségi, taktikai vagy biometrikus eljárást nem modellez, valós személyes adatot nem kezel.

## API
- `GET /api/police/me`
- `GET /api/police/units`
- `POST /api/police/units/:code/assign`
- `POST /api/police/assignments/:id/end`
- `GET /api/police/trainings`
- `POST /api/police/trainings/:code/enroll`
- `POST /api/police/trainings/records/:id/exam`
- `POST /api/police/trainings/records/:id/submit`
- `POST /api/police/promotions`
- `POST /api/police/promotions/:id/decide`
- `POST /api/police/reviews`
- `POST /api/police/discipline`
- `POST /api/police/discipline/:id/annul`
- tulajdonos: PATCH/POST /api/owner/police/units/:code, PATCH /api/owner/police/ranks/:code, PATCH /api/owner/police/trainings/:code

## Adatok
police_units, police_assignments, police_trainings, police_training_records, police_rank_requirements, police_promotions, police_reviews, police_discipline; a 4.0 institution_members / institution_ranks / duty_sessions (nincs párhuzamos rendőr-nyilvántartás)

## Jogosultság és szolgálat
- Minden IC művelet a `PoliceCore.officer()` kapun megy át: rendőrségi tagság + rangjog ∪ egységjog; az egységjogok és (a `police_offduty_access = 0` alapbeállítással) minden rendőrségi jog **csak szolgálatban** él.
- Aktív fegyelmi felfüggesztés alatt: `SUSPENDED`. Nem rendőr / OOC admin: 403 – a tulajdonosi szerepkör konfigurációs, nem IC jogosultság.
- Saját maga, illetve ugyanazon felhasználó másik karaktere elleni intézkedés: `SELF` / `SAME_USER`.

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interaction Engine), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens, hash-láncolt tétel), a közös inventoryt (`item_events`) és a CORE 4.0 állami nyilvántartásokat használja. Moduláris monolit: ugyanabban a NestJS-folyamatban fut.

## Kikapcsolás
A modul végpontjai `MODULE_DISABLED` hibával utasulnak el; az adatok megmaradnak. (A kikapcsolás kapuja a közös `requireModule`; a rendőrségi modulok kikapcsolását külön e2e teszt nem ellenőrzi.)

## Állapot
IMPLEMENTED + TESTED (core80: képzés-vizsga, előléptetés, értékelés, fegyelmi, felfüggesztés, OOC/IC).

## Fejlesztői megjegyzések
- Kód: `apps/api/src/police/`; tesztek: `apps/api/test/core80.e2e.spec.ts`.
- Pénzmozgás csak `LifeCore.charge` / `ledger.post` idempotenciakulccsal; tárgymozgás csak konténercserével (másolat nélkül) és `item_events` naplóval.
- Fizikai játékműveletet igénylő lépést csak hiteles Game Bridge-esemény igazolhat; a Mock adapter csak `is_test` fiókon működik és élesben tiltott. Amíg nincs hiteles adapter, a fizikai rész **nem működő GTA VI script**.
