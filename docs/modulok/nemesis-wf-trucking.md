# Kamionsofőr – `wf.trucking` (`nemesis-wf-trucking`)

**Kategória:** Szállítás és logisztika · **Munkakör:** `KAMIONSOFOR` · **Verzió:** 9.0.0-dev · **Függőség:** `wf.core`

Fuvarbörze, megrendelések, rakományok, raktárak, fel- és lerakodás, határidő, rakománysérülés, szállítólevél, fuvarozócég, saját vagy céges teherautó (a meglévő CORE 3.1 logisztikára épül).

## Követelmények és felszerelés

- Szakmai bizonyítvány / engedély: `JOGOSITVANY_C` (a képzéshez kötöttek a tulajdonos által kikapcsolhatók: `edu_requirements_enabled`)
- Munkaruha: `MUNKARUHA_OVERALL` · Eszközök: `TACHOGRAF` · Szolgálati jármű osztálya: KAMION
- Napi feladatkorlát dolgozónként: 12 (tulajdonosi felületen állítható, naplózva)

## Feladattípusok és állapotgépek

### `FUVAR` – Fuvar (szállítólevél szerint)

- Állapotok: `OPEN` → `ACCEPTED` → `LOADING` → `LOADED` → `IN_TRANSIT` → `UNLOADING` → `DELIVERED` → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)
- Csak adapterrel elérhető állapotok: `LOADED` ← `CARGO_LOADED`, `UNLOADING` ← `CARGO_ARRIVED`, `DELIVERED` ← `CARGO_UNLOADED`
- Minimális szerveridő: `LOADED`: 60 mp, `DELIVERED`: 60 mp
- Teljesítés igazolója: hiteles játékadapter (teszten: Mock, csak teszt-fiók)
- Díjazás: darabbér (a szerződés egységára × egység) + szerződés szerinti jutalék

## Kiegészítő szabályok

- A CORE 3.1 szállítmányokra épül: `POST /api/work/freight/:shipment/dispatch` kiírja a fuvart; a felrakodás (`CARGO_LOADED`) a valódi `pickupTx`-et, a lerakodás (`CARGO_UNLOADED`, rakománysérüléssel) a `deliverTx`-et hívja.
- Dupla rakomány ellen: ismételt / késve érkező adaptereseménynél nincs második felrakodás vagy kifizetés.

## Közös biztonsági szabályok (Job Engine)

- Feladat csak aktív szerződéssel, szakmai bizonyítvánnyal és jelenléttel igazolt (Game Bridge `WORK_PRESENCE`) műszakban vehető fel; a bér az igazolt aktív percekből (`WORK_ACTIVITY`, percvödrönként egyszer, az eltelt időnél nem több) jár – AFK-farmolás ellen.
- Az állapotgép sorrendje kötött; a fizikai lépéseket webről nem lehet léptetni (`ADAPTER_REQUIRED`); az ismételt adapteresemény nem okoz második lépést vagy kifizetést.
- Saját (vagy saját fiók másik karakterének) megrendelése nem vállalható (`SELF_DEAL`).
- A modul kikapcsolásakor új művelet `MODULE_DISABLED`; a meglévő adatok és pénzügyi tételek megmaradnak.
- A Mock adapter csak teszt-fiók (`users.is_test`) karakterére hathat; éles környezetben tilos.

## Konfiguráció

- A Gazdasági szabályozás „Munkaerő (WORKFORCE)” csoportjai (`wf_*`), a szakma aktív állapota, napi korlátja és bizonyítványai (`PATCH /api/owner/work/professions/:code`), a munkakör alapbére (`PATCH /api/owner/work/jobs/:code`).

## Jogosultság

- Játékos: `life.use` + aktív munkaszerződés a szakmában; vezetői lépések: Business 2.0 szerepkör (CEO / MANAGER / OPERATIONS …); tulajdonos: `economy.manage`. IC-jogosultság azonosító: `ic:work.kamionsofor`.

## Játékadapter

- Események: `WORK_EVENT CARGO_ARRIVED`, `WORK_EVENT CARGO_LOADED`, `WORK_EVENT CARGO_UNLOADED`
- Állapot: **MOCK_ONLY** – nem működő GTA VI script; kizárólag a Mock adapterrel, elkülönített tesztkörnyezetben tesztelve. A valódi kiérkezés, útvonal, rakodás a jövőbeli hiteles adapter feladata.

## Tesztek

- `apps/api/test/core90.e2e.spec.ts`, `apps/api/test/core90b.e2e.spec.ts`
