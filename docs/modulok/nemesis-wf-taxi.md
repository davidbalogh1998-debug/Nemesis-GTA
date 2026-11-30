# Taxis – `wf.taxi` (`nemesis-wf-taxi`)

**Kategória:** Szállítás és logisztika · **Munkakör:** `TAXIS` · **Verzió:** 9.0.0-dev · **Függőség:** `wf.core`

IC telefonos rendelés, elérhetőség, utas–sofőr összerendelés, virtuális taxióra, távolság- és időalapú viteldíj, értékelés, taxitársaságok; NPC-utas csak tesztkörnyezetben.

## Követelmények és felszerelés

- Szakmai bizonyítvány / engedély: `JOGOSITVANY_B` (a képzéshez kötöttek a tulajdonos által kikapcsolhatók: `edu_requirements_enabled`)
- Munkaruha: — · Eszközök: `TAXIORA` · Szolgálati jármű osztálya: SZEMELYAUTO
- Napi feladatkorlát dolgozónként: 40 (tulajdonosi felületen állítható, naplózva)

## Feladattípusok és állapotgépek

### `FUVAR` – Taxifuvar

- Állapotok: `OPEN` → `ASSIGNED` → `PICKED_UP` → `COMPLETED` → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)
- Csak adapterrel elérhető állapotok: `PICKED_UP` ← `TAXI_PICKUP`, `COMPLETED` ← `TAXI_DROPOFF`
- Minimális szerveridő: `COMPLETED`: 60 mp
- Teljesítés igazolója: hiteles játékadapter (teszten: Mock, csak teszt-fiók)
- Díjazás: darabbér (a szerződés egységára × egység) + szerződés szerinti jutalék

## Kiegészítő szabályok

- Végpontok: `POST /api/work/taxi/availability`, `POST /api/work/taxi/request` (telefon), `POST /api/work/taxi/:id/cancel`, `GET /api/work/taxi/rides`.
- Viteldíj = alapdíj + km-díj × adapter által mért távolság + percdíj × mért idő (felső korláttal; `wf_taxi_*`). A kliens nem adhat meg árat.
- NPC-utas (`NPC_TAXI` profil) kizárólag tesztkörnyezetben (`demand_test_only_profiles`, éles környezetben tiltva).

## Közös biztonsági szabályok (Job Engine)

- Feladat csak aktív szerződéssel, szakmai bizonyítvánnyal és jelenléttel igazolt (Game Bridge `WORK_PRESENCE`) műszakban vehető fel; a bér az igazolt aktív percekből (`WORK_ACTIVITY`, percvödrönként egyszer, az eltelt időnél nem több) jár – AFK-farmolás ellen.
- Az állapotgép sorrendje kötött; a fizikai lépéseket webről nem lehet léptetni (`ADAPTER_REQUIRED`); az ismételt adapteresemény nem okoz második lépést vagy kifizetést.
- Saját (vagy saját fiók másik karakterének) megrendelése nem vállalható (`SELF_DEAL`).
- A modul kikapcsolásakor új művelet `MODULE_DISABLED`; a meglévő adatok és pénzügyi tételek megmaradnak.
- A Mock adapter csak teszt-fiók (`users.is_test`) karakterére hathat; éles környezetben tilos.

## Konfiguráció

- A Gazdasági szabályozás „Munkaerő (WORKFORCE)” csoportjai (`wf_*`), a szakma aktív állapota, napi korlátja és bizonyítványai (`PATCH /api/owner/work/professions/:code`), a munkakör alapbére (`PATCH /api/owner/work/jobs/:code`).

## Jogosultság

- Játékos: `life.use` + aktív munkaszerződés a szakmában; vezetői lépések: Business 2.0 szerepkör (CEO / MANAGER / OPERATIONS …); tulajdonos: `economy.manage`. IC-jogosultság azonosító: `ic:work.taxis`.

## Játékadapter

- Események: `WORK_EVENT TAXI_DROPOFF`, `WORK_EVENT TAXI_PICKUP`
- Állapot: **MOCK_ONLY** – nem működő GTA VI script; kizárólag a Mock adapterrel, elkülönített tesztkörnyezetben tesztelve. A valódi kiérkezés, útvonal, rakodás a jövőbeli hiteles adapter feladata.

## Tesztek

- `apps/api/test/core90.e2e.spec.ts`, `apps/api/test/core90b.e2e.spec.ts`
