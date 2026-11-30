# Mentőszolgálat – `wf.ems` (`nemesis-wf-ems`)

**Kategória:** Közszolgálat · **Munkakör:** `MENTOS` · **Verzió:** 9.0.0-dev · **Függőség:** `wf.core`

Szolgálati műszak, mentőegységek, diszpécseresemények (4.0), virtuális betegszállítás, kórházi átadás, játékbeli kezelési események, szolgálati jelentés.

## Követelmények és felszerelés

- Szakmai bizonyítvány / engedély: `MENTOS_KEPESITES` (a képzéshez kötöttek a tulajdonos által kikapcsolhatók: `edu_requirements_enabled`)
- Munkaruha: `EGYENRUHA_MENTOS` · Eszközök: `ELSOSEGELY` · Szolgálati jármű osztálya: MENTOAUTO
- Napi feladatkorlát dolgozónként: 30 (tulajdonosi felületen állítható, naplózva)

## Feladattípusok és állapotgépek

### `BETEGSZALLITAS` – Betegellátás és -szállítás

- Állapotok: `OPEN` → `DISPATCHED` → `ON_SCENE` → `TREATING` → `TRANSPORTING` → `HANDED_OVER` → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)
- Csak adapterrel elérhető állapotok: `ON_SCENE` ← `EMS_ON_SCENE`, `HANDED_OVER` ← `EMS_HANDOVER`
- Minimális szerveridő: `HANDED_OVER`: 60 mp
- Teljesítés igazolója: hiteles játékadapter (teszten: Mock, csak teszt-fiók)
- Díjazás: a műszak igazolt aktív ideje fizet (órabér); a feladat a teljesítmény-nyilvántartásba kerül

## Kiegészítő szabályok

- A 4.0 diszpécser EMS-eseményei: vállalás, helyszín (adapter), ellátás (kezelési események), szállítás, kórházi átadás (adapter) → a hívás lezárul; szolgálati jelentés.

## Közös biztonsági szabályok (Job Engine)

- Feladat csak aktív szerződéssel, szakmai bizonyítvánnyal és jelenléttel igazolt (Game Bridge `WORK_PRESENCE`) műszakban vehető fel; a bér az igazolt aktív percekből (`WORK_ACTIVITY`, percvödrönként egyszer, az eltelt időnél nem több) jár – AFK-farmolás ellen.
- Az állapotgép sorrendje kötött; a fizikai lépéseket webről nem lehet léptetni (`ADAPTER_REQUIRED`); az ismételt adapteresemény nem okoz második lépést vagy kifizetést.
- Saját (vagy saját fiók másik karakterének) megrendelése nem vállalható (`SELF_DEAL`).
- A modul kikapcsolásakor új művelet `MODULE_DISABLED`; a meglévő adatok és pénzügyi tételek megmaradnak.
- A Mock adapter csak teszt-fiók (`users.is_test`) karakterére hathat; éles környezetben tilos.

## Konfiguráció

- A Gazdasági szabályozás „Munkaerő (WORKFORCE)” csoportjai (`wf_*`), a szakma aktív állapota, napi korlátja és bizonyítványai (`PATCH /api/owner/work/professions/:code`), a munkakör alapbére (`PATCH /api/owner/work/jobs/:code`).

## Jogosultság

- Játékos: `life.use` + aktív munkaszerződés a szakmában; vezetői lépések: Business 2.0 szerepkör (CEO / MANAGER / OPERATIONS …); tulajdonos: `economy.manage`. IC-jogosultság azonosító: `ic:work.mentos`.

## Játékadapter

- Események: `WORK_EVENT EMS_HANDOVER`, `WORK_EVENT EMS_ON_SCENE`
- Állapot: **MOCK_ONLY** – nem működő GTA VI script; kizárólag a Mock adapterrel, elkülönített tesztkörnyezetben tesztelve. A valódi kiérkezés, útvonal, rakodás a jövőbeli hiteles adapter feladata.

## Tesztek

- `apps/api/test/core90.e2e.spec.ts`, `apps/api/test/core90b.e2e.spec.ts`
