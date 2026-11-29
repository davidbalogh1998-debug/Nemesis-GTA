# nemesis-prison-life – Börtönélet (Prison Life)

> SDK-azonosító: `prison.life` · Verzió: `7.1.0-dev` · Függőségek: core.sdk ^6, life.vitals ^6, life.skills ^6, life.interactions ^6
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
A 4.0-s fogvatartásra épül (ítélet → befogadás): munkakörök és börtönmunka (beszámítás, bér az intézmény költségvetéséből), napi rutin idősávokkal, étkezés, pihenés, edzés (szükségletek, képességek), látogatás megtartása, privilegizált ügyvédi kapcsolattartás, börtönbolt, fogvatartotti nyilvántartás és idővonal, fegyelmi (meghosszabbítás, kiváltság-felfüggesztés, megsemmisítés), jó magaviselet, rehabilitációs programok, feltételes szabadság és visszavonása, szabadulás (tárgyak vissza), visszailleszkedési program, mentesítés.

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- `GET /api/prison-life/me`
- `POST /api/prison-life/{job,programs/enroll,shop/buy,lawyer,record/expunge,visits/:id/conduct}`
- `GET /api/prison-life/lawyer`
- őr / intézetvezető: GET /api/prison-life/inmates/:id, POST /api/prison-life/inmates/:id/{discipline,job,revoke-parole}, POST /api/prison-life/discipline/:id/annul
- interakciók: BORTON_ETKEZES, BORTON_PIHENES, BORTON_EDZES, BORTON_MUNKA, BORTON_PROGRAM
- tulajdonos: GET /api/prison-life/owner/overview, PATCH /api/prison-life/owner/:kind/:code, POST /api/prison-life/owner/tick

## Adatok
`inmates (bővítve)`, `prison_jobs`, `prison_routine`, `prison_activity_log`, `prison_time_events`, `prison_discipline`, `prison_shop_items`, `prison_programs`, `prison_program_enrollments`, `prison_lawyer_messages`, `reintegration_programs`, `criminal_records.expunged_at`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
A tevékenységek, a bolt, a munkakör-választás és a fegyelmi `MODULE_DISABLED`; a büntetési idő TOVÁBB TELIK, a szabadulás és a tárgyak visszaadása megtörténik (a horgok a modultól függetlenül futnak) – senki nem ragad bent (teszt).

## Állapot
IMPLEMENTED + TESTED (szerveroldal); a fizikai fogvatartás és mozgáskorlátozás BLOCKED_BY_GAME_ADAPTER.

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/prisonlife/…`), a modul kapuzása `LifeCore.requireModule('prison.life', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
