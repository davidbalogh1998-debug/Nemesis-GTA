# nemesis-gangs – Bandák

> SDK-azonosító: `crime.groups` · Verzió: `7.1.0-dev` · Függőségek: crime.core ^7
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
Banda alapítása díjjal, rangok hierarchiával és belső jogokkal, meghívás lejárattal, kilépés / kizárás / rangkezelés / vezetőváltás, kassza (tiszta + tisztázatlan) a főkönyvön, közös raktár az inventory-n, eszközök hozzárendelése (tulajdonjog változatlan), szövetség / fegyverszünet / rivalizálás, belső Connect-csatornák (CRIME_GROUP), feloszlatás (vagyon a vezetőhöz).

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- `GET|POST /api/uw/groups`
- `POST /api/uw/groups/{invite,invite/respond,leave,kick,role,roles,lead,settings,deposit,withdraw,stash,assets,assets/remove,relations,relations/respond,dissolve}`
- tulajdonos: POST /api/uw/owner/groups/list, /groups/:id/view, /groups/:id/suspend

## Adatok
`crime_groups (kind = GANG)`, `crime_group_roles`, `crime_group_members`, `crime_group_invites`, `crime_group_relations`, `crime_group_assets`, `crime_group_history`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
Alapítás, meghívás, befizetés, kapcsolatfelvétel `MODULE_DISABLED`; kilépés, kivét, raktárból kivétel, feloszlatás továbbra is lehetséges – a vagyon nem ragad be (teszt: kivét kikapcsolt modulnál).

## Állapot
IMPLEMENTED + TESTED.

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/underworld/…`), a modul kapuzása `LifeCore.requireModule('crime.groups', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
