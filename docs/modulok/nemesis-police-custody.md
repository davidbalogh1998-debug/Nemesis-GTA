# nemesis-police-custody – Rendőri intézkedés és őrizet

> SDK-azonosító: `police.custody` · Verzió: `8.0.0-dev` · Függőségek: police.org ^8.0.0-dev
> Élő manifest (események, jogosultságok, játékadapter): Adminisztráció → Állam / SDK modulok, vagy a modulnyilvántartás API-ja.

## Mit csinál
Intézkedési állapotgép: NYITOTT → IGAZOLTATVA → ELFOGVA → BILINCSBEN → MOTOZVA → ELŐÁLLÍTVA → ŐRIZETBEN → KIHALLGATVA → (szabadon engedés | bíróságnak átadás → bv. intézetbe szállítás). Minden lépés: jogalap (törvény, elfogatóparancs, tettenérés, közlekedési, igazoltatás), jogosultság, időbélyeg, résztvevők, indok, megváltoztathatatlan eseménynapló. Egy személynél egy nyitott intézkedés; saját maga / saját alt ellen tilos; rendőr ellen csak elfogatóparanccsal vagy tettenéréssel, automatikus belső ellenőrzési üggyel. Motozás csak listáz; lefoglalás áthelyez a bizonyítéktárba (másolat nélkül, egyszer). Előállításkor a 4.0 letartóztatás és a fiktív minták rögzítése. Őrizet a beállított maximumig; lejáratkor automatikus szabadulás + belső ellenőrzési jelzés. Ügyvéd kérése után kihallgatás csak jelenléttel, lemondással vagy várakozás után. OOC vészkioldás csak indoklással, auditált IA-üggyel.

Minden mechanika **fiktív, absztrakt videojáték-mechanika**. Valós rendőrségi, taktikai vagy biometrikus eljárást nem modellez, valós személyes adatot nem kezel.

## API
- `GET /api/police/actions`
- `GET /api/police/actions/mine`
- `GET /api/police/actions/:id`
- `POST /api/police/actions`
- `POST /api/police/actions/:id/identify|transition|search|seize|book|custody|lawyer|interrogate|release|handover`
- `POST /api/police/seizures/:id/return`
- tulajdonos: POST /api/owner/police/actions/:id/force-release, POST /api/owner/police/tick

## Adatok
police_actions, police_action_events (append-only), police_seizures, police_interrogations; 4.0: arrests, statements; inventory: item_events (POLICE_SEIZE, POLICE_RETURN)

## Jogosultság és szolgálat
- Minden IC művelet a `PoliceCore.officer()` kapun megy át: rendőrségi tagság + rangjog ∪ egységjog; az egységjogok és (a `police_offduty_access = 0` alapbeállítással) minden rendőrségi jog **csak szolgálatban** él.
- Aktív fegyelmi felfüggesztés alatt: `SUSPENDED`. Nem rendőr / OOC admin: 403 – a tulajdonosi szerepkör konfigurációs, nem IC jogosultság.
- Saját maga, illetve ugyanazon felhasználó másik karaktere elleni intézkedés: `SELF` / `SAME_USER`.

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interaction Engine), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens, hash-láncolt tétel), a közös inventoryt (`item_events`) és a CORE 4.0 állami nyilvántartásokat használja. Moduláris monolit: ugyanabban a NestJS-folyamatban fut.

## Kikapcsolás
A modul végpontjai `MODULE_DISABLED` hibával utasulnak el; az adatok megmaradnak. (A kikapcsolás kapuja a közös `requireModule`; a rendőrségi modulok kikapcsolását külön e2e teszt nem ellenőrzi.)

## Állapot
IMPLEMENTED + TESTED; a bilincselés és az előállítás (mozgatás) fizikai része adapterfüggő (az esemény `physical_verified = false`, amíg hiteles adapter nem igazolja).

## Fejlesztői megjegyzések
- Kód: `apps/api/src/police/`; tesztek: `apps/api/test/core80.e2e.spec.ts`.
- Pénzmozgás csak `LifeCore.charge` / `ledger.post` idempotenciakulccsal; tárgymozgás csak konténercserével (másolat nélkül) és `item_events` naplóval.
- Fizikai játékműveletet igénylő lépést csak hiteles Game Bridge-esemény igazolhat; a Mock adapter csak `is_test` fiókon működik és élesben tiltott. Amíg nincs hiteles adapter, a fizikai rész **nem működő GTA VI script**.
