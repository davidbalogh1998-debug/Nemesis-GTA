# Autószerelő – `wf.mechanic` (`nemesis-wf-mechanic`)

**Kategória:** Műszaki · **Munkakör:** `AUTOSZERELO` · **Verzió:** 9.0.0-dev · **Függőség:** `wf.core`

Szervizmegrendelés, virtuális diagnosztika, alkatrész-nyilvántartás (a műhely készletéből), munkalap, karbantartási előzmény, árajánlat, ügyféljóváhagyás, munkadíj, garancia, tuning. A részletes járműfizika a CORE 10.0-ban bővül.

## Követelmények és felszerelés

- Szakmai bizonyítvány / engedély: `AUTOSZERELO_KEPESITES` (a képzéshez kötöttek a tulajdonos által kikapcsolhatók: `edu_requirements_enabled`)
- Munkaruha: `MUNKARUHA_OVERALL` · Eszközök: `DIAGNOSZTIKAI_MUSZER`, `SZERSZAM` · Szolgálati jármű osztálya: —
- Napi feladatkorlát dolgozónként: 12 (tulajdonosi felületen állítható, naplózva)

## Feladattípusok és állapotgépek

### `SZERVIZ` – Szervizmunka

- Állapotok: `OPEN` → `DIAGNOSED` → `QUOTED` → `APPROVED` → `IN_REPAIR` → `DONE` → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)
- Csak adapterrel elérhető állapotok: nincs (webes / szerveroldali lépések)
- Minimális szerveridő: `DONE`: 0 mp
- Teljesítés igazolója: a megrendelő ügyfél
- Díjazás: a műszak igazolt aktív ideje fizet (órabér); a feladat a teljesítmény-nyilvántartásba kerül

## Kiegészítő szabályok

- Munkalap: diagnosztika felvételkor (virtuális hibakód a jármű állapotából), árajánlat (`POST /api/work/service/tasks/:id/quote` – alkatrészár a szabályozott sávban, minimális munkadíj), ügyféljóváhagyás, alkatrész a műhely készletéből, javítás minimális szerverideje = munkaperc (felső korláttal), garancia (`wf_warranty_days`) – garanciális javítás 0 NFt.
- A részletes járműfizika a CORE 10.0 része.

## Közös biztonsági szabályok (Job Engine)

- Feladat csak aktív szerződéssel, szakmai bizonyítvánnyal és jelenléttel igazolt (Game Bridge `WORK_PRESENCE`) műszakban vehető fel; a bér az igazolt aktív percekből (`WORK_ACTIVITY`, percvödrönként egyszer, az eltelt időnél nem több) jár – AFK-farmolás ellen.
- Az állapotgép sorrendje kötött; a fizikai lépéseket webről nem lehet léptetni (`ADAPTER_REQUIRED`); az ismételt adapteresemény nem okoz második lépést vagy kifizetést.
- Saját (vagy saját fiók másik karakterének) megrendelése nem vállalható (`SELF_DEAL`).
- A modul kikapcsolásakor új művelet `MODULE_DISABLED`; a meglévő adatok és pénzügyi tételek megmaradnak.
- A Mock adapter csak teszt-fiók (`users.is_test`) karakterére hathat; éles környezetben tilos.

## Konfiguráció

- A Gazdasági szabályozás „Munkaerő (WORKFORCE)” csoportjai (`wf_*`), a szakma aktív állapota, napi korlátja és bizonyítványai (`PATCH /api/owner/work/professions/:code`), a munkakör alapbére (`PATCH /api/owner/work/jobs/:code`).

## Jogosultság

- Játékos: `life.use` + aktív munkaszerződés a szakmában; vezetői lépések: Business 2.0 szerepkör (CEO / MANAGER / OPERATIONS …); tulajdonos: `economy.manage`. IC-jogosultság azonosító: `ic:work.autoszerelo`.

## Játékadapter

- Nincs fizikai lépés.
- Állapot: **MOCK_ONLY** – nem működő GTA VI script; kizárólag a Mock adapterrel, elkülönített tesztkörnyezetben tesztelve. A valódi kiérkezés, útvonal, rakodás a jövőbeli hiteles adapter feladata.

## Tesztek

- `apps/api/test/core90.e2e.spec.ts`, `apps/api/test/core90b.e2e.spec.ts`
