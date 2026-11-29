# nemesis-contraband – Csempészáru (absztrakt)

> SDK-azonosító: `crime.contraband` · Verzió: `7.1.0-dev` · Függőségek: crime.groups ^7
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
Csoporthoz rendelt ingatlanban működő műhely: fiktív komponensekből időzített ciklus, kapacitás, feltűnés, razzia (lefoglalás + nyom). Valós eljárás, anyag vagy recept nincs.

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- `GET|POST /api/uw/labs`
- `POST /api/uw/labs/{stock,batch,collect}`
- tulajdonos: PATCH /api/uw/owner/recipes/:code

## Adatok
`contraband_labs`, `contraband_batches`, `contraband_recipes`, `uw_emissions (LAB_OUTPUT)`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
Új műhely, feltöltés és új ciklus `MODULE_DISABLED`; begyűjtés és kivétel lehetséges (nincs beragadt tárgy); razzia nem fut.

## Állapot
IMPLEMENTED + TESTED.

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/underworld/…`), a modul kapuzása `LifeCore.requireModule('crime.contraband', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
