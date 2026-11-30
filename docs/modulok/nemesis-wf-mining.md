# Bányász – `wf.mining` (`nemesis-wf-mining`)

**Kategória:** Nyersanyag és termelés · **Munkakör:** `BANYASZ` · **Verzió:** 9.0.0-dev · **Függőség:** `wf.core`

Véges, lassan regenerálódó lelőhelyek (érc, mészkő, homok); üzemeltetési költség.

## Követelmények és felszerelés

- Szakmai bizonyítvány / engedély: `GEPKEZELO` (a képzéshez kötöttek a tulajdonos által kikapcsolhatók: `edu_requirements_enabled`)
- Munkaruha: `MUNKARUHA_OVERALL` · Eszközök: `CSAKANY` · Szolgálati jármű osztálya: —
- Napi feladatkorlát dolgozónként: 20 (tulajdonosi felületen állítható, naplózva)

## Feladattípusok és állapotgépek

### `KITERMELES` – Bányászat

- Állapotok: `OPEN` → `STARTED` → `EXTRACTED` → `STORED` → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)
- Csak adapterrel elérhető állapotok: `EXTRACTED` ← `RESOURCE_GATHERED`
- Minimális szerveridő: `EXTRACTED`: 60 mp
- Teljesítés igazolója: hiteles játékadapter (teszten: Mock, csak teszt-fiók)
- Díjazás: darabbér (a szerződés egységára × egység) + szerződés szerinti jutalék

## Kiegészítő szabályok

- Véges, naponta regenerálódó lelőhely (`resource_nodes`): kapacitás, elérhető mennyiség, regeneráció, feladatonkénti maximum, üzemeltetési költség – mindegyik tulajdonosi felületen állítható.

## Közös biztonsági szabályok (Job Engine)

- Feladat csak aktív szerződéssel, szakmai bizonyítvánnyal és jelenléttel igazolt (Game Bridge `WORK_PRESENCE`) műszakban vehető fel; a bér az igazolt aktív percekből (`WORK_ACTIVITY`, percvödrönként egyszer, az eltelt időnél nem több) jár – AFK-farmolás ellen.
- Az állapotgép sorrendje kötött; a fizikai lépéseket webről nem lehet léptetni (`ADAPTER_REQUIRED`); az ismételt adapteresemény nem okoz második lépést vagy kifizetést.
- Saját (vagy saját fiók másik karakterének) megrendelése nem vállalható (`SELF_DEAL`).
- A modul kikapcsolásakor új művelet `MODULE_DISABLED`; a meglévő adatok és pénzügyi tételek megmaradnak.
- A Mock adapter csak teszt-fiók (`users.is_test`) karakterére hathat; éles környezetben tilos.

## Konfiguráció

- A Gazdasági szabályozás „Munkaerő (WORKFORCE)” csoportjai (`wf_*`), a szakma aktív állapota, napi korlátja és bizonyítványai (`PATCH /api/owner/work/professions/:code`), a munkakör alapbére (`PATCH /api/owner/work/jobs/:code`).

## Jogosultság

- Játékos: `life.use` + aktív munkaszerződés a szakmában; vezetői lépések: Business 2.0 szerepkör (CEO / MANAGER / OPERATIONS …); tulajdonos: `economy.manage`. IC-jogosultság azonosító: `ic:work.banyasz`.

## Játékadapter

- Események: `WORK_EVENT RESOURCE_GATHERED`
- Állapot: **MOCK_ONLY** – nem működő GTA VI script; kizárólag a Mock adapterrel, elkülönített tesztkörnyezetben tesztelve. A valódi kiérkezés, útvonal, rakodás a jövőbeli hiteles adapter feladata.

## Tesztek

- `apps/api/test/core90.e2e.spec.ts`, `apps/api/test/core90b.e2e.spec.ts`
