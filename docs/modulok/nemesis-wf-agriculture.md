# Mezőgazdasági dolgozó – `wf.agriculture` (`nemesis-wf-agriculture`)

**Kategória:** Nyersanyag és termelés · **Munkakör:** `MEZOGAZDASAGI` · **Verzió:** 9.0.0-dev · **Függőség:** `wf.core`

Földterület tulajdona és bérlete, virtuális vetési és betakarítási ciklus, termények, mezőgazdasági gépek (céges eszköznyilvántartás), raktározás (cégkészlet), feldolgozás (gyártási receptek), értékesítési szerződések.

## Követelmények és felszerelés

- Szakmai bizonyítvány / engedély: nincs (a képzéshez kötöttek a tulajdonos által kikapcsolhatók: `edu_requirements_enabled`)
- Munkaruha: `MUNKARUHA_OVERALL` · Eszközök: — · Szolgálati jármű osztálya: TRAKTOR
- Napi feladatkorlát dolgozónként: 20 (tulajdonosi felületen állítható, naplózva)

## Feladattípusok és állapotgépek

### `VETES` – Vetés

- Állapotok: `OPEN` → `STARTED` → `SOWN` → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)
- Csak adapterrel elérhető állapotok: `SOWN` ← `FIELD_WORK_DONE`
- Minimális szerveridő: `SOWN`: 60 mp
- Teljesítés igazolója: hiteles játékadapter (teszten: Mock, csak teszt-fiók)
- Díjazás: a műszak igazolt aktív ideje fizet (órabér); a feladat a teljesítmény-nyilvántartásba kerül

### `ARATAS` – Betakarítás

- Állapotok: `OPEN` → `STARTED` → `HARVESTED` → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)
- Csak adapterrel elérhető állapotok: `HARVESTED` ← `FIELD_WORK_DONE`
- Minimális szerveridő: `HARVESTED`: 60 mp
- Teljesítés igazolója: hiteles játékadapter (teszten: Mock, csak teszt-fiók)
- Díjazás: a műszak igazolt aktív ideje fizet (órabér); a feladat a teljesítmény-nyilvántartásba kerül

## Kiegészítő szabályok

- Földterület vétele / bérlete (`/api/work/land/:id/buy|lease`), vetés a cég raktárában lévő vetőmagból, növekedési idő, betakarítás a cég raktárába (hozam × terület × talajminőség; gép nélkül 70%).
- A korábbi bemenet nélküli FARM-receptek (BUZA_TERMESZTES, PAMUT_TERMESZTES) kikapcsolva – nincs végtelen nyersanyag.

## Közös biztonsági szabályok (Job Engine)

- Feladat csak aktív szerződéssel, szakmai bizonyítvánnyal és jelenléttel igazolt (Game Bridge `WORK_PRESENCE`) műszakban vehető fel; a bér az igazolt aktív percekből (`WORK_ACTIVITY`, percvödrönként egyszer, az eltelt időnél nem több) jár – AFK-farmolás ellen.
- Az állapotgép sorrendje kötött; a fizikai lépéseket webről nem lehet léptetni (`ADAPTER_REQUIRED`); az ismételt adapteresemény nem okoz második lépést vagy kifizetést.
- Saját (vagy saját fiók másik karakterének) megrendelése nem vállalható (`SELF_DEAL`).
- A modul kikapcsolásakor új művelet `MODULE_DISABLED`; a meglévő adatok és pénzügyi tételek megmaradnak.
- A Mock adapter csak teszt-fiók (`users.is_test`) karakterére hathat; éles környezetben tilos.

## Konfiguráció

- A Gazdasági szabályozás „Munkaerő (WORKFORCE)” csoportjai (`wf_*`), a szakma aktív állapota, napi korlátja és bizonyítványai (`PATCH /api/owner/work/professions/:code`), a munkakör alapbére (`PATCH /api/owner/work/jobs/:code`).

## Jogosultság

- Játékos: `life.use` + aktív munkaszerződés a szakmában; vezetői lépések: Business 2.0 szerepkör (CEO / MANAGER / OPERATIONS …); tulajdonos: `economy.manage`. IC-jogosultság azonosító: `ic:work.mezogazdasagi`.

## Játékadapter

- Események: `WORK_EVENT FIELD_WORK_DONE`
- Állapot: **MOCK_ONLY** – nem működő GTA VI script; kizárólag a Mock adapterrel, elkülönített tesztkörnyezetben tesztelve. A valódi kiérkezés, útvonal, rakodás a jövőbeli hiteles adapter feladata.

## Tesztek

- `apps/api/test/core90.e2e.spec.ts`, `apps/api/test/core90b.e2e.spec.ts`
