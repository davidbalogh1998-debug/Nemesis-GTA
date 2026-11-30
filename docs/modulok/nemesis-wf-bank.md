# Banki ügyintéző – `wf.bank` (`nemesis-wf-bank`)

**Kategória:** Kereskedelem és szolgáltatás · **Munkakör:** `BANKI` · **Verzió:** 9.0.0-dev · **Függőség:** `wf.core`

Ügyfélszolgálati ügyek; a teljesítést az ügyfél igazolja. Pénzt nem teremt – a bér a munkáltató számlájáról.

## Követelmények és felszerelés

- Szakmai bizonyítvány / engedély: nincs (a képzéshez kötöttek a tulajdonos által kikapcsolhatók: `edu_requirements_enabled`)
- Munkaruha: — · Eszközök: — · Szolgálati jármű osztálya: —
- Napi feladatkorlát dolgozónként: 40 (tulajdonosi felületen állítható, naplózva)

## Feladattípusok és állapotgépek

### `UGYINTEZES` – Ügyfélügyintézés

- Állapotok: `OPEN` → `OPENED` → `SERVED` → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)
- Csak adapterrel elérhető állapotok: nincs (webes / szerveroldali lépések)
- Minimális szerveridő: `SERVED`: 30 mp
- Teljesítés igazolója: a megrendelő ügyfél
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

- Játékos: `life.use` + aktív munkaszerződés a szakmában; vezetői lépések: Business 2.0 szerepkör (CEO / MANAGER / OPERATIONS …); tulajdonos: `economy.manage`. IC-jogosultság azonosító: `ic:work.banki`.

## Játékadapter

- Nincs fizikai lépés.
- Állapot: **MOCK_ONLY** – nem működő GTA VI script; kizárólag a Mock adapterrel, elkülönített tesztkörnyezetben tesztelve. A valódi kiérkezés, útvonal, rakodás a jövőbeli hiteles adapter feladata.

## Tesztek

- `apps/api/test/core90.e2e.spec.ts`, `apps/api/test/core90b.e2e.spec.ts`
