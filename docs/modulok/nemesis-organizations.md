# nemesis-organizations – Bűnszervezetek (Organized Crime)

> SDK-azonosító: `crime.organizations` · Verzió: `7.1.0-dev` · Függőségek: crime.groups ^7
> Részletes, élő manifest (események, jogosultságok, beállításkulcsok, tesztek, játékadapter): Adminisztráció → Alvilág → Modulok, vagy `GET /api/uw/owner/modules`.

## Mit csinál
A bandától elkülönített szervezeti típus (`kind = ORG`): ismertséghez kötött alapítás, hierarchikus rangok (Főnök → Tanácsadó → Kapitány → Katona / Partner), NPC-kapcsolati háló bizalmi szinttel, szervezeti küldetések (pl. Kapcsolattartás), előrelépés (szint XP-ből), hírnév, szabályzat, történet.

Minden mechanika **fiktív, absztrakt videojáték-mechanika** – valós bűnözési módszert nem modellez.

## API
- `POST /api/uw/groups (kind: ORG)`
- `POST /api/uw/groups/contacts`
- a bandákkal közös csoportvégpontok

## Adatok
`crime_groups (kind = ORG)`, `crime_org_contacts`, `crime_npc_contacts`

## Közös szolgáltatások
A modul a közös SDK-t (modulnyilvántartás, Interakciós keretrendszer), a közös főkönyvet (minden NFt-mozgás kiegyensúlyozott, idempotens,
hash-láncolt tétel) és a közös inventoryt (minden tárgymozgás `item_events` naplóval) használja. Párhuzamos gazdaság nincs.
Moduláris monolit: a modul ugyanabban a NestJS-folyamatban fut, külön mikroszolgáltatás nincs.

## Kikapcsolás
Szervezet-alapítás, szervezeti meghívás és kapcsolatfelvétel `MODULE_DISABLED`; a szervezeti küldetéstípus (`KAPCSOLATTARTAS`) nem tervezhető; a vagyon kivehető.

## Állapot
IMPLEMENTED + TESTED (a 20. pont teljes folyamata szervezettel fut).

## Fejlesztői megjegyzések
- Új funkció a modul szolgáltatásában (`apps/api/src/underworld/…`), a modul kapuzása `LifeCore.requireModule('crime.organizations', …)`.
- Minden új pénzmozgás: `ledger.post` idempotencia-kulccsal; NPC-forrású bevétel: `UwCore.globalRoom` / `charRoom` + `emit` (kibocsátási napló).
- A fizikai játékműveletet igénylő lépést csak Game Bridge-esemény igazolhatja; amíg nincs hiteles adapter, a modul **nem működő GTA VI script**.
