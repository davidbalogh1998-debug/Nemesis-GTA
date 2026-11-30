# Buszsofőr – `wf.bus` (`nemesis-wf-bus`)

**Kategória:** Szállítás és logisztika · **Munkakör:** `BUSZSOFOR` · **Verzió:** 9.0.0-dev · **Függőség:** `wf.core`

Buszjáratok, menetrend, megállók, járműkiadás, jegyrendszer (főkönyvön), utasforgalom, tömegközlekedési vállalatok.

## Követelmények és felszerelés

- Szakmai bizonyítvány / engedély: `JOGOSITVANY_C` (a képzéshez kötöttek a tulajdonos által kikapcsolhatók: `edu_requirements_enabled`)
- Munkaruha: `MUNKARUHA_OVERALL` · Eszközök: — · Szolgálati jármű osztálya: BUSZ
- Napi feladatkorlát dolgozónként: 16 (tulajdonosi felületen állítható, naplózva)

## Feladattípusok és állapotgépek

### `JARAT` – Menetrend szerinti járat

- Állapotok: `OPEN` → `VEHICLE_ISSUED` → `IN_SERVICE` → `COMPLETED` → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)
- Csak adapterrel elérhető állapotok: `IN_SERVICE` ← `BUS_DEPARTED`, `COMPLETED` ← `BUS_TRIP_END`
- Minimális szerveridő: `COMPLETED`: 120 mp
- Teljesítés igazolója: hiteles játékadapter (teszten: Mock, csak teszt-fiók)
- Díjazás: a műszak igazolt aktív ideje fizet (órabér); a feladat a teljesítmény-nyilvántartásba kerül

## Kiegészítő szabályok

- Járat indítása a menetrend egy indulására (`POST /api/work/bus/start`), naponta egyszer. A megállókat `BUS_STOP` bridge-esemény igazolja, sorrendben; a járat csak minden megálló után zárható.
- Jegy: `POST /api/work/bus/ticket` (TICKET főkönyvi tétel az üzemeltetőnek), érvényesítés egyszer: `POST /api/work/bus/validate`.

## Közös biztonsági szabályok (Job Engine)

- Feladat csak aktív szerződéssel, szakmai bizonyítvánnyal és jelenléttel igazolt (Game Bridge `WORK_PRESENCE`) műszakban vehető fel; a bér az igazolt aktív percekből (`WORK_ACTIVITY`, percvödrönként egyszer, az eltelt időnél nem több) jár – AFK-farmolás ellen.
- Az állapotgép sorrendje kötött; a fizikai lépéseket webről nem lehet léptetni (`ADAPTER_REQUIRED`); az ismételt adapteresemény nem okoz második lépést vagy kifizetést.
- Saját (vagy saját fiók másik karakterének) megrendelése nem vállalható (`SELF_DEAL`).
- A modul kikapcsolásakor új művelet `MODULE_DISABLED`; a meglévő adatok és pénzügyi tételek megmaradnak.
- A Mock adapter csak teszt-fiók (`users.is_test`) karakterére hathat; éles környezetben tilos.

## Konfiguráció

- A Gazdasági szabályozás „Munkaerő (WORKFORCE)” csoportjai (`wf_*`), a szakma aktív állapota, napi korlátja és bizonyítványai (`PATCH /api/owner/work/professions/:code`), a munkakör alapbére (`PATCH /api/owner/work/jobs/:code`).

## Jogosultság

- Játékos: `life.use` + aktív munkaszerződés a szakmában; vezetői lépések: Business 2.0 szerepkör (CEO / MANAGER / OPERATIONS …); tulajdonos: `economy.manage`. IC-jogosultság azonosító: `ic:work.buszsofor`.

## Játékadapter

- Események: `WORK_EVENT BUS_DEPARTED`, `WORK_EVENT BUS_TRIP_END`
- Állapot: **MOCK_ONLY** – nem működő GTA VI script; kizárólag a Mock adapterrel, elkülönített tesztkörnyezetben tesztelve. A valódi kiérkezés, útvonal, rakodás a jövőbeli hiteles adapter feladata.

## Tesztek

- `apps/api/test/core90.e2e.spec.ts`, `apps/api/test/core90b.e2e.spec.ts`
