# Villanyszerelő – `wf.electrician` (`nemesis-wf-electrician`)

**Kategória:** Építőipar · **Munkakör:** `VILLANYSZERELO` · **Verzió:** 9.0.0-dev · **Függőség:** `wf.core`

Elektromos hálózat – absztrakt építési feladat (valós villanyszerelési útmutató nélkül).

## Követelmények és felszerelés

- Szakmai bizonyítvány / engedély: `VILLANYSZERELO_KEPESITES` (a képzéshez kötöttek a tulajdonos által kikapcsolhatók: `edu_requirements_enabled`)
- Munkaruha: `MUNKARUHA_OVERALL` · Eszközök: `SZERSZAM` · Szolgálati jármű osztálya: —
- Napi feladatkorlát dolgozónként: 20 (tulajdonosi felületen állítható, naplózva)

## Feladattípusok és állapotgépek

### `FAZIS` – Villanyszerelési munkafázis

- Állapotok: `OPEN` → `MATERIALS_RESERVED` → `IN_PROGRESS` → `COMPLETED` → `CERTIFIED` → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)
- Csak adapterrel elérhető állapotok: `COMPLETED` ← `CONSTRUCTION_WORK_DONE`
- Minimális szerveridő: `COMPLETED`: 120 mp
- Teljesítés igazolója: a munkáltató vezetője – négy szem elve (a végző nem igazolhatja magát)
- Díjazás: a műszak igazolt aktív ideje fizet (órabér); a feladat a teljesítmény-nyilvántartásba kerül

## Kiegészítő szabályok

- A közös Job Engine szabályai érvényesek.

## Közös biztonsági szabályok (Job Engine)

- Feladat csak aktív szerződéssel, szakmai bizonyítvánnyal és jelenléttel igazolt (Game Bridge `WORK_PRESENCE`) műszakban vehető fel; a bér az igazolt aktív percekből (`WORK_ACTIVITY`, percvödrönként egyszer, az eltelt időnél nem több) jár – AFK-farmolás ellen.
- Az állapotgép sorrendje kötött; a fizikai lépéseket webről nem lehet léptetni (`ADAPTER_REQUIRED`); az ismételt adapteresemény nem okoz második lépést vagy kifizetést.
- Saját (vagy saját fiók másik karakterének) megrendelése nem vállalható (`SELF_DEAL`).
- A modul kikapcsolásakor új művelet `MODULE_DISABLED`; a meglévő adatok és pénzügyi tételek megmaradnak.
- A Mock adapter csak teszt-fiók (`users.is_test`) karakterére hathat; éles környezetben tilos.

## Konfiguráció

- A Gazdasági szabályozás „Munkaerő (WORKFORCE)” csoportjai (`wf_*`), a szakma aktív állapota, napi korlátja és bizonyítványai (`PATCH /api/owner/work/professions/:code`), a munkakör alapbére (`PATCH /api/owner/work/jobs/:code`).

## Jogosultság

- Játékos: `life.use` + aktív munkaszerződés a szakmában; vezetői lépések: Business 2.0 szerepkör (CEO / MANAGER / OPERATIONS …); tulajdonos: `economy.manage`. IC-jogosultság azonosító: `ic:work.villanyszerelo`.

## Játékadapter

- Események: `WORK_EVENT CONSTRUCTION_WORK_DONE`
- Állapot: **MOCK_ONLY** – nem működő GTA VI script; kizárólag a Mock adapterrel, elkülönített tesztkörnyezetben tesztelve. A valódi kiérkezés, útvonal, rakodás a jövőbeli hiteles adapter feladata.

## Tesztek

- `apps/api/test/core90.e2e.spec.ts`, `apps/api/test/core90b.e2e.spec.ts`
