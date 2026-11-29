# nemesis-police-investigation – Nyomozás és bizonyítékok

> SDK-azonosító: `police.investigation` · Verzió: `8.0.0-dev` · Függőségek: police.org ^8.0.0-dev
> Élő manifest (események, jogosultságok, játékadapter): Adminisztráció → Állam / SDK modulok, vagy a modulnyilvántartás API-ja.

## Mit csinál
A 4.0 bűnügyi esetek bővítése: nyomozók kijelölése (vezető nyomozói joggal), idővonal (append-only), fiktív ujjlenyomat- (UJJ-XXXX-XXXX) és DNS-azonosítók – valódi biometrikus vagy személyes adat nincs. A 7.1 nyom személyre utaló ténye csak a fiktív azonosító; egyezés kizárólag a szabályos előállításkor rögzített mintával, laborjoggal, naplózva. A rendőr nem látja automatikusan a titkos bandatagságot, alvilági küldetést vagy hírnevet. Játékbeli fotó (Connect fájl, vírusellenőrzött kép), bizonyítéklánc: minden bizonyíték-módosítás hash-láncolt, utólag nem módosítható naplóba kerül, törlés tilos, a lánc ellenőrizhető. Ügyészségnek továbbítás, lezárás indoklással.

Minden mechanika **fiktív, absztrakt videojáték-mechanika**. Valós rendőrségi, taktikai vagy biometrikus eljárást nem modellez, valós személyes adatot nem kezel.

## API
- `POST /api/police/cases/:id/assign`
- `GET /api/police/cases/:id/timeline`
- `POST /api/police/cases/:id/photos`
- `POST /api/police/cases/:id/forward`
- `POST /api/police/cases/:id/close`
- `POST /api/police/bio/match`
- `GET /api/police/evidence/:id/chain`
- tulajdonos: GET /api/owner/police/evidence/verify
- 4.0: /api/gov/police/cases…, warrants, bolos

## Adatok
case_assignments, case_timeline, character_bio_ids, police_bio_records, evidence_photos, evidence_audit (hash-lánc); 4.0: police_cases, evidence, statements, warrants; 7.1: crime_evidence (törlés tiltva)

## Jogosultság és szolgálat
- Minden IC művelet a `PoliceCore.officer()` kapun megy át: rendőrségi tagság + rangjog ∪ egységjog; az egységjogok és (a `police_offduty_access = 0` alapbeállítással) minden rendőrségi jog **csak szolgálatban** él.
- Aktív fegyelmi felfüggesztés alatt: `SUSPENDED`. Nem rendőr / OOC admin: 403 – a tulajdonosi szerepkör konfigurációs, nem IC jogosultság.
- Saját maga, illetve ugyanazon felhasználó másik karaktere elleni intézkedés: `SELF` / `SAME_USER`.

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interaction Engine), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens, hash-láncolt tétel), a közös inventoryt (`item_events`) és a CORE 4.0 állami nyilvántartásokat használja. Moduláris monolit: ugyanabban a NestJS-folyamatban fut.

## Kikapcsolás
A modul végpontjai `MODULE_DISABLED` hibával utasulnak el; az adatok megmaradnak. (A kikapcsolás kapuja a közös `requireModule`; a rendőrségi modulok kikapcsolását külön e2e teszt nem ellenőrzi.)

## Állapot
IMPLEMENTED + TESTED (bizonyítékmanipuláció, metagaming, azonosítás csak rögzített mintával).

## Fejlesztői megjegyzések
- Kód: `apps/api/src/police/`; tesztek: `apps/api/test/core80.e2e.spec.ts`.
- Pénzmozgás csak `LifeCore.charge` / `ledger.post` idempotenciakulccsal; tárgymozgás csak konténercserével (másolat nélkül) és `item_events` naplóval.
- Fizikai játékműveletet igénylő lépést csak hiteles Game Bridge-esemény igazolhat; a Mock adapter csak `is_test` fiókon működik és élesben tiltott. Amíg nincs hiteles adapter, a fizikai rész **nem működő GTA VI script**.
