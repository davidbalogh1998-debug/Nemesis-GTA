# Autómentő – `wf.tow` (`nemesis-wf-tow`)

**Kategória:** Szállítás és logisztika · **Munkakör:** `AUTOMENTO` · **Verzió:** 9.0.0-dev · **Függőség:** `wf.core`

Telefonos megrendelés, rendőrségi elszállítás (a CORE 8.0 lefoglaláshoz kötve), szervizbe szállítás, lefoglalt járművek telephelye, szolgáltatási díj.

## Követelmények és felszerelés

- Szakmai bizonyítvány / engedély: `JOGOSITVANY_C` (a képzéshez kötöttek a tulajdonos által kikapcsolhatók: `edu_requirements_enabled`)
- Munkaruha: `MUNKARUHA_OVERALL` · Eszközök: — · Szolgálati jármű osztálya: AUTOMENTO
- Napi feladatkorlát dolgozónként: 20 (tulajdonosi felületen állítható, naplózva)

## Feladattípusok és állapotgépek

### `VONTATAS` – Járműmentés / elszállítás

- Állapotok: `OPEN` → `ASSIGNED` → `HOOKED` → `DELIVERED` → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)
- Csak adapterrel elérhető állapotok: `HOOKED` ← `TOW_HOOKED`, `DELIVERED` ← `TOW_DROPPED`
- Minimális szerveridő: `DELIVERED`: 60 mp
- Teljesítés igazolója: hiteles játékadapter (teszten: Mock, csak teszt-fiók)
- Díjazás: darabbér (a szerződés egységára × egység) + szerződés szerinti jutalék

## Kiegészítő szabályok

- Telefonos rendelés (`POST /api/work/tow`), a CORE 8.0 lefoglalásnál automatikus rendőrségi elszállítás (a díjat a RENDORSEG költségvetése fizeti), NPC-vontatás csak tesztkörnyezetben.

## Közös biztonsági szabályok (Job Engine)

- Feladat csak aktív szerződéssel, szakmai bizonyítvánnyal és jelenléttel igazolt (Game Bridge `WORK_PRESENCE`) műszakban vehető fel; a bér az igazolt aktív percekből (`WORK_ACTIVITY`, percvödrönként egyszer, az eltelt időnél nem több) jár – AFK-farmolás ellen.
- Az állapotgép sorrendje kötött; a fizikai lépéseket webről nem lehet léptetni (`ADAPTER_REQUIRED`); az ismételt adapteresemény nem okoz második lépést vagy kifizetést.
- Saját (vagy saját fiók másik karakterének) megrendelése nem vállalható (`SELF_DEAL`).
- A modul kikapcsolásakor új művelet `MODULE_DISABLED`; a meglévő adatok és pénzügyi tételek megmaradnak.
- A Mock adapter csak teszt-fiók (`users.is_test`) karakterére hathat; éles környezetben tilos.

## Konfiguráció

- A Gazdasági szabályozás „Munkaerő (WORKFORCE)” csoportjai (`wf_*`), a szakma aktív állapota, napi korlátja és bizonyítványai (`PATCH /api/owner/work/professions/:code`), a munkakör alapbére (`PATCH /api/owner/work/jobs/:code`).

## Jogosultság

- Játékos: `life.use` + aktív munkaszerződés a szakmában; vezetői lépések: Business 2.0 szerepkör (CEO / MANAGER / OPERATIONS …); tulajdonos: `economy.manage`. IC-jogosultság azonosító: `ic:work.automento`.

## Játékadapter

- Események: `WORK_EVENT TOW_DROPPED`, `WORK_EVENT TOW_HOOKED`
- Állapot: **MOCK_ONLY** – nem működő GTA VI script; kizárólag a Mock adapterrel, elkülönített tesztkörnyezetben tesztelve. A valódi kiérkezés, útvonal, rakodás a jövőbeli hiteles adapter feladata.

## Tesztek

- `apps/api/test/core90.e2e.spec.ts`, `apps/api/test/core90b.e2e.spec.ts`
